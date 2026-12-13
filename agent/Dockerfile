FROM python:3.12-slim

RUN apt-get update && apt-get install -y --no-install-recommends git && rm -rf /var/lib/apt/lists/*
RUN useradd --create-home --shell /bin/bash appuser

WORKDIR /app

COPY services/common /app/common
RUN pip install --no-cache-dir /app/common

COPY agent /app/agent
RUN pip install --no-cache-dir /app/agent && chown -R appuser:appuser /app

USER appuser

EXPOSE 8080

CMD ["sh", "-c", "uvicorn warroom_agent.main:app --host 0.0.0.0 --port ${PORT:-8080}"]
