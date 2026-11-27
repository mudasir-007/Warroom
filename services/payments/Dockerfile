FROM python:3.11-slim

WORKDIR /app

# Copy common package and install it
COPY services/common /app/common
RUN pip install --no-cache-dir /app/common

# Copy payments service
COPY services/payments /app/payments
WORKDIR /app/payments

# Install local dependencies
RUN pip install --no-cache-dir fastapi uvicorn[standard]

EXPOSE 8000

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]