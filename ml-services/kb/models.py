from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
)
from sqlalchemy.orm import relationship
from kb.database import Base


def utcnow():
    return datetime.now(timezone.utc)


# 1. Crops
class Crop(Base):
    __tablename__ = "crops"

    id = Column(Integer, primary_key=True, index=True)
    slug = Column(String(64), unique=True, nullable=False, index=True)
    common_name = Column(String(128), nullable=False)
    scientific_name = Column(String(128), nullable=False)
    names_i18n = Column(JSON, nullable=False, default=dict)  # {"en": ..., "hi": ..., "bn": ...}
    major_indian_states = Column(JSON, nullable=False, default=list)
    is_supported = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime, default=utcnow, nullable=False)

    diseases = relationship("Disease", back_populates="crop")


# 12. Source References (defined early for FKs)
class SourceReference(Base):
    __tablename__ = "source_references"

    id = Column(Integer, primary_key=True, index=True)
    ref_code = Column(String(64), unique=True, nullable=False, index=True)
    title = Column(String(256), nullable=False)
    publisher = Column(String(256), nullable=False)
    authority_tier = Column(String(64), nullable=False)
    document_identifier = Column(String(128), nullable=True)
    source_url = Column(String(512), nullable=False)
    publication_date = Column(String(32), nullable=True)
    accessed_date = Column(String(32), nullable=False)
    notes = Column(Text, nullable=True)


# 2. Diseases
class Disease(Base):
    __tablename__ = "diseases"

    id = Column(Integer, primary_key=True, index=True)
    crop_id = Column(Integer, ForeignKey("crops.id"), nullable=False, index=True)
    slug = Column(String(128), unique=True, nullable=False, index=True)
    common_name = Column(String(128), nullable=False)
    scientific_name = Column(String(128), nullable=False)
    disease_category = Column(String(64), nullable=False)  # fungal, bacterial, viral, oomycete, healthy, abiotic
    names_i18n = Column(JSON, nullable=False, default=dict)
    summary_i18n = Column(JSON, nullable=False, default=dict)
    early_symptoms = Column(Text, nullable=False)
    advanced_symptoms = Column(Text, nullable=False)
    affected_parts = Column(JSON, nullable=False, default=list)
    transmission_mechanism = Column(Text, nullable=False)
    favourable_conditions = Column(Text, nullable=False)
    disease_lifecycle = Column(Text, nullable=False)
    differential_diagnosis_notes = Column(Text, nullable=False)
    prevention_methods = Column(JSON, nullable=False, default=list)
    regional_occurrence = Column(Text, nullable=False)
    source_reference_ids = Column(JSON, nullable=False, default=list)
    kb_version = Column(String(64), nullable=False)
    last_verified = Column(String(32), nullable=False)

    crop = relationship("Crop", back_populates="diseases")
    symptoms = relationship("DiseaseSymptom", back_populates="disease")
    causal_organisms = relationship("CausalOrganism", back_populates="disease")


# 3. Image Datasets
class ImageDataset(Base):
    __tablename__ = "image_datasets"

    id = Column(Integer, primary_key=True, index=True)
    slug = Column(String(64), unique=True, nullable=False)
    name = Column(String(256), nullable=False)
    origin = Column(String(256), nullable=False)
    source_url = Column(String(512), nullable=False)
    license = Column(String(128), nullable=False)
    crop_coverage = Column(JSON, nullable=False, default=list)
    disease_coverage = Column(JSON, nullable=False, default=list)
    image_count = Column(Integer, nullable=False, default=0)
    collection_conditions = Column(String(256), nullable=False)
    annotation_quality = Column(String(256), nullable=False)
    manifest_sha256 = Column(String(128), nullable=True)
    ingested_at = Column(DateTime, default=utcnow, nullable=False)


# 4. Disease Symptoms
class DiseaseSymptom(Base):
    __tablename__ = "disease_symptoms"

    id = Column(Integer, primary_key=True, index=True)
    disease_id = Column(Integer, ForeignKey("diseases.id"), nullable=False, index=True)
    stage = Column(String(32), nullable=False)  # early, advanced, visual_cue
    plant_part = Column(String(64), nullable=False)
    description = Column(Text, nullable=False)
    description_i18n = Column(JSON, nullable=False, default=dict)

    disease = relationship("Disease", back_populates="symptoms")


