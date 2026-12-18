# NeoDB 설치 절차 (오프라인 묶음 — 망 분리 서버)

> 기준: 인프라 03 §11 · §14 I-05 · I-08 · §17.3. 이 문서는 묶음(`docs/INSTALL.md`)에 함께 들어간다.
> 이 판의 범위: **신규 설치(`neodb.sh install`) · 백업(`neodb.sh backup`) · 복원(`neodb.sh restore` · `resume-jobs`)** — §8. 업그레이드 · 되돌리기 · 첫 관리자 발급 명령은 다음 작업에서 더한다(지금은 ‘아직 없음’ 종료 2).
> 새 판 반영(배포 · 업그레이드)은 명령이 생기기 전까지 **배포 절차서 `docs/UPGRADE.md`**(저장소 `infra/release/UPGRADE.md`)의 수동 절차로 한다.

## 1. 전제 (기관 제공)
- 리눅스 x86-64(linux/amd64) 서버, Docker Engine 29 이상 · Docker Compose v2(5.x) — 엔진 · Compose 오프라인 패키지는 이 묶음에 없다.
- `sh` · `tar` · `sha256sum`(또는 `shasum`) · `awk` · `sed` · `find` · `openssl`(서명 확인 때) · `curl` 또는 `wget`(HTTPS 입구 확인 — 없으면 건너뜀).
- 인터넷 · 외부 레지스트리 접속은 필요 없다. 설치는 원격에서 아무것도 받지 않는다(`--pull never` + compose `pull_policy: never`).
- TLS: 기관 인증서(내부 CA 체인 포함 PEM)와 개인 키(PEM).
- 임시 공간: `TMPDIR`(기본 `/tmp`)에 여유 **묶음 크기 × 2 + 64MiB** 이상. 근거 — install은 묶음을 0700 임시 폴더로 사본 복사(크기 B)한 뒤 그 사본을 풀고(푼 파일 약 B) 사본을 지운다. 사본과 푼 파일이 함께 있는 순간이 가장 크므로 2B, 여기에 해시 목록 · 로그 · 파일 시스템 여유 64MiB. 예: 묶음 288MB → 약 640MB. 시작 전에 `df -Pk`로 확인해 모자라면 아무것도 바꾸지 않고 종료 1 — 넓은 곳을 `sudo TMPDIR=/var/tmp sh … install …`처럼 준다.
- Docker 데이터 폴더(`/var/lib/docker`)에는 불러온 이미지(묶음 안 이미지 tar 합과 비슷한 크기 이상)가 따로 든다.

## 2. 반입 확인
1. 묶음 `neodb-<판>.tar`와 `neodb-<판>.tar.sha256`을 기관 반입 절차(매체 · 검사)로 들인다.
2. `sha256sum -c neodb-<판>.tar.sha256` — 묶음 파일 전체 해시. 해시 값은 묶음과 **다른 경로**(승인 문서 등)로도 받아 대조한다.
3. 서명(기관 요구 시 — 방식은 D-8 결정 전): 묶음 안 `SHA256SUMS.sig`가 있으면 공개 키를 **`--pubkey <공개 키 PEM>` 인자로** 주고 설치한다. 공개 키를 주거나 `--require-signature`를 주면 서명 없는 묶음은 거부된다(종료 3). 서명이 없는 묶음에는 `SIGNATURE-NONE.txt`가 들어 있다.
   - `sudo`는 기본 정책(`env_reset`)이 환경 변수를 지운다 — `NEODB_SIGN_PUBKEY`를 `sudo` 밖에서 export하면 설치 스크립트에 닿지 않아 정상 서명 묶음도 거부된다. 인자로 주거나, 환경 변수로 줄 때는 `sudo` **뒤에** 적는다(아래 예).

## 3. 설치
```sh
# 설치 스크립트를 묶음에서 꺼낸다(설치 때 스크립트가 묶음 전체를 다시 검증한다)
tar -xf neodb-<판>.tar neodb-<판>/install/neodb.sh
# 설치(기본 안내 — 인자로 넘긴다). TLS 원본은 기관 보관 위치 그대로 두고 경로만 준다
sudo sh neodb-<판>/install/neodb.sh install --pubkey /etc/neodb/release-pub.pem --require-signature \
  --tls-cert /etc/pki/neodb/기관인증서.pem --tls-key /etc/pki/neodb/기관개인키.pem neodb-<판>.tar
# 서명 없는 묶음(D-8 결정 전)이면 --pubkey · --require-signature를 뺀다
sudo sh neodb-<판>/install/neodb.sh install --tls-cert /etc/pki/neodb/기관인증서.pem --tls-key /etc/pki/neodb/기관개인키.pem neodb-<판>.tar
# 환경 변수로 줄 때는 sudo 뒤에(sudo가 지우지 않게)
sudo NEODB_SIGN_PUBKEY=/etc/neodb/release-pub.pem NEODB_REQUIRE_SIGNATURE=1 sh neodb-<판>/install/neodb.sh install --tls-cert … --tls-key … neodb-<판>.tar
```
- TLS: install은 원본을 비밀 폴더(`$NEODB_HOME/secrets/neodb-tls-cert` · `neodb-tls-key`)로 **복사하고 그 사본만** 소유 UID 101(nginx) · 0400으로 바꾼다. 원본의 소유 · 권한은 건드리지 않는다. 복사는 실행마다 새로 만든 비공개 임시 폴더(`mktemp -d`, 0700)를 거치고 그 폴더만 정리한다. **TLS 원본은 설치 홈 · 비밀 폴더 밖에 둔다** — 원본(링크를 따라간 실제 경로)이 설치 홈 · 비밀 폴더 안이거나 그 안 파일과 같은 파일(하드 링크)이면 아무것도 바꾸기 전에 거부한다(종료 1).
- 환경 변수(`sudo` 뒤에 적는다): `NEODB_HOME`(기본 `/opt/neodb`) · `NEODB_PROJECT`(기본 `neodb`) · `NEODB_SECRETS_DIR`(기본 `$NEODB_HOME/secrets`) · `NEODB_READY_TIMEOUT`(기본 600초) · `NEODB_SIGN_PUBKEY`(= `--pubkey`) · `NEODB_REQUIRE_SIGNATURE=1`(= `--require-signature`) · `NEODB_TLS_CERT` · `NEODB_TLS_KEY`(= `--tls-cert` · `--tls-key`).
- 설치 홈 하나에는 install 한 번 — `history` · `current` · `releases`가 있으면 프로젝트 이름이 달라도 거부한다(종료 1, 새 판은 upgrade 몫). 같은 홈에 install 두 개가 동시에 돌지 않게 `$NEODB_HOME/.install.lock`을 잡는다(진행 중인 설치가 없는데 남아 있으면 지우고 다시).
- **역할 맞춤 · 멈춘 설치 이어서 — `sudo sh $NEODB_HOME/current/install/neodb.sh sync-roles`**: 기존 설치에 역할 맞춤(운영 쓰기 역할 `neodb_ops_worker` 로그인 · 비밀 파일 값 · 운영 점검의 DB 스키마 수준 읽기)을 반영하거나, install이 게시 뒤(DB 기동 · 역할 맞춤 · 기동 · 준비 확인)에서 멈췄을 때 원인을 고친 뒤 이어서 끝낸다(install은 이미 설치된 홈을 다시 받지 않는다). 순서: 설치된 판의 이미지 다이제스트 확인 → 빠진 비밀 파일만 만듦(있는 파일 · 비밀번호는 그대로) → DB만 기동 → 역할 맞춤(**실패하면 앱을 띄우지 않고 종료 1** — 다시 실행) → 전체 기동 · 준비 확인 → 마이그레이션 뒤 역할 맞춤 → `history`에 `sync-roles`. 몇 번 실행해도 결과가 같다.
- 포트 · 주소를 바꾸려면 설치 전에 `$NEODB_HOME/neodb.env`를 묶음의 `install/.env.example`을 본떠 만든다(있으면 그대로 쓴다).
- **경로 규칙**(어긋나면 시작 전 종료 1 — 아무것도 바꾸지 않는다): `NEODB_HOME` · `NEODB_SECRETS_DIR` · `--tls-cert` · `--tls-key`는 **절대 경로**이고 `.` · `..` · 빈 구성 요소(`//` · 끝의 `/`) · 줄바꿈이 없어야 한다(예: `/opt/neodb` ○ · `/opt/neodb/` × · `/opt/x/../neodb` × · `neodb` ×).
  - 비밀 폴더는 기본 위치(`$NEODB_HOME/secrets` — install이 만든다)를 쓴다. 다른 곳을 줄 때는 **이미 있는 폴더**여야 한다(install이 새 경로를 만들지 않는다).
  - TLS 원본은 설치 홈 · 비밀 폴더의 **실제 경로**(링크를 따라간 뒤) 밖에 있어야 한다. install은 사전 점검 때, 그리고 설치 홈 · 비밀 폴더를 **만든 뒤 다시** 실제 경로로 확인하고, 겹치면 쓰기 전에 멈춘다(종료 1).
