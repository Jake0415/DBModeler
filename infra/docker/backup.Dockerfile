# neodb/backup — 백업 이미지(T-P1-15b · T-P6-703, 인프라 03 §5.0 8번 · §5.2 · §7 · §17.1 · §14 I-06).
# 빌드(문맥 = 저장소 루트):  node scripts/prod-images.mjs
# 하는 일: neodb-backup 컨테이너(일시 — 늘 떠 있지 않음)가 예약 시각에 DB 백업(pgBackRest 전체 · 차등 + 정리 · 검증)과 파일 스냅샷(rsync --link-dest + manifest)을
#   백업 저장소(볼륨 neodb-backup-repo)에 만들고 끝난다. WAL 보관(archive-push)은 neodb/postgres 안에서 한다(03 §17.1). 복원(restore-db · restore-files)도 이 이미지로.
# 기반: neodb/postgres와 같은 postgres:18.7 다이제스트 — pgBackRest · libpq · psql 판이 DB 이미지와 같다. pgBackRest · rsync 판 고정.
# 실행: 비루트(postgres 999:999 — PGDATA를 읽고 소켓 peer 인증. 파일 스냅샷 · 복원은 neodb.sh가 앱 UID 1000으로 돌린다) · 읽기 전용 루트 전제(쓰기는 볼륨 · /tmp tmpfs)
#   · 추가 권한(capabilities) 없음. 저장소 키는 비밀 파일(neodb-secret-backup-cipher)에서 neodb-pgbackrest가 읽는다(이미지에 없음).

FROM postgres:18.7@sha256:64c8b0d31e4ab6ea665e8426ea406a94bf52de3c05b3a4a8bf713704eefa9328

# [임시 — D-019 덧붙임 · T-P1-18b] neodb/postgres와 같은 openssl 계열 올림(같은 기반 · 같은 고위험 CVE). 지울 조건도 같다(기반 다이제스트 갱신).
RUN apt-get update \
 && apt-get install -y --no-install-recommends --only-upgrade libssl3t64 openssl openssl-provider-legacy \
 && for p in libssl3t64 openssl openssl-provider-legacy; do v=$(dpkg-query -W -f='${Version}' "$p" 2>/dev/null) || continue; [ -n "$v" ] || continue; dpkg --compare-versions "$v" ge 3.5.10-1~deb13u1 || { echo "$p $v < 3.5.10-1~deb13u1" >&2; exit 1; }; done \
 && rm -rf /var/lib/apt/lists/*
# pgBackRest(neodb/postgres와 같은 판) · rsync 판 고정
RUN apt-get update \
 && apt-get install -y --no-install-recommends pgbackrest=2.60.1-1.pgdg13+1 rsync=3.5.0+ds1-0+deb13u2 \
 && pgbackrest version | grep -qx 'pgBackRest 2.60.1' \
 && rm -f /etc/pgbackrest.conf \
 && rm -rf /var/lib/apt/lists/*
COPY --chmod=0644 infra/docker/backup/pgbackrest.conf /etc/pgbackrest/pgbackrest.conf
COPY --chmod=0755 infra/docker/backup/neodb-pgbackrest /usr/local/bin/neodb-pgbackrest
COPY --chmod=0755 infra/docker/backup/neodb-backup.sh /usr/local/bin/neodb-backup
# 저장소 볼륨의 처음 모양(neodb/postgres와 같음) · 빌드 PC 줄 끝과 무관하게 LF · 쓰지 않는 gosu(Go 실행 파일 — 스캔 고위험 원인) 지움
# COPY --chmod가 만든 상위 폴더는 같은 0644(실행 비트 없음)라 postgres(999)가 설정을 못 읽는다 — 폴더는 0755로 고친다
RUN chmod 0755 /etc/pgbackrest \
 && install -d -m 0755 -o 999 -g 999 /var/lib/pgbackrest /var/lib/pgbackrest/status \
 && install -d -m 0750 -o 999 -g 999 /var/lib/pgbackrest/pg \
 && install -d -m 0750 -o 1000 -g 1000 /var/lib/pgbackrest/files \
 && sed -i 's/\r$//' /etc/pgbackrest/pgbackrest.conf /usr/local/bin/neodb-pgbackrest /usr/local/bin/neodb-backup \
 && rm -f /usr/local/bin/gosu

ARG VERSION=0.0.0-b00000000
ARG REVISION=unknown
ARG CREATED=1970-01-01T00:00:00Z
ARG SOURCE=
LABEL org.opencontainers.image.title="neodb/backup" \
      org.opencontainers.image.description="NeoDB 백업 — DB(pgBackRest 전체 · 차등 · 검증) · 파일 스냅샷(rsync + manifest) · 복원" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${REVISION}" \
      org.opencontainers.image.created="${CREATED}" \
      org.opencontainers.image.source="${SOURCE}" \
      org.opencontainers.image.vendor="NeoDB" \
      org.opencontainers.image.base.name="docker.io/library/postgres:18.7" \
      org.opencontainers.image.base.digest="sha256:64c8b0d31e4ab6ea665e8426ea406a94bf52de3c05b3a4a8bf713704eefa9328"

USER 999:999
ENTRYPOINT ["neodb-backup"]
CMD ["status"]
