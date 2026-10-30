# Generic image for every Node service. Build context = repo root.
#   docker build -f docker/node-service.Dockerfile --build-arg SERVICE=services/auth-service .
FROM node:20-alpine
ARG SERVICE
WORKDIR /app/shared/node-common
COPY shared/node-common/package.json ./
RUN npm install --omit=dev
COPY shared/node-common/ ./
WORKDIR /app/${SERVICE}
COPY ${SERVICE}/package.json ./
RUN npm install --omit=dev
COPY ${SERVICE}/ ./
ENV NODE_ENV=production
CMD ["node", "src/index.js"]
