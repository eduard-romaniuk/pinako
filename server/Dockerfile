ARG ALPINE_VERSION=3.22


FROM alpine:$ALPINE_VERSION AS prereqs
WORKDIR /opt/app

RUN apk --no-cache add \
        python3 \
        python3-dev \
        py3-pip \
        build-base \
        libheif \
        libheif-dev \
        libavif \
        libavif-dev \
        ffmpeg \
        # from requirements.txt: \
        py3-yaml \
        py3-psycopg2 \
        py3-sqlalchemy \
        py3-certifi \
        py3-numpy \
        py3-pillow \
        py3-pynacl \
        py3-tz \
        py3-pyrfc3339 \
        # backup schedules in a time zone \
        tzdata
RUN pip3 install --no-cache-dir --disable-pip-version-check --break-system-packages \
        "alembic>=1.13.0" \
        "coloredlogs>=15.0.1" \
        # the REST layer's cgi module, for when the base image's Python
        # (3.13 and later) no longer has it
        "legacy-cgi>=2.6" \
        # pillow-heif v1.5.0 breaks linux/arm/v7 support
        "pillow-heif>=1.0.0,<1.5.0" \
        "pillow-avif-plugin>=1.4.6"
# gallery-dl for uploads from page URLs, pinned as a known-good fallback;
# newer versions get installed into the /gallery-dl volume at runtime
ARG GALLERY_DL_VERSION=1.32.22
RUN pip3 install --no-cache-dir --disable-pip-version-check --break-system-packages \
        --target /opt/gallery-dl "gallery-dl==${GALLERY_DL_VERSION}"

COPY ./ /opt/app/
RUN rm -rf /opt/app/pinako/tests


FROM --platform=$BUILDPLATFORM prereqs AS testing
WORKDIR /opt/app

RUN apk --no-cache add \
        py3-pip \
        py3-pytest \
        py3-pytest-cov \
        postgresql \
        postgresql-contrib \
 && pip3 install --no-cache-dir --disable-pip-version-check --break-system-packages \
        pytest-pgsql \
        pytest-xdist \
        freezegun \
 && apk --no-cache del py3-pip \
 && addgroup app \
 && adduser -SDH -h /opt/app -g '' -G app app \
 && chown app:app /opt/app

COPY --chown=app:app ./pinako/tests /opt/app/pinako/tests/

ENV TEST_ENVIRONMENT="true"
USER app
ENTRYPOINT ["pytest", "--tb=short"]
CMD ["pinako/"]


FROM prereqs AS development
WORKDIR /opt/app

ARG PUID=1000
ARG PGID=1000

RUN apk --no-cache add \
    dumb-init \
    py3-pip \
    py3-setuptools \
    py3-waitress \
    && pip3 install --no-cache-dir --disable-pip-version-check --break-system-packages \
    hupper \
    && mkdir -p /opt/app /data /gallery-dl \
    && addgroup -g ${PGID} app \
    && adduser -SDH -h /opt/app -g '' -G app -u ${PUID} app \
    && chown -R app:app /opt/app /data /gallery-dl

USER app
CMD ["/opt/app/docker-start-dev.sh"]

# shown in Settings > About; empty for a development build
ARG APP_VERSION
ENV APP_VERSION=${APP_VERSION}

ARG PORT=6666
ENV PORT=${PORT}
EXPOSE ${PORT}

ARG THREADS=4
ENV THREADS=${THREADS}

VOLUME ["/data/"]


FROM prereqs AS release

COPY ./ /opt/app/
RUN rm -rf /opt/app/pinako/tests

WORKDIR /opt/app

ARG PUID=1000
ARG PGID=1000

RUN apk --no-cache add \
        dumb-init \
        py3-pip \
        py3-setuptools \
        py3-waitress \
 && mkdir -p /opt/app /data /gallery-dl \
 && addgroup -g ${PGID} app \
 && adduser -SDH -h /opt/app -g '' -G app -u ${PUID} app \
 && chown -R app:app /opt/app /data /gallery-dl

USER app
CMD ["/opt/app/docker-start.sh"]

ARG PORT=6666
ENV PORT=${PORT}
EXPOSE ${PORT}

ARG THREADS=4
ENV THREADS=${THREADS}

VOLUME ["/data/"]

# shown in Settings > About; empty for a development build
ARG APP_VERSION
ENV APP_VERSION=${APP_VERSION}

ARG DOCKER_REPO
ARG BUILD_DATE
ARG SOURCE_COMMIT
LABEL \
    maintainer="" \
    org.opencontainers.image.version="${APP_VERSION}" \
    org.opencontainers.image.title="${DOCKER_REPO}" \
    org.opencontainers.image.url="https://github.com/eduard-romaniuk/pinako" \
    org.opencontainers.image.documentation="https://github.com/eduard-romaniuk/pinako/blob/${SOURCE_COMMIT}/doc/INSTALL.md" \
    org.opencontainers.image.created="${BUILD_DATE}" \
    org.opencontainers.image.source="https://github.com/eduard-romaniuk/pinako" \
    org.opencontainers.image.revision="${SOURCE_COMMIT}" \
    org.opencontainers.image.licenses="GPL-3.0"


# The worker runs background jobs (import folder, auto-tagging, SauceNAO).
# ONNX Runtime has no musl build on Alpine 3.22, so this stage is
# Debian-based with pip wheels.
FROM python:3.12-slim-trixie AS worker
WORKDIR /opt/app

ARG PUID=1000
ARG PGID=1000

# imports create items, which reads image sizes with ffprobe and makes
# thumbnails with ffmpeg, like the server; backups export the database with
# pg_dump, which must be the database's version (17) or newer
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg postgresql-client-17 tzdata \
 && rm -rf /var/lib/apt/lists/*

# the same packages as requirements.txt, plus ONNX Runtime
RUN pip install --no-cache-dir --disable-pip-version-check \
        "alembic>=1.13.0" \
        "certifi" \
        "coloredlogs>=15.0.1" \
        "legacy-cgi>=2.6" \
        "numpy>=2.0.0" \
        "pillow>=11.2.1" \
        "pillow-avif-plugin>=1.4.6" \
        "pillow-heif>=1.3.0" \
        "psycopg[binary]>=3.2" \
        "pynacl>=1.6.2" \
        "pyRFC3339>=2.1.0" \
        "pytz" \
        "pyyaml>=6.0" \
        "SQLAlchemy>=2.0.0" \
        "onnxruntime>=1.20" \
        dumb-init \
 && groupadd -g ${PGID} app \
 && useradd -M -d /opt/app -g app -u ${PUID} app \
 && mkdir -p /data /models /import /backup \
 && chown app:app /data /models /import /backup

COPY ./ /opt/app/
RUN rm -rf /opt/app/pinako/tests

USER app
# ONNX Runtime keeps a little state in the home folder
ENV HOME=/tmp
VOLUME ["/data/", "/models/"]
ENTRYPOINT ["/usr/local/bin/dumb-init", "--"]
CMD ["python3", "-m", "pinako.worker"]

ARG APP_VERSION
LABEL org.opencontainers.image.version="${APP_VERSION}"
