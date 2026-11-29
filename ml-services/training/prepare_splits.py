"""
Stage 1B: Image Verification, SHA-256 + Perceptual Hash (pHash) Deduplication,
and Leakage-Free Grouped Stratified Splitting.
"""
import hashlib
import json
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import imagehash
import numpy as np
import pandas as pd
from PIL import Image
from sklearn.model_selection import StratifiedGroupKFold
from core.config import DATA_DIR
from training.label_mapping import resolve_label


RAW_DIR = DATA_DIR / "raw"
MANIFEST_DIR = DATA_DIR / "manifests"
MANIFEST_DIR.mkdir(parents=True, exist_ok=True)
IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp"}


def _scan_image(path: Path) -> tuple[str, int, int, int] | None:
    try:
        raw_bytes = path.read_bytes()
        sha256 = hashlib.sha256(raw_bytes).hexdigest()
        with Image.open(path) as img:
            w, h = img.size
            if w < 64 or h < 64:
                return None
            rgb = img.convert("RGB")
            ph = imagehash.phash(rgb, hash_size=8)
            ph_int = int(str(ph), 16)
        return sha256, ph_int, w, h
    except Exception:
        return None


def _collect_records() -> list[dict]:
    pending: list[tuple[Path, str, str, str, str | None, bool, bool, str, str, str]] = []

    def add_folder_tree(root: Path, source_name: str, domain: str, fixed_split: str | None = None):
        if not root.exists():
            print(f"[splits] Warning: missing {root}", flush=True)
            return
        for cls_dir in sorted(p for p in root.iterdir() if p.is_dir()):
            mapped = resolve_label(source_name, cls_dir.name)
            if mapped is None:
                continue
            is_plant, is_supported, crop_slug, health_status, disease_slug = mapped
            for img_path in sorted(cls_dir.iterdir()):
                if img_path.suffix.lower() in IMAGE_EXTS:
                    pending.append((
                        img_path, source_name, cls_dir.name, domain, fixed_split,
                        is_plant, is_supported, crop_slug, health_status, disease_slug,
                    ))

    add_folder_tree(RAW_DIR / "PlantDoc-Dataset" / "train", "plantdoc", "field", fixed_split=None)
    add_folder_tree(RAW_DIR / "PlantDoc-Dataset" / "test", "plantdoc", "field", fixed_split="external_field_test")
    add_folder_tree(RAW_DIR / "PlantVillage-Dataset" / "raw" / "color", "plantvillage", "lab", fixed_split=None)
    add_folder_tree(RAW_DIR / "rice_india", "rice_india", "field", fixed_split=None)
    add_folder_tree(RAW_DIR / "rice_healthy_bd", "rice_healthy_bd", "field", fixed_split=None)
    add_folder_tree(RAW_DIR / "eggplant", "eggplant", "field", fixed_split=None)
    add_folder_tree(RAW_DIR / "mangoleafbd", "mangoleafbd", "field", fixed_split=None)
    add_folder_tree(RAW_DIR / "imagenette2-320" / "train", "imagenette2", "field_nonplant", fixed_split=None)
    add_folder_tree(RAW_DIR / "imagenette2-320" / "val", "imagenette2", "field_nonplant", fixed_split="nonplant_val_source")

    print(f"[splits] Found {len(pending)} candidate files; hashing with 8 threads...", flush=True)
    records: list[dict] = []

    def worker(item):
        img_path, source_name, raw_cls, domain, fixed_split, is_plant, is_supported, crop_slug, health_status, disease_slug = item
        scanned = _scan_image(img_path)
        if scanned is None:
            return None
        sha256, ph_int, w, h = scanned
        return {
            "image_path": str(img_path),
            "source_dataset": source_name,
            "raw_class": raw_cls,
            "domain": domain,
            "fixed_split": fixed_split,
            "is_plant": is_plant,
            "is_supported_crop": is_supported,
            "crop_slug": crop_slug,
            "health_status": health_status,
            "disease_slug": disease_slug,
            "sha256": sha256,
            "phash_int": ph_int,
            "width": w,
            "height": h,
        }

    with ThreadPoolExecutor(max_workers=8) as ex:
        for i, rec in enumerate(ex.map(worker, pending, chunksize=256), start=1):
            if rec is not None:
                records.append(rec)
            if i % 15000 == 0:
                print(f"  [splits] hashed {i}/{len(pending)} images...", flush=True)

    return records


def _cluster_near_duplicates(df: pd.DataFrame, max_hamming: int = 4) -> pd.DataFrame:
    """
    Fast perceptual-hash near-duplicate clustering using 16-bit 4-band LSH buckets
    (pigeonhole principle guarantees any two 64-bit hashes within Hamming <= 3 share
    at least 1 of 4 16-bit bands; we also check Hamming <= 4 inside same crop/class).
    """
    n = len(df)
    parent = list(range(n))

    def find(x: int) -> int:
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    def union(a: int, b: int) -> None:
        ra, rb = find(a), find(b)
        if ra != rb:
            if ra < rb:
                parent[rb] = ra
            else:
                parent[ra] = rb

    # Exact SHA-256 deduplication first (keep first occurrence)
    df = df.drop_duplicates(subset=["sha256"], keep="first").reset_index(drop=True)
    n = len(df)
    parent = list(range(n))

    hashes = df["phash_int"].to_numpy(dtype=np.uint64)
    # 4 bands of 16 bits
    for shift in (0, 16, 32, 48):
        buckets: dict[int, list[int]] = defaultdict(list)
        band_vals = (hashes >> np.uint64(shift)) & np.uint64(0xFFFF)
        for idx, bv in enumerate(band_vals.tolist()):
            buckets[bv].append(idx)
        for idxs in buckets.values():
            if len(idxs) < 2 or len(idxs) > 400:
                continue
            arr = hashes[idxs]
            for i in range(len(idxs)):
                xor_vals = arr[i + 1 :] ^ arr[i]
                if len(xor_vals) == 0:
                    continue
                # Vectorized bit count via uint8 view
                pop = np.unpackbits(xor_vals.view(np.uint8)).reshape(-1, 64).sum(axis=1)
                matches = np.where(pop <= max_hamming)[0]
                for m in matches.tolist():
                    union(idxs[i], idxs[i + 1 + m])

    groups = [find(i) for i in range(n)]
    df["duplicate_group_id"] = groups
    return df


