# System Design — PlantGuard AI

## 1. Component Breakdown

### 1.1 `ml-services/` (FastAPI Inference, Pipeline & Knowledge Base)
- `ml-services/core/config.py`: Environment settings (`DATABASE_URL`, `MODEL_DIR`, `UPLOAD_DIR`, calibrated thresholds).
- `ml-services/pipeline/quality.py` (Stage A):
  - Resolution check (`min_side >= 160`, recommended `>= 224`).
  - Blur detection via variance of Laplacian (`cv2.Laplacian(gray, cv2.CV_64F).var()`).
  - Brightness & clipping check (mean luminance, dark/overexposed pixel ratios).
  - Noise estimation (high-frequency median absolute deviation residual).
  - Plant/foliage visibility estimation (HSV green/yellow/brown necrotic vegetation mask coverage + edge-subject clustering to flag multiple conflicting subjects or background dominance).
- `ml-services/pipeline/inference.py` (Stages B–E):
  - Loads trained PyTorch checkpoints + calibration parameters (temperature `T`, OOD energy/MSP thresholds) + model registry metadata (`model_versions`).
  - Executes Stage B (`PLANT` / `NON_PLANT` / `UNCERTAIN`), Stage C (Crop + OOD), Stage D (`HEALTHY` / `DISEASED` / `UNCERTAIN`), Stage E (Crop-conditioned Disease + Top-K + OOD).
  - Supports multi-image fusion (weighted log-probability / quality-weighted evidence pooling across close-up, whole-plant, and underside images).
- `ml-services/kb/models.py`: SQLAlchemy 2.0 ORM defining all 15 required tables plus comparison benchmark tables.
- `ml-services/kb/seed_data.py`: Loads curated, source-attributed JSON records (diseases, symptoms, causal organisms, organic/biological treatments, CIB&RC-verified chemical labels, regional West Bengal/BCKV/TNAU/ICAR recommendations, safety/PPE sheets, synonym dictionary).
- `ml-services/advisory/engine.py`: Deterministic retrieval engine assembling sections A–F, applying regional filters, checking recent pesticide spray compatibility/intervals, and generating `en`/`bn`/`hi` views without altering dosages.
- `ml-services/followup/comparator.py`: Computes objective visual change metrics (HSV necrotic-zone proxy ratio, green-canopy index, structural alignment/histogram delta) between initial and follow-up uploads with conservative interpretation.
- `ml-services/evaluation/comparison.py`: Standardized Plantix / Google Lens / PlantGuard AI comparison calculator using a curated scientific taxonomy and synonym dictionary.
- `ml-services/api/app.py` & `ml-services/api/routes/`: FastAPI endpoints for diagnosis, multi-view diagnosis, treatment lookup, knowledge base browsing, follow-up comparison, and benchmark evaluation.

### 1.2 `backend/` (Node.js / Express Integration)
- `backend/src/routes/plantDiseaseRoutes.js` & `backend/src/controllers/plantDiseaseController.js`:
  - Accepts multipart image uploads via Multer, stores images securely in `backend/uploads/plant_diagnosis/`, forwards image + optional farmer context to FastAPI (`ML_SERVICE_URL`), and logs user diagnostic history in MongoDB / JSON store.

### 1.3 `frontend/` (React + Tailwind CSS)
- `frontend/src/pages/PlantDiseaseDetection.jsx`: Complete diagnostic workspace with single/multi-view upload, camera capture, stage pipeline breakdown, A–F farmer instruction sheet, organic/chemical/safety/sources tabs, follow-up assessment modal, and Plantix/Google Lens comparison tab.
- `frontend/src/i18n/plantDisease.js`: Full verified English, Bengali, and Hindi UI & treatment template translations.

## 2. Data Flow for a Diagnostic Request
1. Farmer uploads photo(s) + optional context (state, district, block, growth stage, rainfall, recent sprays).
2. Backend stores raw file safely (UUID filename, MIME & magic-byte validation, EXIF strip) and calls `POST /api/v1/diagnose` on FastAPI.
3. Stage A evaluates quality. If `passed == false`, pipeline halts and returns `"Unable to establish a reliable diagnosis. Please upload a clearer image."` with exact quality diagnostics.
4. Stage B classifies `PLANT` vs `NON_PLANT` vs `UNCERTAIN`. If `NON_PLANT`, returns `NON-PLANT IMAGE`. If `UNCERTAIN`, halts and asks for a clearer plant-focused photo.
5. Stage C identifies crop. If OOD/below threshold, returns `"Plant detected, but this crop is not currently supported."`
6. Stage D classifies `HEALTHY` vs `DISEASED` vs `UNCERTAIN`. If `HEALTHY`, returns `HEALTHY PLANT` with preventive sanitation notes (no pesticide prescribed).
7. Stage E predicts crop-specific disease + Top-3 alternatives + OOD check. If OOD/ambiguous, returns `"Unknown or unsupported plant condition."` or `"Possible diagnoses"` with differential explanation.
8. Advisory engine queries SQLAlchemy KB for verified disease details, organic/biological options, CIB&RC-verified chemical labels, regional BCKV/ICAR/TNAU guidance, and builds the A–F instruction sheet.
9. Prediction metadata is logged to `prediction_records` with `model_version_id` and returned to the frontend.
