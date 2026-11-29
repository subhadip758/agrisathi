# PlantGuard AI — Training, Evaluation & Limitations Report

## 1. Dataset & Leakage-Free Split Audit
Source: `ml-services/data/manifests/split_audit.json`
- **Total readable images (`>=64px`):** 82,899 (across 7 open-licensed datasets: PlantVillage 54,283; Imagenette2-320 13,394; AgML Rice India 4,752; MangoLeafBD 3,979; PlantDoc 2,558; AgML Eggplant 1,965; Rice Healthy BD 596)
- **Exact SHA-256 duplicates removed:** 1,369
- **Unique perceptual-hash (`pHash`, Hamming <= 4) clusters:** 77,374
- **Near-duplicates of `PlantDoc/test` dropped from training pool:** 3
- **Verified Zero-Leakage Splits:**
  - `train`: 42,166
  - `val`: 12,046
  - `test` (internal held-out): 6,023
  - `external_field_test` (`PlantDoc/test` supported crops): 167
  - `ood_val` (real unseen unsupported crops): 10,428
  - `ood_test` (real unseen unsupported crops): 10,697

## 2. Multi-Stage Model Evaluation (GPU: NVIDIA GeForce RTX 3050 A Laptop GPU)
Source: `ml-services/models/plantguard/training_evaluation_report.json`

| Stage | Backbone | Calibrated $T$ | Internal Test Top-1 / Macro F1 | External Field (`PlantDoc/test`, $n=167$) Top-1 / Top-3 / Macro F1 | OOD AUROC (`ood_test`, $n=10,697$) | Inference Latency |
|---|---|---|---|---|---|---|
| **Stage B: Plant vs Non-Plant** | `mobilenetv3_large_100` | `0.5061` | **99.92%** / **0.9988** (ROC-AUC 1.000) | **97.60%** / 100.0% / — | — | 6.48 ms |
| **Stage C: Crop ID (9 crops)** | `efficientnet_b0` | `0.6496` | **99.15%** / **0.9892** | **88.62%** / **97.60%** / **0.7541** | Energy **0.9223** / MSP **0.9668** | 7.50 ms |
| **Stage D: Health (Healthy vs Diseased)** | `mobilenetv3_large_100` | `0.6820` | **99.49%** / **0.9908** (ROC-AUC 0.9996) | **92.81%** / — / **0.8867** (ROC-AUC 0.9541) | — | 6.88 ms |
| **Stage E: Disease ID (42 classes)** *(Selected)* | `efficientnet_b0` | `0.7253` | **97.52%** / **0.9736** (Top-3 99.40%, ECE 0.0076) | **58.08%** / **86.83%** / **0.4357** (ECE 0.2076) | Energy **0.9589** / MSP **0.9614** | 7.02 ms |
| Stage E Candidate 2 | `convnext_tiny` | `0.7566` | 97.20% / 0.9710 | 54.49% / 86.83% / 0.4263 | Energy 0.8502 / MSP 0.9214 | 8.50 ms |
| Stage E Candidate 3 | `resnet34` | `0.7388` | 95.86% / 0.9580 | 55.69% / 82.63% / 0.4037 | Energy 0.9134 / MSP 0.9053 | 6.43 ms |
| Stage E Candidate 4 | `mobilenetv3_large_100` | `0.7282` | 97.44% / 0.9737 | 50.90% / 83.23% / 0.3932 | Energy 0.9638 / MSP 0.9687 | 11.37 ms |

## 3. End-to-End 504-Image Benchmark Evaluation (Section 10)
Evaluated across 504 held-out images prioritized from `external_field_test` (`PlantDoc/test`) and `test` via the full gated 5-stage pipeline (`Stage A -> B -> C -> D -> E`):
- **Crop Identification Accuracy:** `84.33%` (`0.8433`)
- **Exact Disease Accuracy:** `70.44%` (`0.7044`)
- **Top-K Disease Accuracy:** `78.97%` (`0.7897`)
- **Macro Precision / Recall / F1:** `0.7254` / `0.6294` / `0.6594`
- **Conservative Abstentions in Benchmark:** 37 `QUALITY_REJECTED`, 12 `UNSUPPORTED_CROP`, 7 `UNCERTAIN_HEALTH`, 6 `UNKNOWN_DISEASE`, 3 `NON_PLANT_IMAGE`.
- **Plantix & Google Lens:** `0` evaluated, `504` pending external observation import (strictly non-fabricated).

## 4. Documented Unresolved Limitations
1. **Lab-to-Field Domain Gap on Uncropped Foliage:** While internal test accuracy is 97.52%, raw unmasked Stage E accuracy on unconstrained multi-leaf `PlantDoc/test` images is 58.08% (Top-3 86.83%). Adding a leaf-region object detector (e.g., bounding-box cropper using PlantDoc's box annotations) before Stage C–E would further narrow this gap.
2. **Severity Quantification:** Explicitly disabled (`not_validated`) because none of the public datasets include pixel-level ground-truth lesion segmentation masks.
3. **Brinjal Disease Granularity:** `Project-AgML/eggplant_leaf_disease_classification` foliar classes are grouped into `brinjal__healthy` and `brinjal__diseased` (Phomopsis/Cercospora/Wilt complex) in the advisory mapping until larger Indian field-annotated brinjal datasets per pathogen become available.
4. **CIB&RC Field Gaps:** Where official PPQS summary schedules omit Re-Entry Interval (REI) or legacy PHI values (e.g., Mancozeb 75% WP), the system explicitly prints `"Not verified"` rather than inventing numbers.
5. **External Tool Comparison:** Plantix and Google Lens predictions must be manually recorded and imported via `/api/v1/comparison/import` to avoid ToS-violating scraping or fabricated metrics.