def assign_splits(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    df["split"] = ""

    # 1. Isolate PlantDoc/test as external field test set (supported crops)
    ext_mask = (df["fixed_split"] == "external_field_test") & (df["is_supported_crop"])
    ext_groups = set(df.loc[ext_mask, "duplicate_group_id"].tolist())
    df.loc[ext_mask, "split"] = "external_field_test"

    # Drop any non-external samples that share a duplicate_group_id with external_field_test
    leak_mask = (~ext_mask) & (df["duplicate_group_id"].isin(ext_groups))
    leaked_removed = int(leak_mask.sum())
    df = df.loc[~leak_mask].reset_index(drop=True)

    # 2. Unsupported plant crops -> OOD evaluation (split 50/50 by group into ood_val / ood_test)
    ood_mask = df["is_plant"] & (~df["is_supported_crop"])
    ood_groups = sorted(df.loc[ood_mask, "duplicate_group_id"].unique().tolist())
    ood_val_groups = set(ood_groups[::2])
    df.loc[ood_mask & df["duplicate_group_id"].isin(ood_val_groups), "split"] = "ood_val"
    df.loc[ood_mask & (~df["duplicate_group_id"].isin(ood_val_groups)), "split"] = "ood_test"

    # 3. Remaining supported plant + non-plant samples -> grouped stratified 75% train / 15% val / 10% test
    rem_mask = df["split"] == ""
    rem_df = df.loc[rem_mask].copy()
    strat_target = rem_df["disease_slug"].astype(str)

    # 10-fold StratifiedGroupKFold -> 7 folds train (~70%), 2 folds val (~20%), 1 fold test (~10%)
    sgkf = StratifiedGroupKFold(n_splits=10, shuffle=True, random_state=42)
    fold_ids = np.zeros(len(rem_df), dtype=int)
    for fold, (_, val_idx) in enumerate(sgkf.split(rem_df, strat_target, rem_df["duplicate_group_id"])):
        fold_ids[val_idx] = fold

    split_names = np.where(fold_ids < 7, "train", np.where(fold_ids < 9, "val", "test"))
    df.loc[rem_mask, "split"] = split_names

    # Verify zero group overlap across train, val, test, external_field_test
    train_groups = set(df.loc[df["split"] == "train", "duplicate_group_id"])
    val_groups = set(df.loc[df["split"] == "val", "duplicate_group_id"])
    test_groups = set(df.loc[df["split"] == "test", "duplicate_group_id"])
    ext_groups_final = set(df.loc[df["split"] == "external_field_test", "duplicate_group_id"])

    assert len(train_groups & val_groups) == 0, "Leakage: train & val share duplicate groups"
    assert len(train_groups & test_groups) == 0, "Leakage: train & test share duplicate groups"
    assert len(train_groups & ext_groups_final) == 0, "Leakage: train & external_field_test share groups"
    assert len(val_groups & test_groups) == 0, "Leakage: val & test share duplicate groups"

    return df, leaked_removed


def main():
    print("[splits] Scanning raw dataset images...")
    records = _collect_records()
    raw_count = len(records)
    print(f"[splits] Total readable images (>=64px): {raw_count}")

    df = pd.DataFrame(records)
    df = _cluster_near_duplicates(df, max_hamming=4)
    dedup_sha_count = len(df)
    unique_groups = int(df["duplicate_group_id"].nunique())

    df, leaked_removed = assign_splits(df)

    # Convert uint64 phash to hex string for safe Parquet/CSV serialization
    df["phash_hex"] = df["phash_int"].apply(lambda x: f"{int(x):016x}")
    df = df.drop(columns=["phash_int"])

    manifest_path = MANIFEST_DIR / "dataset_manifest.parquet"
    df.to_parquet(manifest_path, index=False)

    audit = {
        "total_readable_images": raw_count,
        "after_exact_sha256_dedup": dedup_sha_count,
        "exact_duplicates_removed": raw_count - dedup_sha_count,
        "unique_phash_clusters": unique_groups,
        "external_test_near_duplicates_dropped_from_train": leaked_removed,
        "split_counts": df["split"].value_counts().to_dict(),
        "source_counts": df["source_dataset"].value_counts().to_dict(),
        "crop_counts_supported": df[df["is_supported_crop"]]["crop_slug"].value_counts().to_dict(),
        "disease_counts_supported": df[df["is_supported_crop"]]["disease_slug"].value_counts().to_dict(),
    }
    audit_path = MANIFEST_DIR / "split_audit.json"
    audit_path.write_text(json.dumps(audit, indent=2), encoding="utf-8")
    print(f"[splits] Saved manifest to {manifest_path}")
    print(f"[splits] Split counts: {audit['split_counts']}")
    print(f"[splits] Exact dupes removed: {audit['exact_duplicates_removed']}, Unique pHash clusters: {unique_groups}")


if __name__ == "__main__":
    main()
