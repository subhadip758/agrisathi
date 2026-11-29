"""
Targeted Stage C (crop_id) and Stage D (health) retraining script to eliminate:
1. Natural-background / field DISEASED bias (balancing 50/50 HEALTHY vs DISEASED + field/crop balancing)
2. Whole-plant vs close-up leaf mismatch (multi-scale RandomResizedCrop scale=(0.22, 1.0))

Strictly respects train / val / test / external_field_test hygiene:
- Only split == 'train' enters weight optimization.
- Only split == 'val' (including val[domain=='field']) enters checkpoint selection, temperature scaling,
  and threshold calibration.
- split == 'test', 'external_field_test', 'ood_val', 'ood_test' are strictly held-out evaluation.
"""
import hashlib
import json
import os
import sys
import time
from pathlib import Path
from typing import Dict, List

os.environ.setdefault(
    "HF_HOME",
    str(Path(__file__).resolve().parent.parent / ".cache" / "hf"),
)
os.environ.setdefault("HF_HUB_OFFLINE", "1")

import numpy as np
import pandas as pd
import timm
import torch
import torch.nn as nn
from PIL import Image
from sklearn.metrics import balanced_accuracy_score
from torch.utils.data import DataLoader, Dataset, WeightedRandomSampler
from torchvision import transforms

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from core.config import ARTIFACTS_DIR, DATA_DIR
from training.metrics_utils import (
    apply_temperature,
    energy_score,
    evaluate_classification,
    evaluate_ood,
    fit_temperature,
)
from training.train_models import IMG_SIZE, extract_logits, get_transforms, register_model_version

MANIFEST_PATH = DATA_DIR / "manifests" / "dataset_manifest.parquet"


class FastDraftDataset(Dataset):
    """Uses libjpeg DCT draft scaling for multi-megapixel field photos (10x faster CPU decode)."""

    def __init__(self, df: pd.DataFrame, label_col: str, class_to_idx: Dict[str, int], transform):
        self.paths = df["image_path"].tolist()
        self.labels = [class_to_idx[v] for v in df[label_col].tolist()] if label_col in df.columns else [0] * len(df)
        self.transform = transform

    def __len__(self) -> int:
        return len(self.paths)

    def __getitem__(self, idx: int):
        with Image.open(self.paths[idx]) as im:
            im.draft("RGB", (384, 384))
            rgb = im.convert("RGB")
        return self.transform(rgb), self.labels[idx]


def get_multiscale_transforms(min_scale: float = 0.25) -> transforms.Compose:
    return transforms.Compose([
        transforms.RandomResizedCrop(IMG_SIZE, scale=(min_scale, 1.0), ratio=(0.75, 1.33)),
        transforms.RandomHorizontalFlip(p=0.5),
        transforms.RandomVerticalFlip(p=0.2),
        transforms.RandomRotation(degrees=25),
        transforms.ColorJitter(brightness=0.25, contrast=0.25, saturation=0.2, hue=0.04),
        transforms.RandomApply([transforms.GaussianBlur(kernel_size=3, sigma=(0.1, 1.0))], p=0.12),
        transforms.ToTensor(),
        transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
    ])


def build_crop_domain_sampler(df: pd.DataFrame) -> WeightedRandomSampler:
    """Balance both crop_slug and (crop_slug, domain) so studio leaves don't overwhelm field canopy."""
    df_local = df.reset_index(drop=True)
    pair_counts = df_local.groupby(["crop_slug", "domain"]).size().to_dict()
    crop_counts = df_local["crop_slug"].value_counts().to_dict()
    weights = []
    for _, row in df_local.iterrows():
        pair_w = 1.0 / (max(pair_counts[(row["crop_slug"], row["domain"])], 1) ** 0.75)
        crop_w = 1.0 / (max(crop_counts[row["crop_slug"]], 1) ** 0.35)
        field_boost = 3.0 if row["domain"] == "field" else 1.0
        weights.append(pair_w * crop_w * field_boost)
    return WeightedRandomSampler(weights=torch.DoubleTensor(weights), num_samples=len(df_local), replacement=True)


