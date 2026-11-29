FROM python:3.11-slim-bookworm

WORKDIR /app

# Install minimal system dependencies for OpenCV/Pillow
RUN apt-get update && apt-get install -y --no-install-recommends \
    libgl1 \
    libglib2.0-0 \
    libgomp1 \
    && rm -rf /var/lib/apt/lists/*

# Install CPU-only PyTorch & TorchVision first (avoids 2.5GB CUDA download)
RUN pip install --no-cache-dir \
    torch torchvision --index-url https://download.pytorch.org/whl/cpu

# Copy requirements and install Python dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy application code & trained models (data/ and .venv/ excluded by .dockerignore)
COPY . .

RUN mkdir -p /app/data /app/uploads

EXPOSE 8000
ENV PYTHONUNBUFFERED=1

CMD sh -c "uvicorn api.app:app --host 0.0.0.0 --port ${PORT:-8000}"
