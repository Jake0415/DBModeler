# T-P6-204 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, main...a21ee305) — 통과

치명 0 · 높음 0 · 중간 4 · 낮음 1

**[TP6204-01] 중간 · [runtime.ts:99](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/worker/src/runtime.ts:99) · F-369 종료 유예 만료를 실행 제한 만료로 잘못 셀 수 있음.** 실행 제한이 1초인 작업이 종료 유예 만료로 시작 후 990ms에 중단되면, 20ms 허용 오차 때문에 `timedOut`으로 분류되어 `abandoned`에서 빠집니다. pg-boss가 종료 실패를 DB에 기록한 뒤 중단 신호를 보내므로, DB 응답 지연도 같은 오분류를 만들 수 있습니다. pg-boss가 기록한 종료 원인을 기준으로 구별하고 두 기한이 근접한 사례를 시험하세요.

**[TP6204-02] 중간 · [install.ts:168](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/worker/src/install.ts:168) · F-368 예약 조회가 첫 1,000행에서 끝남.** pg-boss 12.41.0의 `getSchedules()`에는 기본 1,000행 한도가 있습니다. 뒤쪽 페이지의 오래된 키 예약은 삭제 대상에 들어오지 않고 계속 실행될 수 있습니다. `(name, key)` 커서로 모든 페이지를 순회하고 삭제 확인에도 같은 기준을 적용하세요.

**[TP6204-03] 중간 · [read-preview.ts:39](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/worker/src/dbcat/read-preview.ts:39) · F-996 DB 카탈로그 미리보기에서 행마다 빈 칸을 다시 할당함.** 스트리밍 리더는 희소 행을 반환하지만 미리보기는 `Array.from`으로 마지막 값의 열까지 배열을 채워 보관합니다. XFD에만 값이 있는 행은 실제 셀 수가 하나여도 행당 16,384칸을 차지합니다. 머리글과 데이터 행의 기존 너비 검증을 유지하면서 데이터는 필요한 열만 보관하도록 하고, 미리보기 경로에서도 메모리 회귀를 검증하세요.

**[TP6204-04] 중간 · [approvals-locks.test.ts:178](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/api/test/integration/approvals-locks.test.ts:178) · F-1249의 1,010→3문장 시험이 실제 호출 순서를 재현하지 않음.** 시험은 짝수 ID의 수정 행을 먼저, 홀수 ID의 참조 행을 나중에 배치해 잠금 유형을 3개 구간으로 만듭니다. 실제 `lockPlan`은 종류와 ID 순으로 정렬합니다. 같은 데이터가 그 순서로 들어오면 단어의 잠금 유형이 행마다 교차해 도메인까지 1,001문장이 필요합니다. `lockPlan`이 만든 순서로 회귀 시험을 구성하고, 잠금 순서를 유지한 상태에서 연속 구간별 SQL 문장 수를 측정해 보고하세요.

**[TP6204-05] 낮음 · [approvals-locks.test.ts:201](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/api/test/integration/approvals-locks.test.ts:201) · F-1249 시험 실패 시 트랜잭션이 계속 대기할 수 있음.** 잠금 단언이 실패하면 `release()`에 도달하지 못하고, SQL이 먼저 실패하면 `ready`가 완료되지 않습니다. `finally`에서 대기 중인 트랜잭션을 해제하고 SQL 실패가 즉시 시험에 전달되도록 하세요.

`main...a21ee305`의 병합 기준은 `a14fe6db`로 확인했습니다. F-1249의 SQL은 정적 검토상 호출자가 준 잠금 순서와 잠금 강도를 유지합니다. 의존 사실도 활성 항목의 중복을 포함한 건수와 이름순 5개를 유지합니다. 트랜잭션 경계와 권한·감사 경로에서 회귀를 발견하지 못했습니다. F-423의 종료 순서와 F-998의 `.xls` 업로드 판별 및 worker 안내도 확인했습니다. F-1019는 설계 배정 기준으로 기본 동시성 2에서 총 87개, 기본 예산이 허용하는 최대 동시성 4에서 총 97개로 100개 한도 안입니다.

**검증.** 변경 시험 7개 파일만 대상으로 실행했습니다. 설정·종료·예약 시험 3개 파일의 41건이 통과했습니다. 엑셀 단위 시험과 worker 통합 시험 2개는 임시 디렉터리 생성 권한 오류로, API 잠금 통합 시험은 컨테이너 런타임을 찾지 못해 실행되지 않았습니다. 작업자 보고의 RED→GREEN은 독립 재현하지 못했습니다. 자진 보고한 heredoc 추가분은 최종 diff에서 내용 이상을 발견하지 못했습니다. `git diff --check`는 통과했고 파일 수정은 없었습니다.
- 조정자 판정: 치명 · 높음 0 → 통과. 중간 4 · 낮음 1 → F-1779 ~ F-1783. F-1249는 범위 축소(트리거 judge_touch · archive_edition은 마이그레이션 필요 → 103 또는 P6 후속 결정). 병합 전 조정자가 t-p3-106에서 test:integration 전체 실행(작업자 메모리 부족으로 못 돌림).

## 병합 전 통합(18:3x) · 수정 1 조사
- worktree 통합 전체에서 candidates.test.ts MD-43 1건 실패(재현). 수정 1(opus-5-5 medium) 조사: 204 변경(apply.sql.ts)과 무관, T-P6-203 F-381 잠금 위치 이동의 회귀 — main에서도 같은 실패. 커밋 없음.
- 조정자 판정: 204 병합. MD-43은 F-1801 · 새 작업 T-P6-206(잠금 직후 실행자 재검사)으로.
