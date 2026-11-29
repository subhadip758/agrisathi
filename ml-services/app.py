import os
os.environ["PLANTGUARD_FORCE_CPU"] = "1"
import base64
import json
import spaces
import gradio as gr
from kb.database import SessionLocal
from kb.models import Crop, Disease, ImageDataset, ModelVersion
from kb.seed import seed_knowledge_base
from pipeline.inference import get_engine
from followup.comparator import compare_followup_images

seed_knowledge_base()
get_engine()


@spaces.GPU
def gpu_warmup():
    return "ZeroGPU Ready"


def api_health():
    engine = get_engine()
    db = SessionLocal()
    try:
        crop_count = db.query(Crop).filter_by(is_supported=True).count()
    finally:
        db.close()
    return json.dumps({
        "status": "ok",
        "service": "PlantGuard AI — AgriSathi ML & Advisory Service",
        "models_loaded": engine.is_ready(),
        "device": str(engine.device),
        "supported_crops_count": crop_count,
    })


def api_kb_crops(lang: str = "en"):
    lang = lang if lang in {"en", "hi", "bn"} else "en"
    db = SessionLocal()
    try:
        crops = db.query(Crop).filter_by(is_supported=True).all()
        return json.dumps({
            "crops": [
                {
                    "slug": c.slug,
                    "crop_slug": c.slug,
                    "name": c.names_i18n.get(lang) or c.common_name,
                    "names_i18n": c.names_i18n,
                }
                for c in crops
            ]
        })
    finally:
        db.close()


def api_kb_diseases(crop_slug: str, lang: str = "en", state: str = ""):
    lang = lang if lang in {"en", "hi", "bn"} else "en"
    db = SessionLocal()
    try:
        rows = db.query(Disease).filter_by(crop_slug=crop_slug).all()
        return json.dumps({
            "crop_slug": crop_slug,
            "diseases": [
                {
                    "disease_slug": d.slug,
                    "name": d.names_i18n.get(lang) or d.common_name,
                    "scientific_name": d.scientific_name,
                    "category": d.disease_category,
                }
                for d in rows
            ],
        })
    finally:
        db.close()


def _safe_ctx(context_json: str):
    if not context_json or not str(context_json).strip():
        return None
    try:
        parsed = json.loads(context_json)
        return parsed if isinstance(parsed, dict) else None
    except Exception:
        return None


def api_diagnose(image_b64: str, lang: str = "en", context_json: str = ""):
    img_bytes = base64.b64decode(image_b64)
    ctx = _safe_ctx(context_json)
    engine = get_engine()
    db = SessionLocal()
    try:
        res = engine.diagnose_bytes(db, img_bytes, lang=lang or "en", farmer_context=ctx)
        return json.dumps(res, ensure_ascii=False)
    finally:
        db.close()


def api_diagnose_multi_view(closeup_b64: str, whole_b64: str = "", underside_b64: str = "", lang: str = "en", context_json: str = ""):
    views = [("closeup_leaf", base64.b64decode(closeup_b64))]
    if whole_b64:
        views.append(("whole_plant", base64.b64decode(whole_b64)))
    if underside_b64:
        views.append(("leaf_underside", base64.b64decode(underside_b64)))
    ctx = _safe_ctx(context_json)
    engine = get_engine()
    db = SessionLocal()
    try:
        res = engine.diagnose_multi_view(db, views, lang=lang or "en", farmer_context=ctx)
        return json.dumps(res, ensure_ascii=False)
    finally:
        db.close()


def api_followup_compare(baseline_b64: str, followup_b64: str, days_elapsed: str = "", treatment_applied: str = "", lang: str = "en"):
    b_bytes = base64.b64decode(baseline_b64)
    f_bytes = base64.b64decode(followup_b64)
    days = int(days_elapsed) if str(days_elapsed).strip().isdigit() else None
    res = compare_followup_images(
        b_bytes, f_bytes, days_elapsed=days, treatment_applied=treatment_applied or None, lang=lang or "en"
    )
    return json.dumps(res, ensure_ascii=False)


def api_approved_sample(sample_id: str, crop_slug: str, disease_slug: str, crop_label: str, disease_label: str, image_sha256: str, split: str = "train", image_b64: str = ""):
    img_bytes = base64.b64decode(image_b64) if image_b64 else None
    engine = get_engine()
    res = engine.add_approved_sample(
        sample_id=sample_id,
        crop_slug=crop_slug,
        disease_slug=disease_slug,
        crop_label=crop_label,
        disease_label=disease_label,
        image_sha256=image_sha256,
        split=split or "train",
        img_bytes=img_bytes,
    )
    db = SessionLocal()
    try:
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
    finally:
        db.close()
    return json.dumps({"status": "success", **res})


with gr.Blocks(title="AgriSathi PlantGuard ML Service") as demo:
    gr.Markdown("# 🌱 AgriSathi PlantGuard AI Service\nPlant disease inference & continuous learning API.")

    out = gr.Textbox(label="API Response")
    health_btn = gr.Button("Check ML Health")
    health_btn.click(fn=api_health, inputs=[], outputs=out, api_name="health")
    gpu_btn = gr.Button(visible=False)
    gpu_btn.click(fn=gpu_warmup, inputs=[], outputs=out)

    # Hidden API endpoints for backend integration
    lang_in = gr.Textbox(value="en", visible=False)
    crop_in = gr.Textbox(value="", visible=False)
    state_in = gr.Textbox(value="", visible=False)
    ctx_in = gr.Textbox(value="", visible=False)
    img1_in = gr.Textbox(value="", visible=False)
    img2_in = gr.Textbox(value="", visible=False)
    img3_in = gr.Textbox(value="", visible=False)
    days_in = gr.Textbox(value="", visible=False)
    treat_in = gr.Textbox(value="", visible=False)
    sid_in = gr.Textbox(value="", visible=False)
    dis_in = gr.Textbox(value="", visible=False)
    clbl_in = gr.Textbox(value="", visible=False)
    dlbl_in = gr.Textbox(value="", visible=False)
    sha_in = gr.Textbox(value="", visible=False)
    split_in = gr.Textbox(value="train", visible=False)

    b_crops = gr.Button(visible=False)
    b_crops.click(fn=api_kb_crops, inputs=[lang_in], outputs=out, api_name="kb_crops")

    b_dis = gr.Button(visible=False)
    b_dis.click(fn=api_kb_diseases, inputs=[crop_in, lang_in, state_in], outputs=out, api_name="kb_diseases")

    b_diag = gr.Button(visible=False)
    b_diag.click(fn=api_diagnose, inputs=[img1_in, lang_in, ctx_in], outputs=out, api_name="diagnose")

    b_multi = gr.Button(visible=False)
    b_multi.click(fn=api_diagnose_multi_view, inputs=[img1_in, img2_in, img3_in, lang_in, ctx_in], outputs=out, api_name="diagnose_multi_view")

    b_follow = gr.Button(visible=False)
    b_follow.click(fn=api_followup_compare, inputs=[img1_in, img2_in, days_in, treat_in, lang_in], outputs=out, api_name="followup_compare")

    b_learn = gr.Button(visible=False)
    b_learn.click(fn=api_approved_sample, inputs=[sid_in, crop_in, dis_in, clbl_in, dlbl_in, sha_in, split_in, img1_in], outputs=out, api_name="approved_sample")


if __name__ == "__main__":
    demo.launch(server_name="0.0.0.0", ssr_mode=False)
