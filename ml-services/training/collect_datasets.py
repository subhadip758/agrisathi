"""
Stage 1: Real Data Collection & Provenance Registration.
Downloads open-licensed datasets via reliable HTTPS streaming and records metadata in image_datasets table.
Zero synthetic or fabricated images.
"""
import hashlib
import os
import shutil
import tarfile
import zipfile
from pathlib import Path
from datasets import load_dataset
import httpx
from PIL import Image
from core.config import DATA_DIR
from kb.database import SessionLocal
from kb.models import ImageDataset
from kb.seed import init_db


RAW_DIR = DATA_DIR / "raw"
RAW_DIR.mkdir(parents=True, exist_ok=True)


def _download_file(url: str, dest: Path) -> None:
    if dest.exists() and dest.stat().st_size > 1_000_000:
        print(f"[collect] Using cached archive {dest.name} ({dest.stat().st_size / 1e6:.1f} MB)")
        return
    tmp = dest.with_suffix(dest.suffix + ".part")
    for attempt in range(1, 6):
        downloaded = tmp.stat().st_size if tmp.exists() else 0
        headers = {"Range": f"bytes={downloaded}-"} if downloaded > 0 else {}
        print(f"[collect] Downloading {url} -> {dest.name} (attempt {attempt}, offset={downloaded / 1e6:.1f} MB)...", flush=True)
        try:
            with httpx.stream("GET", url, headers=headers, follow_redirects=True, timeout=120.0) as resp:
                resp.raise_for_status()
                mode = "ab" if resp.status_code == 206 and downloaded > 0 else "wb"
                if mode == "wb":
                    downloaded = 0
                total = int(resp.headers.get("content-length", 0)) + downloaded
                last_pct = -10
                with open(tmp, mode) as fh:
                    for chunk in resp.iter_bytes(chunk_size=1024 * 512):
                        fh.write(chunk)
                        downloaded += len(chunk)
                        if total > 0:
                            pct = int((downloaded * 100) / total)
                            if pct >= last_pct + 10:
                                last_pct = pct
                                print(f"  {dest.name}: {pct}% ({downloaded / 1e6:.1f}/{total / 1e6:.1f} MB)", flush=True)
            tmp.replace(dest)
            print(f"[collect] Finished {dest.name} ({dest.stat().st_size / 1e6:.1f} MB)", flush=True)
            return
        except Exception as exc:
            print(f"[collect] Attempt {attempt} interrupted: {exc}", flush=True)
            if attempt == 5:
                raise


def _safe_extract_zip(zip_path: Path, dest_root: Path, strip_prefix: str, only_subpath: str = "") -> None:
    """Extracts zip entries safely on Windows, shortening overly long filenames via SHA-1 to stay under MAX_PATH."""
    with zipfile.ZipFile(zip_path, "r") as zf:
        for member in zf.infolist():
            if member.is_dir():
                continue
            name = member.filename
            if only_subpath and not name.startswith(only_subpath):
                continue
            rel = name[len(strip_prefix):] if name.startswith(strip_prefix) else name
            parts = Path(rel).parts
            if not parts:
                continue
            filename = parts[-1]
            unsafe_chars = set('<>:"/\\|?*')
            ext = Path(filename).suffix.lower()
            if ext not in {".jpg", ".jpeg", ".png", ".webp", ".csv", ".txt", ".md"}:
                ext = ".jpg" if any(c in filename.lower() for c in (".jpg", ".jpeg")) else ".dat"
            if len(filename) > 70 or any(c in unsafe_chars for c in filename):
                stem_hash = hashlib.sha1(rel.encode("utf-8")).hexdigest()[:16]
                filename = f"{stem_hash}{ext}"
            out_file = dest_root.joinpath(*parts[:-1], filename)
            out_file.parent.mkdir(parents=True, exist_ok=True)
            with zf.open(member) as src, open(out_file, "wb") as dst:
                shutil.copyfileobj(src, dst)


def download_plantdoc() -> int:
    target = RAW_DIR / "PlantDoc-Dataset"
    marker = target / "_COMPLETE"
    if not marker.exists():
        if target.exists():
            shutil.rmtree(target, ignore_errors=True)
        extracted_old = RAW_DIR / "PlantDoc-Dataset-master"
        if extracted_old.exists():
            shutil.rmtree(extracted_old, ignore_errors=True)
        zip_path = RAW_DIR / "PlantDoc-Dataset.zip"
        _download_file("https://github.com/pratikkayal/PlantDoc-Dataset/archive/refs/heads/master.zip", zip_path)
        print("[collect] Extracting PlantDoc-Dataset (with Windows safe filename normalization)...", flush=True)
        target.mkdir(parents=True, exist_ok=True)
        _safe_extract_zip(zip_path, target, strip_prefix="PlantDoc-Dataset-master/")
        marker.write_text("ok", encoding="utf-8")
    imgs = list((target / "train").rglob("*")) + list((target / "test").rglob("*"))
    count = sum(1 for p in imgs if p.suffix.lower() in {".jpg", ".jpeg", ".png"})
    print(f"[collect] PlantDoc images found: {count}")
    return count


