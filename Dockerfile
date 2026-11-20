# Stage 1: Build React Frontend
FROM node:20-alpine AS frontend-builder
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# Stage 2: Python Backend Runtime
FROM python:3.12-slim-bookworm

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1
ENV PORT=8000

WORKDIR /app

RUN groupadd --gid 10001 quizapp \
    && useradd --uid 10001 --gid quizapp --create-home --home-dir /home/quizapp \
        --shell /usr/sbin/nologin quizapp \
    && mkdir -p /app/media /app/staticfiles \
    && chown quizapp:quizapp /app /app/media /app/staticfiles

RUN apt-get update && apt-get install -y --no-install-recommends \
    libpq5 \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY --chown=quizapp:quizapp . .

# Copy built frontend assets into Django static tree
COPY --from=frontend-builder --chown=quizapp:quizapp /app/quiz_app/static/react/ ./quiz_app/static/react/

RUN if [ -f /app/entrypoint.sh ]; then sed -i 's/\r$//' /app/entrypoint.sh && chmod +x /app/entrypoint.sh; fi

EXPOSE 8000

USER quizapp

ENTRYPOINT ["/app/entrypoint.sh"]
