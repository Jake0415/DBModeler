# NeoDB 설치 절차 (오프라인 묶음 — 망 분리 서버)

> 기준: 인프라 03 §11 · §14 I-05 · I-08 · §17.3. 이 문서는 묶음(`docs/INSTALL.md`)에 함께 들어간다.
> 이 판의 범위: **신규 설치(`neodb.sh install`)만.** 업그레이드 · 되돌리기 · 백업 · 복원 · 첫 관리자 발급은 다음 작업에서 더한다(지금은 ‘아직 없음’ 종료 2).

## 1. 전제 (기관 제공)
- 리눅스 x86-64(linux/amd64) 서버, Docker Engine 29 이상 · Docker Compose v2(5.x) — 엔진 · Compose 오프라인 패키지는 이 묶음에 없다.
- `sh` · `tar` · `sha256sum`(또는 `shasum`) · `awk` · `sed` · `find` · `openssl`(서명 확인 때) · `curl` 또는 `wget`(HTTPS 입구 확인 — 없으면 건너뜀).
- 인터넷 · 외부 레지스트리 접속은 필요 없다. 설치는 원격에서 아무것도 받지 않는다(`--pull never` + compose `pull_policy: never`).
- TLS: 기관 인증서(내부 CA 체인 포함 PEM)와 개인 키(PEM).

## 2. 반입 확인
1. 묶음 `neodb-<판>.tar`와 `neodb-<판>.tar.sha256`을 기관 반입 절차(매체 · 검사)로 들인다.
2. `sha256sum -c neodb-<판>.tar.sha256` — 묶음 파일 전체 해시. 해시 값은 묶음과 **다른 경로**(승인 문서 등)로도 받아 대조한다.
3. 서명(기관 요구 시 — 방식은 D-8 결정 전): 묶음 안 `SHA256SUMS.sig`가 있으면 공개 키를 `NEODB_SIGN_PUBKEY`로 주고 설치한다. 공개 키를 주면 서명 없는 묶음은 거부된다. 서명이 없는 묶음에는 `SIGNATURE-NONE.txt`가 들어 있다.

## 3. 설치
```sh
# 설치 스크립트를 묶음에서 꺼낸다(설치 때 스크립트가 묶음 전체를 다시 검증한다)
tar -xf neodb-<판>.tar neodb-<판>/install/neodb.sh
# TLS 파일을 비밀 폴더에 먼저 둔다
sudo mkdir -p /opt/neodb/secrets
sudo cp 기관인증서.pem /opt/neodb/secrets/neodb-tls-cert
sudo cp 기관개인키.pem /opt/neodb/secrets/neodb-tls-key
# 설치
sudo sh neodb-<판>/install/neodb.sh install neodb-<판>.tar
```
- 환경 변수: `NEODB_HOME`(기본 `/opt/neodb`) · `NEODB_PROJECT`(기본 `neodb`) · `NEODB_SECRETS_DIR`(기본 `$NEODB_HOME/secrets`) · `NEODB_READY_TIMEOUT`(기본 600초) · `NEODB_SIGN_PUBKEY` · `NEODB_REQUIRE_SIGNATURE=1`.
- 포트 · 주소를 바꾸려면 설치 전에 `$NEODB_HOME/neodb.env`를 묶음의 `install/.env.example`을 본떠 만든다(있으면 그대로 쓴다).

## 4. install이 하는 일
1. 묶음 점검 — tar 경로(절대 경로 · `..` 금지) → 임시 폴더에 풀기 → 서명(있을 때) → `SHA256SUMS` 전체 해시 · 목록 밖 파일 없음. **어긋나면 아무것도 바꾸지 않고 종료 3.**
2. 사전 점검 — docker · compose · TLS 파일 · 같은 프로젝트가 이미 없음.
3. `docker load` → `images/DIGESTS`의 다이제스트와 `docker image inspect .Id` 대조(다르면 종료 3, 기동하지 않음).
4. 설치 파일을 `$NEODB_HOME/releases/<판>`에 두고 `current` 링크 · `neodb.env`(없을 때만).
5. 비밀 파일 — 묶음의 비밀 도구를 `neodb/api` 이미지의 node로 망 없이 실행: DB 비밀번호 5개 · SCRAM 검증값 4개를 **없는 것만** 만들고, 읽는 컨테이너 UID 소유 · 0400으로 맞춘다. TLS 파일은 UID 101 · 0400.
6. `docker compose up -d --pull never`.
7. 준비 대기 — postgres healthy · db-migrate 종료 0 · api 전부 healthy + `/readyz` 200 · web `/healthz` · HTTPS 입구 `/api/healthz`.
8. 결과 요약 · `$NEODB_HOME/history`에 기록.

## 5. 종료 코드
| 코드 | 뜻 |
|---|---|
| 0 | 설치 · 준비 확인 성공 |
| 1 | 설치 실패(사전 점검 · 불러오기 · 기동 · 준비 시간 초과) — 띄운 것은 그대로 두고 원인을 본다(`docker compose -p <프로젝트> logs`) |
| 2 | 아직 없는 명령(upgrade · rollback · backup · restore · status · rotate-secrets · admin-bootstrap) |
| 3 | 묶음 무결성 실패(해시 · 서명 · 경로 · 다이제스트) |
| 64 | 사용법 오류 |

## 6. 아직 없는 것 (이 묶음 판)
- 이미지 `neodb/erd-collab` · `neodb/job-worker`(렌더러 Chromium · 한글 글꼴 포함) · `neodb/backup` — `docs/RELEASE.md` 목록에 ‘없음 — 해당 작업 뒤’.
- 첫 관리자 발급(`neodb.sh admin-bootstrap`) · 백업 설정 · 업그레이드 · 되돌리기.
