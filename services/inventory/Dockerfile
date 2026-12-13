FROM python:3.12-slim

RUN useradd --create-home --shell /bin/bash appuser

WORKDIR /app

COPY services/common /app/common
RUN pip install --no-cache-dir /app/common

COPY services/inventory /app/inventory
WORKDIR /app/inventory

RUN pip install --no-cache-dir "uvicorn[standard]>=0.30" && chown -R appuser:appuser /app

USER appuser

EXPOSE 8000

CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}"]
