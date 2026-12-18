#!/bin/sh
# 운영 전용 초기화 보조 — 10-roles.sql이 끝나면 넘긴 검증값을 진입점 셸에서 지운다(T-P1-18 · F-147).
# 지우지 않으면 초기화 뒤 exec 되는 postgres 서버 프로세스의 환경에 남는다.
unset NEODB_OWNER_PASSWORD NEODB_APP_PASSWORD NEODB_RO_PASSWORD NEODB_BACKUP_PASSWORD NEODB_OPS_WORKER_PASSWORD
echo "neodb: 역할 비밀번호 검증값을 환경에서 지웠습니다"
