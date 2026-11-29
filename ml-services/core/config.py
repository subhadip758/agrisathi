from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


ML_SERVICES_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ML_SERVICES_ROOT / "data"
ARTIFACTS_DIR = ML_SERVICES_ROOT / "models" / "plantguard"
UPLOAD_DIR = ML_SERVICES_ROOT / "uploads"


class Settings(BaseSettings):
    app_name: str = "PlantGuard AI — AgriSathi ML & Advisory Service"
    app_version: str = "1.0.0"
    kb_version: str = "2026.11-india-cibrc-v1"
    database_url: str = f"sqlite:///{(DATA_DIR / 'plantguard_kb.db').as_posix()}"
    model_artifacts_dir: str = str(ARTIFACTS_DIR)
    upload_dir: str = str(UPLOAD_DIR)

    # Stage A quality thresholds (empirically tuned for field photos)
    min_image_width: int = 160
    min_image_height: int = 160
    min_laplacian_var: float = 45.0
    min_mean_luma: float = 35.0
    max_mean_luma: float = 232.0
    max_overexposed_ratio: float = 0.45
    max_underexposed_ratio: float = 0.65
    max_noise_sigma: float = 35.0
    min_plant_visibility_ratio: float = 0.08

    # Default calibrated thresholds (overridden by calibration.json from validation set)
    plant_low_threshold: float = 0.35
    plant_high_threshold: float = 0.70
    crop_conf_threshold: float = 0.50
    health_uncertain_margin: float = 0.65
    disease_conf_threshold: float = 0.45
    disease_ambiguity_margin: float = 0.12

    model_config = SettingsConfigDict(env_prefix="PLANTGUARD_", extra="ignore")


settings = Settings()
DATA_DIR.mkdir(parents=True, exist_ok=True)
ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
