FROM node:24-alpine

WORKDIR /app

COPY package.json server.js ./
COPY shared ./shared
COPY data/seed.js ./data/seed.js
COPY data/catalog-generator.js ./data/catalog-generator.js
COPY data/knowledge_base ./data/knowledge_base
COPY services ./services
COPY frontend ./frontend
COPY scripts ./scripts

ENV NODE_ENV=production
ENV PORT=8080
ENV DATA_DIR=/tmp/supplychainx-data

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/health || exit 1

CMD ["node", "server.js"]