- **신뢰 경계**(어긋나면 시작 전 종료 1 — 아무것도 바꾸지 않는다).
  - 위협 모델: install은 **root로 실행**한다(root가 아니면 거부). 경로를 바꿀 수 있는 주체가 root뿐이면, 검사한 뒤 쓰기 전에 경로가 바뀌는 경합은 위협 모델 밖이다(root는 원래 무엇이든 할 수 있다). 그래서 install은 경합 구간을 하나씩 막지 않고, **root가 아닌 사용자가 바꿀 수 있는 경로를 처음부터 받지 않는다**(sshd `StrictModes`와 같은 생각).
  - 거부 조건 — 아래 **경로 인벤토리**의 ‘설치 전에 있을 수 있는 경로’(묶음 원본 · `TMPDIR` · `--pubkey` · `NEODB_HOME` · `releases` · `neodb.env` · `NEODB_SECRETS_DIR` · `--tls-cert` · `--tls-key` — 비어 있어도)마다, 그 경로와 **모든 조상 폴더**(`/`까지)의 칸마다 같은 검사를 한다:
    - root 소유(UID 0)가 아니다.
    - 그룹 · 기타가 쓸 수 있다. 단 `/tmp`처럼 **sticky 비트가 있는 root 소유 폴더**는 그 아래 항목이 root 소유일 때만 지나간다. sticky 폴더 자신은 설치 홈 · 비밀 폴더 · 파일 경로로 줄 수 없다.
    - **예외 — `TMPDIR`**: install은 `TMPDIR` 바로 아래에 root 소유 0700 작업 폴더를 새로 만들어 쓰고(만든 직후 같은 검사), `TMPDIR` 자신에는 쓰지 않는다. 그래서 `TMPDIR`만은 sticky 비트가 있는 root 소유 폴더(`/tmp` · `/var/tmp` 꼴 — 권한 1777)도 받는다(기본 `TMPDIR=/tmp` 통과). sticky가 아닌데 그룹 · 기타가 쓸 수 있거나 root 소유가 아니면 거부한다.
    - 링크이면 링크 자체가 root 소유여야 하고, **따라간 실제 경로와 그 조상**도 같은 규칙으로 본다. 링크 대상이 비었거나 줄바꿈이 들어 있으면 거부한다(검사한 경로와 실제로 쓰는 경로가 달라지지 않게 — 링크 대상은 끝의 줄바꿈까지 그대로 읽는다).
    - 묶음 원본 · TLS 원본 · `--pubkey` · `neodb.env`는 root 소유 **일반 파일**이어야 한다(그룹 · 기타 쓰기 가능이면 거부). 공개 키는 이 검사를 통과한 경로만 `openssl`에 넘긴다.
  - install이 만드는 폴더(설치 홈 · 비밀 폴더)는 `mkdir -p`를 쓰지 않는다. 검증한 부모 아래에서 **한 칸씩** root가 `umask 077`로 만들고(새 폴더 0700), 칸마다 **바로** 소유 · 권한을 확인한 뒤 다음 칸을 만든다 — 그 사이 다른 사용자가 먼저 만들어 둔 칸이 있으면 그 안에 아무것도 만들지 않고 멈춘다. 작업 폴더 · 게시 임시 폴더도 만든 직후 같은 검사를 한다.
  - 게시는 같은 파일 시스템 안 이름 바꾸기만 한다 — 이미 있는 `releases`가 설치 홈과 다른 파일 시스템(장치 — 링크면 따라간 실제 폴더의 장치)이면 불러오기 · 게시 전에 거부한다(종료 1). 장치 번호가 같아도 **다른 마운트(bind mount)**면 이름 바꾸기가 복사 + 지우기로 바뀌므로, 게시 직전에 게시 임시 폴더의 시험 파일을 설치 홈 · `releases`에 **하드 링크**로 걸어 본다(하드 링크는 마운트 경계를 넘지 못한다 — 실패하면 아무것도 게시하지 않고 종료 1, 시험 링크는 남기지 않는다).
  - **권한(umask)**: install은 시작할 때 `umask 022`로 고정한다 — 호출한 셸의 umask(예: 000)를 따르지 않는다. 게시하는 `releases/<판>` 폴더 · 파일은 0755 · 0644, 비밀 · 임시 폴더는 따로 0700. 게시 직전에 게시할 트리 전부의 실제 소유(게시 임시 폴더와 같은 root) · 권한(그룹 · 기타 쓰기 없음)을 다시 보고 어긋나면 아무것도 게시하지 않고 종료 1.

