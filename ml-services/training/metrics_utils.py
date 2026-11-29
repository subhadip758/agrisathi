"""
Calibration (Temperature Scaling, ECE), OOD Detection (MSP & Energy AUROC),
and Classification Metrics utilities.
"""
from typing import Dict, List, Tuple
import numpy as np
import torch
import torch.nn.functional as F
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    precision_recall_fscore_support,
    roc_auc_score,
)


def compute_ece(probs: np.ndarray, labels: np.ndarray, n_bins: int = 15) -> float:
    confidences = np.max(probs, axis=1)
    predictions = np.argmax(probs, axis=1)
    accuracies = (predictions == labels).astype(np.float64)

    bin_boundaries = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    n = len(labels)
    for i in range(n_bins):
        low, high = bin_boundaries[i], bin_boundaries[i + 1]
        in_bin = (confidences > low) & (confidences <= high) if i > 0 else (confidences >= low) & (confidences <= high)
        prop = np.mean(in_bin)
        if prop > 0:
            acc_bin = np.mean(accuracies[in_bin])
            conf_bin = np.mean(confidences[in_bin])
            ece += abs(acc_bin - conf_bin) * prop
    return float(ece)


def fit_temperature(val_logits: np.ndarray, val_labels: np.ndarray) -> float:
    logits_t = torch.tensor(val_logits, dtype=torch.float32)
    labels_t = torch.tensor(val_labels, dtype=torch.long)

    log_temp = torch.nn.Parameter(torch.zeros(1, dtype=torch.float32))
    optimizer = torch.optim.LBFGS([log_temp], lr=0.05, max_iter=60)

    def closure():
        optimizer.zero_grad()
        temp = torch.exp(log_temp).clamp(min=0.2, max=10.0)
        loss = F.cross_entropy(logits_t / temp, labels_t)
        loss.backward()
        return loss

    optimizer.step(closure)
    fitted_t = float(torch.exp(log_temp).clamp(min=0.2, max=10.0).item())
    return round(fitted_t, 4)


def apply_temperature(logits: np.ndarray, temperature: float) -> np.ndarray:
    scaled = logits / max(temperature, 1e-4)
    scaled -= np.max(scaled, axis=1, keepdims=True)
    exp_vals = np.exp(scaled)
    return exp_vals / np.sum(exp_vals, axis=1, keepdims=True)


def energy_score(logits: np.ndarray, temperature: float = 1.0) -> np.ndarray:
    """Higher energy => more likely OOD."""
    scaled = logits / max(temperature, 1e-4)
    m = np.max(scaled, axis=1, keepdims=True)
    lse = m.squeeze(1) + np.log(np.sum(np.exp(scaled - m), axis=1))
    return -(temperature * lse)


def evaluate_classification(
    logits: np.ndarray,
    labels: np.ndarray,
    class_names: List[str],
    temperature: float = 1.0,
) -> Dict:
    probs = apply_temperature(logits, temperature)
    preds = np.argmax(probs, axis=1)
    top1 = float(accuracy_score(labels, preds))

    # Top-3 accuracy
    k = min(3, probs.shape[1])
    top3_idx = np.argsort(-probs, axis=1)[:, :k]
    top3 = float(np.mean([labels[i] in top3_idx[i] for i in range(len(labels))]))

    macro_f1 = float(f1_score(labels, preds, average="macro", zero_division=0))
    weighted_f1 = float(f1_score(labels, preds, average="weighted", zero_division=0))
    ece = compute_ece(probs, labels)

    prec, rec, f1_arr, sup = precision_recall_fscore_support(
        labels, preds, labels=list(range(len(class_names))), zero_division=0
    )
    per_class = {}
    for idx, cname in enumerate(class_names):
        if int(sup[idx]) > 0:
            per_class[cname] = {
                "precision": round(float(prec[idx]), 4),
                "recall": round(float(rec[idx]), 4),
                "f1": round(float(f1_arr[idx]), 4),
                "support": int(sup[idx]),
            }

    roc_auc = None
    if len(class_names) == 2 and len(np.unique(labels)) == 2:
        roc_auc = round(float(roc_auc_score(labels, probs[:, 1])), 4)

    cm = confusion_matrix(labels, preds, labels=list(range(len(class_names)))).tolist()
    return {
        "n_samples": int(len(labels)),
        "top1_accuracy": round(top1, 4),
        "top3_accuracy": round(top3, 4),
        "macro_f1": round(macro_f1, 4),
        "weighted_f1": round(weighted_f1, 4),
        "ece": round(ece, 4),
        "roc_auc": roc_auc,
        "per_class": per_class,
        "confusion_matrix": cm,
    }


def evaluate_ood(
    id_logits: np.ndarray,
    ood_logits: np.ndarray,
    temperature: float,
) -> Tuple[Dict[str, float], float, float]:
    """
    Computes OOD AUROC using Energy score and MSP, returning metrics plus
    calibrated thresholds (95% TPR on in-distribution validation set).
    """
    id_probs = apply_temperature(id_logits, temperature)
    ood_probs = apply_temperature(ood_logits, temperature)
    id_msp = np.max(id_probs, axis=1)
    ood_msp = np.max(ood_probs, axis=1)

    id_energy = energy_score(id_logits, temperature)
    ood_energy = energy_score(ood_logits, temperature)

    y_ood = np.concatenate([np.zeros(len(id_logits)), np.ones(len(ood_logits))])
    auroc_energy = float(roc_auc_score(y_ood, np.concatenate([id_energy, ood_energy])))
    auroc_msp = float(roc_auc_score(y_ood, np.concatenate([-id_msp, -ood_msp])))

    # Conservative ID threshold at 5th percentile of ID validation MSP & 95th percentile of ID energy
    msp_thresh = float(np.quantile(id_msp, 0.05))
    energy_thresh = float(np.quantile(id_energy, 0.95))

    return (
        {
            "ood_auroc_energy": round(auroc_energy, 4),
            "ood_auroc_msp": round(auroc_msp, 4),
            "id_val_msp_p05": round(msp_thresh, 4),
            "id_val_energy_p95": round(energy_thresh, 4),
        },
        msp_thresh,
        energy_thresh,
    )
