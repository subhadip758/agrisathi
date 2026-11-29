from dataclasses import dataclass, asdict
from typing import List
import cv2
import numpy as np
from core.config import settings


@dataclass
class QualityAssessmentResult:
    passed: bool
    width: int
    height: int
    laplacian_variance: float
    mean_luma: float
    underexposed_ratio: float
    overexposed_ratio: float
    noise_sigma: float
    plant_visibility_ratio: float
    distinct_subject_count: int
    issues: List[str]
    guidance: List[str]

    def to_dict(self) -> dict:
        return asdict(self)


def _estimate_noise_sigma(gray: np.ndarray) -> float:
    """Immerkær (1996) fast noise variance estimator using 3x3 Laplacian-like kernel."""
    h, w = gray.shape
    if h < 16 or w < 16:
        return 0.0
    kernel = np.array([[1, -2, 1], [-2, 4, -2], [1, -2, 1]], dtype=np.float64)
    conv = cv2.filter2D(gray.astype(np.float64), -1, kernel)
    sigma = np.sum(np.abs(conv)) * np.sqrt(0.5 * np.pi) / (6.0 * (w - 2) * (h - 2))
    return float(sigma)


def _estimate_plant_visibility_and_subjects(bgr: np.ndarray) -> tuple[float, int]:
    """
    Estimate fraction of image containing plant-like foliage hues (green, yellow-green,
    chlorotic yellow, and textured necrotic brown) and count large distinct foreground regions.
    """
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
    h, s, v = cv2.split(hsv)

    # Green to yellow-green foliage + chlorotic yellow + necrotic brown leaves (exclude flat white/black)
    green_mask = (h >= 25) & (h <= 95) & (s >= 25) & (v >= 25) & (v <= 245)
    chlorotic_brown_mask = (h >= 10) & (h < 25) & (s >= 35) & (v >= 30) & (v <= 235)
    foliage_mask = (green_mask | chlorotic_brown_mask).astype(np.uint8) * 255

    # Clean small speckles
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    cleaned = cv2.morphologyEx(foliage_mask, cv2.MORPH_OPEN, kernel)
    cleaned = cv2.morphologyEx(cleaned, cv2.MORPH_CLOSE, kernel)

    visibility_ratio = float(np.count_nonzero(cleaned)) / float(cleaned.size)

    # Estimate distinct foreground saliency subjects via Otsu/edge-combined mask
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    edges = cv2.Canny(gray, 50, 150)
    dilated = cv2.dilate(edges, np.ones((9, 9), np.uint8), iterations=2)
    num_labels, _, stats, _ = cv2.connectedComponentsWithStats(dilated, connectivity=8)

    img_area = float(gray.shape[0] * gray.shape[1])
    significant_subjects = 0
    for idx in range(1, num_labels):
        area = float(stats[idx, cv2.CC_STAT_AREA])
        if 0.04 * img_area <= area <= 0.75 * img_area:
            significant_subjects += 1

    return visibility_ratio, significant_subjects


def assess_image_quality(image_bytes: bytes) -> QualityAssessmentResult:
    """
    Stage A: Deterministic OpenCV Image Quality Gate.
    Evaluates resolution, blur, lighting/exposure, noise, foliage visibility,
    and multiple conflicting subjects before ML inference.
    """
    arr = np.frombuffer(image_bytes, dtype=np.uint8)
    bgr = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if bgr is None:
        return QualityAssessmentResult(
            passed=False,
            width=0,
            height=0,
            laplacian_variance=0.0,
            mean_luma=0.0,
            underexposed_ratio=1.0,
            overexposed_ratio=0.0,
            noise_sigma=0.0,
            plant_visibility_ratio=0.0,
            distinct_subject_count=0,
            issues=["corrupt_or_unreadable_image"],
            guidance=["Uploaded file could not be decoded as a valid image. Please upload a clear JPG or PNG photograph."],
        )

    height, width = bgr.shape[:2]
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)

    # Resize down to max 640px for scale-consistent blur/noise metrics
    scale = min(1.0, 640.0 / float(max(height, width)))
    if scale < 1.0:
        eval_gray = cv2.resize(gray, (int(width * scale), int(height * scale)), interpolation=cv2.INTER_AREA)
        eval_bgr = cv2.resize(bgr, (int(width * scale), int(height * scale)), interpolation=cv2.INTER_AREA)
    else:
        eval_gray = gray
        eval_bgr = bgr

    lap_var = float(cv2.Laplacian(eval_gray, cv2.CV_64F).var())
    mean_luma = float(np.mean(eval_gray))
    under_ratio = float(np.mean(eval_gray < 28))
    over_ratio = float(np.mean(eval_gray > 242))
    noise_sigma = _estimate_noise_sigma(eval_gray)
    plant_vis, subject_count = _estimate_plant_visibility_and_subjects(eval_bgr)

    issues: List[str] = []
    guidance: List[str] = []

    if width < settings.min_image_width or height < settings.min_image_height:
        issues.append("low_resolution")
        guidance.append(
            f"Image resolution ({width}x{height}) is too low. Capture at least {settings.min_image_width}x{settings.min_image_height}px closer to the leaf."
        )

    if lap_var < settings.min_laplacian_var:
        issues.append("blurry_image")
        guidance.append(
            f"Image appears blurry (sharpness score {lap_var:.1f} < {settings.min_laplacian_var}). Hold the camera steady and tap to focus on the leaf."
        )

    if mean_luma < settings.min_mean_luma or under_ratio > settings.max_underexposed_ratio:
        issues.append("too_dark")
        guidance.append("Image is too dark. Take the photograph in natural daylight without heavy shadows.")

    if mean_luma > settings.max_mean_luma or over_ratio > 0.80 or (over_ratio > settings.max_overexposed_ratio and plant_vis < 0.08):
        issues.append("overexposed")
        guidance.append("Image is overexposed/washed out. Avoid direct harsh glare or flash reflection on the leaf.")

    if noise_sigma > settings.max_noise_sigma:
        issues.append("excessive_noise")
        guidance.append("Image has excessive sensor noise/grain. Use better lighting and avoid heavy digital zoom.")

    # Note: Do NOT reject non-plant photos here on plant_vis alone so Stage B (Plant vs Non-Plant)
    # explicitly classifies non-plant images as NON_PLANT_IMAGE, UNLESS image is totally blank/uniform
    std_luma = float(np.std(eval_gray))
    if std_luma < 6.0:
        issues.append("blank_or_uniform_image")
        guidance.append("Image has almost no visual detail. Please photograph the plant leaf clearly.")

    # Warn (or fail if severe) on multiple conflicting subjects + very low plant coverage
    if subject_count >= 5 and plant_vis < 0.05:
        issues.append("cluttered_multiple_subjects")
        guidance.append("Multiple cluttered objects detected with minimal leaf visibility. Frame a single affected leaf cleanly against a simple background.")

    passed = len(issues) == 0
    return QualityAssessmentResult(
        passed=passed,
        width=width,
        height=height,
        laplacian_variance=round(lap_var, 2),
        mean_luma=round(mean_luma, 2),
        underexposed_ratio=round(under_ratio, 4),
        overexposed_ratio=round(over_ratio, 4),
        noise_sigma=round(noise_sigma, 2),
        plant_visibility_ratio=round(plant_vis, 4),
        distinct_subject_count=subject_count,
        issues=issues,
        guidance=guidance,
    )
