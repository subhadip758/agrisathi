import json
import re
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from sklearn.metrics import accuracy_score, f1_score, precision_score, recall_score
from sqlalchemy.orm import Session
from kb.models import BenchmarkImage, ComparisonPrediction


SYNONYMS_PATH = Path(__file__).resolve().parent.parent / "kb" / "data" / "synonyms.json"


def load_synonyms() -> dict:
    return json.loads(SYNONYMS_PATH.read_text(encoding="utf-8"))


def _clean_text(text: Optional[str]) -> str:
    if not text:
        return ""
    return re.sub(r"\s+", " ", re.sub(r"[_\-]+", " ", text.strip().lower()))


def normalize_crop_name(raw_crop: Optional[str], synonyms: Optional[dict] = None) -> str:
    if not raw_crop:
        return "unknown"
    synonyms = synonyms or load_synonyms()
    cleaned = _clean_text(raw_crop)
    for canonical, variants in synonyms.get("crops", {}).items():
        if cleaned == canonical.lower() or cleaned in [_clean_text(v) for v in variants]:
            return canonical
    for canonical, variants in synonyms.get("crops", {}).items():
        for v in variants:
            if _clean_text(v) in cleaned:
                return canonical
    return cleaned.replace(" ", "_") or "unknown"


def normalize_disease_name(
    raw_disease: Optional[str],
    crop_hint: Optional[str] = None,
    synonyms: Optional[dict] = None,
) -> str:
    if not raw_disease:
        return "unknown"
    synonyms = synonyms or load_synonyms()
    cleaned = _clean_text(raw_disease)
    if cleaned in {"none", "pending", "unknown", "non_plant", "unsupported", "webpage_only"}:
        return cleaned

    norm_crop = normalize_crop_name(crop_hint, synonyms) if crop_hint else None

    for canonical, variants in synonyms.get("diseases", {}).items():
        if cleaned == _clean_text(canonical) or cleaned in [_clean_text(v) for v in variants]:
            if norm_crop and norm_crop != "unknown" and canonical.startswith(f"{norm_crop}__"):
                return canonical
            if not norm_crop or norm_crop == "unknown":
                return canonical

    # Substring fallback respecting crop hint if present
    for canonical, variants in synonyms.get("diseases", {}).items():
        if norm_crop and norm_crop != "unknown" and not canonical.startswith(f"{norm_crop}__"):
            continue
        for v in variants:
            if _clean_text(v) in cleaned or cleaned in _clean_text(v):
                return canonical

    # Last pass across all diseases
    for canonical, variants in synonyms.get("diseases", {}).items():
        for v in variants:
            if _clean_text(v) in cleaned:
                return canonical

    return cleaned.replace(" ", "_") or "unknown"


def compute_tool_metrics(
    benchmark_rows: List[Tuple[BenchmarkImage, Optional[ComparisonPrediction]]],
) -> Dict[str, Any]:
    """
    Computes scientific evaluation metrics against expert ground truth for a given tool
    using ONLY authentically recorded predictions (excludes pending/unrecorded items).
    """
    evaluated = [
        (img, pred)
        for img, pred in benchmark_rows
        if pred is not None and pred.result_type != "pending_external_evaluation"
    ]
    if not evaluated:
        return {
            "evaluated_count": 0,
            "pending_count": len(benchmark_rows),
            "status": "no_recorded_predictions",
        }

    y_true_disease: List[str] = []
    y_pred_disease: List[str] = []
    crop_matches = 0
    top_k_matches = 0
    webpage_only_count = 0

    for img, pred in evaluated:
        if pred.result_type == "visual_match_or_webpage":
            webpage_only_count += 1
        true_d = img.expert_disease_canonical
        pred_d = pred.normalized_disease or "unknown"
        y_true_disease.append(true_d)
        y_pred_disease.append(pred_d)

        if (pred.normalized_crop or "unknown") == img.expert_crop:
            crop_matches += 1

        top_k = pred.top_k_diseases or ([pred_d] if pred_d else [])
        if true_d in top_k:
            top_k_matches += 1

    n = len(evaluated)
    return {
        "evaluated_count": n,
        "pending_count": len(benchmark_rows) - n,
        "visual_match_or_webpage_count": webpage_only_count,
        "crop_identification_accuracy": round(crop_matches / n, 4),
        "exact_disease_accuracy": round(float(accuracy_score(y_true_disease, y_pred_disease)), 4),
        "top_k_disease_accuracy": round(top_k_matches / n, 4),
        "macro_precision": round(
            float(precision_score(y_true_disease, y_pred_disease, average="macro", zero_division=0)),
            4,
        ),
        "macro_recall": round(
            float(recall_score(y_true_disease, y_pred_disease, average="macro", zero_division=0)),
            4,
        ),
        "macro_f1": round(
            float(f1_score(y_true_disease, y_pred_disease, average="macro", zero_division=0)),
            4,
        ),
    }


def compute_pairwise_agreement(
    db: Session,
    tool_a: str,
    tool_b: str,
) -> Dict[str, Any]:
    imgs = db.query(BenchmarkImage).all()
    both = []
    for img in imgs:
        pa = db.query(ComparisonPrediction).filter_by(benchmark_image_id=img.id, tool_name=tool_a).first()
        pb = db.query(ComparisonPrediction).filter_by(benchmark_image_id=img.id, tool_name=tool_b).first()
        if (
            pa is not None
            and pb is not None
            and pa.result_type != "pending_external_evaluation"
            and pb.result_type != "pending_external_evaluation"
        ):
            both.append((pa, pb))

    if not both:
        return {"paired_count": 0, "status": "insufficient_external_records"}

    crop_agree = sum(1 for a, b in both if a.normalized_crop == b.normalized_crop)
    disease_agree = sum(1 for a, b in both if a.normalized_disease == b.normalized_disease)
    n = len(both)
    return {
        "paired_count": n,
        "crop_agreement": round(crop_agree / n, 4),
        "exact_disease_agreement": round(disease_agree / n, 4),
    }
