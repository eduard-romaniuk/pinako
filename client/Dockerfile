# The browser extension (../extension) comes in as the build context named
# "extension" (see docker-compose.yml); its zip is served as
# /pinako-extension.zip for Settings > Account. It shares design tokens with
# the client, so both sit side by side as in the repository.
FROM --platform=$BUILDPLATFORM node:22-alpine AS builder
WORKDIR /opt/client
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
WORKDIR /opt/extension
COPY --from=extension package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
WORKDIR /opt/client
COPY . .
RUN npm run build
WORKDIR /opt/extension
COPY --from=extension . .
# the extension's version
ARG APP_VERSION
RUN npm run build && cp pinako-extension.zip /opt/client/dist/
WORKDIR /opt/client
RUN find dist -type f \( -name '*.js' -o -name '*.css' -o -name '*.svg' -o -name '*.html' \) -exec gzip -k -9 {} \;


FROM nginx:alpine AS release
COPY docker/nginx.conf /etc/nginx/nginx.conf
COPY docker/start.sh /start.sh
COPY --from=builder /opt/client/dist/ /var/www/
VOLUME ["/data"]
EXPOSE 80
CMD ["/start.sh"]

ARG APP_VERSION
ARG DOCKER_REPO
ARG BUILD_DATE
ARG SOURCE_COMMIT
LABEL \
    org.opencontainers.image.version="${APP_VERSION}" \
    org.opencontainers.image.title="${DOCKER_REPO}" \
    org.opencontainers.image.created="${BUILD_DATE}" \
    org.opencontainers.image.revision="${SOURCE_COMMIT}" \
    org.opencontainers.image.licenses="GPL-3.0"
