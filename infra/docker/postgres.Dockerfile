# neodb/postgres — 데이터베이스 이미지(T-P1-18, 인프라 03 §5.0 · §5.2 · §14 I-04): 공식 postgres 이미지 + NeoDB 초기화만.
# 빌드(문맥 = 저장소 루트):  node scripts/prod-images.mjs
# 기반: 개발 compose(infra/docker-compose.dev.yml)와 같은 postgres:18.7 다이제스트(여러 플랫폼 목록 값), 빌드는 --platform linux/amd64.
# 넣는 것: 역할 · DB 초기화 SQL(T-P1-17 — 개발과 같은 파일) · 운영 설정 postgresql.conf(§6.1) · 운영 전용 초기화 보조(F-147):
#   00-neodb-role-secrets.sh        /run/secrets의 SCRAM-SHA-256 검증값을 10-roles.sql에 넘김(평문 아님)
#   15-neodb-role-secrets-unset.sh  넘긴 값을 지움
#   neodb-postgres-entrypoint.sh    첫 기동 전에 비밀 파일을 확인한 뒤 공식 진입점으로
# 실행: 비루트(postgres 999:999 — 공식 진입점은 루트가 아니면 chown · 사용자 전환을 하지 않는다) · 읽기 전용 루트 전제
#   (쓰기는 /var/lib/postgresql 볼륨 · /var/run/postgresql · /tmp tmpfs) · 추가 권한(capabilities) 없음.

FROM postgres:18.7@sha256:64c8b0d31e4ab6ea665e8426ea406a94bf52de3c05b3a4a8bf713704eefa9328

# [임시 — D-019 덧붙임 · T-P1-18b] Debian openssl 계열만 3.5.10-1~deb13u1 이상으로 올린다(고칠 판이 있는 고위험 CVE — grype DB 2026-12-05).
#   기반 이미지 다이제스트는 아직 이 판을 담지 않았다(2026-12-06 imagetools 확인 — 같은 다이제스트). 다른 패키지는 올리지 않는다(--only-upgrade · 이름 지정).
#   지울 조건: 기반 이미지(위 FROM 다이제스트)를 openssl 3.5.10-1~deb13u1 이상이 든 판으로 갱신하면 이 RUN을 지운다.
#   빌드 때 Debian 저장소에 접속한다 — 오프라인 빌드 서버에서는 이 층을 미리 빌드한 이미지로 반입한다.
RUN apt-get update \
 && apt-get install -y --no-install-recommends --only-upgrade libssl3t64 openssl openssl-provider-legacy \
 && for p in libssl3t64 openssl openssl-provider-legacy; do v=$(dpkg-query -W -f='${Version}' "$p" 2>/dev/null) || continue; [ -n "$v" ] || continue; dpkg --compare-versions "$v" ge 3.5.10-1~deb13u1 || { echo "$p $v < 3.5.10-1~deb13u1" >&2; exit 1; }; done \
 && rm -rf /var/lib/apt/lists/*
# WAL 보관(T-P1-15b · T-P6-703 — 03 §17.1 ‘archive-push는 neodb-postgres 컨테이너 안’): pgBackRest 판 고정(PGDG 저장소 — 기반 이미지에 이미 등록).
#   neodb/backup 이미지와 같은 판이어야 한다(scripts/test/backup-restore.test.ts가 두 Dockerfile을 본다). 빌드 때 저장소에 접속 — 오프라인 빌드는 위 openssl 층과 같이.
RUN apt-get update \
 && apt-get install -y --no-install-recommends pgbackrest=2.60.1-1.pgdg13+1 \
 && pgbackrest version | grep -qx 'pgBackRest 2.60.1' \
 && rm -f /etc/pgbackrest.conf \
 && rm -rf /var/lib/apt/lists/*
# 설정 · 키 보조 실행 파일(키는 비밀 파일에서 — 이미지에 없음). 저장소 볼륨의 처음 모양: pg/(999) · status/(999) · files/(앱 UID 1000 — 파일 스냅샷)
#   빈 이름 있는 볼륨을 처음 붙일 때 Docker가 이 폴더 모양 · 소유를 복사한다(postgres가 먼저 붙인다 — backup 이미지도 같은 모양)
COPY --chmod=0644 infra/docker/backup/pgbackrest.conf /etc/pgbackrest/pgbackrest.conf
COPY --chmod=0755 infra/docker/backup/neodb-pgbackrest /usr/local/bin/neodb-pgbackrest
# COPY --chmod가 만든 상위 폴더는 같은 0644(실행 비트 없음)라 postgres(999)가 설정을 못 읽는다 — 폴더는 0755로 고친다
RUN chmod 0755 /etc/pgbackrest \
 && install -d -m 0755 -o 999 -g 999 /var/lib/pgbackrest /var/lib/pgbackrest/status \
 && install -d -m 0750 -o 999 -g 999 /var/lib/pgbackrest/pg \
 && install -d -m 0750 -o 1000 -g 1000 /var/lib/pgbackrest/files
COPY --chmod=0644 infra/postgres/initdb/10-roles.sql infra/postgres/initdb/20-database.sql /docker-entrypoint-initdb.d/
# 실행 권한을 주지 않는다 — 공식 진입점이 소싱해야 export한 값이 다음 psql에 보인다
COPY --chmod=0644 infra/docker/postgres/00-neodb-role-secrets.sh infra/docker/postgres/15-neodb-role-secrets-unset.sh /docker-entrypoint-initdb.d/
COPY --chmod=0644 infra/postgres/postgresql.conf /etc/postgresql/postgresql.conf
COPY --chmod=0755 infra/docker/postgres/neodb-postgres-entrypoint.sh /usr/local/bin/neodb-postgres-entrypoint
# 빌드 PC의 줄 끝과 무관하게 LF.
# gosu를 지운다 — 공식 진입점은 루트로 시작했을 때만 gosu로 사용자를 바꾸는데, 이 이미지는 처음부터 999로 돌아 쓰이지 않는다
# (루트로 띄우면 진입점이 gosu를 못 찾아 멈춘다 = 루트 실행 금지). 쓰지 않는 Go 실행 파일이 이미지 스캔 고위험의 원인이기도 하다.
RUN sed -i 's/\r$//' /docker-entrypoint-initdb.d/* /etc/postgresql/postgresql.conf /usr/local/bin/neodb-postgres-entrypoint /etc/pgbackrest/pgbackrest.conf /usr/local/bin/neodb-pgbackrest \
 && rm -f /usr/local/bin/gosu

ARG VERSION=0.0.0-b00000000
ARG REVISION=unknown
ARG CREATED=1970-01-01T00:00:00Z
ARG SOURCE=
LABEL org.opencontainers.image.title="neodb/postgres" \
      org.opencontainers.image.description="NeoDB 데이터베이스 — PostgreSQL 18 + 역할 4개 · 초기 설정 · WAL 보관(pgBackRest archive-push)" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${REVISION}" \
      org.opencontainers.image.created="${CREATED}" \
      org.opencontainers.image.source="${SOURCE}" \
      org.opencontainers.image.vendor="NeoDB" \
      org.opencontainers.image.base.name="docker.io/library/postgres:18.7" \
      org.opencontainers.image.base.digest="sha256:64c8b0d31e4ab6ea665e8426ea406a94bf52de3c05b3a4a8bf713704eefa9328"

USER 999:999
ENTRYPOINT ["neodb-postgres-entrypoint"]
CMD ["postgres", "-c", "config_file=/etc/postgresql/postgresql.conf"]
