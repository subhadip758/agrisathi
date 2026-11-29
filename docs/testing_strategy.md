# Testing & Quality Control Strategy — PlantGuard AI

## 1. Test Pyramid
Every component is verified with automated tests (`pytest` for `ml-services`, `jest`/`supertest` or Node tests for `backend`, and build/render tests for `frontend`) executed against real trained checkpoints, real OpenCV image checks, and the real SQLAlchemy agricultural knowledge base—zero mocked random predictions.

## 2. Automated Test Coverage Matrix (Section 15)

| Test ID | Scenario | Verification Criteria |
|---|---|---|
| `TC-01` | Healthy plant identification | Real held-out healthy leaf image passes Stages A–C and classifies `HEALTHY_PLANT` with zero pesticide prescription. |
| `TC-02` | Diseased plant identification | Real held-out diseased leaf image (e.g., Tomato Early Blight / Potato Late Blight / Rice Blast) returns `DISEASE_DIAGNOSED` with verified DB mapping. |
| `TC-03` | Non-plant image rejection | Real non-plant photo (e.g., vehicle/building/animal from Imagenette val) returns `NON_PLANT_IMAGE` at Stage B. |
| `TC-04` | Unsupported crop detection | Held-out unsupported plant species triggers `UNSUPPORTED_CROP` via calibrated OOD / confidence threshold. |
| `TC-05` | Unknown disease detection | Out-of-distribution diseased leaf / synthetic anomaly on supported crop triggers `UNKNOWN_DISEASE` rather than forcing an unsupported label. |
| `TC-06` | Blurry image handling | Motion/Gaussian-blurred image fails Stage A Laplacian threshold and returns `"Unable to establish a reliable diagnosis. Please upload a clearer image."` |
| `TC-07` | Low-light & overexposed handling | Underexposed (`mean_luma < 35`) or overexposed (`clipped_white > 40%`) image fails Stage A with specific lighting feedback. |
| `TC-08` | Multiple disease ambiguity | Near-tie top-2 calibrated probabilities (`margin < 0.12`) trigger `POSSIBLE_DIAGNOSES` with differential explanation and multi-view request. |
| `TC-09` | Missing treatment information | Crop-disease without verified chemical label returns `"Verified chemical recommendation unavailable."` and never invents a dosage. |
| `TC-10` | Chemical dosage retrieval | Verified CIB&RC record returns exact active ingredient, concentration, dose, water dilution, and source URL. |
| `TC-11` | PHI and REI display | Explicit numeric PHI renders when verified (e.g., Azoxystrobin 23% SC Tomato = `3 days`); unverified REI renders strictly as `"Not verified"`. |
| `TC-12` | Regional recommendation filtering | Providing `state="West Bengal"` returns BCKV / West Bengal-specific advisories first. |
| `TC-13` | Organic treatment retrieval | Retrieves verified *Trichoderma*, *Pseudomonas*, Neem, and cultural IPM options with limitations and citations. |
| `TC-14` | Source traceability | Every diagnosis response includes non-empty `source_references` with `publisher`, `source_url`, and `verification_status`. |
| `TC-15` | Bengali & Hindi translation integrity | `lang=bn` and `lang=hi` localize headings and guidance while preserving exact numeric dosages, units, PHI numbers, and scientific binomials byte-for-byte. |
| `TC-16` | FastAPI & Node API endpoint tests | End-to-end HTTP tests for `/health`, `/api/v1/diagnose`, `/api/v1/diagnose/multi-view`, `/api/v1/followup/compare`, `/api/v1/kb/*`, and `/api/v1/comparison/*`. |
| `TC-17` | Comparison metrics integrity | Synonym normalization + agreement/F1 calculator tested on real benchmark records without fabricating external Plantix/Google Lens results. |
| `TC-18` | Data leakage & split integrity | Unit tests verify zero `sha256` and zero `pHash` (distance <= 4) overlap between train, val, and test manifests. |

## 3. Reporting Policy
Tests are reported as passing **only** after running `pytest` / `npm test` / `npm run build` following the final edit, reporting exact pass/fail counts and any unresolved limitations.
