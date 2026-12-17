# syntax=docker/dockerfile:1
FROM node:24-alpine AS build
WORKDIR /app
ARG VITE_GIT_VERSION
ARG VITE_GIT_SHA
ARG VITE_GIT_COUNT
ARG VITE_APP_VERSION
ENV VITE_GIT_VERSION=$VITE_GIT_VERSION
ENV VITE_GIT_SHA=$VITE_GIT_SHA
ENV VITE_GIT_COUNT=$VITE_GIT_COUNT
ENV VITE_APP_VERSION=$VITE_APP_VERSION
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.27-alpine AS runtime
COPY nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
ENV BACKEND_TARGET=http://backend:5000
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/healthz >/dev/null || exit 1