# 5. Causal Organisms
class CausalOrganism(Base):
    __tablename__ = "causal_organisms"

    id = Column(Integer, primary_key=True, index=True)
    disease_id = Column(Integer, ForeignKey("diseases.id"), nullable=False, index=True)
    scientific_name = Column(String(128), nullable=False)
    organism_type = Column(String(64), nullable=False)
    taxonomy_notes = Column(Text, nullable=True)
    survival_and_spread = Column(Text, nullable=True)

    disease = relationship("Disease", back_populates="causal_organisms")


# 6. Organic Treatments
class OrganicTreatment(Base):
    __tablename__ = "organic_treatments"

    id = Column(Integer, primary_key=True, index=True)
    record_uid = Column(String(64), unique=True, nullable=False, index=True)
    crop_id = Column(Integer, ForeignKey("crops.id"), nullable=False, index=True)
    disease_id = Column(Integer, ForeignKey("diseases.id"), nullable=False, index=True)
    treatment_category = Column(String(64), nullable=False)  # botanical, cultural, ipm, soil_management
    product_or_practice = Column(String(256), nullable=False)
    product_i18n = Column(JSON, nullable=False, default=dict)
    formulation = Column(String(128), nullable=True)
    dosage_value = Column(String(64), nullable=True)
    dosage_unit = Column(String(64), nullable=True)
    water_volume = Column(String(128), nullable=True)
    application_method = Column(Text, nullable=False)
    frequency = Column(String(128), nullable=True)
    interval_days = Column(String(64), nullable=True)
    limitations = Column(Text, nullable=False)
    compatibility_safety = Column(Text, nullable=False)
    geographical_applicability = Column(String(256), nullable=False)
    source_reference_id = Column(Integer, ForeignKey("source_references.id"), nullable=False)
    source_publication_date = Column(String(32), nullable=True)
    last_verified = Column(String(32), nullable=False)
    verification_status = Column(String(32), nullable=False, default="verified")


# 7. Biological Treatments
class BiologicalTreatment(Base):
    __tablename__ = "biological_treatments"

    id = Column(Integer, primary_key=True, index=True)
    record_uid = Column(String(64), unique=True, nullable=False, index=True)
    crop_id = Column(Integer, ForeignKey("crops.id"), nullable=False, index=True)
    disease_id = Column(Integer, ForeignKey("diseases.id"), nullable=False, index=True)
    bioagent_name = Column(String(256), nullable=False)
    formulation = Column(String(128), nullable=True)
    dosage_value = Column(String(64), nullable=True)
    dosage_unit = Column(String(64), nullable=True)
    water_volume_or_carrier = Column(String(128), nullable=True)
    application_method = Column(Text, nullable=False)
    frequency = Column(String(128), nullable=True)
    interval_days = Column(String(64), nullable=True)
    limitations = Column(Text, nullable=False)
    compatibility_restrictions = Column(Text, nullable=False)
    geographical_applicability = Column(String(256), nullable=False)
    source_reference_id = Column(Integer, ForeignKey("source_references.id"), nullable=False)
    source_publication_date = Column(String(32), nullable=True)
    last_verified = Column(String(32), nullable=False)
    verification_status = Column(String(32), nullable=False, default="verified")


# 9. Approved Pesticide Labels
class ApprovedPesticideLabel(Base):
    __tablename__ = "approved_pesticide_labels"

    id = Column(Integer, primary_key=True, index=True)
    cibrc_registration_ref = Column(String(128), unique=True, nullable=False)
    active_ingredient = Column(String(128), nullable=False)
    formulation = Column(String(128), nullable=False)
    concentration = Column(String(64), nullable=False)
    toxicity_label_color = Column(String(32), nullable=False)  # Green, Blue, Yellow, Red
    toxicity_category = Column(String(64), nullable=False)
    approved_crops_json = Column(JSON, nullable=False, default=list)
    is_banned_or_phased_out = Column(Boolean, nullable=False, default=False)
    regulatory_notes = Column(Text, nullable=True)
    source_reference_id = Column(Integer, ForeignKey("source_references.id"), nullable=False)
    publication_date = Column(String(32), nullable=True)
    last_verified = Column(String(32), nullable=False)
    verification_status = Column(String(32), nullable=False, default="verified")


