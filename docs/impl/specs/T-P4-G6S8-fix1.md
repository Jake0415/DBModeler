# T-P4-G6S8 수정 1 — 리뷰 1 높음 01 ~ 05 + SC-55 회귀

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: FE(제품 작업 — 수정 5회까지)
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다.
- worktree t-p3-111, 브랜치 Jake0415/t-p4-g6s8(fe2cb5d5 · c9c5ee13 위). 먼저 git merge main(G6S1 · G6S6 병합분 — 충돌은 두 쪽 다 살림). worktree-env는 이미 했으면 다시 하지 않는다.
- 모델 claude-opus-5-5 · medium · 수정 1.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.
- **E2E는 파일 하나씩 --workers=1, 여유 메모리 5GB 이상일 때만**. 유료 크레딧 명령(/usage-credits) 금지. sed -i 금지.

## 고칠 것(아래 원문 — 시험 먼저 → RED → 고침)
- 01: 영역별 준수율을 areasList가 보여 주는 판(작업본이 있으면 작업본)과 같은 기준으로 조회해 단계 · 다음 행동을 정한다(BH-home-026 · 027).
- 02: 영역 하나의 조회가 403 · 오류여도 표 전체가 사라지지 않게 — 실패는 그 행에만(값 자리 흐린 ‘—’ 등 목업 표기), 확인된 행 · 현황은 그대로(BH-home-023 · 024). 시험으로.
- 03 (037): 내 후보 판정을 후보 상세 places[].by.id(내가 발생 위치를 더한 후보 포함)로 — 목업 home.html:179. 공동 등록 경우를 시험으로.
- 04 (028): rulePolicyGet 응답으로 꺼진 규칙(offRules)을 읽어 ‘미적용 규칙’ 안내와 /rules?f=off 링크를 목업대로 표시. 규칙을 끈 상태 시험.
- 05: BH-home-026은 E2E가 fixme(연결 신청 분기 미구현)이므로 단위 시험 두 건에서 그 행 태그를 뗀다(D-094 §6). 시험 자체는 남긴다.
- SC-55 회귀: e2e/behaviors/screens-p1.spec.ts:35가 후보 없는 tmod에게 ‘내 후보’ 섹션을 기대해 실패한다. 037(후보 없으면 섹션 없음)이 목업과 맞으므로 시험 쪽을 고친다 — 그 역할의 기대 섹션 목록에서 ‘내 후보’를 빼거나, 시험 안에서 화면 · API로 후보를 먼저 등록(DB 직접 insert 금지). 이 시험 파일의 해당 부분만 쓰기 허용.
- 06 · 07(중간)은 followups — 고치지 않는다.

## 범위(쓰기 허용)
apps/web/src/pages/home/* · apps/web/src/styles/pages.css · apps/web/test/home*.test.ts, e2e/behaviors/p4-g6s5-home.spec.ts, e2e/behaviors/screens-p1.spec.ts(SC-55 부분만).

## 금지
packages/* · apps/api · 마이그레이션 · PERMS · 목업 · infra/ · package.json · main 병합/push · E2E 직접 DB insert/update. 설정(G6S7) · 알림(G6S9) 파일.

## 검사(G1)
- npm run typecheck · npm run lint · 바뀐 vitest(VITEST_MAX_FORKS=2) · E2E p4-g6s5-home · screens-p1 하나씩 --workers=1. 바꾼 파일 커버리지 80%. RED 증거. 명령마다 통과 · 실패 · 건너뜀 수.

## 보고 → worker_done
지적별 고친 내용 · RED 증거 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 1.

## 리뷰 1 원문
• 치명 0 · 높음 5 · 중간 2 · 낮음 0
  • [TP4G6S8-01] 높음 · apps/web/src/pages/home/useHome.ts:148 — 준수율 조회가 최신 확정본을 우선해, 새 작업본을 편집 중
    인 영역의 단계와 다음 행동이 이전 판의 미준수 수로 결정됩니다. BH-home-026·027에 맞춰 areasList와 같은 버전 기준으로
    조회하세요.
  • [TP4G6S8-02] 높음 · apps/web/src/pages/home/useHome.ts:149 — 확정본이 없고 검토 사본 열람 권한이 없는 영역 하나가 403
    을 반환하면 업무 영역 표 전체와 관련 현황이 사라집니다. BH-home-023·024에 맞춰 실패를 해당 행에 한정하고, 확인된 행은
    표시하세요.
  • [TP4G6S8-03] 높음 · apps/web/src/pages/home/sections.ts:186 — 다른 사람이 만든 후보에 모델러가 발생 위치를 추가하면
    자기 홈에 그 후보가 나오지 않습니다. BH-home-037과 목업 home.html:179에 맞춰 후보 상세의 places[].by.id로 판정하고 공
    동 등록을 검증하세요.
  • [TP4G6S8-04] 높음 · apps/web/src/pages/home/HomePage.tsx:235 — BH-home-028의 ‘미적용 규칙’ 안내가 빠졌습니다. 기존
    rulePolicyGet이 반환하는 body를 offRules로 읽어 /rules?f=off 링크를 표시하고, 규칙을 끈 상태를 시험하세요.
  • [TP4G6S8-05] 높음 · apps/web/test/home-g6s8.test.ts:104 — BH-home-026은 연결 신청 분기가 미구현이라 E2E에서 fixme인
    데, 단위 시험 두 건에는 같은 태그가 붙어 통과합니다. D-094 §6에 따라 부분 시험에서 태그를 빼고 fixme를 유지하세요.
  • [TP4G6S8-06] 중간 · apps/web/src/pages/home/HomePage.tsx:380 — 모델러에게 표시하지 않는 영역까지 영역별 준수율 요청을
    동시에 보냅니다. 모델러는 표시 대상만 조회하고, 전체 현황 집계에서도 동시 요청 수를 제한하세요.
  • [TP4G6S8-07] 중간 · apps/web/src/pages/home/useHome.ts:217 — 조회 기간 안에 변경 이력이 1만 건을 넘으면 일부만 읽고 6
    주 막대와 월간 건수를 확정값으로 표시합니다. API 상한에 도달하면 집계가 불완전하다는 상태를 표시하세요.
  fe2cb5d5만 정적 검토했습니다. TP4G6S5-04의 0건 분기 단언이 BH-home-020으로 옮겨진 것을 확인했고, 시험은 재실행하지 않았
  습니다.

