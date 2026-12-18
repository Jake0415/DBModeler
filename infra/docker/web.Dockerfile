# neodb/web — 사용자 입구(T-P1-19, 인프라 03 §4 · §5.0 · §5.2 · §14 I-02 · I-04): nginx + 화면 빌드(apps/web).
# 빌드(문맥 = 저장소 루트):  node scripts/prod-images.mjs      — 태그 <주.부.수정>-b<빌드일> · OCI 라벨 · 이미지 목록 JSON · SBOM
#   직접:  docker build --platform linux/amd64 -f infra/docker/web.Dockerfile -t neodb/web:<태그> --build-arg VERSION=<태그> … .
#   빌드 문맥 허용 목록은 이 파일 옆 web.Dockerfile.dockerignore(BuildKit이 루트 .dockerignore 대신 읽는다).
# 기반: nginx:1.30-alpine(stable — 03 §5.2), 태그@sha256 고정(백엔드 01 §14.1). 다이제스트는 여러 플랫폼 목록(index) 값 —
#   `docker buildx imagetools inspect nginx:1.30-alpine`(1.30.8, linux/amd64 매니페스트 sha256:0616b208…). 빌드 단계는 api 이미지와 같은 node 기반.
#   syntax 줄을 두지 않는다 — 빌드 때 frontend 이미지를 원격에서 받지 않게(오프라인 빌드 서버).
# 실행: 비루트(101:101 — 이미지의 nginx 사용자) · 읽기 전용 루트 전제(쓰기는 /tmp tmpfs — pid · 임시 폴더) · 컨테이너 포트 8080 · 8443.
#   공식 이미지의 진입 스크립트(/docker-entrypoint.sh — 설정 파일을 고쳐 쓰는 단계들)는 지우고 nginx를 바로 띄운다(읽기 전용 루트).
#   인증서 · 키는 이미지에 없다 — compose 비밀 파일(/run/secrets/neodb-tls-cert · neodb-tls-key).

FROM node:26.14-trixie-slim@sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389 AS build
ENV NPM_CONFIG_UPDATE_NOTIFIER=false \
    NPM_CONFIG_FUND=false \
    NPM_CONFIG_AUDIT=false
WORKDIR /app
# 잠금 파일 · 모든 workspace 선언(npm ci가 잠금과 맞춰 본다) — 소스가 바뀌어도 의존성 층은 다시 만들지 않는다
COPY package.json package-lock.json ./
COPY packages/domain/package.json packages/domain/
COPY packages/rules/package.json packages/rules/
COPY packages/db/package.json packages/db/
COPY packages/api-client/package.json packages/api-client/
COPY packages/model-doc/package.json packages/model-doc/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/collab/package.json apps/collab/
COPY apps/worker/package.json apps/worker/
RUN npm ci --ignore-scripts
COPY tsconfig.base.json ./
COPY packages/domain/ packages/domain/
COPY packages/rules/ packages/rules/
COPY packages/api-client/ packages/api-client/
# 공동 편집 문서 모델(F-1196 — 화면이 @neodb/model-doc을 쓴다. 빠지면 깨끗한 빌드에서 실패)
COPY packages/model-doc/ packages/model-doc/
COPY apps/web/ apps/web/
# 화면이 쓰는 공용 패키지(dist) → Vite 번들. 형식 검사(tsc --noEmit)는 CI(npm run build)가 한다 — 이미지에는 번들만.
# 소스 맵은 넣지 않는다(소스를 내보내지 않는다). 인라인 스크립트가 없어야 CSP(script-src 'self')가 해시 없이 맞는다 — 있으면 빌드 실패.
RUN npx tsc -b packages/domain packages/rules packages/api-client packages/model-doc \
 && cd apps/web && npx vite build \
 && find dist -name '*.map' -delete \
 && test -f dist/index.html \
 && ! grep -Eq '<script>|<script [^>]*>[^<]' dist/index.html

FROM nginx:1.30-alpine@sha256:8eb04fe3b385090e9aa02961f77398ad09b6bf33ab07f6669a5bb7acce22c0d3 AS runtime
# 기본 사이트 · 진입 스크립트(설정을 고쳐 쓰는 단계 — 읽기 전용 루트와 맞지 않는다) · 기본 화면을 지운다
RUN rm -rf /etc/nginx/conf.d /docker-entrypoint.d /docker-entrypoint.sh /usr/share/nginx/html \
 && install -d -m 0755 /usr/share/nginx/html /etc/nginx/neodb
COPY infra/nginx/nginx.conf /etc/nginx/nginx.conf
COPY infra/nginx/neodb/ /etc/nginx/neodb/
# 80 → 443 이동 포트 조각을 /tmp에 만들고 nginx로 바뀌는 진입 스크립트(TP119-03 — NEODB_HTTPS_PORT)
COPY infra/nginx/web-entrypoint.sh /usr/local/bin/neodb-web-entrypoint
COPY --from=build /app/apps/web/dist/ /usr/share/nginx/html/
# 점검 페이지(T-P6-704 · BH-ops-status-034 ~ 036) — 화면 빌드와 다른 폴더(앱 번들 · API에 기대지 않는 정적 한 파일). nginx error_page 502 503 504가 내보낸다
COPY infra/nginx/maintenance/maintenance.html /usr/share/nginx/maintenance/maintenance.html
# 빌드 PC의 줄 끝과 무관하게 LF · 설정과 화면 파일은 root 소유 읽기만(실행 UID 101이 고칠 수 없다)
RUN sed -i 's/\r$//' /etc/nginx/nginx.conf /etc/nginx/neodb/*.conf /usr/local/bin/neodb-web-entrypoint /usr/share/nginx/maintenance/maintenance.html \
 && chown -R root:root /etc/nginx /usr/share/nginx/html /usr/share/nginx/maintenance /usr/local/bin/neodb-web-entrypoint \
 && chmod -R a-w,a+rX /etc/nginx /usr/share/nginx/html /usr/share/nginx/maintenance \
 && chmod 0555 /usr/local/bin/neodb-web-entrypoint

ARG VERSION=0.0.0-b00000000
ARG REVISION=unknown
ARG CREATED=1970-01-01T00:00:00Z
ARG SOURCE=
LABEL org.opencontainers.image.title="neodb/web" \
      org.opencontainers.image.description="NeoDB 사용자 입구 — HTTPS · 화면 파일 · api/공동 편집 연결 · 보안 헤더 · 업로드 크기 · 속도 제한(nginx + 화면 빌드)" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${REVISION}" \
      org.opencontainers.image.created="${CREATED}" \
      org.opencontainers.image.source="${SOURCE}" \
      org.opencontainers.image.vendor="NeoDB" \
      org.opencontainers.image.base.name="docker.io/library/nginx:1.30-alpine" \
      org.opencontainers.image.base.digest="sha256:8eb04fe3b385090e9aa02961f77398ad09b6bf33ab07f6669a5bb7acce22c0d3"

USER 101:101
EXPOSE 8080 8443
STOPSIGNAL SIGQUIT
ENTRYPOINT ["/usr/local/bin/neodb-web-entrypoint"]
CMD ["-g", "daemon off;"]
