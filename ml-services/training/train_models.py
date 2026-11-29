"""
Stage 2-3: Multi-Stage PyTorch Training, Backbone Benchmarking,
Post-Hoc Calibration, OOD Calibration, and External Field Validation.
"""
import argparse
import hashlib
import json
import os
import time
from pathlib import Path

os.environ.setdefault(
    "HF_HOME",
    str(Path(__file__).resolve().parent.parent / ".cache" / "hf"),
)
os.environ.setdefault("HF_HUB_OFFLINE", "1")
from typing import Dict, List, Tuple
import numpy as np
import pandas as pd
from PIL import Image
import timm
import torch
import torch.nn as nn
from torch.utils.data import DataLoader, Dataset, WeightedRandomSampler
from torchvision import transforms

from core.config import ARTIFACTS_DIR, DATA_DIR
from kb.database import SessionLocal
from kb.models import ModelVersion
from kb.seed import init_db
from training.metrics_utils import (
    energy_score,
    evaluate_classification,
    evaluate_ood,
    fit_temperature,
)


MANIFEST_PATH = DATA_DIR / "manifests" / "dataset_manifest.parquet"
IMG_SIZE = 224


class ManifestImageDataset(Dataset):
    def __init__(self, df: pd.DataFrame, label_col: str, class_to_idx: Dict[str, int], transform):
        self.paths = df["image_path"].tolist()
        self.labels = [class_to_idx[v] for v in df[label_col].tolist()] if label_col in df.columns else [0] * len(df)
        self.transform = transform

    def __len__(self) -> int:
        return len(self.paths)

    def __getitem__(self, idx: int):
        path = self.paths[idx]
        with Image.open(path) as im:
            rgb = im.convert("RGB")
        tensor = self.transform(rgb)
        return tensor, self.labels[idx]


def get_transforms(train: bool):
    if train:
        return transforms.Compose([
            transforms.RandomResizedCrop(IMG_SIZE, scale=(0.68, 1.0)),
            transforms.RandomHorizontalFlip(p=0.5),
            transforms.RandomVerticalFlip(p=0.2),
            transforms.RandomRotation(degrees=20),
            transforms.ColorJitter(brightness=0.25, contrast=0.25, saturation=0.2, hue=0.04),
            transforms.RandomApply([transforms.GaussianBlur(kernel_size=3, sigma=(0.1, 1.2))], p=0.15),
            transforms.ToTensor(),
            transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
        ])
    return transforms.Compose([
        transforms.Resize(int(IMG_SIZE * 1.14)),
        transforms.CenterCrop(IMG_SIZE),
        transforms.ToTensor(),
        transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
    ])


def _build_balanced_sampler(df: pd.DataFrame, label_col: str, field_boost: float = 2.5) -> WeightedRandomSampler:
    counts = df[label_col].value_counts().to_dict()
    weights = []
    for _, row in df.iterrows():
        c_weight = 1.0 / np.sqrt(max(counts[row[label_col]], 1))
        d_boost = field_boost if row.get("domain") == "field" else 1.0
        weights.append(c_weight * d_boost)
    return WeightedRandomSampler(weights=torch.DoubleTensor(weights), num_samples=len(df), replacement=True)


@torch.no_grad()
def extract_logits(model: nn.Module, loader: DataLoader, device: torch.device) -> Tuple[np.ndarray, np.ndarray, float]:
    model.eval()
    all_logits = []
    all_labels = []
    t0 = time.perf_counter()
    for x, y in loader:
        x = x.to(device, non_blocking=True)
        with torch.amp.autocast(device_type=device.type, enabled=(device.type == "cuda")):
            out = model(x)
        all_logits.append(out.float().cpu().numpy())
        all_labels.append(y.numpy())
    elapsed_ms = ((time.perf_counter() - t0) * 1000.0) / max(len(loader.dataset), 1)
    return np.concatenate(all_logits, axis=0), np.concatenate(all_labels, axis=0), round(elapsed_ms, 3)


