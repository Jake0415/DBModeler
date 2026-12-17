# neodb/api — 업무 API 이미지(T-P1-18, 인프라 03 §5.0 · §5.2 · §14 I-04). 같은 이미지로 neodb-api-1 · -2 · neodb-db-migrate를 돌린다.
# 빌드(문맥 = 저장소 루트):  node scripts/prod-images.mjs      — 태그 <주.부.수정>-b<빌드일> · OCI 라벨 · 이미지 목록 JSON · SBOM
#   직접:  docker build --platform linux/amd64 -f infra/docker/api.Dockerfile -t neodb/api:<태그> --build-arg VERSION=<태그> … .
# 기반: node:26.14-trixie-slim(Debian 13 · glibc — @node-rs/argon2의 linux-x64-gnu 바이너리와 맞음), 태그@sha256 고정(백엔드 01 §14.1).
#   다이제스트는 여러 플랫폼 목록(index) 값 — `docker buildx imagetools inspect node:26.14-trixie-slim`. 빌드는 --platform linux/amd64.
#   syntax 줄을 두지 않는다 — 빌드 때 frontend 이미지를 원격에서 받지 않게(오프라인 빌드 서버).
# 실행: 비루트(1000:1000) · 읽기 전용 루트 전제(쓰기는 /data/files 볼륨 · /tmp tmpfs) · PID 1 신호 처리는 compose `init: true`.
#   비밀번호는 이미지에 없다 — 진입 스크립트가 /run/secrets 파일을 읽어 DATABASE_URL · DATABASE_OWNER_URL을 그 프로세스에만 넣는다.

FROM node:26.14-trixie-slim@sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389 AS base
ENV NPM_CONFIG_UPDATE_NOTIFIER=false \
    NPM_CONFIG_FUND=false \
    NPM_CONFIG_AUDIT=false
WORKDIR /app

# 잠금 파일 · workspace 선언만 — 소스가 바뀌어도 의존성 층은 다시 만들지 않는다.
# npm ci는 잠금과 모든 workspace의 package.json이 맞는지 보므로 web · api-client의 package.json도 넣는다(소스는 넣지 않는다).
FROM base AS manifests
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

# 빌드 단계 — 잠금 그대로 설치(개발 도구 포함) 뒤 api와 api가 쓰는 패키지만 tsc -b.
# 설치 스크립트는 돌리지 않는다(--ignore-scripts — 쓰는 네이티브 모듈 @node-rs/argon2는 미리 빌드된 선택 의존으로 온다).
FROM manifests AS build
RUN npm ci --ignore-scripts
COPY tsconfig.base.json ./
COPY packages/domain/ packages/domain/
COPY packages/rules/ packages/rules/
COPY packages/db/ packages/db/
# 공동 편집 문서 모델(F-1196 — api가 @neodb/model-doc을 쓴다. 빠지면 깨끗한 빌드에서 실패)
COPY packages/model-doc/ packages/model-doc/
COPY apps/api/ apps/api/
# web · api-client는 api 실행에 쓰이지 않아 빌드하지 않는다(루트 build 스크립트와 다른 점).
# 실행 이미지에 넣지 않을 것을 여기서 지운다: 형식 선언 · 소스 맵 · 시험 계정 시드(seed-test) · 개발 DB 역할 스크립트(roles — docker · infra SQL이 필요).
RUN npx tsc -b packages/domain packages/rules packages/db packages/model-doc apps/api \
 && find apps/api/dist packages/domain/dist packages/rules/dist packages/db/dist packages/model-doc/dist -type f \( -name '*.d.ts' -o -name '*.map' \) -delete \
 && rm -f packages/db/dist/scripts/seed-test.js packages/db/dist/scripts/roles.js \
 && test -f apps/api/dist/main.js && test -f packages/db/dist/scripts/migrate.js