def download_plantvillage() -> int:
    target = RAW_DIR / "PlantVillage-Dataset" / "raw" / "color"
    partial_zip = RAW_DIR / "PlantVillage-Dataset.zip.part"
    if partial_zip.exists():
        partial_zip.unlink()
    return _export_hf_dataset(
        "DScomp380/plant_village",
        target,
        exclude_labels={"Background_without_leaves"},
    )


def download_imagenette() -> int:
    target = RAW_DIR / "imagenette2-320"
    marker = target / "_COMPLETE"
    if not marker.exists():
        tgz_path = RAW_DIR / "imagenette2-320.tgz"
        _download_file("https://s3.amazonaws.com/fast-ai-imageclas/imagenette2-320.tgz", tgz_path)
        print(f"[collect] Extracting {tgz_path.name}...")
        with tarfile.open(tgz_path, "r:gz") as tar:
            tar.extractall(path=RAW_DIR)
        marker.write_text("ok", encoding="utf-8")
    count = sum(1 for p in target.rglob("*") if p.suffix.lower() in {".jpg", ".jpeg", ".png"})
    print(f"[collect] Imagenette2-320 images found: {count}")
    return count


def _export_hf_dataset(
    hf_id: str,
    out_dir: Path,
    keep_labels: set[str] | None = None,
    exclude_labels: set[str] | None = None,
) -> int:
    marker = out_dir / "_COMPLETE"
    if marker.exists():
        count = sum(1 for p in out_dir.rglob("*.jpg"))
        print(f"[collect] {hf_id} already exported ({count} images)")
        return count

    out_dir.mkdir(parents=True, exist_ok=True)
    print(f"[collect] Loading Hugging Face dataset: {hf_id}", flush=True)
    ds = load_dataset(hf_id, split="train")
    label_names = ds.features["label"].names
    saved = 0
    for idx, row in enumerate(ds):
        lbl_name = label_names[row["label"]]
        if keep_labels is not None and lbl_name not in keep_labels:
            continue
        if exclude_labels is not None and lbl_name in exclude_labels:
            continue
        cls_dir = out_dir / lbl_name.replace("/", "_")
        cls_dir.mkdir(parents=True, exist_ok=True)
        img: Image.Image = row["image"]
        if img.mode != "RGB":
            img = img.convert("RGB")
        img.save(cls_dir / f"{idx:06d}.jpg", format="JPEG", quality=92)
        saved += 1
        if saved % 5000 == 0:
            print(f"  {hf_id}: exported {saved} images...", flush=True)
    marker.write_text(str(saved), encoding="utf-8")
    print(f"[collect] Exported {saved} images from {hf_id}", flush=True)
    return saved


