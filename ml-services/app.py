import os
import gradio as gr
import uvicorn
from api.app import app as fastapi_app

with gr.Blocks(title="AgriSathi PlantGuard ML Service") as demo:
    gr.Markdown("# 🌱 AgriSathi PlantGuard AI Service\nFastAPI + PyTorch inference API is running at `/api/v1/...` and `/health`.")

app = gr.mount_gradio_app(fastapi_app, demo, path="/ui")

if __name__ == "__main__":
    port = int(os.environ.get("PORT", "7860"))
    uvicorn.run(app, host="0.0.0.0", port=port)
