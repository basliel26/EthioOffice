FROM python:3.11-slim

WORKDIR /app

# Install runtime & build dependencies (includes postgresql-client for pg_dump/pg_restore CLI)
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    libpq-dev \
    postgresql-client \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Install python dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy application source code & entrypoint
COPY . .
RUN sed -i 's/\r$//' /app/docker-entrypoint.sh && chmod +x /app/docker-entrypoint.sh \
    && groupadd -r ethiooffice && useradd -r -g ethiooffice ethiooffice \
    && mkdir -p /app/storage_data /app/backups \
    && chown -R ethiooffice:ethiooffice /app

USER ethiooffice

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD curl -fsS http://127.0.0.1:8000/api/v1/health >/dev/null || exit 1

ENTRYPOINT ["/app/docker-entrypoint.sh"]
