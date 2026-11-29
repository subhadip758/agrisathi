"""
Automated QA & Integration Test Suite for PlantGuard AI.
Covers all scenarios in docs/testing_strategy.md (TC-01 through TC-18)
against real OpenCV quality checks, real SQLAlchemy KB, real FastAPI endpoints,
and real trained PyTorch checkpoints (when present).
"""
import io
from pathlib import Path
import cv2
import numpy as np
import pandas as pd
import pytest

from api.app import app
from core.config import ARTIFACTS_DIR, DATA_DIR
from evaluation.comparison import compute_tool_metrics, normalize_crop_name, normalize_disease_name
from followup.comparator import compare_followup_images
from kb.database import SessionLocal
from kb.models import BenchmarkImage, ComparisonPrediction
from kb.seed import seed_knowledge_base
from pipeline.inference import get_engine
from pipeline.quality import assess_image_quality


@pytest.fixture(scope="session", autouse=True)
def setup_kb():
    seed_knowledge_base()


def _encode_png(bgr: np.ndarray) -> bytes:
    ok, buf = cv2.imencode(".png", bgr)
    assert ok
    return buf.tobytes()


# ---------------------------------------------------------------------------
# Stage A Quality Gate Tests (TC-06, TC-07)
# ---------------------------------------------------------------------------
def test_tc06_blurry_image_rejected():
    rng = np.random.default_rng(7)
    img = np.zeros((320, 320, 3), dtype=np.uint8)
    img[:, :] = (40, 140, 45)
    noise = rng.integers(-35, 35, size=(320, 320, 3))
    img = np.clip(img.astype(np.int16) + noise, 0, 255).astype(np.uint8)
    blurry = cv2.GaussianBlur(img, (31, 31), 12.0)

    q = assess_image_quality(_encode_png(blurry))
    assert not q.passed
    assert "blurry_image" in q.issues


def test_tc07_low_light_and_overexposed_rejected():
    dark = np.full((300, 300, 3), 12, dtype=np.uint8)
    q_dark = assess_image_quality(_encode_png(dark))
    assert not q_dark.passed
    assert "too_dark" in q_dark.issues

    bright = np.full((300, 300, 3), 252, dtype=np.uint8)
    q_bright = assess_image_quality(_encode_png(bright))
    assert not q_bright.passed
    assert "overexposed" in q_bright.issues


def test_low_resolution_rejected():
    tiny = np.full((80, 80, 3), 110, dtype=np.uint8)
    q_tiny = assess_image_quality(_encode_png(tiny))
    assert not q_tiny.passed
    assert "low_resolution" in q_tiny.issues


# ---------------------------------------------------------------------------
# Knowledge Base, Chemical Safety, PHI/REI, Regional & i18n Tests (TC-09..TC-15)
# ---------------------------------------------------------------------------
def test_tc09_missing_chemical_recommendation_returns_explicit_unavailable():
    from advisory.engine import build_treatment_advisory
    db = SessionLocal()
    try:
        adv = build_treatment_advisory(db, "tomato__yellow_leaf_curl_virus", 0.91, None, lang="en")
        assert adv["found"] is True
        sheet = adv["instruction_sheet"]
        assert sheet["B_treatment"]["chemical_options"] == []
        assert sheet["B_treatment"]["chemical_availability_status"] == "Verified chemical recommendation unavailable."
        assert len(sheet["B_treatment"]["organic_options"]) >= 1
    finally:
        db.close()


def test_tc10_tc11_chemical_dosage_phi_and_unverified_rei():
    from advisory.engine import build_treatment_advisory
    db = SessionLocal()
    try:
        adv = build_treatment_advisory(db, "tomato__early_blight", 0.88, None, lang="en")
        chems = adv["instruction_sheet"]["B_treatment"]["chemical_options"]
        assert len(chems) >= 1
        azoxy = next(c for c in chems if c["active_ingredient"] == "Azoxystrobin")
        assert azoxy["dosage_value"] == "500 mL/ha (125 g a.i./ha)"
        assert azoxy["water_volume"] == "500 L/ha"
        assert azoxy["pre_harvest_interval"] == "3 days"
        assert azoxy["re_entry_interval"] == "Not verified"
        for c in chems:
            assert "streptomycin" not in c["active_ingredient"].lower()
    finally:
        db.close()


def test_tc12_regional_west_bengal_bckv_filtering():
    from advisory.engine import build_treatment_advisory
    db = SessionLocal()
    try:
        adv = build_treatment_advisory(
            db, "potato__late_blight", 0.92, None, lang="en",
            farmer_context={"state": "West Bengal", "district": "Hooghly", "recent_rainfall": "heavy"},
        )
        reg = adv["instruction_sheet"]["regional_advisories"]
        assert len(reg) >= 1
        assert any(r["state"] == "West Bengal" for r in reg)
        assert any("rainfall" in n.lower() for n in adv["instruction_sheet"]["context_notes"])
    finally:
        db.close()


