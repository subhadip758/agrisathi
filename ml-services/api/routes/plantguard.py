import json
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel
from sqlalchemy.orm import Session

from advisory.engine import build_treatment_advisory
from core.config import settings
from evaluation.comparison import (
    compute_pairwise_agreement,
    compute_tool_metrics,
    load_synonyms,
    normalize_crop_name,
    normalize_disease_name,
)
from followup.comparator import compare_followup_images
from kb.database import get_db
from kb.models import (
    BenchmarkImage,
    ComparisonPrediction,
    Crop,
    Disease,
    ImageDataset,
    ModelVersion,
    SourceReference,
)
from pipeline.inference import get_engine


router = APIRouter(prefix="/api/v1", tags=["PlantGuard AI"])


class ComparisonImportItem(BaseModel):
    external_image_id: str
    tool_name: str  # "plantix" or "google_lens"
    raw_crop_output: Optional[str] = None
    raw_disease_output: Optional[str] = None
    scientific_name: Optional[str] = None
    confidence: Optional[float] = None
    top_k_diseases: List[str] = []
    result_type: str = "formal_diagnosis"  # or "visual_match_or_webpage"
    recorded_by: str = "researcher"


def _parse_context(context_json: Optional[str]) -> Optional[Dict[str, Any]]:
    if not context_json or not context_json.strip():
        return None
    try:
        parsed = json.loads(context_json)
        if not isinstance(parsed, dict):
            raise ValueError("context_json must be a JSON object")
        return parsed
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid context_json: {exc}") from exc


@router.post("/diagnose")
async def diagnose_image(
    image: UploadFile = File(...),
    lang: str = Form("en"),
    context_json: Optional[str] = Form(None),
    db: Session = Depends(get_db),
):
    img_bytes = await image.read()
    if not img_bytes:
        raise HTTPException(status_code=400, detail="Empty image upload.")
    context = _parse_context(context_json)
    engine = get_engine()
    if not engine.is_ready():
        raise HTTPException(status_code=503, detail="ML inference models are not yet trained/loaded.")
    return engine.diagnose_bytes(db, img_bytes, lang=lang, farmer_context=context)


@router.post("/diagnose/multi-view")
async def diagnose_multi_view(
    closeup_leaf: UploadFile = File(...),
    whole_plant: Optional[UploadFile] = File(None),
    leaf_underside: Optional[UploadFile] = File(None),
    lang: str = Form("en"),
    context_json: Optional[str] = Form(None),
    db: Session = Depends(get_db),
):
    views = []
    c_bytes = await closeup_leaf.read()
    if not c_bytes:
        raise HTTPException(status_code=400, detail="closeup_leaf image is empty.")
    views.append(("closeup_leaf", c_bytes))

    if whole_plant is not None:
        w_bytes = await whole_plant.read()
        if w_bytes:
            views.append(("whole_plant", w_bytes))
    if leaf_underside is not None:
        u_bytes = await leaf_underside.read()
        if u_bytes:
            views.append(("leaf_underside", u_bytes))

    context = _parse_context(context_json)
    engine = get_engine()
    if not engine.is_ready():
        raise HTTPException(status_code=503, detail="ML inference models are not yet trained/loaded.")
    return engine.diagnose_multi_view(db, views, lang=lang, farmer_context=context)


@router.post("/followup/compare")
async def followup_compare(
    baseline_image: UploadFile = File(...),
    followup_image: UploadFile = File(...),
    days_elapsed: Optional[int] = Form(None),
    treatment_applied: Optional[str] = Form(None),
    lang: str = Form("en"),
):
    b_bytes = await baseline_image.read()
    f_bytes = await followup_image.read()
    if not b_bytes or not f_bytes:
        raise HTTPException(status_code=400, detail="Both baseline_image and followup_image are required.")
    return compare_followup_images(
        b_bytes, f_bytes, days_elapsed=days_elapsed, treatment_applied=treatment_applied, lang=lang
    )


@router.get("/kb/crops")
def list_crops(lang: str = "en", db: Session = Depends(get_db)):
    crops = db.query(Crop).order_by(Crop.common_name).all()
    out = []
    for c in crops:
        dis_count = db.query(Disease).filter_by(crop_id=c.id).count()
        out.append({
            "slug": c.slug,
            "name": (c.names_i18n or {}).get(lang, c.common_name),
            "common_name": c.common_name,
            "scientific_name": c.scientific_name,
            "major_indian_states": c.major_indian_states,
            "disease_record_count": dis_count,
            "is_supported": c.is_supported,
        })
    return {"kb_version": settings.kb_version, "crops": out}


