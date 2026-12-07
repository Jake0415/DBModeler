# T-P2-202b 수정 1 (Sol 리뷰 e50f0f6 판정, 2026-12-08)

> 모델: Opus 5.5 · medium. worktree t-p2-202b에서 고치고 새 커밋으로 제출. 범위 apps/api만(공용 패키지 수정이 필요하면 고치지 말고 ask). 리뷰 원문: `orca orchestration worker-read --dispatch ctx_0438ead2778f`(조정자만 — 아래가 요약).

## 고칠 것(막는 실패)
1. **[TP2202b-01 높음] 결재 중 신규 단어가 분해에서 빠짐.** `apps/api/src/dict/dict-check.ctx.ts:111` 근처 — 결재 중인 신규 단어가 이름 전체 일치 조건과 항목 종류(kind) 필터에 같이 걸려 분해 후보에서 빠진다. 그 단어를 포함한 용어 · 엔터티 용어가 승인 대기 경고 대신 미등록 단어로 판정돼 신청이 400으로 거부된다.
   - 고칠 방향: F-362의 종류 조건은 **이름 충돌(같은 이름 · 같은 종류) 판정에만** 적용하고, `decomposeName` 분해 입력에는 결재 중인 구성 단어(종류 = 단어)를 따로 공급한다. 문서 열람 범위(canUserSeeDoc) · 자기 문서 `docId` 제외 조건은 그대로 유지.
   - 근거: T-P2-202b §할 일 2 · 4, D-036 결정 1, 목업 `assets/app.js` 1625줄(결재 중 단어 = 승인 대기 경고).
   - 시험: 결재 중 신규 단어 W + 그 W를 포함한 용어 T를 미리 검사 → 경고(승인 대기) · blocking 아님, 같은 T를 신청 → 201(400 아님). 다른 종류의 같은 이름 항목이 충돌로 잡히지 않는 기존 시험은 계속 통과.
2. **[TP2202b-02 높음] FORBIDDEN_STALE_PERMISSION 분기 미검증.** `apps/api/test/dict/dict-check.test.ts:92` — 지금은 권한이 처음부터 없는 실행자의 `FORBIDDEN`만 본다. 가드에서 `dict.request`를 가졌던 실행자가 DB에서 권한이 회수된 상황(서비스 재검사)으로 403 `FORBIDDEN_STALE_PERMISSION` + 검사 중단(판정 없음)을 검증하는 시험을 추가한다. 구현이 이 분기를 안 내면 고친다(계약 `dict-changes.openapi.json`의 `dictionaryCheckItems` 오류 목록).

## 고치지 않을 것
- [TP2202b-03 중간] 문서 번호 잠금 안에서 검사 수행(잠금 대기) → followups F-381(P6 성능 조정 · 50건 이상 동시 신청 시 재판정).

## 제출 전 검사(G1 — 고친 범위만)
`npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/api/test/dict apps/api/test/approvals` · `npm run test:integration`. 명령마다 통과 · 실패 · 건너뜀 수, RED→GREEN 증거(새 시험이 고치기 전 실패)를 보고에 적는다.
