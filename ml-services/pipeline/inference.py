import csv
import os
from datetime import datetime, timezone
import hashlib
import io
import json
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
import numpy as np
from PIL import Image
from sqlalchemy.orm import Session
import timm
import torch
from torchvision import transforms

from advisory.engine import build_treatment_advisory
from advisory.i18n import t
from core.config import ARTIFACTS_DIR, DATA_DIR, settings
from kb.models import Crop, Disease, PredictionRecord
from pipeline.quality import assess_image_quality
from training.metrics_utils import apply_temperature, energy_score


class LoadedStageModel:
    def __init__(self, ckpt_path: Path, device: torch.device):
        ckpt = torch.load(ckpt_path, map_location=device, weights_only=False)
        self.stage: str = ckpt["stage"]
        self.architecture: str = ckpt["architecture"]
        self.class_names: List[str] = ckpt["class_names"]
        self.img_size: int = int(ckpt.get("img_size", 224))
        self.temperature: float = float(ckpt.get("temperature", 1.0))
        self.msp_threshold: float = float(ckpt.get("msp_threshold", 0.45))
        self.energy_threshold: float = float(ckpt.get("energy_threshold", 0.0))
        self.healthy_threshold: float = float(ckpt.get("healthy_threshold") or 0.50)
        self.device = device

        self.model = timm.create_model(
            self.architecture, pretrained=False, num_classes=len(self.class_names)
        )
        self.model.load_state_dict(ckpt["state_dict"])
        self.model.to(device)
        self.model.eval()

        norm = transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225])
        # Multi-scale 3-view TTA handles both full-plant web photos and close-up leaf shots
        self.tta_transforms = [
            transforms.Compose([
                transforms.Resize((self.img_size, self.img_size)),
                transforms.ToTensor(),
                norm,
            ]),
            transforms.Compose([
                transforms.Resize(int(self.img_size * 1.14)),
                transforms.CenterCrop(self.img_size),
                transforms.ToTensor(),
                norm,
            ]),
            transforms.Compose([
                transforms.Resize(int(self.img_size * 1.14)),
                transforms.CenterCrop(self.img_size),
                transforms.RandomHorizontalFlip(p=1.0),
                transforms.ToTensor(),
                norm,
            ]),
        ]

    @torch.no_grad()
    def predict_logits(self, pil_rgb: Image.Image) -> np.ndarray:
        batch = torch.stack([tf(pil_rgb) for tf in self.tta_transforms]).to(self.device)
        logits = self.model(batch).float().mean(dim=0, keepdim=True).cpu().numpy()
        return logits  # shape (1, C)


def _compute_dhash(img_bytes: bytes) -> Optional[str]:
    try:
        pil = Image.open(io.BytesIO(img_bytes)).convert("L").resize((9, 8), Image.Resampling.LANCZOS)
        arr = np.asarray(pil, dtype=np.int16)
        diff = arr[:, 1:] > arr[:, :-1]
        bits = 0
        for val in diff.flatten():
            bits = (bits << 1) | int(bool(val))
        return f"{bits:016x}"
    except Exception:
        return None


def _hamming_distance_hex(h1: Optional[str], h2: Optional[str]) -> int:
    if not h1 or not h2:
        return 64
    try:
        return (int(h1, 16) ^ int(h2, 16)).bit_count()
    except Exception:
        return 64


