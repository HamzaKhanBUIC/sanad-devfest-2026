FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

RUN pip install --no-cache-dir uv

COPY backend/pyproject.toml /app/backend/pyproject.toml
COPY shared /app/shared
COPY ml-training/data /app/ml-training/data
COPY ml-training/artifacts/benchmark_results.json /app/ml-training/artifacts/benchmark_results.json
COPY backend /app/backend

WORKDIR /app/backend
RUN uv pip install --system --no-cache ".[cloud,voice,adk]"

ENV PORT=8080
EXPOSE 8080

CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8080} --workers 1"]
