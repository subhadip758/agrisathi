import os
import spaces
import gradio as gr
import uvicorn
from api.app import app as fastapi_app
from pipeline.inference import get_engine

@spaces.GPU
def check_gpu_status():
    engine = get_engine()
    return f"PlantGuard AI Ready (models_loaded={engine.is_ready()}, device={engine.device})"

with gr.Blocks(title="AgriSathi PlantGuard ML Service") as demo:
    gr.Markdown("# 🌱 AgriSathi PlantGuard AI Service\nFastAPI + PyTorch inference API is running at `/api/v1/...` and `/health`.")
    status_btn = gr.Button("Check ML Status")
    status_out = gr.Textbox(label="Status")
    status_btn.click(fn=check_gpu_status, outputs=status_out)

app = gr.mount_gradio_app(fastapi_app, demo, path="/ui")

if __name__ == "__main__":
    port = int(os.environ.get("GRADIO_SERVER_PORT", os.environ.get("PORT", "7861")))
    uvicorn.run(app, host="0.0.0.0", port=port)