def train_one_stage(
    stage_name: str,
    arch: str,
    train_df: pd.DataFrame,
    val_df: pd.DataFrame,
    test_df: pd.DataFrame,
    label_col: str,
    class_names: List[str],
    epochs: int = 8,
    batch_size: int = 48,
    lr: float = 3e-4,
    max_steps_per_epoch: int | None = None,
    external_test_df: pd.DataFrame | None = None,
    ood_val_df: pd.DataFrame | None = None,
    ood_test_df: pd.DataFrame | None = None,
) -> Dict:
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    class_to_idx = {c: i for i, c in enumerate(class_names)}
    num_classes = len(class_names)

    train_ds = ManifestImageDataset(train_df, label_col, class_to_idx, get_transforms(train=True))
    val_ds = ManifestImageDataset(val_df, label_col, class_to_idx, get_transforms(train=False))
    test_ds = ManifestImageDataset(test_df, label_col, class_to_idx, get_transforms(train=False))

    sampler = _build_balanced_sampler(train_df, label_col)
    num_workers = 2 if len(train_df) > 500 else 0
    pw = num_workers > 0
    train_loader = DataLoader(train_ds, batch_size=batch_size, sampler=sampler, num_workers=num_workers, persistent_workers=pw, pin_memory=(device.type == "cuda"))
    val_loader = DataLoader(val_ds, batch_size=batch_size, shuffle=False, num_workers=num_workers, persistent_workers=pw, pin_memory=(device.type == "cuda"))
    test_loader = DataLoader(test_ds, batch_size=batch_size, shuffle=False, num_workers=num_workers, persistent_workers=pw, pin_memory=(device.type == "cuda"))

    model = timm.create_model(arch, pretrained=True, num_classes=num_classes, drop_rate=0.25).to(device)
    criterion = nn.CrossEntropyLoss(label_smoothing=0.05)
    optimizer = torch.optim.AdamW(model.parameters(), lr=lr, weight_decay=1e-4)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=max(epochs, 1))
    scaler = torch.amp.GradScaler(device.type, enabled=(device.type == "cuda"))

    best_val_f1 = -1.0
    best_state = None
    history = []

    print(f"\n[train] Stage={stage_name} | Arch={arch} | Classes={num_classes} | Train={len(train_df)} | Val={len(val_df)} | Device={device}")
    for epoch in range(1, epochs + 1):
        model.train()
        running_loss = 0.0
        steps = 0
        for x, y in train_loader:
            x = x.to(device, non_blocking=True)
            y = y.to(device, non_blocking=True)
            optimizer.zero_grad(set_to_none=True)
            with torch.amp.autocast(device_type=device.type, enabled=(device.type == "cuda")):
                logits = model(x)
                loss = criterion(logits, y)
            scaler.scale(loss).backward()
            scaler.step(optimizer)
            scaler.update()
            running_loss += float(loss.item())
            steps += 1
            if max_steps_per_epoch and steps >= max_steps_per_epoch:
                break
        scheduler.step()

        val_logits, val_labels, _ = extract_logits(model, val_loader, device)
        val_metrics = evaluate_classification(val_logits, val_labels, class_names, temperature=1.0)
        avg_loss = running_loss / max(steps, 1)
        history.append({
            "epoch": epoch,
            "train_loss": round(avg_loss, 4),
            "val_top1": val_metrics["top1_accuracy"],
            "val_macro_f1": val_metrics["macro_f1"],
        })
        print(f"  Epoch {epoch}/{epochs} | loss={avg_loss:.4f} | val_top1={val_metrics['top1_accuracy']:.4f} | val_macro_f1={val_metrics['macro_f1']:.4f}")
        if val_metrics["macro_f1"] > best_val_f1:
            best_val_f1 = val_metrics["macro_f1"]
            best_state = {k: v.cpu().clone() for k, v in model.state_dict().items()}

    if best_state is not None:
        model.load_state_dict({k: v.to(device) for k, v in best_state.items()})

    # Post-hoc temperature scaling on validation set
    val_logits, val_labels, val_latency_ms = extract_logits(model, val_loader, device)
    temperature = fit_temperature(val_logits, val_labels)
    val_metrics_cal = evaluate_classification(val_logits, val_labels, class_names, temperature=temperature)
    test_logits, test_labels, test_latency_ms = extract_logits(model, test_loader, device)
    test_metrics_cal = evaluate_classification(test_logits, test_labels, class_names, temperature=temperature)

    ext_metrics = None
    if external_test_df is not None and len(external_test_df) > 0:
        ext_filtered = external_test_df[external_test_df[label_col].isin(class_to_idx)].copy()
        if len(ext_filtered) > 0:
            ext_ds = ManifestImageDataset(ext_filtered, label_col, class_to_idx, get_transforms(train=False))
            ext_loader = DataLoader(ext_ds, batch_size=batch_size, shuffle=False, num_workers=0)
            ext_logits, ext_labels, _ = extract_logits(model, ext_loader, device)
            ext_metrics = evaluate_classification(ext_logits, ext_labels, class_names, temperature=temperature)

    ood_metrics = None
    msp_thresh = 0.45
    energy_thresh = 0.0
    if ood_val_df is not None and len(ood_val_df) > 0:
        dummy_col = "_dummy"
        ood_v = ood_val_df.copy()
        ood_v[dummy_col] = class_names[0]
        ood_ds = ManifestImageDataset(ood_v, dummy_col, class_to_idx, get_transforms(train=False))
        ood_loader = DataLoader(ood_ds, batch_size=batch_size, shuffle=False, num_workers=0)
        ood_val_logits, _, _ = extract_logits(model, ood_loader, device)
        ood_metrics, msp_thresh, energy_thresh = evaluate_ood(val_logits, ood_val_logits, temperature)
        if ood_test_df is not None and len(ood_test_df) > 0:
            ood_t = ood_test_df.copy()
            ood_t[dummy_col] = class_names[0]
            ood_t_ds = ManifestImageDataset(ood_t, dummy_col, class_to_idx, get_transforms(train=False))
            ood_t_loader = DataLoader(ood_t_ds, batch_size=batch_size, shuffle=False, num_workers=0)
            ood_test_logits, _, _ = extract_logits(model, ood_t_loader, device)
            ood_test_m, _, _ = evaluate_ood(test_logits, ood_test_logits, temperature)
            ood_metrics["test_ood_auroc_energy"] = ood_test_m["ood_auroc_energy"]
            ood_metrics["test_ood_auroc_msp"] = ood_test_m["ood_auroc_msp"]
    else:
        id_energy = energy_score(val_logits, temperature)
        energy_thresh = float(np.quantile(id_energy, 0.95))

    ckpt_dir = ARTIFACTS_DIR / stage_name
    ckpt_dir.mkdir(parents=True, exist_ok=True)
    ckpt_path = ckpt_dir / f"{arch}.pt"
    payload = {
        "stage": stage_name,
        "architecture": arch,
        "class_names": class_names,
        "img_size": IMG_SIZE,
        "temperature": temperature,
        "msp_threshold": round(msp_thresh, 4),
        "energy_threshold": round(energy_thresh, 4),
        "state_dict": best_state or {k: v.cpu() for k, v in model.state_dict().items()},
    }
    torch.save(payload, ckpt_path)
    weights_sha256 = hashlib.sha256(ckpt_path.read_bytes()).hexdigest()

    result = {
        "stage": stage_name,
        "architecture": arch,
        "checkpoint_path": str(ckpt_path),
        "weights_sha256": weights_sha256,
        "class_names": class_names,
        "temperature": temperature,
        "msp_threshold": round(msp_thresh, 4),
        "energy_threshold": round(energy_thresh, 4),
        "latency_ms_per_image": test_latency_ms,
        "history": history,
        "val_metrics": val_metrics_cal,
        "test_metrics": test_metrics_cal,
        "external_field_test_metrics": ext_metrics,
        "ood_metrics": ood_metrics,
    }
    return result