### 경로 인벤토리 — install이 읽거나 쓰거나 실행하는 경로 전부(21항목)
‘신뢰 경계’ = 위 규칙(같은 함수 `check_trust`). 신뢰된 폴더(root 소유 · 0700 또는 그룹 · 기타 쓰기 불가) 안에서 root가 만든 항목은 그 폴더의 신뢰로 덮는다.

| # | 경로 | 쓰임 | 검사 시점 | 생성 방법 | 거부 조건(종료 1, 묶음 무결성은 3) |
|---|---|---|---|---|---|
| 1 | 묶음 원본(인자 — 상대 경로면 지금 폴더의 실제 경로를 붙임) | 한 번 열어(fd) 복사 | 시작 전 신뢰 경계(일반 파일) · 연 fd의 종류 | 운영자 | 없음(64) · 신뢰 경계 · fd가 일반 파일 아님 · 복사본 크기 다름 |
| 2 | `TMPDIR`(기본 `/tmp`) | 작업 폴더의 부모 | 시작 전 신뢰 경계(있어야 함) | 운영자 · OS | 신뢰 경계 · 없음 · 여유 공간 모자람 |
| 3 | 작업 폴더 `$TMPDIR/neodb-install.XXXXXX` | 묶음 사본 · 풀기 · 검사 | 만든 직후 신뢰 경계 | `mktemp -d`(umask 077) · 신호 지연 구간에서 장치:inode 기록 | 신뢰 경계 |
| 4 | 작업 폴더 안(사본 · 풀린 파일 · 해시 목록 · 서명 · compose 파일 · `.env.example` · `DIGESTS` · 이미지 tar) | 검사 · `docker load` · 게시 전 compose | 작업 폴더의 신뢰(root 0700) + 서명 · 해시 · 항목 종류 | 풀기 | 서명 · 해시 · 항목 종류 · 이미지 대응(3) |
| 5 | `--pubkey`(= `NEODB_SIGN_PUBKEY`) | `openssl dgst -verify`에 넘김 | 시작 전 신뢰 경계(일반 파일) | 운영자 | 경로 규칙 · 신뢰 경계 |
| 6 | `NEODB_HOME`(기본 `/opt/neodb`) | 설치 홈 | 시작 전 신뢰 경계 · 만들며 칸마다 · 실제 경로 겹침 | 한 칸씩 `mkdir`(umask 077) | 경로 규칙 · 신뢰 경계 · 이미 설치됨 |
| 7 | `$NEODB_HOME/.install.lock` | 설치 잠금 | 설치 홈 신뢰로 덮음 | `mkdir`(원자적) | 이미 있음(다른 설치 진행 중) |
| 8 | `$NEODB_HOME/releases` | 게시 자리 | 시작 전 신뢰 경계(비어 있어도) · 게시 직전 다시 · 장치 대조 | 없으면 게시 임시 폴더 안 빈 폴더를 이름 바꾸기 | 신뢰 경계 · 링크 · 다른 파일 시스템 · 비어 있지 않음(이미 설치) |
| 9 | `$NEODB_HOME/releases/<판>` | 설치 파일 | 게시 직전 없음 | 게시 임시 폴더에서 이름 바꾸기(장치:inode 기록 뒤) | 이미 있음 |
| 10 | `$NEODB_HOME/current`(링크 → `releases/<판>`) · `current-version`(링크를 못 만들 때) | 현재 판 | 사전 점검 · 게시 직전 없음 | 게시 임시 폴더에서 이름 바꾸기 | 이미 있음 |
| 11 | `$NEODB_HOME/neodb.env` | 설정 | 시작 전 신뢰 경계(있으면 일반 파일) · 게시 직전 다시 | 없으면 `.env.example`을 이름 바꾸기 | 신뢰 경계 · 일반 파일 아님 |
| 12 | `$NEODB_HOME/.incoming.XXXXXX` | 게시 임시 폴더(releases와 같은 부모) | 만든 직후 신뢰 경계 · 장치 대조 | `mktemp -d` · 신호 지연 구간에서 장치:inode 기록 | 신뢰 경계 · 다른 파일 시스템 |
| 13 | `$NEODB_HOME/history` | 설치 기록 | 사전 점검 없음 | 끝에 덧붙임(설치 홈 안) | 이미 있음(이미 설치) |
| 14 | `NEODB_SECRETS_DIR`(기본 `$NEODB_HOME/secrets`) | 비밀 파일 · TLS 사본 | 시작 전 신뢰 경계 · 만들며 칸마다 · 실제 경로 겹침 | 한 칸씩 `mkdir`(umask 077) · `chmod 0700` | 경로 규칙 · 신뢰 경계 · 따로 줬는데 없음 |
| 15 | 비밀 폴더의 `neodb-secret-*` | DB 비밀번호 · SCRAM | 비밀 폴더 신뢰로 덮음 | 묶음 비밀 도구(없는 것만) — 읽는 컨테이너 UID 소유 · 0400 | 도구 실패 |
| 16 | `--tls-cert` · `--tls-key` 원본 | 읽기(복사) | 시작 전 신뢰 경계(일반 파일) · 겹침 세 시점 | 운영자 | 경로 규칙 · 신뢰 경계 · 설치 홈 · 비밀 폴더와 겹침 |
| 17 | 비밀 폴더의 `.tls-install.XXXXXX` | TLS 사본을 거치는 임시 폴더 | 비밀 폴더 신뢰로 덮음 | `mktemp -d` · 신호 지연 구간에서 장치:inode 기록 | — |
| 18 | 비밀 폴더의 `neodb-tls-cert` · `neodb-tls-key` | TLS 사본(UID 101 · 0400) | 사전 점검 · 비밀 폴더를 만든 뒤 | 임시 폴더에서 이름 바꾸기로 교체(옛 내용을 읽지 않음) | 자리가 링크 · 폴더 |
| 19 | `releases/<판>/install/compose.prod.yml` | `docker compose -f`(게시 뒤) | 설치 홈 · releases 신뢰 + 해시 | 게시 | — |
| 20 | `releases/<판>/tools` | 보조 컨테이너에 읽기 전용 마운트 | 설치 홈 · releases 신뢰 + 해시 | 게시 | — |
| 21 | `neodb.sh` 자신 · root의 `PATH` 도구(`docker` · `openssl` · `tar` 등) · Docker 엔진 | 실행 | 범위 밖 — 운영자의 root 환경을 믿는다(아래 ‘남는 신뢰 가정’) | — | — |