@router.get("/kb/diseases/{crop_slug}")
def list_crop_diseases(crop_slug: str, lang: str = "en", state: Optional[str] = None, db: Session = Depends(get_db)):
    crop = db.query(Crop).filter_by(slug=crop_slug).first()
    if crop is None:
        raise HTTPException(status_code=404, detail=f"Crop '{crop_slug}' not found.")
    diseases = db.query(Disease).filter_by(crop_id=crop.id).all()
    items = []
    for d in diseases:
        adv = build_treatment_advisory(
            db, d.slug, confidence=None, uncertainty_note=None, lang=lang,
            farmer_context={"state": state} if state else None,
            allow_chemical=(d.disease_category != "healthy"),
        )
        items.append(adv)
    return {"crop_slug": crop_slug, "count": len(items), "diseases": items}


@router.get("/kb/datasets")
def list_datasets(db: Session = Depends(get_db)):
    rows = db.query(ImageDataset).all()
    return {
        "datasets": [
            {
                "slug": r.slug,
                "name": r.name,
                "origin": r.origin,
                "source_url": r.source_url,
                "license": r.license,
                "crop_coverage": r.crop_coverage,
                "disease_coverage": r.disease_coverage,
                "image_count": r.image_count,
                "collection_conditions": r.collection_conditions,
                "annotation_quality": r.annotation_quality,
            }
            for r in rows
        ]
    }


@router.get("/kb/models")
def list_models(db: Session = Depends(get_db)):
    rows = db.query(ModelVersion).order_by(ModelVersion.stage, ModelVersion.id).all()
    return {
        "models": [
            {
                "id": r.id,
                "stage": r.stage,
                "architecture": r.architecture,
                "version_tag": r.version_tag,
                "is_active": r.is_active,
                "metrics": r.metrics_json,
                "calibration": r.calibration_json,
                "weights_sha256": r.weights_sha256,
            }
            for r in rows
        ]
    }


@router.get("/kb/sources")
def list_sources(db: Session = Depends(get_db)):
    rows = db.query(SourceReference).all()
    return {
        "sources": [
            {
                "ref_code": r.ref_code,
                "title": r.title,
                "publisher": r.publisher,
                "authority_tier": r.authority_tier,
                "document_identifier": r.document_identifier,
                "source_url": r.source_url,
                "publication_date": r.publication_date,
                "accessed_date": r.accessed_date,
                "notes": r.notes,
            }
            for r in rows
        ]
    }


@router.get("/comparison/synonyms")
def get_synonyms():
    return load_synonyms()


@router.post("/comparison/import")
def import_external_predictions(items: List[ComparisonImportItem], db: Session = Depends(get_db)):
    """
    Imports externally observed Plantix / Google Lens predictions recorded by a researcher.
    Never scrapes or fabricates external tool outputs.
    """
    synonyms = load_synonyms()
    imported = 0
    for item in items:
        if item.tool_name not in {"plantix", "google_lens"}:
            raise HTTPException(status_code=400, detail=f"Unsupported external tool_name '{item.tool_name}'.")
        img = db.query(BenchmarkImage).filter_by(external_image_id=item.external_image_id).first()
        if img is None:
            raise HTTPException(status_code=404, detail=f"Benchmark image '{item.external_image_id}' not found.")

        norm_crop = normalize_crop_name(item.raw_crop_output, synonyms)
        norm_dis = normalize_disease_name(item.raw_disease_output, crop_hint=norm_crop, synonyms=synonyms)
        norm_topk = [normalize_disease_name(d, crop_hint=norm_crop, synonyms=synonyms) for d in item.top_k_diseases]

        existing = db.query(ComparisonPrediction).filter_by(
            benchmark_image_id=img.id, tool_name=item.tool_name
        ).first()
        fields = {
            "benchmark_image_id": img.id,
            "tool_name": item.tool_name,
            "raw_crop_output": item.raw_crop_output,
            "raw_disease_output": item.raw_disease_output,
            "normalized_crop": norm_crop,
            "normalized_disease": norm_dis,
            "scientific_name": item.scientific_name,
            "confidence": item.confidence,
            "top_k_diseases": norm_topk,
            "result_type": item.result_type,
            "recorded_by": item.recorded_by,
        }
        if existing is None:
            db.add(ComparisonPrediction(**fields))
        else:
            for k, v in fields.items():
                setattr(existing, k, v)
        imported += 1
    db.commit()
    return {"imported_count": imported}


