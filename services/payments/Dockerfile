FROM python:3.12-slim

RUN useradd --create-home --shell /bin/bash appuser

WORKDIR /app

# Copy common package and install it
COPY services/common /app/common
RUN pip install --no-cache-dir /app/common

# Copy payments service
COPY services/payments /app/payments
WORKDIR /app/payments

# Install service runtime dependencies
RUN pip install --no-cache-dir "uvicorn[standard]>=0.30" && chown -R appuser:appuser /app

USER appuser

EXPOSE 8000

CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}"]