# 8. Chemical Treatments
class ChemicalTreatment(Base):
    __tablename__ = "chemical_treatments"

    id = Column(Integer, primary_key=True, index=True)
    record_uid = Column(String(64), unique=True, nullable=False, index=True)
    crop_id = Column(Integer, ForeignKey("crops.id"), nullable=False, index=True)
    disease_id = Column(Integer, ForeignKey("diseases.id"), nullable=False, index=True)
    label_id = Column(Integer, ForeignKey("approved_pesticide_labels.id"), nullable=False)
    active_ingredient = Column(String(128), nullable=False)
    registered_formulation = Column(String(128), nullable=False)
    formulation_concentration = Column(String(64), nullable=False)
    approved_crop_text = Column(String(128), nullable=False)
    approved_target_text = Column(String(256), nullable=False)
    dosage_value = Column(String(64), nullable=False)
    dosage_unit = Column(String(64), nullable=False)
    dose_basis = Column(String(32), nullable=False)  # per_hectare, per_acre, per_litre, per_plant
    water_volume = Column(String(128), nullable=True)
    application_method = Column(Text, nullable=False)
    num_applications = Column(String(64), nullable=True)
    interval_days = Column(String(64), nullable=True)
    pre_harvest_interval_days = Column(String(64), nullable=True)  # NULL => Not verified
    re_entry_interval_hours = Column(String(64), nullable=True)    # NULL => Not verified
    max_application_limit = Column(String(128), nullable=True)
    toxicity_classification = Column(String(64), nullable=False)
    environmental_precautions = Column(Text, nullable=False)
    compatibility_restrictions = Column(Text, nullable=False)
    geographical_applicability = Column(String(256), nullable=False)
    source_reference_id = Column(Integer, ForeignKey("source_references.id"), nullable=False)
    source_publication_date = Column(String(32), nullable=True)
    last_verified = Column(String(32), nullable=False)
    verification_status = Column(String(32), nullable=False, default="verified")


# 10. Application Instructions
class ApplicationInstruction(Base):
    __tablename__ = "application_instructions"

    id = Column(Integer, primary_key=True, index=True)
    crop_id = Column(Integer, ForeignKey("crops.id"), nullable=False, index=True)
    disease_id = Column(Integer, ForeignKey("diseases.id"), nullable=False, index=True)
    treatment_type = Column(String(32), nullable=False)  # organic, biological, chemical
    treatment_record_uid = Column(String(64), nullable=False, index=True)
    preparation_procedure = Column(Text, nullable=False)
    equipment_required = Column(String(256), nullable=False)
    best_timing = Column(String(256), nullable=True)
    area_coverage_note = Column(String(256), nullable=True)
    calculation_example = Column(Text, nullable=True)
    instructions_i18n = Column(JSON, nullable=False, default=dict)
    source_reference_id = Column(Integer, ForeignKey("source_references.id"), nullable=False)
    verification_status = Column(String(32), nullable=False, default="verified")


# 11. Safety Instructions
class SafetyInstruction(Base):
    __tablename__ = "safety_instructions"

    id = Column(Integer, primary_key=True, index=True)
    toxicity_classification = Column(String(64), unique=True, nullable=False)
    gloves_required = Column(String(256), nullable=False)
    mask_or_respirator = Column(String(256), nullable=False)
    protective_clothing = Column(String(256), nullable=False)
    eye_protection = Column(String(256), nullable=False)
    wind_drift_precaution = Column(Text, nullable=False)
    water_source_precaution = Column(Text, nullable=False)
    children_livestock_precaution = Column(Text, nullable=False)
    storage_instruction = Column(Text, nullable=False)
    container_disposal = Column(Text, nullable=False)
    environmental_precautions = Column(Text, nullable=False)
    safety_i18n = Column(JSON, nullable=False, default=dict)
    source_reference_id = Column(Integer, ForeignKey("source_references.id"), nullable=False)