def build_health_balanced_sampler(df: pd.DataFrame) -> WeightedRandomSampler:
    """
    Force exact 50/50 HEALTHY vs DISEASED expectation, and inside each health class
    balance across (crop_slug, domain) with strong field weighting so background is de-correlated.
    """
    df_local = df.reset_index(drop=True)
    trio_counts = df_local.groupby(["health_status", "crop_slug", "domain"]).size().to_dict()

    raw_weights = []
    for _, row in df_local.iterrows():
        h = row["health_status"]
        c = row["crop_slug"]
        d = row["domain"]
        trio_w = 1.0 / (max(trio_counts[(h, c, d)], 1) ** 0.75)
        domain_boost = 4.0 if d == "field" else 1.0
        raw_weights.append(trio_w * domain_boost)

    raw_arr = np.array(raw_weights, dtype=np.float64)
    for cls in ("HEALTHY", "DISEASED"):
        mask = (df_local["health_status"] == cls).to_numpy()
        s = raw_arr[mask].sum()
        if s > 0:
            raw_arr[mask] = raw_arr[mask] * (0.5 / s)
    return WeightedRandomSampler(weights=torch.DoubleTensor(raw_arr), num_samples=len(df_local), replacement=True)


def retrain_stage(
    stage_name: str,
    arch: str,
    train_df: pd.DataFrame,
    val_df: pd.DataFrame,
    test_df: pd.DataFrame,
    label_col: str,
    class_names: List[str],
    sampler: WeightedRandomSampler,
    min_scale: float,
    epochs: int,
    batch_size: int,
    lr: float,
    max_steps_per_epoch: int = 240,
    init_ckpt_path: Path | None = None,
    external_test_df: pd.DataFrame | None = None,
    ood_val_df: pd.DataFrame | None = None,
    ood_test_df: pd.DataFrame | None = None,
) -> Dict:
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    class_to_idx = {c: i for i, c in enumerate(class_names)}
    num_classes = len(class_names)

    val_field_sub = val_df[val_df["domain"] == "field"].sample(
        n=min(1200, int((val_df["domain"] == "field").sum())), random_state=42
    )
    val_lab_sub = val_df[val_df["domain"] != "field"].sample(
        n=min(1000, int((val_df["domain"] != "field").sum())), random_state=42
    )
    val_eval_df = pd.concat([val_field_sub, val_lab_sub], ignore_index=True)
    val_field_mask = (val_eval_df["domain"] == "field").to_numpy()

    train_ds = FastDraftDataset(train_df, label_col, class_to_idx, get_multiscale_transforms(min_scale))
    val_ds = FastDraftDataset(val_eval_df, label_col, class_to_idx, get_transforms(train=False))
    test_sub = test_df.sample(n=min(2000, len(test_df)), random_state=42)
    test_ds = FastDraftDataset(test_sub, label_col, class_to_idx, get_transforms(train=False))

    # num_workers=0 prevents Windows DataLoader spawn/persistent_worker stalls
    train_loader = DataLoader(train_ds, batch_size=batch_size, sampler=sampler, num_workers=0, pin_memory=(device.type == "cuda"))
    val_loader = DataLoader(val_ds, batch_size=batch_size, shuffle=False, num_workers=0, pin_memory=(device.type == "cuda"))
    test_loader = DataLoader(test_ds, batch_size=batch_size, shuffle=False, num_workers=0, pin_memory=(device.type == "cuda"))

    if init_ckpt_path and init_ckpt_path.exists():
        print(f"[retrain] Initializing {stage_name} ({arch}) weights from {init_ckpt_path.name}", flush=True)
        model = timm.create_model(arch, pretrained=False, num_classes=num_classes, drop_rate=0.25).to(device)
        old_ckpt = torch.load(init_ckpt_path, map_location=device, weights_only=False)
        model.load_state_dict(old_ckpt["state_dict"])
    else:
        model = timm.create_model(arch, pretrained=True, num_classes=num_classes, drop_rate=0.25).to(device)

    criterion = nn.CrossEntropyLoss(label_smoothing=0.05)
    optimizer = torch.optim.AdamW(model.parameters(), lr=lr, weight_decay=1e-4)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=max(epochs, 1))
    scaler = torch.amp.GradScaler(device.type, enabled=(device.type == "cuda"))

    best_score = -1.0
    best_state = None
    history = []

    print(f"\n[retrain] Stage={stage_name} | Arch={arch} | Epochs={epochs} | MinScale={min_scale} | Device={device}", flush=True)
    for epoch in range(1, epochs + 1):
        t0 = time.perf_counter()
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
            if steps % 80 == 0:
                print(f"    epoch {epoch} step {steps}/{max_steps_per_epoch} loss={running_loss/steps:.4f} ({time.perf_counter()-t0:.1f}s)", flush=True)
            if steps >= max_steps_per_epoch:
                break
        scheduler.step()

        val_logits, val_labels, _ = extract_logits(model, val_loader, device)
        val_m = evaluate_classification(val_logits, val_labels, class_names, temperature=1.0)
        vf_logits = val_logits[val_field_mask]
        vf_labels = val_labels[val_field_mask]
        vf_m = evaluate_classification(vf_logits, vf_labels, class_names, temperature=1.0)

        if stage_name == "health":
            preds_vf = np.argmax(vf_logits, axis=1)
            idx_h = class_to_idx["HEALTHY"]
            idx_d = class_to_idx["DISEASED"]
            h_rec = float(np.mean(preds_vf[vf_labels == idx_h] == idx_h))
            d_rec = float(np.mean(preds_vf[vf_labels == idx_d] == idx_d))
            sel_score = 0.65 * min(h_rec, d_rec) + 0.35 * val_m["macro_f1"]
            extra = f" | val_field_H_rec={h_rec:.4f} val_field_D_rec={d_rec:.4f}"
        else:
            sel_score = 0.65 * vf_m["macro_f1"] + 0.35 * val_m["macro_f1"]
            extra = f" | val_field_f1={vf_m['macro_f1']:.4f} val_field_acc={vf_m['top1_accuracy']:.4f}"

        avg_loss = running_loss / max(steps, 1)
        history.append({"epoch": epoch, "loss": round(avg_loss, 4), "val_macro_f1": val_m["macro_f1"], "val_field_macro_f1": vf_m["macro_f1"], "sel_score": round(sel_score, 4)})
        print(f"  Epoch {epoch}/{epochs} | {time.perf_counter()-t0:.1f}s | loss={avg_loss:.4f} | val_f1={val_m['macro_f1']:.4f}{extra}", flush=True)

        if sel_score > best_score:
            best_score = sel_score
            best_state = {k: v.cpu().clone() for k, v in model.state_dict().items()}

    if best_state is not None:
        model.load_state_dict({k: v.to(device) for k, v in best_state.items()})

    val_logits, val_labels, _ = extract_logits(model, val_loader, device)
    temperature = fit_temperature(val_logits, val_labels)
    val_metrics_cal = evaluate_classification(val_logits, val_labels, class_names, temperature=temperature)
    test_logits, test_labels, test_latency_ms = extract_logits(model, test_loader, device)
    test_metrics_cal = evaluate_classification(test_logits, test_labels, class_names, temperature=temperature)
    print(f"  Held-out Internal Test -> acc={test_metrics_cal['top1_accuracy']:.4f} | macro_f1={test_metrics_cal['macro_f1']:.4f}", flush=True)

    healthy_threshold = 0.50
    if stage_name == "health":
        probs_vf = apply_temperature(val_logits[val_field_mask], temperature)
        idx_h = class_to_idx["HEALTHY"]
        vf_labels = val_labels[val_field_mask]
        best_th = 0.50
        best_bal = -1.0
        for th in np.linspace(0.25, 0.70, 19):
            pred = np.where(probs_vf[:, idx_h] >= th, idx_h, class_to_idx["DISEASED"])
            bal = balanced_accuracy_score(vf_labels, pred)
            if bal > best_bal:
                best_bal = bal
                best_th = float(th)
        healthy_threshold = round(best_th, 4)
        print(f"  Calibrated field balanced-acc health threshold: {healthy_threshold:.4f} (val_field bal_acc={best_bal:.4f})", flush=True)

    ext_metrics = None
    if external_test_df is not None and len(external_test_df) > 0:
        ext_filtered = external_test_df[external_test_df[label_col].isin(class_to_idx)].copy()
        ext_ds = FastDraftDataset(ext_filtered, label_col, class_to_idx, get_transforms(train=False))
        ext_loader = DataLoader(ext_ds, batch_size=batch_size, shuffle=False, num_workers=0)
        ext_logits, ext_labels, _ = extract_logits(model, ext_loader, device)
        ext_metrics = evaluate_classification(ext_logits, ext_labels, class_names, temperature=temperature)
        print(f"  Held-out External Field Test (PlantDoc/test) -> acc={ext_metrics['top1_accuracy']:.4f} | macro_f1={ext_metrics['macro_f1']:.4f}", flush=True)
        if stage_name == "health":
            probs_ext = apply_temperature(ext_logits, temperature)
            idx_h = class_to_idx["HEALTHY"]
            idx_d = class_to_idx["DISEASED"]
            preds_ext = np.where(probs_ext[:, idx_h] >= healthy_threshold, idx_h, idx_d)
            h_ext = float(np.mean(preds_ext[ext_labels == idx_h] == idx_h))
            d_ext = float(np.mean(preds_ext[ext_labels == idx_d] == idx_d))
            print(f"  External Field Health Recalls @ th={healthy_threshold}: HEALTHY={h_ext:.4f} | DISEASED={d_ext:.4f}", flush=True)

    ood_metrics = None
    msp_thresh = 0.45
    energy_thresh = 0.0
    if ood_val_df is not None and len(ood_val_df) > 0:
        dummy_col = "_dummy"
        ood_v = ood_val_df.sample(n=min(1200, len(ood_val_df)), random_state=42).copy()
        ood_v[dummy_col] = class_names[0]
        ood_ds = FastDraftDataset(ood_v, dummy_col, class_to_idx, get_transforms(train=False))
        ood_loader = DataLoader(ood_ds, batch_size=batch_size, shuffle=False, num_workers=0)
        ood_val_logits, _, _ = extract_logits(model, ood_loader, device)
        ood_metrics, msp_thresh, energy_thresh = evaluate_ood(val_logits, ood_val_logits, temperature)
        if ood_test_df is not None and len(ood_test_df) > 0:
            ood_t = ood_test_df.sample(n=min(1200, len(ood_test_df)), random_state=42).copy()
            ood_t[dummy_col] = class_names[0]
            ood_t_ds = FastDraftDataset(ood_t, dummy_col, class_to_idx, get_transforms(train=False))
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
        "healthy_threshold": healthy_threshold if stage_name == "health" else None,
        "state_dict": best_state,
    }
    torch.save(payload, ckpt_path)
    weights_sha256 = hashlib.sha256(ckpt_path.read_bytes()).hexdigest()

    return {
        "stage": stage_name,
        "architecture": arch,
        "checkpoint_path": str(ckpt_path),
        "weights_sha256": weights_sha256,
        "class_names": class_names,
        "temperature": temperature,
        "msp_threshold": round(msp_thresh, 4),
        "energy_threshold": round(energy_thresh, 4),
        "healthy_threshold": healthy_threshold if stage_name == "health" else None,
        "latency_ms_per_image": test_latency_ms,
        "history": history,
        "val_metrics": val_metrics_cal,
        "test_metrics": test_metrics_cal,
        "external_field_test_metrics": ext_metrics,
        "ood_metrics": ood_metrics,
    }


