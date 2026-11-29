# PlantGuard AI (AgriSathi V3) — System Architecture

## 1. Architectural Overview

PlantGuard AI is a production-oriented, scientifically grounded Plant Disease Detection, Diagnosis, and Treatment Advisory subsystem integrated into **AgriSathi V3**. Its core design principle is **strict separation of concerns** between:

1. **Computer Vision Inference Pipeline** (`ml-services/`): Multi-stage image quality gating, plant vs. non-plant detection, crop identification, health classification, crop-conditioned disease classification, calibrated uncertainty/OOD rejection, multi-view aggregation, and post-treatment visual comparison.
2. **Verified Agricultural Knowledge Base** (`ml-services/kb/` + PostgreSQL / SQLAlchemy): A 15-table relational database storing curated, source-attributed, versioned records from Indian statutory and research authorities (CIB&RC / PPQS, ICAR, NIPHM, NRIIPM, TNAU Agritech, BCKV West Bengal, FAO, CABI PlantwisePlus).
3. **Deterministic Treatment Retrieval Engine**: Queries verified database records by `(crop_id, disease_id, state/district, growth_stage, season)` and explicitly displays `"Not verified"` or `"Verified chemical recommendation unavailable"` whenever official Indian label data is missing—**never** allowing an LLM or heuristic to invent dosages, dilution rates, PHI, or REI.
4. **Application & API Gateway** (`backend/`): Node.js/Express gateway managing authentication, file upload staging, diagnostic history persistence, and farmer profile context.
5. **Multilingual Farmer UI** (`frontend/`): React + Tailwind CSS interface supporting **English (`en`)**, **Bengali (`bn`)**, and **Hindi (`hi`)** with camera capture, multi-angle upload, farmer context intake, structured A–F farmer instruction sheets, safety/PPE checklists, source provenance inspection, follow-up tracking, and the Plantix/Google Lens comparison workbench.

```
┌──────────────────────────────────────────────────────────────────────────────┐
│                        React + Tailwind Frontend (:3000)                     │
│  [Upload / Camera] [Multi-View] [Farmer Context] [EN / BN / HI] [Comparison] │
└───────────────────────────────────┬──────────────────────────────────────────┘
                                    │ HTTPS / REST (JWT + Multipart)
┌───────────────────────────────────▼──────────────────────────────────────────┐
│                     Node.js / Express Gateway (:5180)                        │
│  [Auth & Rate Limit] [Multer Image Storage] [History] [ML Proxy /api/v1/...] │
└───────────────────────────────────┬──────────────────────────────────────────┘
                                    │ Internal REST (Multipart / JSON)
┌───────────────────────────────────▼──────────────────────────────────────────┐
│                Python FastAPI ML & Advisory Service (:8000)                  │
│                                                                              │
│  ┌────────────────────────────────────────────────────────────────────────┐  │
│  │ Stage A: OpenCV Quality Gate (res, Laplacian blur, noise, exposure, ROI)│ │
│  └─────────────────────────────────┬──────────────────────────────────────┘  │
│  ┌─────────────────────────────────▼──────────────────────────────────────┐  │
│  │ Stage B: Plant vs Non-Plant Classifier (PLANT / NON_PLANT / UNCERTAIN) │  │
│  └─────────────────────────────────┬──────────────────────────────────────┘  │
│  ┌─────────────────────────────────▼──────────────────────────────────────┐  │
│  │ Stage C: Crop Classifier + Energy/MSP OOD -> Crop ID or UNSUPPORTED    │  │
│  └─────────────────────────────────┬──────────────────────────────────────┘  │
│  ┌─────────────────────────────────▼──────────────────────────────────────┐  │
│  │ Stage D: Health Classifier (HEALTHY / DISEASED / UNCERTAIN)            │  │
│  └─────────────────────────────────┬──────────────────────────────────────┘  │
│  ┌─────────────────────────────────▼──────────────────────────────────────┐  │
│  │ Stage E: Crop-Conditioned Disease Classifier + Top-K + OOD Rejection   │  │
│  └─────────────────────────────────┬──────────────────────────────────────┘  │
│                                    │ Verified Crop-Disease ID                │
│  ┌─────────────────────────────────▼──────────────────────────────────────┐  │
│  │ Deterministic Treatment & Instruction Sheet Engine (A–F Sections)      │  │
│  └─────────────────────────────────┬──────────────────────────────────────┘  │
│                                    │ SQLAlchemy ORM                          │
│  ┌─────────────────────────────────▼──────────────────────────────────────┐  │
│  │ PostgreSQL / SQLite Relational Knowledge Base (15 Core + Eval Tables)  │  │
│  └────────────────────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────────────┘
```

## 2. Key Engineering Decisions

| Decision | Choice | Rationale |
|---|---|---|
| **Multi-Stage vs. Monolithic 38+ Class CNN** | 5-stage gated pipeline (A→B→C→D→E) | Prevents non-plant images or healthy leaves from being forced into a disease class; enables independent threshold calibration and OOD rejection at every stage. |
| **DL Framework** | PyTorch + `timm` + CUDA (`RTX 3050`) with ONNX/TorchScript export | TensorFlow 2.20 on native Windows lacks GPU support; PyTorch CUDA trains and benchmarks EfficientNet, MobileNetV3, ResNet, and ConvNeXt reproducibly on the local GPU. |
| **Knowledge Base Persistence** | SQLAlchemy 2.0 supporting PostgreSQL (`DATABASE_URL`) with local SQLite fallback | Provides strict relational foreign keys, provenance versioning, and zero-friction local/CI testability while remaining PostgreSQL production-ready. |
| **Multilingual Integrity** | Deterministic key-based verified translations (`en`, `bn`, `hi`) for UI & disease/instruction templates; numeric dosages/units/PHI/REI locked to raw DB fields | Guarantees an LLM or translator cannot alter pesticide dosages, active ingredient percentages, or safety intervals. |
| **Severity Estimation Policy** | Explicitly suppressed (`not_validated`) until pixel-level lesion segmentation ground truth is evaluated | Complies with the strict scientific rule: never estimate severity unless the model is specifically validated for severity estimation. |
| **Comparison Module** | Offline/manual-import standardized benchmark framework | Respects ToS (no scraping of Plantix/Google Lens) and guarantees zero fabricated external results. |
