# syntax=docker/dockerfile:1
# One image = API + built frontend, for a single-URL deploy (Render, Fly, any Docker host).

FROM node:20-slim AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:latest /uv /usr/local/bin/uv
# ffmpeg -> ffprobe (audio duration)
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg curl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --frozen --no-install-project --no-group test
COPY backend/ ./
COPY --from=web /web/dist /app/static

ENV PATH="/app/.venv/bin:$PATH" \
    DATABASE_URL="sqlite:////data/db/notes.db" \
    UPLOAD_DIR="/data/uploads" \
    CONFIG_DIR="/data/config" \
    STATIC_DIR="/app/static" \
    ASR_PROVIDER="gemini"

EXPOSE 8000
# Render injects $PORT; default 8000 elsewhere.
CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}"]
