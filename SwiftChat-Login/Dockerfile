# Builds the login theme and puts it in Keycloak, so only Docker or Podman is needed.
# Keycloakify packs the theme with Maven, which is why this stage needs a JDK.
FROM docker.io/library/node:24-trixie-slim AS theme
RUN apt-get update \
  && apt-get install -y --no-install-recommends default-jdk-headless maven \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /theme
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY index.html tsconfig.json vite.config.ts ./
COPY public ./public
COPY src ./src
RUN npm run build-theme

FROM quay.io/keycloak/keycloak:26.7.0
COPY --from=theme /theme/dist_keycloak/swiftchat-login.jar /opt/keycloak/providers/
COPY keycloak/SwiftChat-realm.json /opt/keycloak/data/import/
# docker-compose.yml mounts a volume here. The folder must exist, or the volume belongs to root.
RUN mkdir /opt/keycloak/data/h2