# 운영 의존성 단계 — api workspace와 그것이 쓰는 workspace(@neodb/db · domain · rules)의 운영 의존성만.
# web(react · vite) · 개발 도구(typescript · vitest · drizzle-kit — followups F-053)는 설치하지 않는다.
# node_modules/@neodb/* 는 ../../packages/* 를 가리키는 연결이다 — 실행 단계가 /app을 통째로 받아 그대로 풀린다.
FROM manifests AS deps
# typescript는 @nestjs/swagger의 선택적 peer(컴파일러 플러그인용)라 잠금에 있으면 --omit=dev에도 딸려 온다 — 실행에 쓰이지 않아 지운다.
RUN npm ci --omit=dev --ignore-scripts --workspace=@neodb/api \
 && rm -rf apps/web apps/collab apps/worker packages/api-client package-lock.json \
           node_modules/typescript node_modules/.bin/tsc node_modules/.bin/tsserver node_modules/.package-lock.json \
 && for l in node_modules/@neodb/*; do [ -e "$l" ] || rm -f "$l"; done \
 && test -d node_modules/@neodb/db/ && test -d node_modules/@neodb/domain/ && test -d node_modules/@neodb/rules/ && test -d node_modules/@neodb/model-doc/ \
 && test ! -e node_modules/typescript && test ! -e node_modules/vitest && test ! -e node_modules/drizzle-kit \
 && test ! -e node_modules/react && test ! -e node_modules/vite && test ! -e node_modules/esbuild

FROM base AS runtime
ENV NODE_ENV=production \
    API_PORT=4310
# [임시 — D-019 덧붙임 · T-P1-18b] Debian openssl 계열만 3.5.10-1~deb13u1 이상으로 올린다(고칠 판이 있는 고위험 CVE — grype DB 2026-12-05).
#   기반 이미지 다이제스트는 아직 이 판을 담지 않았다(2026-12-06 imagetools 확인 — 같은 다이제스트). 다른 패키지는 올리지 않는다(--only-upgrade · 이름 지정).
#   지울 조건: 기반 이미지(위 FROM 다이제스트)를 openssl 3.5.10-1~deb13u1 이상이 든 판으로 갱신하면 이 RUN을 지운다.
#   빌드 때 Debian 저장소에 접속한다 — 오프라인 빌드 서버에서는 이 층을 미리 빌드한 이미지로 반입한다.
RUN apt-get update \
 && apt-get install -y --no-install-recommends --only-upgrade libssl3t64 openssl openssl-provider-legacy \
 && for p in libssl3t64 openssl openssl-provider-legacy; do v=$(dpkg-query -W -f='${Version}' "$p" 2>/dev/null) || continue; [ -n "$v" ] || continue; dpkg --compare-versions "$v" ge 3.5.10-1~deb13u1 || { echo "$p $v < 3.5.10-1~deb13u1" >&2; exit 1; }; done \
 && rm -rf /var/lib/apt/lists/*
# 실행 이미지에는 패키지 관리자를 두지 않는다(npm · corepack · yarn — 실행에 쓰이지 않고 스캔 대상만 늘린다).
# 업로드 볼륨 자리 /data/files는 실행 UID 소유로 미리 만든다 — 이름 있는 볼륨이 처음 붙을 때 이 소유가 따라온다.
RUN rm -rf /usr/local/lib/node_modules /opt/yarn-* \
           /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg \
 && install -d -o 1000 -g 1000 -m 0750 /data/files
# 코드는 root 소유 · 읽기만(실행 UID가 고칠 수 없다)
COPY --from=deps /app/ /app/
COPY --from=build /app/packages/domain/dist/ /app/packages/domain/dist/
COPY --from=build /app/packages/rules/dist/ /app/packages/rules/dist/
COPY --from=build /app/packages/db/dist/ /app/packages/db/dist/
COPY --from=build /app/packages/model-doc/dist/ /app/packages/model-doc/dist/
COPY --from=build /app/apps/api/dist/ /app/apps/api/dist/
# db-migrate가 읽는 마이그레이션 SQL · 기록(packages/db/dist/scripts/migrate.js → ../../migrations)
COPY packages/db/migrations/ /app/packages/db/migrations/
# 운영 db:seed가 읽는 공통표준 판 파일(T-P2-010 — packages/db/dist/scripts/seed.js → ../../seed-data/common-<판>.json). 없으면 '공통표준 판 파일이 없습니다'로 실패
COPY packages/db/seed-data/ /app/packages/db/seed-data/
COPY --chmod=0755 infra/docker/api-entrypoint.sh /usr/local/bin/neodb-api-entrypoint
# 빌드 PC의 줄 끝과 무관하게 LF(#! 줄 보호)
RUN sed -i 's/\r$//' /usr/local/bin/neodb-api-entrypoint

ARG VERSION=0.0.0-b00000000
ARG REVISION=unknown
ARG CREATED=1970-01-01T00:00:00Z
ARG SOURCE=
LABEL org.opencontainers.image.title="neodb/api" \
      org.opencontainers.image.description="NeoDB 업무 API — 로그인 · 권한 · 사전 · 결재 · 모델 · 설정 · 감사 · 실시간 알림(SSE). db-migrate도 이 이미지로 실행" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${REVISION}" \
      org.opencontainers.image.created="${CREATED}" \
      org.opencontainers.image.source="${SOURCE}" \
      org.opencontainers.image.vendor="NeoDB" \
      org.opencontainers.image.base.name="docker.io/library/node:26.14-trixie-slim" \
      org.opencontainers.image.base.digest="sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389"

USER 1000:1000
EXPOSE 4310
ENTRYPOINT ["neodb-api-entrypoint"]
CMD ["node", "apps/api/dist/main.js"]
