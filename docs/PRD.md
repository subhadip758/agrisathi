# Product Requirements Document (PRD) — PlantGuard AI

## 1. Product Vision & Target Users
**Product Name:** PlantGuard AI (AgriSathi Plant Health Intelligence Module)  
**Primary Users:** Smallholder and commercial farmers in India (with priority regional support for West Bengal / BCKV advisories and pan-India ICAR/TNAU/CIB&RC guidelines), Krishi Vigyan Kendra (KVK) extension workers, and agricultural researchers.  
**Languages:** English (`en`), Bengali (`bn`), Hindi (`hi`).

## 2. Core Objectives
1. Accept one or more plant photographs (close-up leaf, full plant, leaf underside) and assess image usability before attempting biological diagnosis.
2. Accurately reject non-plant photographs (`NON_PLANT`) and flag ambiguous images (`UNCERTAIN`).
3. Identify supported priority crops (**Tomato, Potato, Rice, Chilli/Pepper, Brinjal, Mango**, plus secondary validated crops such as Maize, Apple, Grape where data permits) and reject unsupported species (`UNKNOWN / UNSUPPORTED`).
4. Distinguish `HEALTHY` plants from `DISEASED` plants without forcing disease labels onto healthy foliage.
5. Identify crop-specific diseases with calibrated confidence scores, Top-K alternatives, visible symptom cues, differential diagnoses (nutrient deficiency, pest injury, abiotic stress), and explicit `UNKNOWN_DISEASE` rejection when out-of-distribution.
6. Provide evidence-backed **Organic/Biological** treatments and **CIB&RC label-verified Chemical** treatments with exact dosages, water dilution, application method, frequency, PHI, REI, PPE, and source citations—strictly showing `"Not verified"` or `"Verified chemical recommendation unavailable"` when official Indian label data is missing.
7. Deliver farmer-friendly A–F structured instruction sheets in English, Bengali, and Hindi without altering numeric dosages or scientific meaning.
8. Support post-treatment follow-up image comparison and a scientifically honest Plantix / Google Lens evaluation workbench.

## 3. Functional Requirements

| ID | Requirement | Acceptance Criteria |
|---|---|---|
| FR-01 | Stage A Image Quality Gate | Rejects images with low resolution (`< 160px`), severe blur (Laplacian variance), extreme under/overexposure, excessive noise, or insufficient plant visibility with actionable retake guidance. |
| FR-02 | Stage B Plant/Non-Plant Classification | Dedicated classifier outputs `PLANT`, `NON_PLANT`, or `UNCERTAIN` using calibrated probability bands. |
| FR-03 | Stage C Crop Identification | Identifies supported crops; outputs `UNSUPPORTED_CROP` when OOD score or low calibrated confidence triggers. |
| FR-04 | Stage D Health Classification | Classifies `HEALTHY`, `DISEASED`, or `UNCERTAIN`; healthy predictions never trigger pesticide recommendations. |
| FR-05 | Stage E Disease Identification | Crop-conditioned classification returning primary disease, scientific name, pathogen type, confidence, alternatives, symptoms, causes, and abiotic/nutrient differential caveats. |
| FR-06 | Severity Restraint | Returns `"Severity estimation not validated for this model"` unless a validated segmentation/severity model is loaded. |
| FR-07 | Multi-View Diagnosis | Accepts up to 3 views (leaf close-up, whole plant, leaf underside) and aggregates confidence/diagnostic notes. |
| FR-08 | Farmer Context Refinement | Optional intake: crop, variety, state/district/block, plant age, growth stage, affected part, affected area, rainfall, irrigation, soil, recent pesticide. Filters regional advisories (e.g., West Bengal / BCKV) and adds environmental risk notes without substituting for visual diagnosis. |
| FR-09 | Organic & Biological Advisory | Retrieves verified Neem, *Trichoderma*, *Pseudomonas*, *Bacillus*, cultural, and IPM records with limitations and source URLs. |
| FR-10 | CIB&RC Chemical Advisory | Retrieves verified Indian registered formulation, concentration, crop, target disease, dose, water volume, interval, PHI, REI, toxicity class, PPE, and source reference. |
| FR-11 | A–F Farmer Instruction Sheet | Generates complete A (Diagnosis), B (Treatment), C (Dosage), D (Application), E (Safety), F (Harvest & Monitoring) sheet. |
| FR-12 | Post-Treatment Follow-Up | Compares baseline vs. follow-up photo visually and advises reassessment/KVK consultation without claiming automatic cure. |
| FR-13 | Plantix & Google Lens Benchmark | Stores standardized test images, expert ground truth, model predictions, and user-imported Plantix/Google Lens records with synonym normalization and agreement/accuracy metrics. |
| FR-14 | Multilingual UI & Advisory | Full `en`, `bn`, `hi` support preserving exact numbers, units, and scientific names. |

## 4. Non-Negotiable Safety & Integrity Constraints
- Zero fabricated predictions, random confidence scores, synthetic diseases, or invented chemical dosages.
- Zero automatic unit conversions without verified basis.
- Zero scraping or fabrication of Plantix/Google Lens predictions.
- Every recommendation linked to verifiable `source_references` with `verification_status` and `last_verified`.
