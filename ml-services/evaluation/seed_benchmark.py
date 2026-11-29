"""
Seeds the standardized benchmark_images table from real held-out test & external_field_test images
in dataset_manifest.parquet. Does NOT fabricate Plantix or Google Lens predictions.
"""
from pathlib import Path
import pandas as pd
from core.config import DATA_DIR
from kb.database import SessionLocal
from kb.models import BenchmarkImage
from kb.seed import init_db


MANIFEST_PATH = DATA_DIR / "manifests" / "dataset_manifest.parquet"


def seed_benchmark(max_per_class: int = 12) -> int:
    init_db()
    if not MANIFEST_PATH.exists():
        raise FileNotFoundError(f"Missing manifest: {MANIFEST_PATH}")
    df = pd.read_parquet(MANIFEST_PATH)
    pool = df[df["split"].isin(["external_field_test", "test"]) & df["is_supported_crop"]].copy()

    # Prioritize external_field_test first
    pool["prio"] = pool["split"].apply(lambda s: 0 if s == "external_field_test" else 1)
    pool = pool.sort_values(["prio", "disease_slug", "image_path"])

    db = SessionLocal()
    added = 0
    try:
        for disease_slug, grp in pool.groupby("disease_slug"):
            for i, (_, row) in enumerate(grp.head(max_per_class).iterrows()):
                ext_id = f"{row['source_dataset']}__{disease_slug}__{i:03d}"
                existing = db.query(BenchmarkImage).filter_by(external_image_id=ext_id).first()
                if existing is None:
                    db.add(BenchmarkImage(
                        external_image_id=ext_id,
                        image_path=row["image_path"],
                        source_dataset=row["source_dataset"],
                        expert_crop=row["crop_slug"],
                        expert_disease_canonical=disease_slug,
                        expert_verified=(row["source_dataset"] in {"plantdoc", "agml_rice_india", "mangoleafbd", "plantvillage"}),
                        notes=f"Split={row['split']}, domain={row['domain']}",
                    ))
                    added += 1
        db.commit()
    finally:
        db.close()
    print(f"[benchmark] Seeded {added} held-out benchmark images.")
    return added


if __name__ == "__main__":
    seed_benchmark()