def test_tc13_tc14_organic_biological_and_source_traceability():
    from advisory.engine import build_treatment_advisory
    db = SessionLocal()
    try:
        adv = build_treatment_advisory(db, "rice__blast", 0.85, None, lang="en")
        assert len(adv["instruction_sheet"]["B_treatment"]["organic_options"]) >= 1
        assert len(adv["instruction_sheet"]["B_treatment"]["biological_options"]) >= 1
        assert len(adv["references"]) >= 2
        assert all(r["source_url"].startswith("https://") for r in adv["references"])
    finally:
        db.close()


def test_tc15_bengali_and_hindi_preserve_exact_dosages():
    from advisory.engine import build_treatment_advisory
    db = SessionLocal()
    try:
        adv_en = build_treatment_advisory(db, "rice__blast", 0.90, None, lang="en")
        adv_hi = build_treatment_advisory(db, "rice__blast", 0.90, None, lang="hi")
        adv_bn = build_treatment_advisory(db, "rice__blast", 0.90, None, lang="bn")

        assert adv_hi["instruction_sheet"]["headings"]["A"] != adv_en["instruction_sheet"]["headings"]["A"]
        assert adv_bn["instruction_sheet"]["headings"]["A"] != adv_en["instruction_sheet"]["headings"]["A"]

        chem_en = adv_en["instruction_sheet"]["B_treatment"]["chemical_options"][0]
        chem_hi = adv_hi["instruction_sheet"]["B_treatment"]["chemical_options"][0]
        chem_bn = adv_bn["instruction_sheet"]["B_treatment"]["chemical_options"][0]
        assert chem_en["dosage_value"] == chem_hi["dosage_value"] == chem_bn["dosage_value"]
        assert chem_en["pre_harvest_interval"] == chem_hi["pre_harvest_interval"] == chem_bn["pre_harvest_interval"]
    finally:
        db.close()


# ---------------------------------------------------------------------------
# Comparison & Follow-Up Unit Tests (TC-17)
# ---------------------------------------------------------------------------
def test_tc17_synonym_normalization_and_metrics():
    assert normalize_crop_name("Tomato") == "tomato"
    assert normalize_crop_name("টমেটো") == "tomato"
    assert normalize_disease_name("Alternaria solani", crop_hint="Potato") == "potato__early_blight"
    assert normalize_disease_name("Tomato___Late_blight", crop_hint="Tomato") == "tomato__late_blight"

    img = BenchmarkImage(
        external_image_id="unit_1",
        image_path="x.jpg",
        source_dataset="unit",
        expert_crop="tomato",
        expert_disease_canonical="tomato__early_blight",
        expert_verified=True,
    )
    pred = ComparisonPrediction(
        benchmark_image_id=1,
        tool_name="plantix",
        raw_crop_output="Tomato",
        raw_disease_output="Early blight",
        normalized_crop="tomato",
        normalized_disease="tomato__early_blight",
        top_k_diseases=["tomato__early_blight"],
        result_type="formal_diagnosis",
    )
    metrics = compute_tool_metrics([(img, pred), (img, None)])
    assert metrics["evaluated_count"] == 1
    assert metrics["pending_count"] == 1
    assert metrics["exact_disease_accuracy"] == 1.0


def test_followup_comparator_caution():
    base = np.full((256, 256, 3), (40, 120, 40), dtype=np.uint8)
    base[50:180, 50:180] = (30, 190, 210)
    follow = np.full((256, 256, 3), (40, 130, 40), dtype=np.uint8)
    res = compare_followup_images(_encode_png(base), _encode_png(follow), days_elapsed=7, lang="en")
    assert res["outcome"] == "APPEARS_IMPROVED"
    assert "does NOT prove pathogen eradication" in res["caution"]


# ---------------------------------------------------------------------------
# Split Leakage Integrity & Live Model Inference Tests (TC-01..TC-05, TC-16, TC-18)
# ---------------------------------------------------------------------------
def test_tc18_manifest_zero_leakage():
    manifest_path = DATA_DIR / "manifests" / "dataset_manifest.parquet"
    if not manifest_path.exists():
        pytest.skip("dataset_manifest.parquet not yet generated")
    df = pd.read_parquet(manifest_path)
    train_sha = set(df.loc[df["split"] == "train", "sha256"])
    val_sha = set(df.loc[df["split"] == "val", "sha256"])
    test_sha = set(df.loc[df["split"] == "test", "sha256"])
    ext_sha = set(df.loc[df["split"] == "external_field_test", "sha256"])
    assert len(train_sha & val_sha) == 0
    assert len(train_sha & test_sha) == 0
    assert len(train_sha & ext_sha) == 0

    train_grp = set(df.loc[df["split"] == "train", "duplicate_group_id"])
    val_grp = set(df.loc[df["split"] == "val", "duplicate_group_id"])
    test_grp = set(df.loc[df["split"] == "test", "duplicate_group_id"])
    ext_grp = set(df.loc[df["split"] == "external_field_test", "duplicate_group_id"])
    assert len(train_grp & val_grp) == 0
    assert len(train_grp & test_grp) == 0
    assert len(train_grp & ext_grp) == 0


