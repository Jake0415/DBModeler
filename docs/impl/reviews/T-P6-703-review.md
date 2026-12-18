# T-P6-703 리뷰 기록

## 리뷰 1 (gpt-6.2-sol · medium, f7d451b0..e7d73e4a)

치명 1 · 높음 4 · 중간 2 · 낮음 0

**[TP6703-01] 치명 · [infra/neodb.sh:933](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/infra/neodb.sh:933)**  
복원 대상 검사에서 `find` 오류가 `head`의 성공 종료에 가려집니다. 실행 중인 컨테이너를 조회하는 `docker ps`가 실패해도 `grep -c` 결과는 `0`입니다. 중지된 비어 있지 않은 볼륨의 탐색까지 실패하면 빈 대상으로 판정해 `--force` 없이 덮어쓸 수 있습니다. T-P1-15b 할 일 3은 비어 있지 않은 대상에서 종료 1을 요구합니다. 조회 성공과 빈 결과를 구분하고, 상태를 판정할 수 없으면 쓰기 전에 종료 1로 멈추세요.

**[TP6703-02] 높음 · [infra/neodb.sh:1036](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/infra/neodb.sh:1036)**  
파일 복원에서 `rsync --delete` 자체가 실패해도 종료 1을 manifest 불일치와 동일하게 받아 서비스 기동까지 진행합니다. DB 참조 대조 컨테이너의 종료 상태도 확인하지 않아, 대조가 실행되지 않아도 복원 완료로 기록할 수 있습니다. 인프라 설계 §7과 I-05에 맞게 복사 실패, 대조 실행 실패, 확인된 파일 불일치를 구분하고, 앞의 두 경우에는 기동 전에 멈추세요.

**[TP6703-03] 높음 · [infra/docker/backup/neodb-backup.sh:231](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/infra/docker/backup/neodb-backup.sh:231)**  
manifest 생성 중 파일 열거, 해시 계산 또는 쓰기가 실패해도 스냅샷을 게시하고 보관 정리를 진행할 수 있습니다. 일부 행이 빠진 manifest는 이후 대조가 성공해도 누락을 드러내지 못합니다. T-P1-15b 할 일 2와 인프라 설계 §7에 맞게 manifest가 완성된 경우에만 스냅샷을 게시하고 보관 정리를 진행하세요.

**[TP6703-04] 높음 · [scripts/release-install-check.mjs:291](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/scripts/release-install-check.mjs:291)**  
망 분리 설치 시험은 이미지 3개와 컨테이너 5개를 계속 기대합니다. 비밀 파일 기대값은 12개로 바뀌었지만, 실제 설치는 기존 앱 비밀 3개까지 포함해 15개를 생성합니다. 정상 설치도 I-08 검증에서 실패합니다. 이미지와 서비스 기대값을 현재 묶음·Compose 구성에 맞추고, 비밀 파일 15개의 이름·UID·모드를 모두 확인하세요.

**[TP6703-05] 높음 · [scripts/restore-rehearsal.mjs:237](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/scripts/restore-rehearsal.mjs:237)**  
리허설은 DB가 참조하는 파일이 0개여도 파일 참조 대조를 통과로 기록합니다. 표시 파일의 스냅샷 복원은 확인했지만, 인프라 설계 §7 및 §17.1이 요구하는 실제 참조 파일의 체크섬 일치와 누락 파일 식별은 검증되지 않았습니다. DB가 참조하는 파일을 준비해 정상 복구와 누락 보고를 각각 확인하고, 시간 지정 복구와 별도로 `--latest`의 실제 복구 경로도 확인하세요.