def register_provenance(counts: dict[str, int]) -> None:
    init_db()
    db = SessionLocal()
    try:
        entries = [
            {
                "slug": "plantdoc",
                "name": "PlantDoc-Dataset (IIT Gandhinagar)",
                "origin": "Pratik Kayal et al., IIT Gandhinagar",
                "source_url": "https://github.com/pratikkayal/PlantDoc-Dataset",
                "license": "CC-BY-4.0",
                "crop_coverage": ["Tomato", "Potato", "Pepper", "Maize", "Apple", "Grape", "Blueberry", "Cherry", "Peach", "Raspberry", "Soybean", "Squash", "Strawberry"],
                "disease_coverage": ["17 disease classes + 10 healthy classes (27 classes)"],
                "image_count": counts["plantdoc"],
                "collection_conditions": "Real-world unconstrained field photographs with varied backgrounds and lighting",
                "annotation_quality": "Research-annotated; test split preserved strictly as external field benchmark",
            },
            {
                "slug": "plantvillage",
                "name": "PlantVillage Dataset (raw/color)",
                "origin": "Hughes & Salathe, Penn State University",
                "source_url": "https://github.com/spMohanty/PlantVillage-Dataset",
                "license": "CC0-1.0 (Public Domain)",
                "crop_coverage": ["Tomato", "Potato", "Pepper", "Maize", "Apple", "Grape", "Cherry", "Peach", "Orange", "Soybean", "Squash", "Strawberry", "Blueberry", "Raspberry"],
                "disease_coverage": ["26 disease classes + 12 healthy classes (38 classes)"],
                "image_count": counts["plantvillage"],
                "collection_conditions": "Controlled laboratory single-leaf images on uniform backgrounds",
                "annotation_quality": "Expert-curated baseline; paired with field images for field generalization",
            },
            {
                "slug": "agml_rice_india",
                "name": "Project-AgML Rice Leaf Disease Classification (India)",
                "origin": "Sethy et al., India Field Rice Collection / AgML",
                "source_url": "https://huggingface.co/datasets/Project-AgML/rice_leaf_disease_classification_india",
                "license": "CC-BY-4.0",
                "crop_coverage": ["Rice"],
                "disease_coverage": ["Bacterialblight", "Blast", "Brownspot", "Tungro"],
                "image_count": counts["rice_india"],
                "collection_conditions": "Field & semi-controlled Indian rice leaf photographs",
                "annotation_quality": "Pathologist-curated field dataset",
            },
            {
                "slug": "agml_rice_healthy_bd",
                "name": "Project-AgML Rice Disease Bangladesh (Healthy Subset)",
                "origin": "AgML / Bangladesh Rice Research Collection",
                "source_url": "https://huggingface.co/datasets/Project-AgML/rice_disease_classification_bangladesh",
                "license": "Open Research (Hugging Face AgML)",
                "crop_coverage": ["Rice"],
                "disease_coverage": ["Healthy"],
                "image_count": counts["rice_healthy"],
                "collection_conditions": "Field paddy foliage photographs",
                "annotation_quality": "Standardized Healthy class paired with India Rice disease set",
            },
            {
                "slug": "agml_eggplant",
                "name": "Project-AgML Eggplant (Brinjal) Leaf Disease Classification",
                "origin": "AgML Standardized Eggplant Dataset",
                "source_url": "https://huggingface.co/datasets/Project-AgML/eggplant_leaf_disease_classification",
                "license": "CC-BY-NC-4.0",
                "crop_coverage": ["Brinjal"],
                "disease_coverage": ["Fresh Eggplant Leaf", "Cercospora Leaf Spot", "Leaf Wilt", "Phytophthora Blight", "Powdery Mildew", "Tobacco Mosaic Virus", "Aphids", "Flea Beetles"],
                "image_count": counts["eggplant"],
                "collection_conditions": "Field & natural leaf background photographs",
                "annotation_quality": "Foliar classes mapped cleanly to brinjal__healthy and brinjal__diseased",
            },
            {
                "slug": "mangoleafbd",
                "name": "MangoLeafBD (Project-AgML Mirror)",
                "origin": "Ahmed et al., Daffodil International University / Mendeley",
                "source_url": "https://huggingface.co/datasets/Project-AgML/MangoLeafBD_disease_classification",
                "license": "CC-BY-NC-3.0",
                "crop_coverage": ["Mango"],
                "disease_coverage": ["Anthracnose", "Bacterial Canker", "Cutting Weevil", "Die Back", "Gall Midge", "Healthy", "Powdery Mildew", "Sooty Mould"],
                "image_count": counts["mango"],
                "collection_conditions": "Field-collected mango leaves (South Asia / Bengal agro-ecology)",
                "annotation_quality": "Contains ~1800 original leaves expanded to 4000; pHash group splitting applied",
            },
            {
                "slug": "imagenette2_320",
                "name": "Imagenette2-320 (Non-Plant Negative Corpus)",
                "origin": "fast.ai / ImageNet Subset",
                "source_url": "https://s3.amazonaws.com/fast-ai-imageclas/imagenette2-320.tgz",
                "license": "Apache-2.0",
                "crop_coverage": [],
                "disease_coverage": ["Non-Plant: animals, vehicles, buildings, instruments, objects"],
                "image_count": counts["imagenette"],
                "collection_conditions": "Natural photography >=320px short side",
                "annotation_quality": "Verified non-plant classes for Stage B negative training & testing",
            },
        ]
        for item in entries:
            existing = db.query(ImageDataset).filter_by(slug=item["slug"]).first()
            if existing is None:
                db.add(ImageDataset(**item))
            else:
                for k, v in item.items():
                    setattr(existing, k, v)
        db.commit()
        print("[collect] Registered all dataset provenance records in DB.")
    finally:
        db.close()


def main():
    os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")
    counts = {
        "plantdoc": download_plantdoc(),
        "plantvillage": download_plantvillage(),
        "imagenette": download_imagenette(),
        "rice_india": _export_hf_dataset(
            "Project-AgML/rice_leaf_disease_classification_india",
            RAW_DIR / "rice_india",
        ),
        "rice_healthy": _export_hf_dataset(
            "Project-AgML/rice_disease_classification_bangladesh",
            RAW_DIR / "rice_healthy_bd",
            keep_labels={"Healthy"},
        ),
        "eggplant": _export_hf_dataset(
            "Project-AgML/eggplant_leaf_disease_classification",
            RAW_DIR / "eggplant",
            keep_labels={
                "Fresh Eggplant Leaf",
                "Cercospora Leaf Spot",
                "Leaf Wilt",
                "Phytophthora Blight",
                "Powdery Mildew",
                "Tobacco Mosaic Virus",
                "Aphids",
                "Flea Beetles",
            },
        ),
        "mango": _export_hf_dataset(
            "Project-AgML/MangoLeafBD_disease_classification",
            RAW_DIR / "mangoleafbd",
        ),
    }
    register_provenance(counts)
    print("[collect] Summary:", counts)


if __name__ == "__main__":
    main()
