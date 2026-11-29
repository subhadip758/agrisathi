"""
FastAPI entrypoint for PlantGuard AI & AgriSathi ML Services.

Run with:
    uvicorn api.app:app --host 0.0.0.0 --port 8000
"""
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from api.routes.plantguard import router as plantguard_router
from core.config import settings
from kb.database import SessionLocal
from kb.models import Crop, ModelVersion
from kb.seed import seed_knowledge_base
from pipeline.inference import get_engine


@asynccontextmanager
async def lifespan(_: FastAPI):
    seed_knowledge_base()
    get_engine()
    yield


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(plantguard_router)


@app.get("/health")
def health():
    engine = get_engine()
    db = SessionLocal()
    try:
        crop_count = db.query(Crop).filter_by(is_supported=True).count()
        active_models = [
            {"stage": m.stage, "architecture": m.architecture, "version_tag": m.version_tag}
            for m in db.query(ModelVersion).filter_by(is_active=True).all()
        ]
    finally:
        db.close()

    return {
        "status": "ok",
        "service": settings.app_name,
        "kb_version": settings.kb_version,
        "models_loaded": engine.is_ready(),
        "device": str(engine.device),
        "supported_crops_count": crop_count,
        "active_models": active_models,
    }
