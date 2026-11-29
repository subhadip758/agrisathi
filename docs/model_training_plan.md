# Model Training & Evaluation Plan — PlantGuard AI

## 1. Multi-Stage Model Architecture
Instead of a single flat classifier that forces non-plant photos or healthy leaves into arbitrary disease classes, PlantGuard AI decomposes visual inference into four learned stages behind a deterministic OpenCV quality gate:

| Stage | Task | Output Classes | Calibration & OOD Strategy |
|---|---|---|---|
| **Stage B** | Plant vs. Non-Plant | `PLANT`, `NON_PLANT` (+ `UNCERTAIN` band) | Temperature scaling + symmetric confidence margin (`p_plant in [0.35, 0.70]` -> `UNCERTAIN`) |
| **Stage C** | Crop Species Identification | Supported crops (Tomato, Potato, Rice, Chilli/Pepper, Brinjal, Mango, Maize, Apple, Grape) | Temperature scaling + Maximum Softmax Probability (MSP) & Energy OOD threshold -> `UNSUPPORTED_CROP` |
| **Stage D** | Plant Health Status | `HEALTHY`, `DISEASED` (+ `UNCERTAIN` band) | Temperature scaling + calibrated uncertainty band (`max_prob < 0.65` -> `UNCERTAIN`) |
| **Stage E** | Crop-Conditioned Disease Identification | Diseases conditioned on Stage C crop | Crop-masked logits + Temperature scaling + Top-K alternatives + Energy/MSP OOD threshold -> `UNKNOWN_DISEASE` |

## 2. Candidate Backbones to Benchmark
We will train and compare multiple scientifically justified architectures under identical leakage-free splits on the local GPU (`NVIDIA RTX 3050 4GB`) using mixed precision (`AMP`), cosine annealing LR, label smoothing (`0.05`), and class-balanced loss:
1. **MobileNetV3-Large** (lightweight edge/CPU deployment baseline)
2. **EfficientNet-B0** (high accuracy-to-FLOPs ratio)
3. **ResNet34** (classic residual baseline)
4. **ConvNeXt-Tiny** (modern depthwise-separable architecture; strong field texture generalization)

Model selection for production inference will be strictly governed by measured macro F1-score, field-set generalization (PlantDoc test set), Expected Calibration Error (ECE), OOD AUROC, and inference latency—never assumed from ImageNet rankings.

## 3. Data Splitting & Augmentation Discipline
- **Grouping:** Group by perceptual hash clusters (`duplicate_group_id`) before splitting (`StratifiedGroupKFold`).
- **External Field Validation:** `PlantDoc/test` (deduplicated against all training samples) is held out strictly as an independent external field benchmark.
- **Augmentations (Train Only):** RandomResizedCrop, Horizontal/Vertical Flip, ColorJitter (brightness, contrast, saturation), mild Gaussian blur / JPEG quality simulation to bridge laboratory-to-field domain shifts. Never augment val/test images into training.

## 4. Calibration, OOD Detection & Metrics
- **Post-hoc Temperature Scaling:** Fit scalar temperature $T > 0$ on the validation logits by minimizing Negative Log-Likelihood (NLL).
- **OOD Threshold Selection:** Validate Energy Score ($-T \log \sum \exp(z_i / T)$) and MSP thresholds using held-out unseen crops/classes (e.g., held-out PlantVillage crops like Squash/Cherry or Imagenette samples) targeting high AUROC and >=95% TPR on in-distribution validation samples.
- **Reported Metrics:** Top-1 Accuracy, Top-3 Accuracy, Macro F1-score, Per-class Precision/Recall, Confusion Matrix, ROC-AUC (binary stages), ECE (Expected Calibration Error), and OOD AUROC.
- **Severity Restraint:** Because none of the ingested datasets include pixel-level leaf/lesion segmentation masks, Stage E will explicitly return `severity_status = "not_validated"` rather than fabricating a severity percentage.