**[TP6703-06] 중간 · [infra/docker/backup/neodb-pgbackrest:12](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/infra/docker/backup/neodb-pgbackrest:12)**  
기본 `enforce`는 링크의 모드가 0400과 달라 거부하지만, `warn`에서는 링크와 소유권·권한 불일치가 모두 경고로 끝납니다. 키 값은 일반 명령행 인자에 들어가지 않으며, pgBackRest 프로세스 환경에는 들어가므로 그 환경을 읽을 권한이 있는 주체에게 보일 수 있습니다. 링크와 UID 999·0400 검사를 운영에서 강제하고, 런타임 환경 노출까지 금지한다면 보호된 임시 설정 파일 등 파일 기반 전달 방식을 사용하세요. [Linux 프로세스 환경 접근 규칙](https://www.man7.org/linux/man-pages/man5/proc_pid_environ.5.html)

**[TP6703-07] 중간 · [리허설 기록:7](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/docs/impl/test-runs/20261218-0814_T-P1-15b_rehearsal.md:7)**  
`archive_timeout=900`은 WAL 세그먼트 전환 기준입니다. 기록의 0.3초는 강제 전환 후 한 번의 전송 실측이므로 `DB RPO ≤ 16분`을 입증하지 못합니다. 전송 실패 시 WAL은 `pg_wal`에 쌓이고 PostgreSQL이 재시도합니다. 설정값, 전송 실측, D-1 제안값 15분의 충족 여부를 각각 기록하고 16분 상한 표기는 제거하세요. [PostgreSQL 18 WAL 연속 보관 문서](https://www.postgresql.org/docs/18/continuous-archiving.html)

지정된 커밋 `e7d73e4a`의 30개 변경 파일을 읽기 전용으로 검토했습니다. 개발 설정은 `archive_mode=off`, 빈 `archive_command`, `archive_timeout=0`이며 `apps/*`와 `packages/*` 변경은 없습니다. 작업자 보고의 typecheck 실패 3건은 미통과로 남습니다.

복원 SQL은 서비스 기동 전에 `SessionService.revokeAll`과 같은 세션 리비전 증가와 세션 행 삭제를 수행합니다. 실행 중인 서비스에 보내는 `pg_notify`는 생략합니다. 운영 역할 재설정은 SCRAM 검증값을 사용하고 출력과 SQL 로그를 억제합니다. 새 운영 경로에서 `NEODB_RESET_ROLE_PASSWORDS=1`은 복원용 `psql` 호출에만 지정되며 기존 개발용 명시적 재설정 경로는 그대로입니다.

기록에서 `file.replicate`와 중복 억제 자동 확인은 통과 건수에 포함되지 않았습니다. 기록된 리허설은 `fbe8cbe9` 묶음 기준이며, 이번 리뷰에서는 시험·리허설·Docker를 실행하지 않았습니다.
### 조정자 판정(2026-12-18)
- 치명 1 · 높음 4(01 ~ 05) → **수정 1**(T-P6-703-fix1.md, opus-5-5 medium). 도구 작업 — 수정 2회까지(속도 규칙 2).
- 06(중간 — warn 모드 · 키의 프로세스 환경 노출) → F-1858. 07(중간 — RPO 16분 상한 표기는 입증 안 됨) → F-1859(조정자가 리허설 기록 정정 — 수정 1 리허설 뒤).
- typecheck 실패 3건은 main packages dist가 오래된 환경 문제 — 이번 G4(npm run build)로 main dist 갱신됨, 수정 1에서 다시 확인.

## 재리뷰 1 (gpt-6.2-sol · medium, e7d73e4a..9fb57fcf)

치명 0 · 높음 4 · 중간 0 · 낮음 0

**T-P6-703 재리뷰 1** · `Jake0415/t-p6-703` · `e7d73e4a..9fb57fcf`

- **[TP6703-RR1-01] 높음 · [infra/docker/backup/neodb-backup.sh:148](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/infra/docker/backup/neodb-backup.sh:148)** · TP6703-02 부분 해결. `rsync` 실패와 manifest 누락은 중단하지만, `stat`이나 `sha256sum` 실패는 `CHANGED`로 집계됩니다. 호출부는 이를 확인된 불일치인 종료 코드 `3`으로 받아 기동을 계속합니다. 크기 조회와 해시 계산의 종료 상태를 각각 확인해 실행 실패는 `1`로 전달하고, 비교를 마친 뒤 값이 다른 경우에만 `3`을 반환하세요. 현재 시험은 대조 중 해시 읽기 실패를 주입하지 않습니다.
- **[TP6703-RR1-02] 높음 · [infra/docker/backup/neodb-backup.sh:163](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/infra/docker/backup/neodb-backup.sh:163)** · TP6703-03 부분 해결. `sed`가 파일 목록을 일부만 내보내고 실패해도 `sort`가 성공하면 그 목록으로 진행합니다. 기대 행 수도 같은 불완전한 목록에서 세므로 검증을 통과해 스냅샷 게시와 보관 정리까지 진행할 수 있습니다. 원본 열거 수를 기준으로 검증하고, 목록 가공과 행 수 읽기의 오류를 각각 확인해 게시 전에 종료하세요.
- **[TP6703-RR1-03] 높음 · [scripts/test/release-bundle.test.ts:1547](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/scripts/test/release-bundle.test.ts:1547)** · TP6703-04 수정이 기존 시험에 회귀를 만들었습니다. 설치 확인은 묶음·Compose에서 이미지와 서비스 기대값을 구하고 비밀 15개의 이름·UID·모드를 검사하지만, 기존 시험은 같은 `SECRET_UIDS`에 12개 이름과 일치 건수 `12`를 요구합니다. 새 앱 비밀 3개를 기존 기대 목록에 반영하고 일치 건수를 `15`로 맞추세요.
- **[TP6703-RR1-04] 높음 · [scripts/restore-rehearsal-lib.mjs:43](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/scripts/restore-rehearsal-lib.mjs:43)** · TP6703-05 부분 해결. 실제 파일과 DB 참조를 넣고, 누락 보고와 참조 0건의 ‘확인 안 됨’을 검사하며, `--latest` 경로도 추가했습니다. 다만 `refOk`가 대조 대상에서 빠져도 다른 참조가 `ok`이고 `refGone`의 `MISSING` 줄이 있으면 두 검사 모두 통과합니다. 시점 복원과 `--latest` 양쪽에서 `refOk`의 대조 성공을 키별로 확인하고, `refOk`만 대조에서 빠지면 실패하는 시험을 추가하세요.

**TP6703-01 해결.** `docker ps`와 `find`의 조회 실패를 빈 결과와 구분하며, 대상 상태를 판정할 수 없으면 `--force`가 있어도 서비스 중지와 복원 쓰기 전에 종료 `1`로 멈춥니다.

**검증 범위.** 지정 diff와 관련 시험 코드를 읽었으며 `apps/`·`packages/` 변경이 없음을 확인했습니다. 작업자 보고상 이미지 빌드는 여유 메모리 5.9GB에서 시작해 지시 기준인 6GB에 미달했고, 리허설과 release-bundle 시험은 메모리 부족으로 미실행 상태입니다. 이번 재리뷰는 정적 검토로 진행했습니다.
### 조정자 판정(2026-12-18)
- TP6703-01 해결. RR1-01(02 부분 해결 — 대조 중 stat · sha256sum 실패가 불일치 3으로) · RR1-02(03 부분 해결 — 목록 가공 실패가 행 수 검증을 통과) · RR1-04(05 부분 해결 — refOk가 대조에서 빠져도 통과)는 앞 지적 미해결, RR1-03은 이번 수정이 만든 회귀(release-bundle 시험 비밀 12 기대) → 모두 막는 실패 → **수정 2**(도구 작업 마지막 회차 — 속도 규칙 2: 남으면 조정자가 바로 결정). 지시서 T-P6-703-fix2.md.
- 리허설 · release-bundle은 수정 1에서도 메모리 부족으로 미실행 — 수정 2 뒤 이미지 · 묶음 다시 빌드해 함께 실행(여유 7GB 이상).

## 재리뷰 2 (gpt-6.2-sol · medium, 9fb57fcf..c96c8cbd)

치명 0 · 높음 2 · 중간 0 · 낮음 0

**[TP6703-RR2-01] 높음 · [infra/docker/backup/neodb-backup.sh:196](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/infra/docker/backup/neodb-backup.sh:196)**  
RR1-02 부분 해결. 원본 파일 수를 독립적으로 세고 열거·가공·정렬의 종료 상태를 확인합니다. 다만 최종 검사는 manifest 행 수에 건너뛴 파일 수를 더합니다. 공백이 들어간 파일명처럼 허용 문자 범위를 벗어난 파일은 manifest에서 빠져도 스냅샷이 게시되고 보관 정리가 진행됩니다. 수정 2 지시대로 실제 manifest 행 수가 원본 파일 수와 같을 때만 게시하고, 차이가 있으면 보관 정리 전에 실패로 종료해야 합니다.

**[TP6703-RR2-02] 높음 · [scripts/restore-rehearsal-lib.mjs:54](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/scripts/restore-rehearsal-lib.mjs:54)**  
RR1-04 부분 해결. 두 복원 경로에 키별 판정을 적용했지만, 대조 결과가 0건이면 `refOk`와 `refGone`이 모두 빠져도 `todo`를 반환합니다. `--latest`는 이 값을 실패로 처리하지만, 시점 복원은 두 항목을 ‘아직 없음’으로 집계하므로 나머지 검사가 성공하면 리허설 전체가 통과할 수 있습니다. 기대 키를 지정한 리허설에서는 0건도 실패로 처리하고, 두 경로에서 같은 판정을 확인해야 합니다.

RR1-01과 RR1-03은 해결을 확인했습니다. `stat`·`sha256sum` 실행 실패는 종료 `1`로 전달되며, 설치 시험은 `writeSecrets`와 Compose를 기준으로 비밀 파일 15개와 일치 15건을 확인합니다.

`9fb57fcf..c96c8cbd`를 정적 검토했습니다. [리허설 기록](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/test-results/t703f2-rehearsal.md)에서 통과 20건·실패 0건·아직 없음 1건, RTO 1분 35초, 두 복원 경로의 `refOk OK`·`refGone MISSING`을 확인했습니다. 이미지·묶음 빌드, release-bundle 77/77, 단위 시험 76/76은 작업자 보고값이며 이번 재리뷰에서 다시 실행하지 않았습니다.
### 조정자 판정(2026-12-18)
- RR1-01 · 03 해결. RR2-01 · 02(높음 — RR1-02 · 04 부분 해결) → 도구 작업 수정 2회 끝(속도 규칙 2) → **조정자 결정 채택 · 병합(D-189)**, F-1872 · F-1873([속도] 높음, G6 전). 리허설 · release-bundle 실행 증거 있음. F-1859(RPO 문구)는 병합 때 기록 정정.
