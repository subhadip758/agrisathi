from typing import Any, Dict, List, Optional
from sqlalchemy.orm import Session
from advisory.i18n import TRANSLATIONS, t
from kb.models import (
    ApplicationInstruction,
    ApprovedPesticideLabel,
    BiologicalTreatment,
    CausalOrganism,
    ChemicalTreatment,
    Crop,
    Disease,
    OrganicTreatment,
    RegionalRecommendation,
    SafetyInstruction,
    SourceReference,
)


def _localize_field(i18n_dict: Optional[dict], lang: str, fallback: str) -> str:
    if isinstance(i18n_dict, dict) and i18n_dict.get(lang):
        return i18n_dict[lang]
    if isinstance(i18n_dict, dict) and i18n_dict.get("en"):
        return i18n_dict["en"]
    return fallback


def _collect_sources(db: Session, source_ids: List[int]) -> List[dict]:
    if not source_ids:
        return []
    unique_ids = sorted(set(i for i in source_ids if i is not None))
    rows = db.query(SourceReference).filter(SourceReference.id.in_(unique_ids)).all()
    return [
        {
            "id": r.id,
            "ref_code": r.ref_code,
            "title": r.title,
            "publisher": r.publisher,
            "authority_tier": r.authority_tier,
            "document_identifier": r.document_identifier,
            "source_url": r.source_url,
            "publication_date": r.publication_date,
            "accessed_date": r.accessed_date,
        }
        for r in rows
    ]


def _build_context_notes(disease: Disease, context: Optional[Dict[str, Any]], lang: str = "en") -> List[str]:
    if not context:
        return []
    notes: List[str] = []
    rainfall = (context.get("recent_rainfall") or "").lower()
    irrigation = (context.get("irrigation_pattern") or "").lower()
    days_since = context.get("days_since_last_treatment")
    recent_pest = context.get("recent_pesticide")

    if rainfall in {"moderate", "heavy"} and disease.disease_category in {"fungal", "oomycete", "bacterial"}:
        notes.append(t(lang, "ctx_rain"))
    if "overhead" in irrigation or "sprinkler" in irrigation:
        notes.append(t(lang, "ctx_overhead"))
    if recent_pest and str(recent_pest).strip().lower() not in {"", "none", "no"}:
        if days_since is not None and isinstance(days_since, (int, float)) and days_since < 7:
            notes.append(t(lang, "ctx_bio_gap").format(recent_pest=recent_pest, days_since=days_since))
        else:
            notes.append(t(lang, "ctx_rotate_moa").format(recent_pest=recent_pest))
    if context.get("growth_stage"):
        notes.append(t(lang, "ctx_growth_phi").format(growth_stage=context["growth_stage"]))
    return notes


