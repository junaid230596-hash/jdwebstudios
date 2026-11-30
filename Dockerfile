# JD Web Studios API. Build:  docker build -t jdws-api .   Run: see docker-compose.yml and docs/DEPLOYMENT.md
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/company-website/package.json apps/company-website/
COPY apps/central-admin/package.json apps/central-admin/
COPY apps/client-portal/package.json apps/client-portal/
COPY packages/shared-types/package.json packages/shared-types/
RUN npm ci --ignore-scripts
COPY apps/api apps/api
RUN npm run build -w @jdws/api

FROM node:22-alpine AS run
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/company-website/package.json apps/company-website/
COPY apps/central-admin/package.json apps/central-admin/
COPY apps/client-portal/package.json apps/client-portal/
COPY packages/shared-types/package.json packages/shared-types/
RUN npm ci --omit=dev --ignore-scripts -w @jdws/api && npm cache clean --force
COPY --from=build /app/apps/api/dist apps/api/dist
COPY database database
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD wget -qO- "http://127.0.0.1:${PORT:-4000}/api/health" || exit 1
CMD ["node", "apps/api/dist/server.js"]
