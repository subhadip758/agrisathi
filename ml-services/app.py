import spaces
import gradio as gr
from api.routes.plantguard import router as plantguard_router
from kb.seed import seed_knowledge_base
from pipeline.inference import get_engine

seed_knowledge_base()
get_engine()

@spaces.GPU
def check_gpu_status():
    engine = get_engine()
    return f"PlantGuard AI Ready (models_loaded={engine.is_ready()}, device={engine.device})"

with gr.Blocks(title="AgriSathi PlantGuard ML Service") as demo:
    gr.Markdown("# 🌱 AgriSathi PlantGuard AI Service\nFastAPI + PyTorch inference API is running at `/api/v1/...` and `/health`.")
    status_btn = gr.Button("Check ML Status")
    status_out = gr.Textbox(label="Status")
    status_btn.click(fn=check_gpu_status, outputs=status_out)

app, _, _ = demo.launch(
    server_name="0.0.0.0",
    prevent_thread_lock=True,
    show_error=True,
)
fastapi_target = getattr(demo, "server_app", None) or app
before_count = len(fastapi_target.router.routes)

@fastapi_target.get("/health")
def health():
    engine = get_engine()
    return {
        "status": "ok",
        "service": "PlantGuard AI — AgriSathi ML & Advisory Service",
        "models_loaded": engine.is_ready(),
        "device": str(engine.device),
    }

fastapi_target.include_router(plantguard_router)

# Ensure /health and /api/v1/* match before Gradio's catch-all UI route
new_routes = fastapi_target.router.routes[before_count:]
fastapi_target.router.routes[:] = new_routes + fastapi_target.router.routes[:before_count]

demo.block_thread()