def register_model_version(res: Dict, is_active: bool) -> None:
    init_db()
    db = SessionLocal()
    try:
        if is_active:
            db.query(ModelVersion).filter_by(stage=res["stage"]).update({"is_active": False})
        mv = ModelVersion(
            stage=res["stage"],
            architecture=res["architecture"],
            version_tag=f"{res['stage']}-{res['architecture']}-v1",
            weights_path=res["checkpoint_path"],
            weights_sha256=res["weights_sha256"],
            training_dataset_manifest=str(MANIFEST_PATH),
            metrics_json={
                "val": {k: v for k, v in res["val_metrics"].items() if k != "confusion_matrix"},
                "test": {k: v for k, v in res["test_metrics"].items() if k != "confusion_matrix"},
                "external_field_test": (
                    {k: v for k, v in res["external_field_test_metrics"].items() if k != "confusion_matrix"}
                    if res["external_field_test_metrics"]
                    else None
                ),
                "ood": res["ood_metrics"],
                "latency_ms_per_image": res["latency_ms_per_image"],
            },
            calibration_json={
                "temperature": res["temperature"],
                "msp_threshold": res["msp_threshold"],
                "energy_threshold": res["energy_threshold"],
            },
            is_active=is_active,
        )
        db.add(mv)
        db.commit()
    finally:
        db.close()


