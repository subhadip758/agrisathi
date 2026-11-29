# Treatment Knowledge Base Schema — PlantGuard AI

## 1. Relational Schema (15 Core Tables + 2 Benchmark Tables)
Implemented via SQLAlchemy 2.0 ORM (`ml-services/kb/models.py`), compatible with PostgreSQL (`DATABASE_URL=postgresql+psycopg://...`) and SQLite for zero-dependency local/CI deployment.

### Core Tables (Section 8)
1. **`crops`**: `id`, `slug`, `common_name`, `scientific_name`, `names_i18n` (JSON: `en`, `hi`, `bn`), `major_indian_states`, `is_supported`, `created_at`.
2. **`diseases`**: `id`, `crop_id` (FK), `slug`, `common_name`, `scientific_name`, `disease_category` (`fungal`, `bacterial`, `viral`, `oomycete`, `phytoplasma`, `abiotic`, `nutrient_deficiency`, `pest_damage`), `names_i18n`, `early_symptoms`, `advanced_symptoms`, `affected_parts`, `transmission_mechanism`, `favourable_conditions`, `disease_lifecycle`, `differential_diagnosis_notes`, `prevention_methods`, `regional_occurrence`, `kb_version`, `last_verified`.
3. **`image_datasets`**: `id`, `name`, `source_url`, `license`, `crop_coverage`, `disease_coverage`, `image_count`, `collection_conditions`, `annotation_quality`, `ingested_at`, `manifest_sha256`.
4. **`disease_symptoms`**: `id`, `disease_id` (FK), `stage` (`early`, `advanced`, `diagnostic_cue`), `plant_part`, `description`, `description_i18n`.
5. **`causal_organisms`**: `id`, `disease_id` (FK), `scientific_name`, `organism_type`, `taxonomy_notes`, `survival_and_spread`.
6. **`organic_treatments`**: `id`, `crop_id` (FK), `disease_id` (FK), `treatment_category` (`organic`, `botanical`, `cultural`, `ipm`), `product_or_practice`, `formulation`, `dosage_value`, `dosage_unit`, `water_volume`, `application_method`, `frequency`, `interval_days`, `limitations`, `compatibility_safety`, `geographical_applicability`, `source_reference_id` (FK), `verification_status`, `last_verified`.
7. **`biological_treatments`**: `id`, `crop_id` (FK), `disease_id` (FK), `bioagent_name`, `formulation`, `dosage_value`, `dosage_unit`, `water_volume_or_carrier`, `application_method`, `frequency`, `interval_days`, `limitations`, `compatibility_restrictions`, `geographical_applicability`, `source_reference_id` (FK), `verification_status`, `last_verified`.
8. **`chemical_treatments`**: `id`, `crop_id` (FK), `disease_id` (FK), `label_id` (FK -> `approved_pesticide_labels`), `active_ingredient`, `registered_formulation`, `formulation_concentration`, `approved_crop_text`, `approved_target_text`, `dosage_value`, `dosage_unit`, `dose_basis` (`per_hectare`, `per_acre`, `per_litre`, `per_plant`), `water_volume_l_per_ha`, `application_method`, `num_applications`, `interval_days`, `pre_harvest_interval_days`, `re_entry_interval_hours`, `max_application_limit`, `toxicity_classification`, `compatibility_restrictions`, `geographical_applicability`, `source_reference_id` (FK), `verification_status`, `last_verified`.
9. **`approved_pesticide_labels`**: `id`, `cibrc_registration_ref`, `active_ingredient`, `formulation`, `concentration`, `approved_crops_json`, `toxicity_label_color`, `label_url`, `publication_date`, `last_verified`, `verification_status`.
10. **`application_instructions`**: `id`, `crop_id` (FK), `disease_id` (FK), `treatment_type`, `treatment_record_id`, `preparation_procedure`, `equipment_required`, `best_timing`, `area_coverage_note`, `calculation_example`, `instructions_i18n`, `source_reference_id` (FK), `verification_status`.
11. **`safety_instructions`**: `id`, `toxicity_classification`, `gloves_required`, `mask_or_respirator`, `protective_clothing`, `eye_protection`, `wind_drift_precaution`, `water_source_precaution`, `children_livestock_precaution`, `storage_instruction`, `container_disposal`, `environmental_precautions`, `safety_i18n`, `source_reference_id` (FK).
12. **`source_references`**: `id`, `title`, `publisher`, `authority_tier` (`statutory_cibrc_ppqs`, `icar_national`, `sau_bckv_tnau`, `international_fao_cabi`, `peer_reviewed`), `document_identifier`, `source_url`, `publication_date`, `accessed_date`, `notes`.
13. **`regional_recommendations`**: `id`, `crop_id` (FK), `disease_id` (FK), `state`, `district_or_zone`, `season`, `growth_stage`, `advisory_summary`, `recommended_varieties`, `advisory_i18n`, `source_reference_id` (FK), `verification_status`, `last_verified`.
14. **`model_versions`**: `id`, `stage` (`plant_nonplant`, `crop_id`, `health`, `disease_id`), `architecture`, `version_tag`, `weights_sha256`, `training_dataset_manifest`, `metrics_json`, `calibration_json`, `is_active`, `created_at`.
15. **`prediction_records`**: `id`, `request_uuid`, `image_sha256`, `quality_passed`, `plant_status`, `crop_slug`, `health_status`, `disease_slug`, `calibrated_confidence`, `ood_score`, `farmer_context_json`, `model_version_tag`, `kb_version`, `created_at`.

### Benchmark & Comparison Tables (Section 10)
16. **`benchmark_images`**: `id`, `external_image_id`, `image_path`, `source_dataset`, `expert_crop`, `expert_disease_canonical`, `expert_verified`, `notes`.
17. **`comparison_predictions`**: `id`, `benchmark_image_id` (FK), `tool_name` (`plantguard_ai`, `plantix`, `google_lens`), `raw_crop_output`, `raw_disease_output`, `normalized_crop`, `normalized_disease`, `scientific_name`, `confidence`, `result_type` (`formal_diagnosis`, `visual_match_or_webpage`, `pending_external_evaluation`), `recorded_at`, `recorded_by`.

## 2. Strict Data Integrity Rules
- Missing fields (such as `re_entry_interval_hours` or `pre_harvest_interval_days` when omitted from CIB&RC tables) are stored as `NULL` and rendered explicitly as `"Not verified"` — never silently filled with defaults.
- LLMs have **read-only** context access at most and **cannot** write to or mutate any treatment/dosage column.
- When no verified chemical record exists for a `(crop_id, disease_id)` pair, the engine explicitly returns `"Verified chemical recommendation unavailable."`