@router.post("/comparison/evaluate-model")
def evaluate_plantguard_on_benchmark(limit: int = 200, db: Session = Depends(get_db)):
    engine = get_engine()
    if not engine.is_ready():
        raise HTTPException(status_code=503, detail="ML inference models are not loaded.")
    imgs = db.query(BenchmarkImage).limit(limit).all()
    evaluated = 0
    for img in imgs:
        from pathlib import Path
        p = Path(img.image_path)
        if not p.exists():
            continue
        res = engine.diagnose_bytes(db, p.read_bytes(), lang="en")
        crop_out = (res.get("stage_c_crop") or {}).get("crop_slug") or res["pipeline_outcome"]
        dis_stage = res.get("stage_e_disease") or {}
        dis_out = dis_stage.get("disease_slug") or res["pipeline_outcome"]
        conf = dis_stage.get("confidence") or (res.get("stage_c_crop") or {}).get("confidence")
        topk = [a["disease_slug"] for a in dis_stage.get("alternatives", [])] if dis_stage.get("alternatives") else [dis_out]

        existing = db.query(ComparisonPrediction).filter_by(
            benchmark_image_id=img.id, tool_name="plantguard_ai"
        ).first()
        fields = {
            "benchmark_image_id": img.id,
            "tool_name": "plantguard_ai",
            "raw_crop_output": crop_out,
            "raw_disease_output": dis_out,
            "normalized_crop": crop_out,
            "normalized_disease": dis_out,
            "scientific_name": dis_stage.get("scientific_name"),
            "confidence": conf,
            "top_k_diseases": topk,
            "result_type": "formal_diagnosis",
            "recorded_by": "plantguard_inference",
        }
        if existing is None:
            db.add(ComparisonPrediction(**fields))
        else:
            for k, v in fields.items():
                setattr(existing, k, v)
        evaluated += 1
    db.commit()
    return {"evaluated_count": evaluated}


@router.get("/comparison/benchmark")
def get_benchmark_summary(limit: int = 50, db: Session = Depends(get_db)):
    imgs = db.query(BenchmarkImage).all()
    rows_view = []
    tool_rows = {"plantguard_ai": [], "plantix": [], "google_lens": []}

    for idx, img in enumerate(imgs):
        preds = {
            p.tool_name: p
            for p in db.query(ComparisonPrediction).filter_by(benchmark_image_id=img.id).all()
        }
        for tname in tool_rows:
            tool_rows[tname].append((img, preds.get(tname)))
        if idx < limit:
            rows_view.append({
                "external_image_id": img.external_image_id,
                "source_dataset": img.source_dataset,
                "expert_crop": img.expert_crop,
                "expert_disease": img.expert_disease_canonical,
                "expert_verified": img.expert_verified,
                "predictions": {
                    tname: (
                        {
                            "raw_crop": preds[tname].raw_crop_output,
                            "raw_disease": preds[tname].raw_disease_output,
                            "normalized_crop": preds[tname].normalized_crop,
                            "normalized_disease": preds[tname].normalized_disease,
                            "confidence": preds[tname].confidence,
                            "result_type": preds[tname].result_type,
                        }
                        if tname in preds
                        else {"result_type": "pending_external_evaluation"}
                    )
                    for tname in ("plantguard_ai", "plantix", "google_lens")
                },
            })

    return {
        "total_benchmark_images": len(imgs),
        "metrics_by_tool": {
            tname: compute_tool_metrics(t_list) for tname, t_list in tool_rows.items()
        },
        "pairwise_agreement": {
            "plantguard_vs_plantix": compute_pairwise_agreement(db, "plantguard_ai", "plantix"),
            "plantguard_vs_google_lens": compute_pairwise_agreement(db, "plantguard_ai", "google_lens"),
        },
        "records": rows_view,
    }


@router.post("/learning/approved-sample")
async def register_approved_sample(
    sample_id: str = Form(...),
    crop_slug: str = Form(...),
    disease_slug: str = Form(...),
    crop_label: str = Form(""),
    disease_label: str = Form(""),
    image_sha256: str = Form(...),
    split: str = Form("train"),
    image: Optional[UploadFile] = File(None),
    db: Session = Depends(get_db),
):
    img_bytes = await image.read() if image is not None else None
    engine = get_engine()
    res = engine.add_approved_sample(
        sample_id=sample_id,
        crop_slug=crop_slug,
        disease_slug=disease_slug,
        crop_label=crop_label,
        disease_label=disease_label,
        image_sha256=image_sha256,
        split=split,
        img_bytes=img_bytes,
    )
    ds_row = db.query(ImageDataset).filter_by(slug="approved_feedback_dataset").first()
    if ds_row is None:
        ds_row = ImageDataset(
            slug="approved_feedback_dataset",
            name="Admin-Verified Farmer Feedback Dataset",
            source_type="human_verified_feedback",
            image_count=res["total_samples"],
            crop_count=1,
            disease_count=1,
            notes="Continuously expanded from admin-approved farmer disease feedback.",
        )
        db.add(ds_row)
    else:
        ds_row.image_count = res["total_samples"]
    db.commit()
    return {"status": "success", **res}


@router.get("/learning/dataset-stats")
def get_learning_dataset_stats():
    engine = get_engine()
    return {
        "status": "success",
        "total_samples": len(engine.learned_samples),
        "samples": [
            {k: v for k, v in s.items() if k != "embedding"}
            for s in engine.learned_samples
        ],
    }
