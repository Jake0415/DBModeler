# neodb/job-worker — 뒤에서 도는 작업 이미지(T-P6-701 · F-528 · F-1024, 인프라 03 §5.0 5번 · §5.2 · §14 I-04 · 백엔드 01 §13.7).
#   컨테이너 neodb-job-worker(작업 실행) · neodb-worker-install(배포 때 큐 설치 한 번 — 같은 이미지, 명령만 다름).
# 빌드(문맥 = 저장소 루트):  node scripts/prod-images.mjs      — 태그 <주.부.수정>-b<빌드일> · OCI 라벨 · 이미지 목록 JSON · SBOM
#   직접:  docker build --platform linux/amd64 -f infra/docker/job-worker.Dockerfile -t neodb/job-worker:<태그> --build-arg VERSION=<태그> … .
#   빌드 문맥 허용 목록은 이 파일 옆 job-worker.Dockerfile.dockerignore.
# 기반: api 이미지와 같은 node:26.14-trixie-slim 다이제스트. syntax 줄을 두지 않는다(오프라인 빌드 서버).
# 공식 ERD 렌더러(F-1024): Debian chromium(playwright-core가 CHROMIUM_PATH로 띄운다 — Playwright 브라우저 내려받기 없음) +
#   한글 글꼴 Noto CJK(fonts-noto-cjk — 화면 글꼴 목록에 없는 글자도 네모로 빠지지 않게). 빌드 때 Debian 저장소에 접속한다 —
#   오프라인 빌드 서버에서는 이 이미지를 미리 빌드해 반입한다(설치 묶음에는 이미지 tar로 들어간다).
# 실행: 비루트(1000:1000) · 읽기 전용 루트 전제(쓰기는 /data/files 볼륨 · /tmp tmpfs — Chromium 프로필은 HOME=/tmp) · PID 1 = docker-init.
#   비밀값은 이미지에 없다 — api와 같은 진입 스크립트가 /run/secrets 파일을 읽어 DATABASE_URL · ERD_RENDER_SECRET · DICT_ROW_SIG_KEY를 이 프로세스에만 넣는다.

FROM node:26.14-trixie-slim@sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389 AS base
ENV NPM_CONFIG_UPDATE_NOTIFIER=false \
    NPM_CONFIG_FUND=false \
    NPM_CONFIG_AUDIT=false
WORKDIR /app

# 잠금 파일 · 모든 workspace 선언 — npm ci가 잠금과 모든 workspace의 package.json을 맞춰 본다(소스는 넣지 않는다)
FROM base AS manifests
COPY package.json package-lock.json ./
COPY packages/domain/package.json packages/domain/
COPY packages/rules/package.json packages/rules/
COPY packages/db/package.json packages/db/
COPY packages/model-doc/package.json packages/model-doc/
COPY packages/api-client/package.json packages/api-client/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/collab/package.json apps/collab/
COPY apps/worker/package.json apps/worker/

# 빌드 단계 — 잠금 그대로 설치(개발 도구 포함) 뒤 worker와 worker가 쓰는 패키지만 tsc -b
FROM manifests AS build
RUN npm ci --ignore-scripts
COPY tsconfig.base.json ./
COPY packages/domain/ packages/domain/
COPY packages/rules/ packages/rules/
COPY packages/db/ packages/db/
COPY packages/model-doc/ packages/model-doc/
COPY apps/worker/ apps/worker/
RUN npx tsc -b packages/domain packages/rules packages/db packages/model-doc apps/worker \
 && find apps/worker/dist packages/domain/dist packages/rules/dist packages/db/dist packages/model-doc/dist -type f \( -name '*.d.ts' -o -name '*.map' \) -delete \
 && rm -f packages/db/dist/scripts/seed-test.js packages/db/dist/scripts/roles.js \
 && test -f apps/worker/dist/main.js && test -f apps/worker/dist/install-cli.js
# 설치 매니페스트(F-1834 · TP6201-09) — 서비스별 기대 버전 = 이 이미지 태그, 스키마 호환 범위 = 이 판의 마이그레이션 수. 운영 점검이 OPS_RELEASE_MANIFEST로 읽는다
ARG VERSION=0.0.0-b00000000
RUN node apps/worker/dist/ops/release-manifest-cli.js --version "$VERSION" --journal packages/db/migrations/meta/_journal.json --out /app/ops-release.json

