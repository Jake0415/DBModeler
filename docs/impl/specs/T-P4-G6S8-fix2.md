# T-P4-G6S8 수정 2 — 재리뷰 1 높음 R01 · R02(수정 1이 만든 회귀)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: FE(제품 작업 — 수정 5회까지)
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다.
- worktree t-p3-111, 브랜치 Jake0415/t-p4-g6s8(808d90ce 위). 먼저 git merge main(G6S1 · G6S6 · G6S7 병합분 — 충돌은 두 쪽 다 살림). worktree-env는 이미 했으면 다시 하지 않는다.
- 모델 claude-opus-5-5 · medium · 수정 2.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.
- **E2E는 파일 하나씩 --workers=1, 여유 메모리 5GB 이상일 때만**. 유료 크레딧 명령(/usage-credits) 금지. sed -i 금지.

## 고칠 것(이 두 건만 — 시험 먼저 → RED → 고침)
- R01: apps/web/src/pages/home/sections.ts:57 — 첫 확정 전이고 결재 사본을 볼 수 없어 실패 행이 되면 ‘모델 시작’ · ‘모델 없음’ 같은 다음 행동을 띄우지 않는다. BH-home-026 검토 분기(결재 중)를 실패 처리보다 먼저 판정하고, 문서 링크가 없으면 열람 제한 표기(목업 표기 — 없으면 흐린 ‘—’)로.
- R02: apps/web/src/pages/home/useHome.ts:276 — 다른 사람 후보 상세 한 건이 실패(500 등)해도 ‘내 후보’ 섹션 전체가 사라지지 않게. 목록에서 이미 확인된 본인 등록 후보는 유지하고, 상세 오류는 그 후보 판정에만 한정(판정 못한 후보는 넣지 않음).
- 중간 R03 · R04는 followups — 고치지 않는다. 다른 동작은 바꾸지 않는다.

## 범위(쓰기 허용)
apps/web/src/pages/home/* · apps/web/test/home*.test.ts, e2e/behaviors/p4-g6s5-home.spec.ts.

## 금지
packages/* · apps/api · 마이그레이션 · PERMS · 목업 · infra/ · package.json · main 병합/push · E2E 직접 DB insert/update.

## 검사(G1)
- npm run typecheck · npm run lint · 바뀐 vitest(VITEST_MAX_FORKS=2) · E2E p4-g6s5-home --workers=1. RED 증거. 명령마다 통과 · 실패 · 건너뜀 수.

## 보고 → worker_done
지적별 고친 내용 · RED 증거 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 2.

## 재리뷰 1 원문
• 치명 0 · 높음 2 · 중간 2 · 낮음 0
  • 01 일부 · 판 선택은 areasList와 일치합니다. 결재 중 판의 대체 조회와 다음 행동에 아래 문제가 남았습니다.
  • 02 고침 · 실패한 행만 흐린 —와 표 아래 오류 안내를 표시합니다.
  • 03 일부 · places[].by.id로 공동 등록 후보를 찾지만, 상세 한 건의 실패로 기존 내 후보까지 사라집니다.
  • 04 고침 · 미적용 규칙의 개수, /rules?f=off 링크, 규칙명 툴팁을 표시합니다.
  • 05 고침 · 부분 단언 두 건에서 BH-home-026 태그를 제거했습니다. 해당 E2E는 fixme입니다.
  • SC-55 고침 · 공통 기대 목록에서 데이터에 따라 표시되는 ‘내 후보’를 뺐습니다.
  • ① 403이면 마지막 확정본을 사용할 수 있습니다. 404 뒤 기본 조회는 작업본도 반환하므로 응답의 판을 확인해야 합니다.
  • ② 현황은 전체 준수율을 계산할 수 없을 때 해당 줄을 빼고, 확정 영역 집계와 나머지 항목을 유지합니다.
  • ③ 동시 요청은 4건이지만 다른 사람이 등록한 후보 수만큼 상세 요청이 늘어납니다.
  • ④ 목업은 후보가 없으면 섹션을 숨깁니다. home-p4는 행 선택 조건만 좁혔고 링크 주소 단언을 유지했습니다.
  • [TP4G6S8-R01] 높음 · apps/web/src/pages/home/sections.ts:57 · 첫 확정 전에 결재 사본을 볼 수 없으면 새로 표시되는 실
    패 행에 ‘모델 시작’ 또는 ‘모델 없음’이 뜹니다. BH-home-026의 검토 분기를 먼저 처리하고 문서 링크가 없으면 열람 제한을
    표시하세요.
  • [TP4G6S8-R02] 높음 · apps/web/src/pages/home/useHome.ts:276 · 타인 후보 상세 한 건이 500이면 ‘내 후보’ 섹션 전체가 사
    라집니다(BH-home-037). 목록에서 확인된 본인 등록 후보를 유지하고 상세 오류를 해당 후보에 한정하세요.
  • [TP4G6S8-R03] 중간 · apps/web/src/pages/home/useHome.ts:274 · 후보가 많으면 전체 상세 조회가 끝날 때까지 ‘내 후보’가
    지연됩니다. 후속으로 목록에서 본인 참여 여부를 함께 조회하세요.
  • [TP4G6S8-R04] 중간 · apps/web/src/pages/home/useHome.ts:166 · 첫 결재가 목록 조회 직후 회수되면 기본 조회가 작업본 준
    수율을 반환해 이전 ‘검토’ 행에 붙입니다. 후속으로 응답 판을 검증하고 불일치 시 영역 목록을 갱신하세요.
  • 808d90ce 정적 재리뷰 및 git show --check 완료. 단위 시험과 E2E는 재실행하지 않았습니다.

