# API Documentation — PlantGuard AI (FastAPI + Node Gateway)

Base ML Service URL: `http://localhost:8000/api/v1`  
Node Gateway URL: `http://localhost:5180/api/v1/plant-disease`

---

## 1. Health & Metadata
- `GET /health`  
  Returns service status, active model versions (`model_versions`), knowledge base version, and supported crop count.
- `GET /api/v1/kb/crops?lang=en|hi|bn`  
  Lists supported crops, disease counts, and localized labels.
- `GET /api/v1/kb/diseases/{crop_slug}?lang=en|hi|bn`  
  Returns verified disease catalog and references for a crop.

## 2. Single-Image Diagnosis Pipeline
- `POST /api/v1/diagnose` (`multipart/form-data`)
  - **Fields:**
    - `image`: Image file (`jpg`, `jpeg`, `png`, `webp`)
    - `lang`: `"en" | "hi" | "bn"` (default `"en"`)
    - `context_json`: Optional JSON string matching `FarmerContext`:
      ```json
      {
        "crop_hint": "Tomato",
        "variety": "Pusa Ruby",
        "state": "West Bengal",
        "district": "Nadia",
        "block": "Kalyani",
        "plant_age_days": 45,
        "growth_stage": "flowering",
        "affected_parts": ["leaf"],
        "affected_area_pct": 15,
        "recent_rainfall": "moderate",
        "irrigation_pattern": "furrow",
        "soil_condition": "moist",
        "recent_pesticide": "None",
        "days_since_last_treatment": null
      }
      ```
  - **Response Structure:**
    - `request_id`, `pipeline_outcome` (`QUALITY_REJECTED`, `NON_PLANT_IMAGE`, `UNCERTAIN_PLANT`, `UNSUPPORTED_CROP`, `HEALTHY_PLANT`, `UNCERTAIN_HEALTH`, `DISEASE_DIAGNOSED`, `POSSIBLE_DIAGNOSES`, `UNKNOWN_DISEASE`)
    - `stage_a_quality`: resolution, Laplacian blur score, brightness, noise, plant visibility ratio, pass/fail reasons
    - `stage_b_plant`: status (`PLANT`, `NON_PLANT`, `UNCERTAIN`), calibrated probability
    - `stage_c_crop`: crop name, scientific name, confidence, OOD score, supported flag
    - `stage_d_health`: status (`HEALTHY`, `DISEASED`, `UNCERTAIN`), calibrated probability
    - `stage_e_disease`: primary diagnosis, scientific name, category, confidence, `severity` (`status: "not_validated"`), Top-3 alternatives, symptom cues, abiotic/nutrient differential caveats
    - `instruction_sheet`: Complete A–F farmer instruction sheet (A: Diagnosis, B: Organic/Biological & Verified Chemical Options, C: Verified Dosages & Water Dilution, D: Application Procedure, E: Safety & PPE, F: Harvest PHI/REI & Monitoring)
    - `regional_advisories`: Filtered state/district advisories (e.g., BCKV West Bengal)
    - `references`: List of `source_references` supporting every recommendation

## 3. Multi-Image Diagnosis
- `POST /api/v1/diagnose/multi-view` (`multipart/form-data`)
  - Accepts `closeup_leaf` (required), `whole_plant` (optional), `leaf_underside` (optional), `lang`, `context_json`.
  - Runs Stage A on each uploaded view, aggregates Stage B–E calibrated evidence weighted by view quality, and documents per-view findings.

## 4. Post-Treatment Follow-Up Comparison
- `POST /api/v1/followup/compare` (`multipart/form-data`)
  - **Fields:** `baseline_image`, `followup_image`, `days_elapsed`, `treatment_applied`, `lang`
  - **Response:** Visual change metrics (green canopy index delta, yellow/necrotic pixel proxy delta, brightness normalization note), conservative status (`APPEARS_IMPROVED`, `UNCHANGED`, `APPEARS_WORSE`, `INCONCLUSIVE_LIGHTING`), and explicit caveat that visual difference alone does not confirm pathogen eradication.

## 5. Plantix & Google Lens Comparison Workbench
- `GET /api/v1/comparison/benchmark` — Lists stored benchmark images and recorded predictions across tools.
- `POST /api/v1/comparison/import` — Imports externally recorded Plantix / Google Lens predictions (JSON/CSV) without scraping or fabrication.
- `POST /api/v1/comparison/evaluate-model` — Runs the active PlantGuard AI model on stored benchmark images and computes standardized agreement & expert-ground-truth metrics (Exact Disease Agreement, Crop-Disease Agreement, Top-k Agreement, Accuracy, Precision, Recall, Macro F1) using the curated synonym dictionary.
- `GET /api/v1/comparison/synonyms` — Returns the curated scientific disease taxonomy & synonym dictionary.