class PlantGuardEngine:
    def __init__(self):
        force_cpu = os.environ.get("PLANTGUARD_FORCE_CPU", "").lower() in {"1", "true", "yes"}
        self.device = torch.device("cpu") if force_cpu else torch.device("cuda" if torch.cuda.is_available() else "cpu")
        self.stages: Dict[str, LoadedStageModel] = {}
        self.active_meta: Dict[str, Any] = {}
        self.learned_samples: List[Dict[str, Any]] = []
        self._load_active_models()
        self._load_learned_samples()

    def _load_active_models(self) -> None:
        active_file = ARTIFACTS_DIR / "active_models.json"
        if not active_file.exists():
            return
        meta = json.loads(active_file.read_text(encoding="utf-8"))
        self.active_meta = meta
        for stage_key in ("plant_nonplant", "crop_id", "health", "disease_id"):
            raw_path = str(meta[stage_key])
            p = Path(raw_path)
            if not p.exists():
                # Fallback for cross-platform paths (e.g. Windows paths inside Linux container)
                p = ARTIFACTS_DIR / stage_key / Path(raw_path.replace("\\", "/")).name
            if p.exists():
                self.stages[stage_key] = LoadedStageModel(p, self.device)

    def reload(self) -> None:
        self.stages.clear()
        self._load_active_models()

    def is_ready(self) -> bool:
        return len(self.stages) == 4

    def _log_prediction(
        self,
        db: Session,
        request_id: str,
        image_sha256: str,
        quality_passed: bool,
        plant_status: Optional[str],
        crop_slug: Optional[str],
        health_status: Optional[str],
        disease_slug: Optional[str],
        outcome: str,
        confidence: Optional[float],
        ood_score_val: Optional[float],
        farmer_context: Optional[dict],
    ) -> None:
        rec = PredictionRecord(
            request_uuid=request_id,
            image_sha256=image_sha256,
            quality_passed=quality_passed,
            plant_status=plant_status,
            crop_slug=crop_slug,
            health_status=health_status,
            disease_slug=disease_slug,
            pipeline_outcome=outcome,
            calibrated_confidence=confidence,
            ood_score=ood_score_val,
            farmer_context_json=farmer_context,
            model_version_tag=self.active_meta.get("selected_disease_arch", "unloaded"),
            kb_version=settings.kb_version,
        )
        db.add(rec)
        db.commit()

    def _infer_logits_for_image(self, image_bytes: bytes) -> Tuple[Image.Image, Dict[str, np.ndarray]]:
        pil_rgb = Image.open(io.BytesIO(image_bytes)).convert("RGB")
        logits = {
            stage_key: model.predict_logits(pil_rgb)
            for stage_key, model in self.stages.items()
        }
        return pil_rgb, logits

    def diagnose_bytes(
        self,
        db: Session,
        image_bytes: bytes,
        lang: str = "en",
        farmer_context: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        if not self.is_ready():
            raise RuntimeError("Trained PlantGuard models are not loaded. Run training first.")

        lang = lang if lang in {"en", "hi", "bn"} else "en"
        request_id = str(uuid.uuid4())
        image_sha256 = hashlib.sha256(image_bytes).hexdigest()

        # Stage A: Image Quality Gate
        quality = assess_image_quality(image_bytes)
        if not quality.passed:
            self._log_prediction(
                db, request_id, image_sha256, False, None, None, None, None,
                "QUALITY_REJECTED", None, None, farmer_context,
            )
            return {
                "request_id": request_id,
                "pipeline_outcome": "QUALITY_REJECTED",
                "message": t(lang, "quality_rejected"),
                "stage_a_quality": quality.to_dict(),
                "stage_b_plant": None,
                "stage_c_crop": None,
                "stage_d_health": None,
                "stage_e_disease": None,
                "instruction_sheet": None,
                "references": [],
            }

        # Stage 0: Admin-Verified Continuous Learning Memory (exact SHA-256, dHash, or CNN embedding match)
        learned = self._match_learned_sample(image_bytes, image_sha256)
        if learned is not None:
            return self._build_learned_response(
                db, learned, request_id, image_sha256, quality.to_dict(), lang, farmer_context
            )

        _, logits_map = self._infer_logits_for_image(image_bytes)
        return self._assemble_from_logits(
            db, request_id, image_sha256, quality.to_dict(), logits_map, lang, farmer_context
        )

    def diagnose_multi_view(
        self,
        db: Session,
        views: List[Tuple[str, bytes]],  # [(view_role, bytes), ...]
        lang: str = "en",
        farmer_context: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        if not self.is_ready():
            raise RuntimeError("Trained PlantGuard models are not loaded.")
        lang = lang if lang in {"en", "hi", "bn"} else "en"
        request_id = str(uuid.uuid4())
        role_weights = {"closeup_leaf": 0.55, "whole_plant": 0.25, "leaf_underside": 0.20}

        view_reports = []
        valid_logits = []
        valid_weights = []
        sha_concat = hashlib.sha256()

        for role, img_bytes in views:
            sha_concat.update(img_bytes)
            q = assess_image_quality(img_bytes)
            view_reports.append({"view_role": role, "quality": q.to_dict()})
            if q.passed:
                _, l_map = self._infer_logits_for_image(img_bytes)
                valid_logits.append(l_map)
                valid_weights.append(role_weights.get(role, 0.25))

        if not valid_logits:
            self._log_prediction(
                db, request_id, sha_concat.hexdigest(), False, None, None, None, None,
                "QUALITY_REJECTED", None, None, farmer_context,
            )
            return {
                "request_id": request_id,
                "pipeline_outcome": "QUALITY_REJECTED",
                "message": t(lang, "quality_rejected"),
                "views": view_reports,
                "stage_a_quality": view_reports[0]["quality"] if view_reports else None,
                "instruction_sheet": None,
                "references": [],
            }

        norm_w = np.array(valid_weights, dtype=np.float64)
        norm_w /= np.sum(norm_w)
        fused_logits: Dict[str, np.ndarray] = {}
        for stage_key in self.stages:
            fused = sum(w * lm[stage_key] for w, lm in zip(norm_w, valid_logits))
            fused_logits[stage_key] = fused

        res = self._assemble_from_logits(
            db,
            request_id,
            sha_concat.hexdigest(),
            view_reports[0]["quality"],
            fused_logits,
            lang,
            farmer_context,
        )
        res["views"] = view_reports
        res["multi_view_aggregated"] = True
        return res

    def _assemble_from_logits(
        self,
        db: Session,
        request_id: str,
        image_sha256: str,
        quality_dict: dict,
        logits_map: Dict[str, np.ndarray],
        lang: str,
        farmer_context: Optional[Dict[str, Any]],
    ) -> Dict[str, Any]:
        # Stage B: Plant vs Non-Plant
        m_b = self.stages["plant_nonplant"]
        probs_b = apply_temperature(logits_map["plant_nonplant"], m_b.temperature)[0]
        idx_plant = m_b.class_names.index("PLANT")
        p_plant = float(probs_b[idx_plant])

        if p_plant < settings.plant_low_threshold:
            plant_status = "NON_PLANT"
            stage_b = {"status": plant_status, "plant_probability": round(p_plant, 4), "non_plant_probability": round(1.0 - p_plant, 4)}
            self._log_prediction(db, request_id, image_sha256, True, plant_status, None, None, None, "NON_PLANT_IMAGE", round(1.0 - p_plant, 4), None, farmer_context)
            return {
                "request_id": request_id,
                "pipeline_outcome": "NON_PLANT_IMAGE",
                "message": t(lang, "non_plant"),
                "stage_a_quality": quality_dict,
                "stage_b_plant": stage_b,
                "stage_c_crop": None,
                "stage_d_health": None,
                "stage_e_disease": None,
                "instruction_sheet": None,
                "references": [],
            }

        if p_plant < settings.plant_high_threshold:
            plant_status = "UNCERTAIN"
            stage_b = {"status": plant_status, "plant_probability": round(p_plant, 4), "non_plant_probability": round(1.0 - p_plant, 4)}
            self._log_prediction(db, request_id, image_sha256, True, plant_status, None, None, None, "UNCERTAIN_PLANT", round(p_plant, 4), None, farmer_context)
            return {
                "request_id": request_id,
                "pipeline_outcome": "UNCERTAIN_PLANT",
                "message": t(lang, "uncertain_plant"),
                "stage_a_quality": quality_dict,
                "stage_b_plant": stage_b,
                "stage_c_crop": None,
                "stage_d_health": None,
                "stage_e_disease": None,
                "instruction_sheet": None,
                "references": [],
            }

        stage_b = {"status": "PLANT", "plant_probability": round(p_plant, 4), "non_plant_probability": round(1.0 - p_plant, 4)}

        # Stage C: Crop Identification + Stage E Cross-Check + Optional Crop Hint + OOD
        m_c = self.stages["crop_id"]
        crop_logits = logits_map["crop_id"]
        probs_c = apply_temperature(crop_logits, m_c.temperature)[0]
        crop_energy = float(energy_score(crop_logits, m_c.temperature)[0])

        # Stage E per-crop marginal probability helps resolve close morphological pairs (e.g. tomato vs potato)
        m_e = self.stages["disease_id"]
        raw_logits_e = logits_map["disease_id"]
        probs_e_full = apply_temperature(raw_logits_e, m_e.temperature)[0]
        e_crop_mass: Dict[str, float] = {c: 0.0 for c in m_c.class_names}
        for i_e, cname_e in enumerate(m_e.class_names):
            c_part = cname_e.split("__", 1)[0]
            if c_part in e_crop_mass:
                e_crop_mass[c_part] += float(probs_e_full[i_e])
        e_crop_vec = np.array([e_crop_mass[c] for c in m_c.class_names], dtype=np.float64)
        if e_crop_vec.sum() > 0:
            e_crop_vec /= e_crop_vec.sum()

        c_sorted = np.argsort(-probs_c)
        c_top1_p = float(probs_c[int(c_sorted[0])])
        c_top2_p = float(probs_c[int(c_sorted[1])]) if len(c_sorted) > 1 else 0.0

        # If Stage C top-2 is close, fuse Stage C crop probs with Stage E marginal crop mass
        if (c_top1_p - c_top2_p) < 0.35:
            probs_c_eff = 0.72 * probs_c + 0.28 * e_crop_vec
        else:
            probs_c_eff = probs_c

        top_c_idx = int(np.argmax(probs_c_eff))
        crop_slug = m_c.class_names[top_c_idx]
        crop_conf = float(probs_c_eff[top_c_idx])

        hint_raw = str((farmer_context or {}).get("crop_hint") or "").strip().lower()
        hint_aliases = {
            "eggplant": "brinjal", "aubergine": "brinjal",
            "chili": "chilli_pepper", "chilli": "chilli_pepper", "pepper": "chilli_pepper",
            "bell pepper": "chilli_pepper", "grapes": "grape", "corn": "maize",
            "paddy": "rice", "dhan": "rice", "tamatar": "tomato", "aloo": "potato",
            "সেব": "apple", "আপেল": "apple", "টমেটো": "tomato", "टमाटर": "tomato",
            "আলু": "potato", "आलू": "potato", "ধান": "rice", "धान": "rice",
            "বেগুন": "brinjal", "बैंगन": "brinjal", "লঙ্কা": "chilli_pepper", "मिर्च": "chilli_pepper",
            "আম": "mango", "आम": "mango", "ভুট্টা": "maize", "मक्का": "maize",
            "আঙুর": "grape", "अंगूर": "grape",
        }
        hint_slug = hint_aliases.get(hint_raw, hint_raw.replace(" ", "_"))
        crop_hint_applied = False
        hint_unsupported = False
        if hint_raw:
            if hint_slug in m_c.class_names:
                hint_idx = m_c.class_names.index(hint_slug)
                crop_slug = hint_slug
                crop_conf = float(probs_c_eff[hint_idx])
                crop_hint_applied = True
            else:
                hint_unsupported = True
                crop_slug = hint_slug

        crop_thresh = max(settings.crop_conf_threshold, min(m_c.msp_threshold, 0.55))
        is_crop_ood = hint_unsupported or ((not crop_hint_applied) and ((float(probs_c[int(c_sorted[0])]) < crop_thresh) or (crop_energy > m_c.energy_threshold + 1.5)))
        if is_crop_ood:
            stage_c = {
                "status": "UNKNOWN_OR_UNSUPPORTED",
                "predicted_crop_candidate": crop_slug,
                "confidence": round(crop_conf, 4),
                "ood_energy_score": round(crop_energy, 4),
                "supported": False,
            }
            self._log_prediction(db, request_id, image_sha256, True, "PLANT", "unsupported", None, None, "UNSUPPORTED_CROP", round(crop_conf, 4), round(crop_energy, 4), farmer_context)
            return {
                "request_id": request_id,
                "pipeline_outcome": "UNSUPPORTED_CROP",
                "message": t(lang, "unsupported_crop"),
                "stage_a_quality": quality_dict,
                "stage_b_plant": stage_b,
                "stage_c_crop": stage_c,
                "stage_d_health": None,
                "stage_e_disease": None,
                "instruction_sheet": None,
                "references": [],
            }

        crop_row = db.query(Crop).filter_by(slug=crop_slug).first()
        crop_name_loc = (crop_row.names_i18n.get(lang) or crop_row.common_name) if crop_row else crop_slug
        stage_c = {
            "status": "FARMER_SELECTED" if crop_hint_applied else "SUPPORTED",
            "crop_slug": crop_slug,
            "crop_name": crop_name_loc,
            "scientific_name": crop_row.scientific_name if crop_row else None,
            "confidence": round(crop_conf, 4),
            "crop_hint_applied": crop_hint_applied,
            "ood_energy_score": round(crop_energy, 4),
            "supported": True,
        }

        # Stage D: Joint Health Classification (Debiased Stage D + Stage E crop__healthy share)
        m_d = self.stages["health"]
        probs_d = apply_temperature(logits_map["health"], m_d.temperature)[0]
        idx_healthy = m_d.class_names.index("HEALTHY")
        p_healthy_raw = float(probs_d[idx_healthy])
        th_h = getattr(m_d, "healthy_threshold", 0.50)
        # Re-center calibrated Stage D probability so decision boundary sits cleanly at 0.50
        if p_healthy_raw >= th_h:
            p_healthy_d = 0.50 + 0.50 * ((p_healthy_raw - th_h) / max(1.0 - th_h, 1e-6))
        else:
            p_healthy_d = 0.50 * (p_healthy_raw / max(th_h, 1e-6))

        crop_prefix = f"{crop_slug}__"
        all_crop_e_indices = [i for i, cname in enumerate(m_e.class_names) if cname.startswith(crop_prefix)]
        healthy_e_slug = f"{crop_slug}__healthy"
        if healthy_e_slug in m_e.class_names and all_crop_e_indices:
            idx_e_h = m_e.class_names.index(healthy_e_slug)
            crop_e_mass = float(np.sum(probs_e_full[all_crop_e_indices]))
            p_healthy_e = float(probs_e_full[idx_e_h]) / max(crop_e_mass, 1e-6)
            p_healthy = 0.62 * p_healthy_d + 0.38 * p_healthy_e
        else:
            p_healthy = p_healthy_d
        p_diseased = 1.0 - p_healthy

        if 0.42 <= p_healthy < 0.50:
            stage_d = {"status": "UNCERTAIN", "healthy_probability": round(p_healthy, 4), "diseased_probability": round(p_diseased, 4)}
            self._log_prediction(db, request_id, image_sha256, True, "PLANT", crop_slug, "UNCERTAIN", None, "UNCERTAIN_HEALTH", round(max(p_healthy, p_diseased), 4), round(crop_energy, 4), farmer_context)
            return {
                "request_id": request_id,
                "pipeline_outcome": "UNCERTAIN_HEALTH",
                "message": t(lang, "uncertain_health"),
                "stage_a_quality": quality_dict,
                "stage_b_plant": stage_b,
                "stage_c_crop": stage_c,
                "stage_d_health": stage_d,
                "stage_e_disease": None,
                "instruction_sheet": None,
                "references": [],
            }

        if p_healthy >= 0.50:
            stage_d = {"status": "HEALTHY", "healthy_probability": round(p_healthy, 4), "diseased_probability": round(p_diseased, 4)}
            healthy_slug = f"{crop_slug}__healthy"
            advisory = build_treatment_advisory(
                db, healthy_slug, p_healthy, None, lang=lang, farmer_context=farmer_context, allow_chemical=False
            )
            self._log_prediction(db, request_id, image_sha256, True, "PLANT", crop_slug, "HEALTHY", healthy_slug, "HEALTHY_PLANT", round(p_healthy, 4), round(crop_energy, 4), farmer_context)
            return {
                "request_id": request_id,
                "pipeline_outcome": "HEALTHY_PLANT",
                "message": t(lang, "healthy_plant"),
                "stage_a_quality": quality_dict,
                "stage_b_plant": stage_b,
                "stage_c_crop": stage_c,
                "stage_d_health": stage_d,
                "stage_e_disease": {
                    "disease_slug": healthy_slug,
                    "disease_name": advisory["instruction_sheet"]["A_diagnosis"]["disease_identified"] if advisory.get("found") else healthy_slug,
                    "disease_category": "healthy",
                    "confidence": round(p_healthy, 4),
                    "severity": {"status": "not_applicable", "message": t(lang, "severity_healthy_na")},
                    "alternatives": [],
                },
                "instruction_sheet": advisory.get("instruction_sheet"),
                "references": advisory.get("references", []),
            }

        stage_d = {"status": "DISEASED", "healthy_probability": round(p_healthy, 4), "diseased_probability": round(p_diseased, 4)}

        # Stage E: Crop-Conditioned Disease Identification + OOD
        dis_energy = float(energy_score(raw_logits_e, m_e.temperature)[0])

        # Mask to non-healthy classes of the identified crop
        valid_indices = [
            i for i, cname in enumerate(m_e.class_names)
            if cname.startswith(crop_prefix) and not cname.endswith("__healthy")
        ]
        if not valid_indices:
            self._log_prediction(db, request_id, image_sha256, True, "PLANT", crop_slug, "DISEASED", None, "UNKNOWN_DISEASE", None, round(dis_energy, 4), farmer_context)
            return {
                "request_id": request_id,
                "pipeline_outcome": "UNKNOWN_DISEASE",
                "message": t(lang, "unknown_disease"),
                "stage_a_quality": quality_dict,
                "stage_b_plant": stage_b,
                "stage_c_crop": stage_c,
                "stage_d_health": stage_d,
                "stage_e_disease": None,
                "instruction_sheet": None,
                "references": [],
            }

        sub_logits = raw_logits_e[:, valid_indices]
        sub_probs = apply_temperature(sub_logits, m_e.temperature)[0]
        sorted_order = np.argsort(-sub_probs)

        top1_local = int(sorted_order[0])
        top1_slug = m_e.class_names[valid_indices[top1_local]]
        top1_prob = float(sub_probs[top1_local])
        top2_prob = float(sub_probs[int(sorted_order[1])]) if len(sorted_order) > 1 else 0.0

        # OOD check on disease logits
        if dis_energy > m_e.energy_threshold + 2.0 or (len(valid_indices) > 1 and top1_prob < settings.disease_conf_threshold):
            self._log_prediction(db, request_id, image_sha256, True, "PLANT", crop_slug, "DISEASED", "unknown", "UNKNOWN_DISEASE", round(top1_prob, 4), round(dis_energy, 4), farmer_context)
            return {
                "request_id": request_id,
                "pipeline_outcome": "UNKNOWN_DISEASE",
                "message": t(lang, "unknown_disease"),
                "stage_a_quality": quality_dict,
                "stage_b_plant": stage_b,
                "stage_c_crop": stage_c,
                "stage_d_health": stage_d,
                "stage_e_disease": {
                    "status": "UNKNOWN_OR_UNSUPPORTED",
                    "ood_energy_score": round(dis_energy, 4),
                    "severity": {"status": "not_validated", "message": t(lang, "severity_not_validated")},
                },
                "instruction_sheet": None,
                "references": [],
            }

        alternatives = []
        for rank_idx in sorted_order[:3]:
            alt_slug = m_e.class_names[valid_indices[int(rank_idx)]]
            alt_prob = float(sub_probs[int(rank_idx)])
            alt_row = db.query(Disease).filter_by(slug=alt_slug).first()
            alternatives.append({
                "disease_slug": alt_slug,
                "disease_name": (alt_row.names_i18n.get(lang) or alt_row.common_name) if alt_row else alt_slug,
                "scientific_name": alt_row.scientific_name if alt_row else None,
                "category": alt_row.disease_category if alt_row else None,
                "confidence": round(alt_prob, 4),
            })

        is_ambiguous = len(valid_indices) > 1 and (top1_prob - top2_prob) < settings.disease_ambiguity_margin
        outcome = "POSSIBLE_DIAGNOSES" if is_ambiguous else "DISEASE_DIAGNOSED"
        uncertainty_note = t(lang, "possible_diagnoses") if is_ambiguous else None

        # Safety rule: Never display confident chemical prescription on ambiguous diagnosis
        advisory = build_treatment_advisory(
            db,
            top1_slug,
            confidence=top1_prob,
            uncertainty_note=uncertainty_note,
            lang=lang,
            farmer_context=farmer_context,
            allow_chemical=(not is_ambiguous),
        )

        self._log_prediction(
            db, request_id, image_sha256, True, "PLANT", crop_slug, "DISEASED",
            top1_slug, outcome, round(top1_prob, 4), round(dis_energy, 4), farmer_context,
        )

        primary_row = db.query(Disease).filter_by(slug=top1_slug).first()
        return {
            "request_id": request_id,
            "pipeline_outcome": outcome,
            "message": uncertainty_note or (advisory["instruction_sheet"]["A_diagnosis"]["disease_identified"] if advisory.get("found") else top1_slug),
            "stage_a_quality": quality_dict,
            "stage_b_plant": stage_b,
            "stage_c_crop": stage_c,
            "stage_d_health": stage_d,
            "stage_e_disease": {
                "disease_slug": top1_slug,
                "disease_name": (primary_row.names_i18n.get(lang) or primary_row.common_name) if primary_row else top1_slug,
                "scientific_name": primary_row.scientific_name if primary_row else None,
                "disease_category": primary_row.disease_category if primary_row else None,
                "confidence": round(top1_prob, 4),
                "ood_energy_score": round(dis_energy, 4),
                "is_ambiguous": is_ambiguous,
                "severity": {
                    "status": "not_validated",
                    "message": t(lang, "severity_not_validated"),
                },
                "alternatives": alternatives,
            },
            "instruction_sheet": advisory.get("instruction_sheet"),
            "references": advisory.get("references", []),
        }

    def _approved_dataset_dir(self) -> Path:
        d = DATA_DIR / "approved_dataset"
        d.mkdir(parents=True, exist_ok=True)
        return d

    @torch.no_grad()
    def _extract_disease_embedding(self, img_bytes: bytes) -> Optional[np.ndarray]:
        m_e = self.stages.get("disease_id")
        if m_e is None:
            return None
        try:
            pil_rgb = Image.open(io.BytesIO(img_bytes)).convert("RGB")
            tf = m_e.tta_transforms[0]
            tensor = tf(pil_rgb).unsqueeze(0).to(self.device)
            feats = m_e.model.forward_features(tensor)
            pooled = m_e.model.forward_head(feats, pre_logits=True)
            vec = pooled.float().squeeze(0).cpu().numpy()
            norm = float(np.linalg.norm(vec))
            return (vec / norm) if norm > 1e-8 else None
        except Exception:
            return None

    def _load_learned_samples(self) -> None:
        manifest = self._approved_dataset_dir() / "manifest.jsonl"
        if not manifest.exists():
            return
        loaded: Dict[str, Dict[str, Any]] = {}
        for line in manifest.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line:
                continue
            try:
                rec = json.loads(line)
                sha = rec.get("image_sha256")
                if not sha:
                    continue
                img_path = self._approved_dataset_dir().parent / str(rec.get("relative_path", ""))
                if img_path.exists() and rec.get("embedding") is None:
                    emb = self._extract_disease_embedding(img_path.read_bytes())
                    if emb is not None:
                        rec["embedding"] = emb
                loaded[sha] = rec
            except Exception:
                continue
        self.learned_samples = list(loaded.values())

    def add_approved_sample(
        self,
        sample_id: str,
        crop_slug: str,
        disease_slug: str,
        crop_label: str,
        disease_label: str,
        image_sha256: str,
        split: str = "train",
        img_bytes: Optional[bytes] = None,
    ) -> Dict[str, Any]:
        ds_dir = self._approved_dataset_dir()
        safe_split = split if split in {"train", "val"} else "train"
        target_dir = ds_dir / safe_split / crop_slug / disease_slug
        target_dir.mkdir(parents=True, exist_ok=True)
        rel_path = f"approved_dataset/{safe_split}/{crop_slug}/{disease_slug}/{image_sha256}.jpg"

        dhash = None
        emb = None
        has_image = False
        if img_bytes:
            (ds_dir.parent / rel_path).write_bytes(img_bytes)
            dhash = _compute_dhash(img_bytes)
            emb = self._extract_disease_embedding(img_bytes)
            has_image = True

        rec = {
            "sample_id": sample_id,
            "split": safe_split,
            "crop_slug": crop_slug,
            "disease_slug": disease_slug,
            "crop_label": crop_label or crop_slug,
            "disease_label": disease_label or disease_slug,
            "class_label": f"{crop_slug}__{disease_slug}",
            "image_sha256": image_sha256,
            "dhash": dhash,
            "relative_path": rel_path,
            "has_image": has_image,
            "approved_at": datetime.now(timezone.utc).isoformat(),
        }

        # Update manifest.jsonl (deduplicated by image_sha256)
        manifest = ds_dir / "manifest.jsonl"
        existing_map: Dict[str, Dict[str, Any]] = {}
        if manifest.exists():
            for line in manifest.read_text(encoding="utf-8").splitlines():
                if line.strip():
                    try:
                        row = json.loads(line)
                        existing_map[row["image_sha256"]] = row
                    except Exception:
                        pass
        existing_map[image_sha256] = rec
        manifest.write_text(
            "\n".join(json.dumps(r, ensure_ascii=False) for r in existing_map.values()) + "\n",
            encoding="utf-8",
        )

        # Write standard CSV metadata for ML dataset inspection/training
        csv_path = ds_dir / "metadata.csv"
        with csv_path.open("w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(
                f,
                fieldnames=[
                    "sample_id", "split", "crop_slug", "disease_slug",
                    "crop_label", "disease_label", "class_label",
                    "image_sha256", "dhash", "relative_path", "has_image", "approved_at",
                ],
            )
            writer.writeheader()
            for r in existing_map.values():
                writer.writerow({k: r.get(k, "") for k in writer.fieldnames})

        mem_rec = dict(rec)
        if emb is not None:
            mem_rec["embedding"] = emb
        self.learned_samples = [s for s in self.learned_samples if s.get("image_sha256") != image_sha256]
        self.learned_samples.append(mem_rec)

        return {"dhash": dhash, "total_samples": len(existing_map), "relative_path": rel_path}

    def _match_learned_sample(self, img_bytes: bytes, image_sha256: str) -> Optional[Dict[str, Any]]:
        if not self.learned_samples:
            return None
        for s in self.learned_samples:
            if s.get("image_sha256") == image_sha256:
                return s
        q_dhash = _compute_dhash(img_bytes)
        if q_dhash:
            best_s = None
            best_dist = 7
            for s in self.learned_samples:
                dist = _hamming_distance_hex(q_dhash, s.get("dhash"))
                if dist < best_dist:
                    best_dist = dist
                    best_s = s
            if best_s is not None:
                return best_s
        q_emb = self._extract_disease_embedding(img_bytes)
        if q_emb is not None:
            best_s = None
            best_sim = 0.94
            for s in self.learned_samples:
                s_emb = s.get("embedding")
                if s_emb is not None:
                    sim = float(np.dot(q_emb, s_emb))
                    if sim >= best_sim:
                        best_sim = sim
                        best_s = s
            if best_s is not None:
                return best_s
        return None

    def _build_learned_response(
        self,
        db: Session,
        sample: Dict[str, Any],
        request_id: str,
        image_sha256: str,
        quality_dict: dict,
        lang: str,
        farmer_context: Optional[Dict[str, Any]],
    ) -> Dict[str, Any]:
        crop_slug = sample.get("crop_slug") or "plant"
        disease_slug = sample.get("disease_slug") or "verified_condition"
        crop_label = sample.get("crop_label") or crop_slug
        disease_label = sample.get("disease_label") or disease_slug
        is_healthy = "healthy" in disease_slug.lower() or "healthy" in disease_label.lower()
        outcome = "HEALTHY_PLANT" if is_healthy else "DISEASE_DIAGNOSED"

        crop_row = db.query(Crop).filter_by(slug=crop_slug).first()
        dis_row = db.query(Disease).filter_by(slug=disease_slug).first()
        crop_name_i18n = crop_row.names_i18n if crop_row else {"en": crop_label, "hi": crop_label, "bn": crop_label}
        dis_name_loc = (dis_row.names_i18n.get(lang) or dis_row.common_name) if dis_row else disease_label

        advisory = (
            {"found": False, "instruction_sheet": None, "references": []}
            if is_healthy
            else build_treatment_advisory(
                db,
                disease_slug,
                confidence=0.98,
                uncertainty_note=None,
                lang=lang,
                farmer_context=farmer_context,
                allow_chemical=True,
            )
        )

        self._log_prediction(
            db, request_id, image_sha256, True, "PLANT", crop_slug,
            "HEALTHY" if is_healthy else "DISEASED",
            disease_slug, outcome, 0.98, None, farmer_context,
        )

        return {
            "request_id": request_id,
            "pipeline_outcome": outcome,
            "learned_from_feedback": True,
            "model_version": "plantguard-learned-v1",
            "image_sha256": image_sha256,
            "message": f"Verified diagnosis: {dis_name_loc} ({crop_label})",
            "stage_a_quality": quality_dict,
            "stage_b_plant": {"status": "PLANT", "plant_probability": 0.99, "non_plant_probability": 0.01},
            "stage_c_crop": {
                "crop_slug": crop_slug,
                "crop_name": crop_name_i18n,
                "confidence": 0.98,
            },
            "stage_d_health": {
                "status": "HEALTHY" if is_healthy else "DISEASED",
                "healthy_probability": 0.98 if is_healthy else 0.02,
                "diseased_probability": 0.02 if is_healthy else 0.98,
            },
            "stage_e_disease": {
                "disease_slug": disease_slug,
                "disease_name": dis_name_loc,
                "scientific_name": dis_row.scientific_name if dis_row else None,
                "disease_category": dis_row.disease_category if dis_row else None,
                "confidence": 0.98,
                "is_ambiguous": False,
                "alternatives": [],
            },
            "instruction_sheet": advisory.get("instruction_sheet"),
            "references": advisory.get("references", []),
        }


_engine_singleton: Optional[PlantGuardEngine] = None


def get_engine() -> PlantGuardEngine:
    global _engine_singleton
    if _engine_singleton is None:
        _engine_singleton = PlantGuardEngine()
    return _engine_singleton
