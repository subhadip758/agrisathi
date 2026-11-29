# Data Provenance & Governance — PlantGuard AI

## 1. Provenance Tracking Policy
Every image dataset, agricultural advisory document, and chemical label ingested into PlantGuard AI is registered in the `image_datasets` and `source_references` tables with immutable provenance metadata:
- Source name, organization, and canonical URL
- License type and commercial/research constraints
- Download timestamp and local checksum/manifest
- Crop and disease coverage mapping
- Collection environment (`laboratory_controlled` vs. `field_natural`)
- Known annotation caveats or limitations

## 2. Dataset Provenance Registry (Planned & Verified Sources)

### 2.1 Image Datasets
1. **PlantDoc-Dataset**
   - **Origin:** Indian Institute of Technology (IIT) Gandhinagar — Kayal et al. (ACM CoDS-COMAD 2020)
   - **URL:** `https://github.com/pratikkayal/PlantDoc-Dataset`
   - **License:** CC-BY-4.0
   - **Conditions:** Unconstrained field lighting, complex natural backgrounds, varying angles.
   - **Caveats:** Some images contain multiple leaves or noisy web-sourced labels; requires quality filtering and canonical label mapping.
2. **PlantVillage Dataset**
   - **Origin:** Hughes & Salathé (Penn State University)
   - **URL:** `https://github.com/spMohanty/PlantVillage-Dataset` / `https://huggingface.co/datasets/mohanty/PlantVillage`
   - **License:** CC0 (Public Domain)
   - **Conditions:** Detached single leaves photographed against uniform grey/black laboratory backgrounds.
   - **Caveats:** High benchmark accuracy on PlantVillage does not generalize directly to field photos without field-domain data (PlantDoc) and domain augmentation.
3. **Project-AgML / Rice Leaf Disease Classification (India)**
   - **Origin:** Sethy et al., India field rice leaf dataset (indexed by AgML)
   - **URL:** `https://huggingface.co/datasets/Project-AgML/rice_leaf_disease_classification_india`
   - **License:** CC-BY-4.0
   - **Conditions:** Field/semi-controlled rice leaf photographs from India (Bacterial blight, Blast, Brown spot, Tungro).
4. **Project-AgML / Eggplant Leaf Disease Classification**
   - **Origin:** AgML standardized dataset
   - **URL:** `https://huggingface.co/datasets/Project-AgML/eggplant_leaf_disease_classification`
   - **License:** CC-BY-NC-4.0 (Non-Commercial research/education constraint noted)
5. **MangoLeafBD**
   - **Origin:** Ahmed et al., Daffodil International University / Mendeley Data
   - **URL:** `https://data.mendeley.com/datasets/hxsnvwty3r/1`
   - **License:** CC-BY-NC-3.0
   - **Caveats:** Original ~1,800 field-collected leaves expanded to 4,000 via geometric augmentations; pHash grouping mandatory before splitting.
6. **Imagenette2-320**
   - **Origin:** fast.ai ImageNet subset
   - **URL:** `https://s3.amazonaws.com/fast-ai-imageclas/imagenette2-320.tgz`
   - **License:** Apache-2.0
   - **Purpose:** Non-plant negative class (high resolution `>=320px`, zero plant classes).

### 2.2 Agricultural & Regulatory Knowledge Provenance
1. **Directorate of Plant Protection, Quarantine & Storage (PPQS) / CIB&RC:** Official *"Major Uses of Pesticides (Fungicides & Bactericides)"* schedules (`https://ppqs.gov.in/`).
2. **ICAR & ICAR-NRIIPM / NIPHM:** AESA-based IPM packages and disease advisories (`https://icar.gov.in/`, `https://niphm.gov.in/`, `https://nriipm.icar.gov.in/`).
3. **TNAU Agritech Portal:** Crop protection guides for tomato, potato, rice, chilli, brinjal, and mango (`https://agritech.tnau.ac.in/`).
4. **Bidhan Chandra Krishi Viswavidyalaya (BCKV), West Bengal:** Regional West Bengal disease schedules (potato late blight, rice blast, brinjal bacterial wilt & phomopsis, mango anthracnose/malformation).
5. **FAO & CABI PlantwisePlus Knowledge Bank:** International biological and cultural IPM baselines (`https://www.fao.org/`, `https://plantwiseplusknowledgebank.org/`).

## 3. Audit Trail
Every prediction saved in `prediction_records` links to:
- `model_version_id` (checkpoint hash, architecture, training manifest hash)
- `knowledge_base_version`
- Exact `source_reference_ids` presented to the farmer.