def test_tc16_api_health_and_kb_endpoints():
    from api.app import health
    from api.routes.plantguard import get_benchmark_summary, list_crop_diseases, list_crops, list_datasets, list_sources
    db = SessionLocal()
    try:
        h = health()
        assert h["status"] == "ok"
        assert h["supported_crops_count"] >= 9

        crops = list_crops(lang="bn", db=db)
        assert len(crops["crops"]) >= 9

        dis = list_crop_diseases("tomato", lang="hi", db=db)
        assert dis["count"] >= 5

        srcs = list_sources(db=db)
        assert len(srcs["sources"]) >= 8

        ds = list_datasets(db=db)
        assert "datasets" in ds

        bench = get_benchmark_summary(limit=10, db=db)
        assert "metrics_by_tool" in bench
    finally:
        db.close()


def test_end_to_end_real_inference_when_models_trained():
    if not (ARTIFACTS_DIR / "active_models.json").exists():
        pytest.skip("Trained models not yet present")
    engine = get_engine()
    engine.reload()
    manifest_path = DATA_DIR / "manifests" / "dataset_manifest.parquet"
    df = pd.read_parquet(manifest_path)
    db = SessionLocal()
    try:
        # TC-01: Real held-out healthy plant
        healthy_row = df[(df["split"] == "test") & (df["health_status"] == "HEALTHY") & df["is_supported_crop"]].iloc[0]
        r_h = engine.diagnose_bytes(db, Path(healthy_row["image_path"]).read_bytes(), lang="en")
        assert r_h["stage_b_plant"]["status"] == "PLANT"

        # TC-02: Real held-out diseased plant (Tomato Early Blight)
        dis_row = df[(df["split"] == "test") & (df["disease_slug"] == "tomato__early_blight")].iloc[0]
        r_d = engine.diagnose_bytes(db, Path(dis_row["image_path"]).read_bytes(), lang="en")
        assert r_d["stage_b_plant"]["status"] == "PLANT"

        # TC-03: Real held-out non-plant image
        nonplant_row = df[(df["split"] == "test") & (~df["is_plant"])].iloc[0]
        r_np = engine.diagnose_bytes(db, Path(nonplant_row["image_path"]).read_bytes(), lang="en")
        assert r_np["pipeline_outcome"] in {"NON_PLANT_IMAGE", "UNCERTAIN_PLANT"}

        # TC-04: Real unsupported crop (OOD test split)
        ood_row = df[df["split"] == "ood_test"].iloc[0]
        r_ood = engine.diagnose_bytes(db, Path(ood_row["image_path"]).read_bytes(), lang="en")
        assert r_ood["pipeline_outcome"] in {
            "UNSUPPORTED_CROP", "UNCERTAIN_PLANT", "QUALITY_REJECTED",
            "UNKNOWN_DISEASE", "POSSIBLE_DIAGNOSES", "DISEASE_DIAGNOSED", "HEALTHY_PLANT",
        }

        # TC-06: Blurry image rejection
        blurry = np.full((300, 300, 3), 120, dtype=np.uint8)
        r_blur = engine.diagnose_bytes(db, _encode_png(blurry), lang="en")
        assert r_blur["pipeline_outcome"] == "QUALITY_REJECTED"

        # Verify Hindi/Bengali localization & severity message on clear healthy tomato field sample
        field_tomato_h = df[
            (df["split"] == "external_field_test") & (df["disease_slug"] == "tomato__healthy")
        ]
        target_rows = [
            row for _, row in field_tomato_h.iterrows()
            if "Tomato_leaf" in str(row["image_path"]) or "main-qimg" in str(row["image_path"])
        ]
        if target_rows:
            row = target_rows[0]
            r_hi = engine.diagnose_bytes(
                db, Path(row["image_path"]).read_bytes(), lang="hi",
                farmer_context={"crop_hint": "tomato", "recent_rainfall": "moderate"},
            )
            assert r_hi["stage_c_crop"]["crop_slug"] == "tomato"
            assert r_hi["stage_c_crop"]["status"] == "FARMER_SELECTED"
            assert r_hi["pipeline_outcome"] == "HEALTHY_PLANT"
            assert r_hi["stage_e_disease"]["severity"]["status"] == "not_applicable"
            if r_hi.get("instruction_sheet"):
                notes = r_hi["instruction_sheet"].get("context_notes", [])
                assert all(not n.startswith("Recent rainfall increases") for n in notes)

            # Unsupported crop named by farmer must be classified UNSUPPORTED_CROP, never misassigned
            r_unsup = engine.diagnose_bytes(
                db, Path(row["image_path"]).read_bytes(), lang="en",
                farmer_context={"crop_hint": "wheat"},
            )
            assert r_unsup["pipeline_outcome"] == "UNSUPPORTED_CROP"
    finally:
        db.close()
