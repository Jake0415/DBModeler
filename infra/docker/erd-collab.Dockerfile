# neodb/erd-collab — ERD 실시간 공동 편집 이미지(T-P6-701 · F-528, 인프라 03 §5.0 4번 · §5.2 · §14 I-04). 컨테이너 neodb-erd-collab.
# 빌드(문맥 = 저장소 루트):  node scripts/prod-images.mjs      — 태그 <주.부.수정>-b<빌드일> · OCI 라벨 · 이미지 목록 JSON · SBOM
#   직접:  docker build --platform linux/amd64 -f infra/docker/erd-collab.Dockerfile -t neodb/erd-collab:<태그> --build-arg VERSION=<태그> … .
#   빌드 문맥 허용 목록은 이 파일 옆 erd-collab.Dockerfile.dockerignore(BuildKit이 루트 .dockerignore 대신 읽는다).
# 기반: api 이미지와 같은 node:26.14-trixie-slim 다이제스트(백엔드 01 §14.1). syntax 줄을 두지 않는다(오프라인 빌드 서버).
# 실행: 비루트(1000:1000) · 읽기 전용 루트 전제(쓰기는 /tmp tmpfs) · PID 1 신호 처리는 compose `init: true`.
#   포트 4320 = 편집 WebSocket(neodb-web /collab이 부른다) · 4321 = api 전용 내부 RPC(공유 비밀 파일). 호스트에 게시하지 않는다.
#   DB 주소는 이미지에 없다 — api와 같은 진입 스크립트가 /run/secrets/neodb-secret-db-app을 읽어 DATABASE_URL을 이 프로세스에만 넣는다.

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

# 빌드 단계 — 잠금 그대로 설치(개발 도구 포함) 뒤 collab과 collab이 쓰는 패키지만 tsc -b
FROM manifests AS build
RUN npm ci --ignore-scripts
COPY tsconfig.base.json ./
COPY packages/domain/ packages/domain/
COPY packages/rules/ packages/rules/
COPY packages/db/ packages/db/
COPY packages/model-doc/ packages/model-doc/
COPY apps/collab/ apps/collab/
RUN npx tsc -b packages/domain packages/rules packages/db packages/model-doc apps/collab \
 && find apps/collab/dist packages/domain/dist packages/rules/dist packages/db/dist packages/model-doc/dist -type f \( -name '*.d.ts' -o -name '*.map' \) -delete \
 && rm -f packages/db/dist/scripts/seed-test.js packages/db/dist/scripts/roles.js \
 && test -f apps/collab/dist/main.js

# 운영 의존성 단계 — collab workspace와 그것이 쓰는 workspace의 운영 의존성만(개발 도구 · 화면 의존성 없음)
FROM manifests AS deps
RUN npm ci --omit=dev --ignore-scripts --workspace=@neodb/collab \
 && rm -rf apps/web apps/api apps/worker packages/api-client package-lock.json \
           node_modules/typescript node_modules/.bin/tsc node_modules/.bin/tsserver node_modules/.package-lock.json \
 && for l in node_modules/@neodb/*; do [ -e "$l" ] || rm -f "$l"; done \
 && test -d node_modules/@neodb/db/ && test -d node_modules/@neodb/domain/ && test -d node_modules/@neodb/rules/ && test -d node_modules/@neodb/model-doc/ \
 && test -d node_modules/yjs \
 && test ! -e node_modules/typescript && test ! -e node_modules/vitest && test ! -e node_modules/drizzle-kit \
 && test ! -e node_modules/react && test ! -e node_modules/vite && test ! -e node_modules/esbuild

FROM base AS runtime
ENV NODE_ENV=production \
    COLLAB_PORT=4320 \
    COLLAB_RPC_PORT=4321
# [임시 — D-019 덧붙임 · api.Dockerfile과 같은 조건] Debian openssl 계열만 3.5.10-1~deb13u1 이상으로 올린다.
#   지울 조건: 기반 이미지 다이제스트를 openssl 3.5.10-1~deb13u1 이상이 든 판으로 갱신하면 이 RUN을 지운다(api.Dockerfile과 함께).
RUN apt-get update \
 && apt-get install -y --no-install-recommends --only-upgrade libssl3t64 openssl openssl-provider-legacy \
 && for p in libssl3t64 openssl openssl-provider-legacy; do v=$(dpkg-query -W -f='${Version}' "$p" 2>/dev/null) || continue; [ -n "$v" ] || continue; dpkg --compare-versions "$v" ge 3.5.10-1~deb13u1 || { echo "$p $v < 3.5.10-1~deb13u1" >&2; exit 1; }; done \
 && rm -rf /var/lib/apt/lists/*
# 실행 이미지에는 패키지 관리자를 두지 않는다(npm · corepack · yarn)
RUN rm -rf /usr/local/lib/node_modules /opt/yarn-* \
           /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg
# 코드는 root 소유 · 읽기만(실행 UID가 고칠 수 없다)
COPY --from=deps /app/ /app/
COPY --from=build /app/packages/domain/dist/ /app/packages/domain/dist/
COPY --from=build /app/packages/rules/dist/ /app/packages/rules/dist/
COPY --from=build /app/packages/db/dist/ /app/packages/db/dist/
COPY --from=build /app/packages/model-doc/dist/ /app/packages/model-doc/dist/
COPY --from=build /app/apps/collab/dist/ /app/apps/collab/dist/
COPY --chmod=0755 infra/docker/api-entrypoint.sh /usr/local/bin/neodb-api-entrypoint
# 빌드 PC의 줄 끝과 무관하게 LF(#! 줄 보호)
RUN sed -i 's/\r$//' /usr/local/bin/neodb-api-entrypoint

ARG VERSION=0.0.0-b00000000
ARG REVISION=unknown
ARG CREATED=1970-01-01T00:00:00Z
ARG SOURCE=
LABEL org.opencontainers.image.title="neodb/erd-collab" \
      org.opencontainers.image.description="NeoDB ERD 실시간 공동 편집 — WebSocket(4320) · api 내부 RPC(4321) · 내구 저장" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${REVISION}" \
      org.opencontainers.image.created="${CREATED}" \
      org.opencontainers.image.source="${SOURCE}" \
      org.opencontainers.image.vendor="NeoDB" \
      org.opencontainers.image.base.name="docker.io/library/node:26.14-trixie-slim" \
      org.opencontainers.image.base.digest="sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389"

USER 1000:1000
EXPOSE 4320 4321
ENTRYPOINT ["neodb-api-entrypoint"]
CMD ["node", "apps/collab/dist/main.js"]
