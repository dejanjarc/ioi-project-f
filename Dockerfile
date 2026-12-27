# syntax=docker/dockerfile:1
FROM node:22-alpine AS build
WORKDIR /app
RUN apk add --no-cache python3 tzdata
ENV TZ=Europe/Ljubljana
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY data ./data
COPY scripts ./scripts
COPY web ./web
COPY tsconfig.json ./
RUN npm run build

FROM nginxinc/nginx-unprivileged:stable-alpine AS runtime
COPY --from=build /app/web/dist/ /usr/share/nginx/html/
HEALTHCHECK --interval=10s --timeout=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/ >/dev/null || exit 1