- 남는 신뢰 가정: (1) 운영자가 실행하는 `neodb.sh` 자신과 root의 `PATH` · Docker 엔진은 믿는다(root 환경이 오염되면 설치 스크립트로 막을 수 없다). (2) 비밀 파일(#15)과 TLS 사본(#18)은 설계상 읽는 컨테이너 UID(999 · 1000 · 101)가 소유한다 — 그 컨테이너 사용자는 자기 비밀 파일을 바꿀 수 있다(§17.3). (3) 묶음을 쓰기로 열 수 없는 읽기 전용 매체에서는 읽기로 연다(그런 매체는 root를 빼고 아무도 바꿀 수 없다).
  - 해결 방법(운영자) — 오류 문구가 걸린 칸과 고칠 명령을 알려 준다. 예:
    ```sh
    # 설치 홈 위 폴더가 운영자 계정 소유이거나 그룹 쓰기 가능
    sudo chown root:root /srv/apps && sudo chmod go-w /srv/apps
    # TLS 원본이 운영자 계정 소유 · 그룹 쓰기 가능 — root 소유 보관 위치로 옮기거나 소유 · 권한을 고친다
    sudo install -o root -g root -m 0644 ~/기관인증서.pem /etc/pki/neodb/기관인증서.pem
    sudo install -o root -g root -m 0600 ~/기관개인키.pem /etc/pki/neodb/기관개인키.pem
    ```
    공유 폴더(`/tmp` 바로 아래 · 다른 사용자가 쓰는 폴더)를 설치 홈으로 쓰지 말고 `/opt/neodb`(기본)처럼 root 소유 폴더를 쓴다.

## 4. install이 하는 일
0. root 확인 · 경로 규칙 · 신뢰 경계 — 위 §3 ‘경로 규칙’ · ‘신뢰 경계’(어긋나면 시작 전 종료 1).
1. 묶음 점검 — 원본을 **한 번만** 연다(fd — 읽기 · 쓰기로 열어 FIFO여도 막히지 않음, 읽기 전용 매체면 읽기로) → 그 fd가 일반 파일인지 · 크기(폴더 · 장치 · FIFO면 종료 1 — 연 뒤 경로가 바뀌어도 처음 연 파일만 읽는다) · `TMPDIR` 여유 공간(크기 × 2 + 64MiB, 모자라면 종료 1) → 같은 fd에서 잰 크기 + 1바이트까지만 읽어 작업 폴더(0700 · 신뢰 경계 확인)로 복사 → 판정은 **복사본**으로(일반 파일 · 크기 = 잰 크기 — 다르면 점검 중 바뀐 것으로 종료 1 · 여유 공간) → 그 사본만 검사 · 풀기 → tar 항목(일반 파일 · 폴더만 — 링크 · 장치 · FIFO 거부, 정규화된 경로 · 허용 문자만, 같은 경로 두 번 없음) → 풀기 → 풀린 결과에 파일 · 폴더 아닌 것 없음 → 서명(있을 때 · 서명 필수면 반드시) → `SHA256SUMS` 전체 해시 · 목록 밖 파일 없음. **어긋나면 아무것도 바꾸지 않고 종료 3.**
2. 사전 점검 — docker · compose · TLS 원본(설치 홈 · 비밀 폴더와 실제 경로 · 같은 파일로 겹치지 않음 — 설치 홈을 만든 뒤 다시 확인) · 설치 잠금 · 설치 홈이 비어 있음 · 같은 프로젝트가 이미 없음(종료 1).
3. 이미지 대응 — 플랫폼은 `linux/amd64`만(§17.3) · compose가 쓸 이미지 참조 전부 = `images/DIGESTS` 행 = 묶음의 이미지 tar, tar 안 태그 = 행의 참조. 빠짐 · 남음 · 중복이면 불러오기 전에 종료 3.
4. `docker load` 전부 → 모든 참조의 `docker image inspect` 다이제스트 · 플랫폼을 명세와 대조(다르면 종료 3, 기동하지 않음).
5. 설치 파일 · 기본 `neodb.env`(없을 때만) — 실행별 임시 폴더에 모두 준비한 뒤 마지막에 `neodb.env` · `$NEODB_HOME/releases/<판>` · `current`로 게시. 게시는 단계마다 **되돌릴 것(자리 · 장치:inode)을 먼저 기록하고 옮긴다** — 게시 도중 실패하거나 신호(Ctrl-C · `kill` · 터미널 끊김 = INT · TERM · HUP)를 받으면 기록한 것 중 **이 실행이 만든 것(장치:inode가 같은 것)만** 되돌린다(원래 있던 빈 `releases` 폴더 · 운영자 `neodb.env` 등은 그대로). 기록한 자리의 것이 바뀌어 있으면 지우지 않고 경고(확인한 뒤 직접 정리). 게시 완료는 값 하나로 표시하며, 그 뒤의 신호 · 실패는 되돌리지 않는다(설치된 그대로 원인을 본다). 준비 · 게시 중 실패하면 이 실행이 만든 것만 되돌리고 종료 1 — 흔적이 남지 않아 원인을 고친 뒤 다시 install 할 수 있다.
6. 비밀 파일 — 묶음의 비밀 도구를 검증한 `neodb/api` 이미지 ID(`sha256:…` — 태그가 아님)의 node로 망 없이(`--pull never`) 실행: DB 비밀번호 5개 · SCRAM 검증값 4개를 **없는 것만** 만들고, 읽는 컨테이너 UID 소유 · 0400으로 맞춘다. TLS는 원본의 사본만 UID 101 · 0400. 비밀 폴더를 만들거나 0700으로 못 바꾸면 종료 1.
7. 기동 직전 다이제스트 다시 확인 → `docker compose up -d --pull never` → 컨테이너마다 그 서비스의 기대 이미지 ID와 1:1 대조(다른 서비스 이미지 · 바뀐 태그면 멈추고 종료 3) · 서비스별 컨테이너 수 = 적용된 compose 설정(`docker compose config`의 서비스 목록 · `deploy.replicas`)의 기대 개수(복제본 · 서비스가 빠지면 멈추고 종료 1).
8. 준비 대기 — 서비스마다 기대 개수만큼 running · healthy(api 복제본 2개 모두) · db-migrate 종료 0 · api 전부 `/readyz` 200 · web `/healthz` · HTTPS 입구 `/api/healthz`(compose가 실제로 게시한 주소 · 포트 — `docker compose port`, 모든 주소 게시면 루프백).
9. 결과 요약 · `$NEODB_HOME/history`에 기록.

## 5. 종료 코드
| 코드 | 뜻 |
|---|---|
| 0 | 설치 · 준비 확인 성공 |
| 1 | 설치 실패(root 아님 · 경로 규칙 · 신뢰 경계 · 사전 점검 · 이미 설치된 홈 · 잠금 · 불러오기 · 복사 · 기동 · 서비스별 컨테이너 수 · 준비 시간 초과) — 띄운 것은 그대로 두고 원인을 본다(`docker compose -p <프로젝트> logs`) |
| 2 | 아직 없는 명령(upgrade · rollback · status · rotate-secrets · admin-bootstrap) |
| 3 | 묶음 무결성 실패(해시 · 서명 · 경로 · 항목 종류 · 이미지 대응 · 다이제스트 — backup · restore는 백업 이미지 다이제스트) |
| 64 | 사용법 오류(restore 시점 꼴 포함 — 시간대 없는 시각 · 미래 시각) |
| 129 · 130 · 143 | 신호(HUP · INT · TERM)로 멈춤 — 게시가 끝나기 전이면 이 실행이 만든 것만 되돌렸다(같은 홈에 다시 install 가능) |

## 6. 아직 없는 것 (이 묶음 판)
- 첫 관리자 발급(`neodb.sh admin-bootstrap`) · 업그레이드 · 되돌리기 명령(업그레이드는 `docs/UPGRADE.md` 수동 절차).
- 백업 쪽 아직 없는 것은 §8 끝 ‘아직 없음’.

### 설치 직후 점검 — 비상 로그인 허용 접속 경로 (F-1375)
- 인증 정책의 **비상 로그인 허용 접속 경로**(`breakGlassNets` — IPv4 대역 목록)는 제품 기본값이 **빈 목록 = 제한 없음**이다(어느 주소에서든 지정 관리자의 ID · 비밀번호 비상 로그인을 받는다 — 2단계 인증은 없고 사유 · 감사 · 다른 Admin 경보로 대신한다).
- 운영 설치의 기본 운영값은 **내부망만**이다: 첫 관리자 로그인 직후 허용 접속 경로에 기관 내부망 대역(예: 관리 PC 대역 `10.20.0.0/16`, 최대 20개)을 넣는다. `neodb.sh install`은 끝날 때 이 목록이 비어 있다는 **경고**를 낸다(새 설치는 늘 빈 목록 — 제품 기본값은 바꾸지 않는다, D-184).
- 넣는 방법 — 이 판의 설정 화면에는 입력 칸이 없으므로 Admin 세션(브라우저에서 로그인한 세션 쿠키 · 같은 출처 `Origin` 헤더)으로 API를 쓴다(계약 `PUT /api/v1/auth/policy` — `If-Match` 필수):
  1. `GET /api/v1/auth/policy` → 응답 본문과 응답 헤더 `ETag`(= `rev`)를 받는다.
  2. 받은 본문에서 `mode` · `sso` · `breakGlassNets` 세 칸만 남기고(다른 칸을 보내면 400 VALIDATION_MALFORMED) `breakGlassNets`만 기관 대역 목록으로 바꿔 `PUT /api/v1/auth/policy`로 보낸다 — 헤더 `If-Match: <1의 ETag>`(빠지면 400 VALIDATION_REQUIRED_INPUT, 그 사이 다른 Admin이 바꿨으면 409 CONFLICT_STALE_REVISION → 1부터 다시). 200이면 감사 ‘인증 방식 변경’에 남는다.
  3. 다시 `GET /api/v1/auth/policy`로 `breakGlassNets`가 넣은 목록과 같은지 · `ETag`가 올라갔는지 확인한다. 바깥 주소에서 비상 로그인이 403(AUTH_SSO_ONLY)으로 거절되는지 한 번 확인한다.
- [ ] **SSO 전용(`mode` = `sso`)으로 바꾸기 전에 `breakGlassNets`에 기관 CIDR를 반드시 넣는다**(필수 — SSO 전용에서는 비상 로그인만 ID · 비밀번호로 남으므로, 빈 목록이면 바깥 어디서든 그 길이 열린다). 위 3의 다시 읽기로 목록이 비어 있지 않음을 확인한 뒤에만 모드를 바꾼다.
- 되돌리기: 목록을 빈 목록으로 다시 보내면 제한 없음으로 돌아간다(설정값 — 감사에 남는다). 업그레이드 때마다 `docs/UPGRADE.md` 점검표에서 다시 본다.

## 7. 이미 C 로캘로 만든 DB 클러스터 (T-P2-010)
이 판부터 운영 DB는 `--encoding=UTF8 --lc-collate=C --lc-ctype=C.utf8`로 만든다(`infra/compose.prod.yml` POSTGRES_INITDB_ARGS — 정렬은 C 그대로, 문자 분류만 유니코드). 이전 판(`--locale=C`)으로 이미 만든 클러스터는 initdb 인자가 다시 적용되지 않아 LC_CTYPE가 C로 남고, pg_trgm이 한글 trigram을 뽑지 않아(`SELECT show_trgm('고객번')` = `{}`) 사전 한글 · 초성 검색이 색인을 쓰지 못한다. 확인: `SELECT datcollate, datctype FROM pg_database WHERE datname = 'neodb'` — `C` · `C.utf8`이어야 한다. `datctype = C`이면 아래 ① · ② 중 하나로 고친다.

아래에서 `P` = compose 프로젝트 이름(`NEODB_PROJECT`, 기본 `neodb` — 컨테이너 `P-postgres` · 볼륨 `P-pgdata`), `H` = 설치 홈(`NEODB_HOME`, 기본 `/opt/neodb`), `V` = 설치한 판(`readlink $H/current` = `releases/V`, 링크가 없으면 `cat $H/current-version`), `TAG` = 그 판의 이미지 태그(`$H/releases/V/release-manifest.json`의 `imageTag`), `IMG` = `neodb/postgres:TAG`, `SQL` = `docker exec -i P-postgres psql -U postgres -v ON_ERROR_STOP=1`.

**compose 명령** — 표준 설치(`infra/neodb.sh`의 `compose()`)와 같은 compose 파일 · 환경 파일 · 변수로만 부른다(`-f` · `--env-file`이 빠지면 다른 설정 · 빈 비밀 폴더로 해석된다). `neodb.sh`에는 아직 `install` 하위 명령만 있어 재사용할 명령이 없으므로 같은 인자를 직접 준다:
   `export COMPOSE_PROJECT_NAME=P NEODB_VERSION=TAG NEODB_SECRETS_DIR=<비밀 폴더 — 기본 H/secrets>` → `DC="docker compose -p P --env-file H/neodb.env -f H/releases/V/install/compose.prod.yml"` (경로에 공백이 없어야 한다). 이하 `$DC …`는 이 명령이다. 먼저 `$DC config --services`가 `postgres` · `db-migrate` · `api` · `web`을 내는지 본다.

**공통 원칙** — 순서를 바꾸지 않는다. ⓐ 쓰기 중단(서비스 정지 · 접속 0 확인)이 덤프보다 먼저(덤프 시작 뒤에 멈추면 그 사이 커밋이 빠진다). ⓑ 복원은 오류에서 멈춘다(`pg_restore --exit-on-error --single-transaction`). ⓒ 복원한 데이터 · 로캘 · 권한 확인이 끝날 때까지 원본(볼륨 또는 DB)은 이름도 바꾸지 않고 지우지도 않는다. ⓓ 정리는 맨 마지막. ⓔ **확인은 쓰기 서비스를 열기 전에** — 바꿔 끼운 뒤에도 postgres만 띄운 상태에서 확인을 마치고 나서 `$DC up -d`로 연다. 쓰기 서비스를 연 뒤에는 그 사이 커밋이 있으므로 이전 볼륨 · 이전 DB로 그냥 돌아가지 않는다 — 되돌릴 때는 쓰기를 멈추고 그때의 DB를 덤프해 옮긴다(아래 ②-후).

**공통 준비 (① · ② 모두, 덤프 전에)**
1. 쓰기 중단: postgres 말고 모두 멈춘다 — `$DC stop api web db-migrate`(쓰는 서비스는 `api` · `db-migrate`, 나중 판에 `erd-collab` · `job-worker`가 있으면 함께). 확인: `$DC ps --status running --services` 출력이 `postgres` 한 줄뿐이어야 한다 — 다른 줄이 있으면 멈추고 원인을 본다(덤프로 넘어가지 않는다).
2. 남은 접속 끊기 · 확인: `$SQL -d postgres -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'neodb' AND pid <> pg_backend_pid()"` → `$SQL -d postgres -Atc "SELECT count(*) FROM pg_stat_activity WHERE datname = 'neodb'"` = `0`. 0이 아니면 1부터 다시(덤프로 넘어가지 않는다). (`ALTER DATABASE neodb ALLOW_CONNECTIONS false`는 덤프하는 pg_dump 접속까지 막으므로 덤프가 끝난 뒤에만 쓴다.)
3. 행 수 기록(복원 뒤 비교용): `$SQL -d neodb -At -f - < rowcount.sql > rows-before.txt` — `rowcount.sql`은 표마다 정확한 행 수를 센다:
   `SELECT table_schema || '.' || table_name || ' ' || (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM %I.%I', table_schema, table_name), false, true, '')))[1]::text FROM information_schema.tables WHERE table_type = 'BASE TABLE' AND table_schema NOT IN ('pg_catalog', 'information_schema') ORDER BY 1;`
4. 덤프(호스트 파일 — 백업으로도 보관): `docker exec P-postgres pg_dump -U postgres -d neodb -Fc > neodb-before-ctype.dump` → 종료 코드 0과 `docker exec -i P-postgres pg_restore -l < neodb-before-ctype.dump | head`로 목록이 읽히는지 확인.

**① 새 볼륨에 클러스터를 다시 만든다** (원본 볼륨 `P-pgdata`는 확인이 끝날 때까지 그대로 둔다)
1. 새 볼륨을 쓰는 덧붙임 파일 `pgdata-ctype.yml`을 만든다(compose 파일은 고치지 않는다):
   `volumes:` / `  neodb-pgdata:` / `    name: P-pgdata-ctype` (세 줄, 들여쓰기 그대로). `DCN="$DC -f pgdata-ctype.yml"`.
2. postgres를 새 볼륨으로 띄운다: `$DC rm -sf postgres`(컨테이너만 지운다 — 볼륨 `P-pgdata`는 그대로) → `$DCN up -d postgres`(빈 새 볼륨이라 initdb가 새 로캘 · 역할 · `20-database.sql` 권한으로 빈 `neodb`를 만든다 — healthy까지 기다린다). `docker volume ls`에 `P-pgdata`와 `P-pgdata-ctype`이 둘 다 있는지 본다.
3. 복원: `docker exec -i P-postgres pg_restore -U postgres -d neodb --exit-on-error --single-transaction < neodb-before-ctype.dump` — 실패하면 아래 되돌리기(①).
4. 아래 **확인**을 새 볼륨의 `neodb`에 대해 한다(행 수 · 로캘 · 한글 trigram · 소유 · DB 권한). 하나라도 다르면 되돌리기(①).
5. 표준 볼륨 이름으로 옮긴다(4 통과 뒤에만 — 원본을 처음 지우는 단계): `$DCN down`(컨테이너 · 네트워크만 지운다, 볼륨은 그대로) → `docker volume rm P-pgdata`(원본 — 덤프 파일은 그대로 보관) → `$DC create postgres`(빈 `P-pgdata`를 compose가 만든다) → `docker run --rm --user 0 --entrypoint cp -v P-pgdata-ctype:/from:ro -v P-pgdata:/to IMG -a /from/. /to/` → `$DC up -d postgres`(**postgres만** — 쓰는 서비스는 아직 닫아 둔다, healthy까지) → **확인**의 로캘 · 행 수 · 한글 trigram을 표준 볼륨의 `neodb`에 대해 한 번 더 → 통과하면 그때 `$DC up -d`로 쓰기 서비스를 연다. 다르면 쓰기 서비스를 열지 않은 채 `$DC down` → `$DCN up -d postgres`(확인된 새 볼륨 — 그 사이 커밋 없음)로 다시 확인한 뒤 `$DCN up -d`로 열고 원인을 본다.
6. 정리(5의 다시 확인 · 서비스 정상 뒤에만): `docker volume rm P-pgdata-ctype` · `pgdata-ctype.yml` 삭제. 5에서 쓰기 서비스를 연 뒤에 문제가 보이면 이전 볼륨으로 돌아가지 않는다(ⓔ — 쓰기를 멈추고 지금 DB를 덤프해 옮긴다).
- 되돌리기(①, 5 전 — 원본 볼륨이 그대로 있다): `$DCN down` → `$DC up -d`(원본 `P-pgdata`의 원래 C 클러스터로 돌아간다) → 원인을 본 뒤 `docker volume rm P-pgdata-ctype`.

**② 클러스터는 두고 새 DB를 만든다** (원본 DB `neodb`는 바꿔 끼우기 전까지 그대로, 뒤에는 `neodb_old`로 남긴다)
1. 새 DB를 소유자까지 지정해 만든다: `$SQL -d postgres -c "CREATE DATABASE neodb_new OWNER neodb_owner LC_COLLATE 'C' LC_CTYPE 'C.utf8' ENCODING 'UTF8' TEMPLATE template0"`.
2. DB 수준 권한: 일반 `pg_dump`는 DB 소유자 · DB 권한(GRANT/REVOKE ON DATABASE)을 옮기지 않아 그대로 두면 PUBLIC CONNECT · TEMPORARY가 남는다. 이미지에 든 초기화 파일을 그대로 다시 쓴다 — `docker exec P-postgres psql -U postgres -d neodb_new -f /docker-entrypoint-initdb.d/20-database.sql`(원본 `infra/postgres/initdb/20-database.sql`: 소유 `neodb_owner` · `REVOKE ALL ON DATABASE … FROM PUBLIC` · 업무 역할 `neodb_app` · `neodb_ro` · `neodb_backup`에 `CONNECT`만 · `REVOKE CREATE ON SCHEMA public FROM PUBLIC`).
3. 복원: `docker exec -i P-postgres pg_restore -U postgres -d neodb_new --exit-on-error --single-transaction < neodb-before-ctype.dump` — 실패하면 되돌리기(②-전).
4. 아래 **확인**을 `neodb_new`에 대해 한다. 하나라도 다르면 되돌리기(②-전).
5. 바꿔 끼우기(4 통과 뒤에만, 공통 준비 1 · 2의 서비스 정지 · 접속 0을 다시 확인한 뒤): `$SQL -d postgres -c "ALTER DATABASE neodb RENAME TO neodb_old" -c "ALTER DATABASE neodb_new RENAME TO neodb" -c "ALTER DATABASE neodb_old ALLOW_CONNECTIONS false"`(원본에 실수로 쓰지 않게 잠근다) → 쓰기 서비스는 아직 닫은 채 **확인**의 로캘 · 행 수를 바꿔 끼운 `neodb`에 대해 한 번 더(다르면 쓰기 서비스를 열지 않은 채 되돌리기(②-전과 같은 상태 — 그 사이 커밋 없음): `$SQL -d postgres -c "ALTER DATABASE neodb RENAME TO neodb_new" -c "ALTER DATABASE neodb_old ALLOW_CONNECTIONS true" -c "ALTER DATABASE neodb_old RENAME TO neodb"`) → 통과하면 그때 `$DC up -d`로 쓰기 서비스를 연다.
6. 정리(서비스 정상 확인 뒤에만, 정기 백업이 새 `neodb`로 한 번 돈 뒤 권장): `$SQL -d postgres -c "DROP DATABASE neodb_old"`.
- 되돌리기(②-전, 5 전 — 있는 DB: 원본 `neodb` · 후보 `neodb_new`): `$SQL -d postgres -c "DROP DATABASE IF EXISTS neodb_new"` → `$DC up -d`(원본 `neodb`는 손대지 않았다).
- 되돌리기(②-후, 5에서 쓰기 서비스를 연 뒤 — 있는 DB: 새 `neodb`(전환 뒤 새 커밋이 들어 있다) · 잠긴 원본 `neodb_old`(전환 전 상태)): 원본으로 그냥 돌아가면 전환 뒤 커밋을 잃는다 — **지금 DB를 덤프해 이전 로캘 DB로 옮긴다.** 공통 준비 1 · 2로 쓰기 정지 · 접속 0 확인 → 전환 뒤 커밋 보존: `docker exec P-postgres pg_dump -U postgres -d neodb -Fc > neodb-after-switch.dump`(종료 코드 0 · `pg_restore -l`로 목록 확인) · `$SQL -d neodb -At -f - < rowcount.sql > rows-switch.txt` → 이전 로캘로 새 DB: `$SQL -d postgres -c "CREATE DATABASE neodb_back OWNER neodb_owner LC_COLLATE 'C' LC_CTYPE 'C' ENCODING 'UTF8' TEMPLATE template0"` → ② 2의 `20-database.sql`을 `neodb_back`에 → `docker exec -i P-postgres pg_restore -U postgres -d neodb_back --exit-on-error --single-transaction < neodb-after-switch.dump` → `neodb_back`의 행 수 = `rows-switch.txt`(`diff` 출력 없음) · 소유 · DB 권한 확인 → 바꿔 끼우기: `$SQL -d postgres -c "ALTER DATABASE neodb RENAME TO neodb_bad" -c "ALTER DATABASE neodb_back RENAME TO neodb" -c "ALTER DATABASE neodb_bad ALLOW_CONNECTIONS false"` → `$DC up -d`. `neodb_bad` · `neodb_old` · 두 덤프 파일은 **지우지 않는다** — 원인 확인 · 서비스 정상 · 정기 백업 한 번 뒤에 운영 책임자가 정리 여부를 정한다.

**확인** (대상 DB = ①은 새 볼륨 `P-pgdata-ctype`의 `neodb`, ②는 `neodb_new` — 하나라도 다르면 정리하지 말고 되돌린다)
- 로캘: `SELECT datcollate, datctype FROM pg_database WHERE datname = '<대상>'` = `C` · `C.utf8`.
- 한글 trigram: `$SQL -d <대상> -Atc "SELECT show_trgm('고객번')"`이 `{}`가 아니다.
- 행 수: `$SQL -d <대상> -At -f - < rowcount.sql > rows-after.txt` → `diff rows-before.txt rows-after.txt` 출력 없음.
- 소유 · DB 권한: `SELECT datname, pg_get_userbyid(datdba) AS owner, datacl FROM pg_database WHERE datname = '<대상>'` — owner = `neodb_owner`, `datacl`에 `=`로 시작하는 PUBLIC 항목(`=Tc/…`)이 없고 `neodb_app=c` · `neodb_ro=c` · `neodb_backup=c`만(소유자 항목 제외).
- 색인: 복원이 새 로캘로 색인을 새로 만들므로 따로 할 일은 없다(의심되면 `REINDEX DATABASE <대상>`).

## 8. 백업 · 복원 (T-P1-15b · T-P6-703 — 인프라 03 §7 · §17.1 · I-06)

> 목표는 **설계 제안값**(D-1 — 기관 결정 전): RPO DB 15분 · RTO 4시간(새 장비 복구 포함). 파일 RPO는 지금 **하루**(일일 스냅샷 — 쓰는 즉시 복제 `file.replicate`는 아직 없음).

### 구성
| 무엇 | 어디서 | 내용 |
|---|---|---|
| WAL 보관 | `neodb-postgres` 안 pgBackRest 2.60.1 `archive-push`(`archive_command`) | 쓰는 대로 + 적어도 15분마다(`archive_timeout = 900`) 저장소로. 저장소에 못 보내면 WAL이 `pg_wal`에 쌓였다가 다음 시도에 간다 |
| DB 백업 | 일시 서비스 `neodb-backup`(`neodb/backup`) | 전체(일요일) · 차등(다른 날) · 끝나면 보관 기간 지난 것 정리(전체 4개 · 차등 14개 — 4주 · 2주) · 시작 전 `check`(WAL 보관이 실제로 되는지) |
| 파일 스냅샷 | 같은 서비스(앱 UID 1000) | 업로드 · 산출물(`/data/files`, 받는 중 `tmp/` 제외)을 `rsync --link-dest`로 하루 스냅샷 + `manifest.jsonl`(키 · 크기 · sha256 — 모든 파일, 영문 · 숫자 · `. _ / -` 밖 글자가 든 이름은 `keyhex`(이름 바이트 16진). 행 수가 파일 수와 다르면 게시 · 보관 정리 없이 실패) — 30일 + 최근 12개월 달마다 마지막 하나 보관 |
| 저장소 | 볼륨 `neodb-backup-repo`(`/var/lib/pgbackrest`: `pg/` · `files/` · `status/`) | DB 백업은 **aes-256-cbc 암호화**. 파일 스냅샷은 도구가 암호화하지 않는다 — 저장소 쪽 암호화(기관 저장소 · 디스크 암호화)에 맡긴다 |
| 저장소 키 | 비밀 파일 `neodb-secret-backup-cipher`(UID 999 · 0400) | install이 없으면 만든다. **잃으면 백업을 열 수 없다** |

### 설치 직후 (운영자)
1. 첫 백업: `sudo sh /opt/neodb/current/install/neodb.sh backup --type full` — 저장소(stanza)를 만들고 WAL 보관을 확인한다. **그 전까지 WAL이 저장소로 가지 못하고 `pg_wal`에 쌓인다.**
2. 예약(호스트 — 매일 새벽 한 번, 종류는 자동: 일요일 전체 · 다른 날 차등):
   ```
   # /etc/cron.d/neodb-backup
   30 2 * * * root NEODB_HOME=/opt/neodb sh /opt/neodb/current/install/neodb.sh backup >> /var/log/neodb-backup.log 2>&1
   ```
   전체 백업 요일은 `neodb.env`의 `NEODB_BACKUP_FULL_DOW`(1 월요일 ~ 7 일요일).
3. **저장소 키 사본을 기관 보관(봉인)**: `$NEODB_HOME/secrets/neodb-secret-backup-cipher` — 설치 묶음 사본 · 구성 · 비밀값 · 복구 권한자 목록과 함께(03 §17.1 ‘장비 없이 복구’). 키 값은 화면 · 메일 · 문서에 옮기지 않는다.
4. **[사람 몫 — G7 확인 · F-259] 백업 저장소 위치**: `neodb-backup-repo` 볼륨을 서버와 **다른 장애 영역**(기관 백업 저장소 — NFS · SMB 마운트 등)에 둔다. 저장소에는 서버 계정과 분리된 **삭제 제한 사본**(보관 잠금 · 별도 자격)을 둔다. 예비 장비 · DNS 전환 담당자를 정한다.
   - 자리: 저장소 종류 · 마운트 경로 · 삭제 제한 방식 · 담당자 = ________ (기관 결정 뒤 적는다)
   - 볼륨을 다른 곳에 둘 때도 처음 모양(`pg/`·`status/` = UID 999, `files/` = UID 1000)을 맞춘다: `install -d -o 999 -g 999 <뿌리> <뿌리>/pg <뿌리>/status && install -d -o 1000 -g 1000 -m 0750 <뿌리>/files`.
5. 상태: `$DC logs backup`(§7의 `DC` — `-p` · `--env-file` · `-f`를 neodb.sh와 같게. install · up 때 상태 확인 출력) · `$NEODB_HOME/history`의 backup 줄 · 저장소 `status/last-backup`(마지막 DB 백업 · WAL 보관 지연). Admin ‘시스템 상태’ 표시 · 알림은 아직 없다(API · 화면 작업 몫).

### 복원 (같은 장비 · 새 장비)
1. 새 장비면 묶음을 설치한다(`neodb.sh install` — §3). 같은 장비면 이 단계를 건너뛴다.
2. 백업 저장소를 이 서버의 `neodb-backup-repo` 볼륨 자리에 붙인다(기관 저장소 마운트). 
3. 기관이 보관한 저장소 키를 비밀 폴더에 넣는다: `install -o 999 -g 999 -m 0400 <보관 키> $NEODB_HOME/secrets/neodb-secret-backup-cipher`.
4. 복원: `sudo sh /opt/neodb/current/install/neodb.sh restore --time '2026-12-17T03:15:00Z'`(시간대가 있는 시각) 또는 `--latest`.
   - 먼저 **확인만** 한다(저장소 · 키로 열림 · 시점 이전 백업) — 실패하면 아무것도 바꾸지 않는다.
   - 대상(DB · 파일 볼륨 · 실행 중 컨테이너)이 비어 있지 않으면 **`--force` 없이는 거부**(종료 1, 아무것도 바꾸지 않음). 새로 설치한 장비도 비어 있지 않으므로 `--force`를 준다 — **지금 데이터를 덮는다.**
   - 하는 일: 멈춤 → DB 복원(시점까지 WAL 재생 · 승격) → 파일 복원(시점 이전 마지막 스냅샷 · manifest 대조) → **모든 세션 무효화**(사용자마다 `sess_rev` +1 · 세션 행 삭제 — 모두 다시 로그인) → 역할 비밀번호(`neodb_owner` · `app` · `ro` · `backup`)를 이 서버 비밀 파일 값으로 다시 맞춤(복원한 DB에는 백업을 뜬 서버의 값이 있음 — 슈퍼유저는 소켓으로만 쓰므로 그대로) → DB가 가리키는 파일 대조 → `job-worker`를 뺀 서비스 기동(메일 · 외부 전송 끔) → 준비 확인.
5. 출력의 **‘복구 확인 필요’ 목록**(없거나 다른 파일)을 처리한다 — 공식 산출물은 확정 스냅샷에서 다시 만들 수 있다. 시점 T 뒤 업로드된 파일은 일일 스냅샷에 없으므로 이 목록에 나온다(파일 RPO 하루).
6. 복구점 이후 보낸 메일 · 처리한 작업을 대조한 뒤 `sudo sh … neodb.sh resume-jobs`(job-worker 재개).
7. 새 타임라인 기준 첫 백업: `neodb.sh backup --type full`. 역할별 점검(로그인 · 첫 화면)을 한다.
- 리허설(분기 1회, 인수 시험): 저장소에서 `npm run rehearsal:restore`(묶음 필요 — 이 PC의 Docker 안 Docker로 A 설치 · 백업 · 시점 T · B 복원 · 7단계 확인 · RTO 기록 → `docs/impl/test-runs/<시각>_T-P1-15b_rehearsal.md`).

### 아직 없음 (백업)
- 파일 쓰는 즉시 복제(`file.replicate` — worker outbox) → 파일 RPO 15분 못 지킴(지금 하루).
- 복구점 ID 발행(DB 시점 T + 복제 완료 파일 목록 묶음) — 지금은 pgBackRest 백업 라벨 · 스냅샷 이름(시각)으로 대신한다.
- Admin ‘시스템 상태’ 백업 표시 · 알림(실패 · 26시간 성공 없음 · WAL 30분 지연) — API · 화면 작업 몫.
- 판정 투영 재구축 명령 · 복구점 이후 처리 작업 · 메일 자동 대조.
- `neodb-pgwal-archive`(03 §5.1 로컬 WAL 대기 볼륨)는 두지 않는다 — archive-push가 저장소로 바로 보내고, 못 보내면 `pg_wal`이 대기열이다.
