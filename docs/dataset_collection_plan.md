# Dataset Collection Plan — PlantGuard AI

## 1. Guiding Principles
- **Zero fabricated or synthetic training/evaluation images.**
- **Strict license tracking** before ingestion.
- **No blind dataset merging:** standardize every class label to a canonical `crop_id` + `disease_id` taxonomy.
- **Leakage prevention:** compute SHA-256 and perceptual hash (`pHash`) on every image; deduplicate and group near-duplicates/augmented siblings before train/validation/test splitting.
- **Independent real-world test set:** keep `PlantDoc` test images (and held-out field images) strictly isolated from training and hyperparameter tuning.

## 2. Priority Crop Scope (Phase 1 Core)
To ensure diagnostic reliability over bloated unvalidated class counts, Phase 1 prioritizes key Indian crops with verifiable datasets and Indian treatment literature:
1. **Tomato** (*Solanum lycopersicum*)
2. **Potato** (*Solanum tuberosum*)
3. **Rice / Paddy** (*Oryza sativa*)
4. **Chilli / Pepper** (*Capsicum annuum*)
5. **Brinjal / Eggplant** (*Solanum melongena*)
6. **Mango** (*Mangifera indica*)
7. **Maize / Corn** (*Zea mays*) — secondary supported crop where PlantVillage + PlantDoc field validation are both available
8. **Apple & Grape** — optional benchmark crops present in both PlantVillage and PlantDoc for cross-domain validation

Any crop outside the trained & validated list is routed to `UNSUPPORTED_CROP`.

## 3. Authentic Image Data Sources

| Category | Dataset | Source URL | License | Purpose |
|---|---|---|---|---|
| **Field Plant Disease** | PlantDoc Dataset | `https://github.com/pratikkayal/PlantDoc-Dataset` | CC-BY-4.0 | Primary real-world field training (train split) & independent external field test set (test split) |
| **Controlled Plant Disease** | PlantVillage (GitHub / HF / TFDS / Mendeley) | `https://github.com/spMohanty/PlantVillage-Dataset` / `https://huggingface.co/datasets/mohanty/PlantVillage` | CC0 / Public Domain | Large-scale morphological baseline for Tomato, Potato, Pepper, Maize, Apple, Grape |
| **Indian Rice Disease** | AgML Rice Leaf Disease India + Rice Leaf Disease HF | `https://huggingface.co/datasets/Project-AgML/rice_leaf_disease_classification_india` | CC-BY-4.0 | Bacterial blight, Blast, Brown spot, Tungro (+ Healthy rice samples from open HF rice dataset) |
| **Brinjal / Eggplant** | AgML Eggplant Leaf Disease | `https://huggingface.co/datasets/Project-AgML/eggplant_leaf_disease_classification` | CC-BY-NC-4.0 | Brinjal healthy & diseased foliage classification |
| **Mango** | MangoLeafBD | `https://data.mendeley.com/datasets/hxsnvwty3r/1` (via open mirror/HF) | CC-BY-NC-3.0 | Anthracnose, Bacterial canker, Dieback, Powdery mildew, Sooty mould, Healthy *(requires strict pHash grouping because ~1,800 leaves were expanded to 4,000)* |
| **Non-Plant Real World** | Imagenette2-320 | `https://s3.amazonaws.com/fast-ai-imageclas/imagenette2-320.tgz` | Apache-2.0 | High-resolution (`>=320px`) non-plant photographs (animals, buildings, vehicles, instruments, objects) so Stage B does not learn resolution shortcuts |

## 4. Cleaning, Deduplication & Splitting Protocol
1. **Format & Integrity Check:** Verify image decodability via Pillow/OpenCV; discard corrupt files and images `< 64px` before pipeline ingestion.
2. **Exact & Near-Duplicate Detection:**
   - Compute `sha256` (exact byte duplicates) and `imagehash.phash` (64-bit DCT perceptual hash).
   - Cluster images with Hamming distance `<= 4` using union-find connected components (`duplicate_group_id`).
   - Within each duplicate group, retain one representative (or assign the entire group strictly to ONE split) so zero augmented or cropped copies cross `train` / `val` / `test`.
3. **Class Imbalance Analysis:** Compute class frequencies and apply inverse-frequency class weights / focal loss / balanced sampling during training rather than duplicating validation/test images.
4. **Split Isolation:**
   - `PlantDoc/test` is reserved exclusively as an external real-world test benchmark (after cross-checking pHash against `train`).
   - Internal `train` / `val` / `test` splits use `StratifiedGroupKFold` grouped by `duplicate_group_id`.
