import json
from pathlib import Path
from sqlalchemy.orm import Session
from core.config import settings
from kb.database import Base, engine, SessionLocal
from kb.models import (
    ApplicationInstruction,
    ApprovedPesticideLabel,
    BiologicalTreatment,
    CausalOrganism,
    ChemicalTreatment,
    Crop,
    Disease,
    DiseaseSymptom,
    OrganicTreatment,
    RegionalRecommendation,
    SafetyInstruction,
    SourceReference,
)


KB_DATA_DIR = Path(__file__).resolve().parent / "data"


def init_db() -> None:
    Base.metadata.create_all(bind=engine)


def seed_knowledge_base(db: Session | None = None) -> dict:
    init_db()
    owns_session = db is None
    if owns_session:
        db = SessionLocal()
    try:
        sources_payload = json.loads((KB_DATA_DIR / "sources_and_crops.json").read_text(encoding="utf-8"))
        diseases_payload = json.loads((KB_DATA_DIR / "diseases_and_treatments.json").read_text(encoding="utf-8"))
        kb_version = sources_payload.get("kb_version", settings.kb_version)

        # 1. Source References
        ref_map: dict[str, SourceReference] = {}
        for ref_item in sources_payload["source_references"]:
            obj = db.query(SourceReference).filter_by(ref_code=ref_item["ref_code"]).first()
            if obj is None:
                obj = SourceReference(**ref_item)
                db.add(obj)
                db.flush()
            else:
                for k, v in ref_item.items():
                    setattr(obj, k, v)
            ref_map[obj.ref_code] = obj

        # 2. Crops
        crop_map: dict[str, Crop] = {}
        for c_item in sources_payload["crops"]:
            obj = db.query(Crop).filter_by(slug=c_item["slug"]).first()
            if obj is None:
                obj = Crop(**c_item)
                db.add(obj)
                db.flush()
            else:
                for k, v in c_item.items():
                    setattr(obj, k, v)
            crop_map[obj.slug] = obj

        # 3. Approved Pesticide Labels
        label_map: dict[str, ApprovedPesticideLabel] = {}
        for lbl in sources_payload["approved_pesticide_labels"]:
            data = dict(lbl)
            ref_code = data.pop("source_ref_code")
            data["source_reference_id"] = ref_map[ref_code].id
            obj = db.query(ApprovedPesticideLabel).filter_by(
                cibrc_registration_ref=data["cibrc_registration_ref"]
            ).first()
            if obj is None:
                obj = ApprovedPesticideLabel(**data)
                db.add(obj)
                db.flush()
            else:
                for k, v in data.items():
                    setattr(obj, k, v)
            label_map[obj.cibrc_registration_ref] = obj

        # 4. Safety Instructions
        for s_item in sources_payload["safety_instructions"]:
            data = dict(s_item)
            ref_code = data.pop("source_ref_code")
            data["source_reference_id"] = ref_map[ref_code].id
            obj = db.query(SafetyInstruction).filter_by(
                toxicity_classification=data["toxicity_classification"]
            ).first()
            if obj is None:
                obj = SafetyInstruction(**data)
                db.add(obj)
            else:
                for k, v in data.items():
                    setattr(obj, k, v)

        # 5. Diseases + Symptoms + Causal Organisms + Treatments + Application + Regional
        counts = {
            "diseases": 0,
            "organic": 0,
            "biological": 0,
            "chemical": 0,
            "regional": 0,
        }
        for d_item in diseases_payload["diseases"]:
            crop_obj = crop_map[d_item["crop_slug"]]
            src_ids = [ref_map[code].id for code in d_item.get("source_ref_codes", [])]
            disease_fields = {
                "crop_id": crop_obj.id,
                "slug": d_item["slug"],
                "common_name": d_item["common_name"],
                "scientific_name": d_item["scientific_name"],
                "disease_category": d_item["disease_category"],
                "names_i18n": d_item["names_i18n"],
                "summary_i18n": d_item["summary_i18n"],
                "early_symptoms": d_item["early_symptoms"],
                "advanced_symptoms": d_item["advanced_symptoms"],
                "affected_parts": d_item["affected_parts"],
                "transmission_mechanism": d_item["transmission_mechanism"],
                "favourable_conditions": d_item["favourable_conditions"],
                "disease_lifecycle": d_item["disease_lifecycle"],
                "differential_diagnosis_notes": d_item["differential_diagnosis_notes"],
                "prevention_methods": d_item["prevention_methods"],
                "regional_occurrence": d_item["regional_occurrence"],
                "source_reference_ids": src_ids,
                "kb_version": kb_version,
                "last_verified": "2026-11-26",
            }
            d_obj = db.query(Disease).filter_by(slug=d_item["slug"]).first()
            if d_obj is None:
                d_obj = Disease(**disease_fields)
                db.add(d_obj)
                db.flush()
            else:
                for k, v in disease_fields.items():
                    setattr(d_obj, k, v)
            counts["diseases"] += 1

            # Replace symptoms & causal organisms cleanly on reseed
            db.query(DiseaseSymptom).filter_by(disease_id=d_obj.id).delete()
            for part in d_item.get("affected_parts", []):
                db.add(DiseaseSymptom(
                    disease_id=d_obj.id,
                    stage="early",
                    plant_part=part,
                    description=d_item["early_symptoms"],
                    description_i18n=d_item["summary_i18n"],
                ))
                db.add(DiseaseSymptom(
                    disease_id=d_obj.id,
                    stage="advanced",
                    plant_part=part,
                    description=d_item["advanced_symptoms"],
                    description_i18n=d_item["summary_i18n"],
                ))

            db.query(CausalOrganism).filter_by(disease_id=d_obj.id).delete()
            for co in d_item.get("causal_organisms", []):
                db.add(CausalOrganism(disease_id=d_obj.id, **co))

            # Organic treatments
            for org in d_item.get("organic_treatments", []):
                org_data = dict(org)
                ref_code = org_data.pop("source_ref_code")
                org_data["crop_id"] = crop_obj.id
                org_data["disease_id"] = d_obj.id
                org_data["source_reference_id"] = ref_map[ref_code].id
                org_data["verification_status"] = "verified"
                existing = db.query(OrganicTreatment).filter_by(record_uid=org_data["record_uid"]).first()
                if existing is None:
                    db.add(OrganicTreatment(**org_data))
                else:
                    for k, v in org_data.items():
                        setattr(existing, k, v)
                counts["organic"] += 1

            # Biological treatments
            for bio in d_item.get("biological_treatments", []):
                bio_data = dict(bio)
                ref_code = bio_data.pop("source_ref_code")
                bio_data["crop_id"] = crop_obj.id
                bio_data["disease_id"] = d_obj.id
                bio_data["source_reference_id"] = ref_map[ref_code].id
                bio_data["verification_status"] = "verified"
                existing = db.query(BiologicalTreatment).filter_by(record_uid=bio_data["record_uid"]).first()
                if existing is None:
                    db.add(BiologicalTreatment(**bio_data))
                else:
                    for k, v in bio_data.items():
                        setattr(existing, k, v)
                counts["biological"] += 1

            # Chemical treatments + Application Instructions
            for chem in d_item.get("chemical_treatments", []):
                c_data = dict(chem)
                ref_code = c_data.pop("source_ref_code")
                label_ref = c_data.pop("label_ref")
                prep = c_data.pop("preparation_procedure", "")
                equip = c_data.pop("equipment_required", "")
                timing = c_data.pop("best_timing", None)
                area = c_data.pop("area_coverage_note", None)
                calc = c_data.pop("calculation_example", None)

                lbl_obj = label_map[label_ref]
                if lbl_obj.is_banned_or_phased_out:
                    continue

                c_data["crop_id"] = crop_obj.id
                c_data["disease_id"] = d_obj.id
                c_data["label_id"] = lbl_obj.id
                c_data["source_reference_id"] = ref_map[ref_code].id
                c_data["verification_status"] = "verified"

                existing = db.query(ChemicalTreatment).filter_by(record_uid=c_data["record_uid"]).first()
                if existing is None:
                    db.add(ChemicalTreatment(**c_data))
                else:
                    for k, v in c_data.items():
                        setattr(existing, k, v)
                counts["chemical"] += 1

                app_fields = {
                    "crop_id": crop_obj.id,
                    "disease_id": d_obj.id,
                    "treatment_type": "chemical",
                    "treatment_record_uid": c_data["record_uid"],
                    "preparation_procedure": prep,
                    "equipment_required": equip,
                    "best_timing": timing,
                    "area_coverage_note": area,
                    "calculation_example": calc,
                    "instructions_i18n": {},
                    "source_reference_id": ref_map[ref_code].id,
                    "verification_status": "verified",
                }
                existing_app = db.query(ApplicationInstruction).filter_by(
                    treatment_record_uid=c_data["record_uid"]
                ).first()
                if existing_app is None:
                    db.add(ApplicationInstruction(**app_fields))
                else:
                    for k, v in app_fields.items():
                        setattr(existing_app, k, v)

            # Regional recommendations
            db.query(RegionalRecommendation).filter_by(disease_id=d_obj.id).delete()
            for reg in d_item.get("regional_recommendations", []):
                r_data = dict(reg)
                ref_code = r_data.pop("source_ref_code")
                r_data["crop_id"] = crop_obj.id
                r_data["disease_id"] = d_obj.id
                r_data["source_reference_id"] = ref_map[ref_code].id
                r_data["verification_status"] = "verified"
                db.add(RegionalRecommendation(**r_data))
                counts["regional"] += 1

        db.commit()
        return {
            "kb_version": kb_version,
            "sources": len(ref_map),
            "crops": len(crop_map),
            "labels": len(label_map),
            **counts,
        }
    finally:
        if owns_session:
            db.close()


if __name__ == "__main__":
    summary = seed_knowledge_base()
    print("Seeded PlantGuard KB:", summary)