# 13. Regional Recommendations
class RegionalRecommendation(Base):
    __tablename__ = "regional_recommendations"

    id = Column(Integer, primary_key=True, index=True)
    crop_id = Column(Integer, ForeignKey("crops.id"), nullable=False, index=True)
    disease_id = Column(Integer, ForeignKey("diseases.id"), nullable=False, index=True)
    state = Column(String(64), nullable=False, index=True)
    district_or_zone = Column(String(128), nullable=True)
    season = Column(String(64), nullable=True)
    growth_stage = Column(String(64), nullable=True)
    advisory_summary = Column(Text, nullable=False)
    recommended_varieties = Column(JSON, nullable=False, default=list)
    advisory_i18n = Column(JSON, nullable=False, default=dict)
    source_reference_id = Column(Integer, ForeignKey("source_references.id"), nullable=False)
    last_verified = Column(String(32), nullable=False)
    verification_status = Column(String(32), nullable=False, default="verified")


# 14. Model Versions
class ModelVersion(Base):
    __tablename__ = "model_versions"

    id = Column(Integer, primary_key=True, index=True)
    stage = Column(String(64), nullable=False, index=True)
    architecture = Column(String(64), nullable=False)
    version_tag = Column(String(64), nullable=False)
    weights_path = Column(String(512), nullable=False)
    weights_sha256 = Column(String(128), nullable=False)
    training_dataset_manifest = Column(String(512), nullable=False)
    metrics_json = Column(JSON, nullable=False, default=dict)
    calibration_json = Column(JSON, nullable=False, default=dict)
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime, default=utcnow, nullable=False)


# 15. Prediction Records
class PredictionRecord(Base):
    __tablename__ = "prediction_records"

    id = Column(Integer, primary_key=True, index=True)
    request_uuid = Column(String(64), unique=True, nullable=False, index=True)
    image_sha256 = Column(String(128), nullable=False, index=True)
    quality_passed = Column(Boolean, nullable=False)
    plant_status = Column(String(32), nullable=True)
    crop_slug = Column(String(64), nullable=True)
    health_status = Column(String(32), nullable=True)
    disease_slug = Column(String(128), nullable=True)
    pipeline_outcome = Column(String(64), nullable=False)
    calibrated_confidence = Column(Float, nullable=True)
    ood_score = Column(Float, nullable=True)
    farmer_context_json = Column(JSON, nullable=True)
    model_version_tag = Column(String(64), nullable=True)
    kb_version = Column(String(64), nullable=False)
    created_at = Column(DateTime, default=utcnow, nullable=False)


# Benchmark Comparison Tables (Section 10)
class BenchmarkImage(Base):
    __tablename__ = "benchmark_images"

    id = Column(Integer, primary_key=True, index=True)
    external_image_id = Column(String(128), unique=True, nullable=False, index=True)
    image_path = Column(String(512), nullable=False)
    source_dataset = Column(String(128), nullable=False)
    expert_crop = Column(String(64), nullable=False)
    expert_disease_canonical = Column(String(128), nullable=False)
    expert_verified = Column(Boolean, nullable=False, default=False)
    notes = Column(Text, nullable=True)


class ComparisonPrediction(Base):
    __tablename__ = "comparison_predictions"

    id = Column(Integer, primary_key=True, index=True)
    benchmark_image_id = Column(Integer, ForeignKey("benchmark_images.id"), nullable=False, index=True)
    tool_name = Column(String(32), nullable=False, index=True)  # plantguard_ai, plantix, google_lens
    raw_crop_output = Column(String(128), nullable=True)
    raw_disease_output = Column(String(256), nullable=True)
    normalized_crop = Column(String(64), nullable=True)
    normalized_disease = Column(String(128), nullable=True)
    scientific_name = Column(String(128), nullable=True)
    confidence = Column(Float, nullable=True)
    top_k_diseases = Column(JSON, nullable=False, default=list)
    result_type = Column(String(64), nullable=False, default="formal_diagnosis")
    recorded_at = Column(DateTime, default=utcnow, nullable=False)
    recorded_by = Column(String(64), nullable=False, default="system")
