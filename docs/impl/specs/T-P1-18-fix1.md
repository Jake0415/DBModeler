역할: contract
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md, 원래 지시서 docs/impl/specs/T-P1-18.md, 리뷰 지시서 docs/impl/specs/T-P1-18-review.md
작업: T-P1-18 수정 1 — 점검 실행의 안전(다른 프로젝트 볼륨 · 임시 폴더 보호 · 정책 위반 때 기동 금지) · 비밀값 정책 검사 강화 · 비밀 파일 권한 · 경로 · 마스킹 · CRLF 처리 일치(리뷰 TP118-01 ~ 08)
난이도: L3
모델 · effort: claude-fable-5-2 · xhigh (L3 수정 1 = effort 한 단계 위)   회차: 수정 1
기준 문서: 원래 지시서 할 일 2 · 5 · 6 · 7 · docs/arch/03-infrastructure-design-v1.md §5(138 ~ 144줄 비밀값) · §14(306 · 309줄)
범위(쓰기 허용 경로): 원래 지시서와 같음(infra/compose.prod.yml · infra/docker/** · scripts/prod-*.mjs · 그 시험 · docs/impl/test-runs/ · 기동 기록)
의존 · 이어받기: 같은 worktree t-p1-18 · 브랜치 Jake0415/t-p1-18 · 직전 검토 SHA 83123e2. 이미지 스캔 고위험 기준은 사람 확인(progress.md Q-8) 대기 — 이 수정에서 기준이나 스캔 판정을 바꾸지 않는다.
권한 영향: 없음(PERMS · 화면 · API 변경 없음). 보안 강화만, 약화 금지.
추적 ID: 없음

고칠 것(막는 지적 — 치명 2 · 높음 6):
1. **TP118-01 치명** (scripts/prod-run-lib.mjs:638) — 이름 충돌을 감지해 기동을 멈춘 경우에도 finally 정리(`down -v`)가 같은 이름의 다른 점검 프로젝트 볼륨을 지울 수 있다. → 실행마다 고유한 compose 프로젝트 이름을 쓰고(예: 접두사 + 시각 + 난수), 정리는 **이 실행이 직접 만든 프로젝트**에만 한다. 충돌 · 사전 검사 실패로 멈추면 `down -v`를 실행하지 않는다.
2. **TP118-02 치명** (scripts/prod-run-lib.mjs:222) — SBOM 생성이 출력 폴더의 `tmp`를 통째로 지운다. → 실행별 임시 폴더(`mkdtemp`)를 만들어 쓰고 그 폴더만 지운다. 사용자가 고른 출력 폴더의 기존 내용은 건드리지 않는다.
3. **TP118-03 높음** (scripts/prod-run-lib.mjs:403) — 정책 위반이 발견된 구성도 `up`을 실행한다. → 정책 검사 실패면 기동하지 않고 0이 아닌 코드로 끝낸다.
4. **TP118-04 높음** (scripts/prod-lib.mjs:108) — 비밀값의 실제 파일 경로 · 볼륨 driver_opts · 비활성 프로필의 서비스를 검사하지 않아 역할별 비밀 분리와 마운트 정책 위반을 놓친다. → 모든 프로필을 켠 상태로 보간 · 상속된 구성(`docker compose --profile '*' config` 등)을 펼쳐 서비스 목록 · 역할별 비밀 파일 경로 · 허용 볼륨 옵션을 정책과 대조한다.
5. **TP118-05 높음** (infra/docker/api-entrypoint.sh:32 · infra/docker/postgres/neodb-postgres-entrypoint.sh:22 · 33) — `*00` 검사가 0600 · 0700도 허용하고, PostgreSQL은 기존 데이터 볼륨으로 다시 기동하면 비밀 파일 권한 검사를 건너뛴다. → enforce 모드에서는 **매 기동마다** 파일 소유자가 그 컨테이너 UID이고 모드가 정확히 0400인지 확인한다(원래 지시서의 비밀 ro 기준과 맞춘다 — 개발용 완화가 있다면 enforce에서만 엄격).
6. **TP118-06 높음** (scripts/prod-run-lib.mjs:32) — `startsWith('..')`가 `..secrets` 같은 저장소 하위 폴더를 외부로 판정하고, 디렉터리 링크의 실제 대상도 확인하지 않아 저장소 안에 평문 비밀을 쓸 수 있다. → 이미 있는 부모의 실제 경로(`realpath`)를 해석한 뒤 `path.relative` 결과의 첫 구성요소가 정확히 `..`인지(또는 절대 경로인지)로 판정해, 저장소 내부 쓰기를 거부한다.
7. **TP118-07 높음** (scripts/prod-run-lib.mjs:315) — 누출 검사는 인코딩된 비밀번호까지 찾지만 출력 마스킹은 원문만 지워, 실패 로그와 `--record` 파일에 복원 가능한 비밀번호가 남을 수 있다. → 콘솔 출력과 기록 저장 전에 원문 · URL 인코딩 · 전체 바이트 %XX · Base64 표현을 모두 마스킹한다(누출 검사와 같은 표현 목록을 한 곳에서 만들어 함께 쓴다).
8. **TP118-08 높음** (scripts/prod-run-lib.mjs:68 · infra/docker/api-entrypoint.sh:42) — 비밀번호 파일이 CRLF로 끝나면 만드는 쪽과 읽는 쪽이 다르게 처리해 인증이 실패한다. → 두 쪽의 규칙을 하나로 맞춘다(끝의 `\r\n` · `\n` 하나만 떼거나, CR이 있으면 둘 다 거부 — 어느 쪽이든 같게). 비밀 파일을 만드는 쪽은 개행 없이 쓴다.

고치지 않는 것(중간 · 낮음 — 후속 F-186 ~ F-189): TP118-09(호스트 탐침 실패를 ‘접속 불가’로 통과) · TP118-10(검증값 파일 전체 · 반복 수 · 키 길이 검사) · TP118-11(`--chown`이 기존 비밀 파일에는 적용되지 않음 — prod-run-lib.mjs:68) · TP118-12(SCRAM 비교 결과 ‘다름’ 표시). 손대도 되지만 회차 판정에는 넣지 않는다. 11은 5(정확히 0400 · 소유자 검사)와 맞물리므로 같이 고친다 — 기존 파일에도 역할별 UID · GID와 0400 적용 후 확인. 09 · 12는 고치기 쉬우면 같이 고쳐도 좋다.

시험(RED 먼저): 1 ~ 8 각각 실패 시험을 먼저 넣고 RED를 확인한 뒤 GREEN. 1 · 2는 임시 폴더 · 가짜 docker 실행기로(실제 다른 프로젝트 볼륨을 만들지 않는다). 5 · 8은 셸 스크립트를 실제로 실행하는 시험(0600 · 0400 · CRLF 파일)을 둔다.
완료 기준: 원래 지시서와 같음 — 운영 compose 기동 점검을 다시 실행해 기동 기록 갱신(모든 서비스 `/readyz`) · `npm run ci` 통과(건너뜀 0) · 바뀐 스크립트 줄 커버리지 80% · G1 요약(`--round 수정1 --model "claude-fable-5-2 · xhigh"`) 커밋. 스캔 고위험 미충족은 Q-8 대기로 그대로 적는다(통과로 쓰지 않는다).
금지: 원래 지시서와 같음 + main 병합 · push · packages/* · apps/* · 루트 package.json · 잠금 파일 수정 · 스캔 기준 변경 · 실행 중인 다른 compose 프로젝트 · 볼륨 삭제.
보고: 완료 보고 형식 + ‘TDD 증거’ + 지적별 처리(파일:줄 · 시험 이름) + 새 SHA.
Placement: this machine (local), the user named it.
