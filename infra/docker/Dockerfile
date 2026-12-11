FROM node:22-bookworm-slim AS runtime
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
ENV NODE_ENV=production BIND_HOST=0.0.0.0

FROM runtime AS gateway
COPY frontend ./frontend
COPY backend/gateway ./backend/gateway
COPY backend/packages/processing/src/limits.mjs ./backend/packages/processing/src/limits.mjs
USER node

FROM runtime AS processors
RUN apt-get update \
    && apt-get install -y --no-install-recommends libreoffice-core libreoffice-writer libreoffice-calc libreoffice-impress \
       ghostscript qpdf ocrmypdf tesseract-ocr-eng tesseract-ocr-spa poppler-utils python3-fitz fonts-liberation fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*
COPY backend/services ./backend/services
COPY backend/packages ./backend/packages
USER node
