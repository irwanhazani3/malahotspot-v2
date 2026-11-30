FROM alpine:3.20

ARG PB_VERSION=0.40.6
ARG TARGETARCH=amd64

# Alpine sudah membawa ca-certificates, wget, dan unzip (busybox), jadi tidak
# perlu `apk add` yang bisa gagal saat mirror sedang bermasalah.
RUN set -eux; \
    url="https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}/pocketbase_${PB_VERSION}_linux_${TARGETARCH}.zip"; \
    for i in 1 2 3; do \
      wget -q -O /tmp/pb.zip "$url" && break; \
      if [ "$i" -eq 3 ]; then exit 1; fi; \
      sleep 3; \
    done; \
    unzip -q /tmp/pb.zip -d /usr/local/bin; \
    chmod +x /usr/local/bin/pocketbase; \
    rm /tmp/pb.zip; \
    adduser -D -u 1000 pocketbase; \
    mkdir -p /pb/pb_data /pb/pb_public /pb/pb_hooks /pb/pb_migrations; \
    chown -R pocketbase:pocketbase /pb

COPY --chown=pocketbase:pocketbase pb_public     /pb/pb_public
COPY --chown=pocketbase:pocketbase pb_hooks      /pb/pb_hooks
COPY --chown=pocketbase:pocketbase pb_migrations /pb/pb_migrations

USER pocketbase
WORKDIR /pb
EXPOSE 8090

HEALTHCHECK --interval=30s --timeout=3s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8090/api/app/ping || exit 1

CMD ["pocketbase", "serve", \
     "--dir=/pb/pb_data", \
     "--publicDir=/pb/pb_public", \
     "--hooksDir=/pb/pb_hooks", \
     "--migrationsDir=/pb/pb_migrations", \
     "--http=0.0.0.0:8090"]