def build_treatment_advisory(
    db: Session,
    disease_slug: str,
    confidence: Optional[float],
    uncertainty_note: Optional[str],
    lang: str = "en",
    farmer_context: Optional[Dict[str, Any]] = None,
    allow_chemical: bool = True,
) -> Dict[str, Any]:
    """
    Deterministic retrieval engine grounded strictly in verified SQLAlchemy KB tables.
    Never invents dosages, PHI, REI, or sources.
    """
    lang = lang if lang in {"en", "hi", "bn"} else "en"
    nv = t(lang, "not_verified")

    disease: Optional[Disease] = db.query(Disease).filter_by(slug=disease_slug).first()
    if disease is None:
        return {
            "found": False,
            "message": t(lang, "unknown_disease"),
            "references": [],
        }

    crop: Crop = db.query(Crop).filter_by(id=disease.crop_id).first()
    causal = db.query(CausalOrganism).filter_by(disease_id=disease.id).all()
    organics = db.query(OrganicTreatment).filter_by(disease_id=disease.id).all()
    biologicals = db.query(BiologicalTreatment).filter_by(disease_id=disease.id).all()

    chemicals: List[ChemicalTreatment] = []
    if allow_chemical and disease.disease_category != "healthy":
        raw_chems = db.query(ChemicalTreatment).filter_by(disease_id=disease.id).all()
        for ch in raw_chems:
            lbl = db.query(ApprovedPesticideLabel).filter_by(id=ch.label_id).first()
            if lbl and not lbl.is_banned_or_phased_out and ch.verification_status == "verified":
                chemicals.append(ch)

    # Regional recommendations (filter by state if provided)
    reg_query = db.query(RegionalRecommendation).filter_by(disease_id=disease.id)
    all_regional = reg_query.all()
    state_filter = (farmer_context or {}).get("state")
    if state_filter:
        matched_reg = [r for r in all_regional if r.state.lower() == str(state_filter).strip().lower()]
        regional = matched_reg if matched_reg else all_regional
    else:
        regional = all_regional

    source_ids: List[int] = list(disease.source_reference_ids or [])
    for o in organics:
        source_ids.append(o.source_reference_id)
    for b in biologicals:
        source_ids.append(b.source_reference_id)
    for c in chemicals:
        source_ids.append(c.source_reference_id)
    for r in regional:
        source_ids.append(r.source_reference_id)

    # Format Organic & Biological options
    organic_list = []
    for o in organics:
        organic_list.append({
            "record_uid": o.record_uid,
            "category": o.treatment_category,
            "product_or_practice": _localize_field(o.product_i18n, lang, o.product_or_practice),
            "product_canonical": o.product_or_practice,
            "formulation": o.formulation or nv,
            "dosage": f"{o.dosage_value} {o.dosage_unit}".strip() if o.dosage_value else t(lang, "cultural_practice"),
            "water_volume": o.water_volume or nv,
            "application_method": o.application_method,
            "frequency": o.frequency or nv,
            "interval_days": o.interval_days or nv,
            "limitations": o.limitations,
            "compatibility_safety": o.compatibility_safety,
            "geographical_applicability": o.geographical_applicability,
            "verification_status": o.verification_status,
            "last_verified": o.last_verified,
            "source_reference_id": o.source_reference_id,
        })

    biological_list = []
    for b in biologicals:
        biological_list.append({
            "record_uid": b.record_uid,
            "bioagent_name": b.bioagent_name,
            "formulation": b.formulation or nv,
            "dosage": f"{b.dosage_value} {b.dosage_unit}".strip() if b.dosage_value else nv,
            "water_volume_or_carrier": b.water_volume_or_carrier or nv,
            "application_method": b.application_method,
            "frequency": b.frequency or nv,
            "interval_days": b.interval_days or nv,
            "limitations": b.limitations,
            "compatibility_restrictions": b.compatibility_restrictions,
            "geographical_applicability": b.geographical_applicability,
            "verification_status": b.verification_status,
            "last_verified": b.last_verified,
            "source_reference_id": b.source_reference_id,
        })

    # Format Chemical options + Application & Safety details
    chemical_list = []
    safety_classes = set()
    for c in chemicals:
        lbl = db.query(ApprovedPesticideLabel).filter_by(id=c.label_id).first()
        app_inst = db.query(ApplicationInstruction).filter_by(treatment_record_uid=c.record_uid).first()
        safety_classes.add(c.toxicity_classification)
        chemical_list.append({
            "record_uid": c.record_uid,
            "cibrc_registration_ref": lbl.cibrc_registration_ref if lbl else nv,
            "active_ingredient": c.active_ingredient,
            "registered_formulation": c.registered_formulation,
            "formulation_concentration": c.formulation_concentration,
            "approved_crop": c.approved_crop_text,
            "approved_target": c.approved_target_text,
            "dosage_value": c.dosage_value,
            "dosage_unit": c.dosage_unit,
            "dose_basis": c.dose_basis,
            "water_volume": c.water_volume or nv,
            "application_method": c.application_method,
            "num_applications": c.num_applications or nv,
            "interval_days": c.interval_days or nv,
            "pre_harvest_interval": c.pre_harvest_interval_days if c.pre_harvest_interval_days else nv,
            "re_entry_interval": c.re_entry_interval_hours if c.re_entry_interval_hours else nv,
            "max_application_limit": c.max_application_limit or nv,
            "toxicity_classification": c.toxicity_classification,
            "toxicity_label_color": lbl.toxicity_label_color if lbl else nv,
            "environmental_precautions": c.environmental_precautions,
            "compatibility_restrictions": c.compatibility_restrictions,
            "geographical_applicability": c.geographical_applicability,
            "verification_status": c.verification_status,
            "last_verified": c.last_verified,
            "source_reference_id": c.source_reference_id,
            "application_details": {
                "preparation_procedure": app_inst.preparation_procedure if app_inst else nv,
                "equipment_required": app_inst.equipment_required if app_inst else nv,
                "best_timing": (app_inst.best_timing or nv) if app_inst else nv,
                "area_coverage_note": (app_inst.area_coverage_note or nv) if app_inst else nv,
                "calculation_example": (app_inst.calculation_example or nv) if app_inst else nv,
            },
        })

    # Safety instructions (for chemical toxicity classes; or general agricultural safety if non-chemical)
    safety_rows = []
    if safety_classes:
        safety_rows = db.query(SafetyInstruction).filter(
            SafetyInstruction.toxicity_classification.in_(list(safety_classes))
        ).all()
        for s in safety_rows:
            source_ids.append(s.source_reference_id)

    safety_list = [
        {
            "toxicity_classification": s.toxicity_classification,
            "gloves": s.gloves_required,
            "mask_or_respirator": s.mask_or_respirator,
            "protective_clothing": s.protective_clothing,
            "eye_protection": s.eye_protection,
            "wind_drift_precaution": s.wind_drift_precaution,
            "water_source_precaution": s.water_source_precaution,
            "children_livestock_precaution": s.children_livestock_precaution,
            "storage_instruction": s.storage_instruction,
            "container_disposal": s.container_disposal,
            "environmental_precautions": s.environmental_precautions,
            "localized_summary": _localize_field(s.safety_i18n, lang, ""),
        }
        for s in safety_rows
    ]

    # Localized UI headings
    headings = TRANSLATIONS[lang]["sections"]
    crop_name_loc = _localize_field(crop.names_i18n, lang, crop.common_name)
    disease_name_loc = _localize_field(disease.names_i18n, lang, disease.common_name)
    summary_loc = _localize_field(disease.summary_i18n, lang, disease.early_symptoms)

    context_notes = _build_context_notes(disease, farmer_context, lang=lang)

    instruction_sheet = {
        "language": lang,
        "headings": headings,
        "A_diagnosis": {
            "crop_affected": crop_name_loc,
            "crop_scientific_name": crop.scientific_name,
            "disease_identified": disease_name_loc,
            "disease_scientific_name": disease.scientific_name,
            "disease_category": disease.disease_category,
            "summary": summary_loc,
            "confidence": round(confidence, 4) if confidence is not None else None,
            "uncertainty_note": uncertainty_note,
            "early_symptoms": disease.early_symptoms,
            "advanced_symptoms": disease.advanced_symptoms,
            "affected_parts": disease.affected_parts,
            "transmission_mechanism": disease.transmission_mechanism,
            "favourable_conditions": disease.favourable_conditions,
            "disease_lifecycle": disease.disease_lifecycle,
            "differential_diagnosis_notes": disease.differential_diagnosis_notes,
            "causal_organisms": [
                {
                    "scientific_name": co.scientific_name,
                    "organism_type": co.organism_type,
                    "survival_and_spread": co.survival_and_spread,
                }
                for co in causal
            ],
        },
        "B_treatment": {
            "organic_options": organic_list,
            "biological_options": biological_list,
            "chemical_options": chemical_list,
            "chemical_availability_status": (
                "verified_available"
                if chemical_list
                else ("not_applicable_healthy" if disease.disease_category == "healthy" else t(lang, "no_verified_chemical"))
            ),
            "preventive_alternatives": disease.prevention_methods,
        },
        "C_dosage": [
            {
                "product": c["registered_formulation"],
                "active_ingredient": c["active_ingredient"],
                "exact_verified_dosage": f"{c['dosage_value']} ({c['dose_basis']})",
                "formulation_strength": c["formulation_concentration"],
                "water_quantity": c["water_volume"],
                "area_covered": c["application_details"]["area_coverage_note"],
                "calculation_example": c["application_details"]["calculation_example"],
            }
            for c in chemical_list
        ],
        "D_application": [
            {
                "product": c["registered_formulation"],
                "preparation_procedure": c["application_details"]["preparation_procedure"],
                "equipment_required": c["application_details"]["equipment_required"],
                "application_method": c["application_method"],
                "best_timing": c["application_details"]["best_timing"],
                "frequency": c["num_applications"],
                "interval_between_applications": c["interval_days"],
                "max_applications": c["max_application_limit"],
            }
            for c in chemical_list
        ],
        "E_safety": safety_list,
        "F_harvest_and_monitoring": {
            "chemical_waiting_periods": [
                {
                    "product": c["registered_formulation"],
                    "pre_harvest_interval": c["pre_harvest_interval"],
                    "re_entry_interval": c["re_entry_interval"],
                }
                for c in chemical_list
            ],
            "symptoms_to_monitor": t(lang, "monitor_default"),
            "when_to_reassess": t(lang, "reassess_default"),
            "when_to_contact_expert": t(lang, "expert_default"),
        },
        "regional_advisories": [
            {
                "state": r.state,
                "district_or_zone": r.district_or_zone,
                "season": r.season,
                "growth_stage": r.growth_stage,
                "advisory_summary": r.advisory_summary,
                "recommended_varieties": r.recommended_varieties,
                "last_verified": r.last_verified,
                "source_reference_id": r.source_reference_id,
            }
            for r in regional
        ],
        "context_notes": context_notes,
    }

    return {
        "found": True,
        "disease_slug": disease.slug,
        "crop_slug": crop.slug,
        "kb_version": disease.kb_version,
        "last_verified": disease.last_verified,
        "instruction_sheet": instruction_sheet,
        "references": _collect_sources(db, source_ids),
    }