def run_training(stage_e_epochs: int = 8, aux_epochs: int = 5, batch_size: int = 48):
    df = pd.read_parquet(MANIFEST_PATH)
    df["plant_label"] = np.where(df["is_plant"], "PLANT", "NON_PLANT")

    supported_df = df[df["is_supported_crop"]].copy()
    train_sup = supported_df[supported_df["split"] == "train"]
    val_sup = supported_df[supported_df["split"] == "val"]
    test_sup = supported_df[supported_df["split"] == "test"]
    ext_sup = supported_df[supported_df["split"] == "external_field_test"]
    ood_val = df[df["split"] == "ood_val"]
    ood_test = df[df["split"] == "ood_test"]

    all_reports: Dict[str, dict] = {}

    # 1. Stage B: Plant vs Non-Plant
    train_b = df[df["split"] == "train"].copy()
    val_b = df[df["split"] == "val"].copy()
    test_b = df[df["split"] == "test"].copy()
    res_b = train_one_stage(
        "plant_nonplant", "mobilenetv3_large_100",
        train_b, val_b, test_b, "plant_label", ["NON_PLANT", "PLANT"],
        epochs=aux_epochs, batch_size=batch_size, max_steps_per_epoch=280,
        external_test_df=ext_sup,
    )
    register_model_version(res_b, is_active=True)
    all_reports["plant_nonplant"] = res_b

    # 2. Stage C: Crop Identification (+ OOD calibration against real unsupported crops)
    crop_classes = sorted(train_sup["crop_slug"].unique().tolist())
    res_c = train_one_stage(
        "crop_id", "efficientnet_b0",
        train_sup, val_sup, test_sup, "crop_slug", crop_classes,
        epochs=aux_epochs, batch_size=batch_size, max_steps_per_epoch=320,
        external_test_df=ext_sup, ood_val_df=ood_val, ood_test_df=ood_test,
    )
    register_model_version(res_c, is_active=True)
    all_reports["crop_id"] = res_c

    # 3. Stage D: Health Classification
    health_classes = ["DISEASED", "HEALTHY"]
    res_d = train_one_stage(
        "health", "mobilenetv3_large_100",
        train_sup, val_sup, test_sup, "health_status", health_classes,
        epochs=aux_epochs, batch_size=batch_size, max_steps_per_epoch=320,
        external_test_df=ext_sup,
    )
    register_model_version(res_d, is_active=True)
    all_reports["health"] = res_d

    # 4. Stage E: Crop-Conditioned Disease Identification — Benchmark 4 Backbones!
    disease_classes = sorted(train_sup["disease_slug"].unique().tolist())
    candidates = ["mobilenetv3_large_100", "efficientnet_b0", "resnet34", "convnext_tiny"]
    stage_e_benchmarks = []
    best_res = None
    best_score = -1.0

    for arch in candidates:
        bs = 32 if arch == "convnext_tiny" else batch_size
        res_e = train_one_stage(
            "disease_id", arch,
            train_sup, val_sup, test_sup, "disease_slug", disease_classes,
            epochs=stage_e_epochs, batch_size=bs, max_steps_per_epoch=380,
            external_test_df=ext_sup, ood_val_df=ood_val, ood_test_df=ood_test,
        )
        stage_e_benchmarks.append(res_e)
        ext_f1 = (res_e["external_field_test_metrics"] or {}).get("macro_f1", 0.0)
        val_f1 = res_e["val_metrics"]["macro_f1"]
        # Prioritize real-world external field test generalization + validation F1
        composite = 0.6 * ext_f1 + 0.4 * val_f1
        if composite > best_score:
            best_score = composite
            best_res = res_e

    for res_e in stage_e_benchmarks:
        is_best = res_e["architecture"] == best_res["architecture"]
        register_model_version(res_e, is_active=is_best)

    all_reports["disease_id_benchmarks"] = stage_e_benchmarks
    all_reports["disease_id_selected"] = best_res["architecture"]

    # Save active stage mapping & full benchmark report
    active_map = {
        "plant_nonplant": res_b["checkpoint_path"],
        "crop_id": res_c["checkpoint_path"],
        "health": res_d["checkpoint_path"],
        "disease_id": best_res["checkpoint_path"],
        "selected_disease_arch": best_res["architecture"],
    }
    (ARTIFACTS_DIR / "active_models.json").write_text(json.dumps(active_map, indent=2), encoding="utf-8")
    (ARTIFACTS_DIR / "training_evaluation_report.json").write_text(json.dumps(all_reports, indent=2), encoding="utf-8")
    print("\n[train] Completed all stages! Selected Stage E backbone:", best_res["architecture"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--stage-e-epochs", type=int, default=8)
    parser.add_argument("--aux-epochs", type=int, default=5)
    parser.add_argument("--batch-size", type=int, default=48)
    args = parser.parse_args()
    run_training(stage_e_epochs=args.stage_e_epochs, aux_epochs=args.aux_epochs, batch_size=args.batch_size)