def main():
    df = pd.read_parquet(MANIFEST_PATH)
    sup = df[df["is_supported_crop"]].copy()
    train_sup = sup[sup["split"] == "train"].copy()
    val_sup = sup[sup["split"] == "val"].copy()
    test_sup = sup[sup["split"] == "test"].copy()
    ext_sup = sup[sup["split"] == "external_field_test"].copy()
    ood_val = df[df["split"] == "ood_val"].copy()
    ood_test = df[df["split"] == "ood_test"].copy()

    # 1. Stage C: Multi-scale EfficientNet-B0 Crop Classifier (fine-tuned from baseline ckpt)
    crop_classes = sorted(train_sup["crop_slug"].unique().tolist())
    crop_sampler = build_crop_domain_sampler(train_sup)
    res_c = retrain_stage(
        "crop_id", "efficientnet_b0",
        train_sup, val_sup, test_sup, "crop_slug", crop_classes,
        sampler=crop_sampler, min_scale=0.22, epochs=3, batch_size=48, lr=1.5e-4,
        max_steps_per_epoch=140,
        init_ckpt_path=ARTIFACTS_DIR / "crop_id" / "efficientnet_b0.pt",
        external_test_df=ext_sup, ood_val_df=ood_val, ood_test_df=ood_test,
    )
    register_model_version(res_c, is_active=True)

    # 2. Stage D: Debiased Multi-scale EfficientNet-B0 Health Classifier
    health_classes = ["DISEASED", "HEALTHY"]
    health_sampler = build_health_balanced_sampler(train_sup)
    res_d = retrain_stage(
        "health", "efficientnet_b0",
        train_sup, val_sup, test_sup, "health_status", health_classes,
        sampler=health_sampler, min_scale=0.28, epochs=4, batch_size=48, lr=3e-4,
        max_steps_per_epoch=140,
        external_test_df=ext_sup,
    )
    register_model_version(res_d, is_active=True)

    # Update active_models.json & training_evaluation_report.json
    active_file = ARTIFACTS_DIR / "active_models.json"
    active_map = json.loads(active_file.read_text(encoding="utf-8"))
    active_map["crop_id"] = res_c["checkpoint_path"]
    active_map["health"] = res_d["checkpoint_path"]
    active_file.write_text(json.dumps(active_map, indent=2), encoding="utf-8")

    report_file = ARTIFACTS_DIR / "training_evaluation_report.json"
    if report_file.exists():
        rep = json.loads(report_file.read_text(encoding="utf-8"))
        rep["crop_id"] = res_c
        rep["health"] = res_d
        report_file.write_text(json.dumps(rep, indent=2), encoding="utf-8")

    print("\n[retrain] Updated active_models.json:", json.dumps(active_map, indent=2), flush=True)


if __name__ == "__main__":
    main()