# 운영 의존성 단계 — worker workspace와 그것이 쓰는 workspace의 운영 의존성만(playwright-core는 브라우저를 내려받지 않는다 — --ignore-scripts)
FROM manifests AS deps
RUN npm ci --omit=dev --ignore-scripts --workspace=@neodb/worker \
 && rm -rf apps/web apps/api apps/collab packages/api-client package-lock.json \
           node_modules/typescript node_modules/.bin/tsc node_modules/.bin/tsserver node_modules/.package-lock.json \
 && for l in node_modules/@neodb/*; do [ -e "$l" ] || rm -f "$l"; done \
 && test -d node_modules/@neodb/db/ && test -d node_modules/@neodb/domain/ && test -d node_modules/@neodb/rules/ && test -d node_modules/@neodb/model-doc/ \
 && test -d node_modules/playwright-core && test -d node_modules/yjs \
 && test ! -e node_modules/typescript && test ! -e node_modules/vitest && test ! -e node_modules/drizzle-kit \
 && test ! -e node_modules/react && test ! -e node_modules/vite && test ! -e node_modules/esbuild

FROM base AS runtime
ENV NODE_ENV=production \
    WORKER_HEALTH_PORT=4330 \
    CHROMIUM_PATH=/usr/bin/chromium \
    HOME=/tmp \
    XDG_CONFIG_HOME=/tmp/.config \
    XDG_CACHE_HOME=/tmp/.cache
# 렌더러(F-1024): Debian chromium + 한글 글꼴(Noto CJK) + 글꼴 설정. 글꼴 캐시는 빌드 때 만든다(실행 때 읽기 전용 루트에 쓰지 않게).
# 같은 층에서 openssl 계열도 3.5.10-1~deb13u1 이상인지 본다(api.Dockerfile D-019 덧붙임과 같은 조건 — chromium 설치가 최신 판을 끌어온다).
RUN apt-get update \
 && apt-get install -y --no-install-recommends chromium fonts-noto-cjk fontconfig \
 && apt-get install -y --no-install-recommends --only-upgrade libssl3t64 openssl openssl-provider-legacy \
 && for p in libssl3t64 openssl openssl-provider-legacy; do v=$(dpkg-query -W -f='${Version}' "$p" 2>/dev/null) || continue; [ -n "$v" ] || continue; dpkg --compare-versions "$v" ge 3.5.10-1~deb13u1 || { echo "$p $v < 3.5.10-1~deb13u1" >&2; exit 1; }; done \
 && fc-cache -f \
 && test -x /usr/bin/chromium \
 && fc-list :lang=ko family | grep -q . \
 && rm -rf /var/lib/apt/lists/* /var/cache/apt/archives/*
# 실행 이미지에는 패키지 관리자를 두지 않는다(npm · corepack · yarn).
# 업로드 볼륨 자리 /data/files는 실행 UID 소유로 미리 만든다(api 이미지와 같다 — 이름 있는 볼륨이 처음 붙을 때 이 소유가 따라온다)
RUN rm -rf /usr/local/lib/node_modules /opt/yarn-* \
           /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg \
 && install -d -o 1000 -g 1000 -m 0750 /data/files
# 코드는 root 소유 · 읽기만(실행 UID가 고칠 수 없다)
COPY --from=deps /app/ /app/
COPY --from=build /app/packages/domain/dist/ /app/packages/domain/dist/
COPY --from=build /app/packages/rules/dist/ /app/packages/rules/dist/
COPY --from=build /app/packages/db/dist/ /app/packages/db/dist/
COPY --from=build /app/packages/model-doc/dist/ /app/packages/model-doc/dist/
COPY --from=build /app/apps/worker/dist/ /app/apps/worker/dist/
COPY --from=build /app/ops-release.json /app/ops-release.json
COPY --chmod=0755 infra/docker/api-entrypoint.sh /usr/local/bin/neodb-api-entrypoint
# 빌드 PC의 줄 끝과 무관하게 LF(#! 줄 보호)
RUN sed -i 's/\r$//' /usr/local/bin/neodb-api-entrypoint

ARG VERSION=0.0.0-b00000000
ARG REVISION=unknown
ARG CREATED=1970-01-01T00:00:00Z
ARG SOURCE=
LABEL org.opencontainers.image.title="neodb/job-worker" \
      org.opencontainers.image.description="NeoDB 뒤에서 도는 작업 — 엑셀 · DDL · 산출물 · 공식 ERD 렌더(Chromium · 한글 글꼴) · 메일 · 만료. 큐 설치(worker-install)도 이 이미지로 실행" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${REVISION}" \
      org.opencontainers.image.created="${CREATED}" \
      org.opencontainers.image.source="${SOURCE}" \
      org.opencontainers.image.vendor="NeoDB" \
      org.opencontainers.image.base.name="docker.io/library/node:26.14-trixie-slim" \
      org.opencontainers.image.base.digest="sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389"

USER 1000:1000
EXPOSE 4330
ENTRYPOINT ["neodb-api-entrypoint"]
CMD ["node", "apps/worker/dist/main.js"]
