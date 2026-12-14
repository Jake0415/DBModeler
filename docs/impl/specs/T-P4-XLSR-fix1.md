# T-P4-XLSR 수정 1 — 리뷰 1 치명 1 · 높음 1(TP4XLSR-01 · 02)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: be(+ rules 필요 시)
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다. 수정 회차 = 실패했던 시험 + 고친 범위만.
- worktree t-p3-108, 브랜치 Jake0415/t-p4-xlsr(지금 커밋 44841343 위에 이어서). DB는 이미 배정됨 — -Reset 하지 않음.
- 모델 claude-opus-5-5 · medium · 회차 수정 1. 제품 작업(보안 — 권한 누출).
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.

## 리뷰 1 결과(Sol medium)
```
• 치명 1 · 높음 1 · 중간 0 · 낮음 0
  [TP4XLSR-01] 치명 · apps/api/src/model-imports/issue-view.ts:78 · matches가 없는 과거 REF_NOT_PK, REF_COLUMN_NOT_FOUND,
  REF_TYPE_*, REF_PARTIAL_PK 행을 그대로 반환합니다. 다른 영역 부모의 테이블·컬럼·타입·키 이름이 msg와 params에 남습니다.
  F-1480 지시서의 과거 행 가림 기준에 맞춰, 부모 출처를 확인할 수 없는 행은 민감한 필드를 제거하고 안전한 문구로 다시 만
  드세요.
  [TP4XLSR-02] 높음 · apps/api/test/integration/model-imports.test.ts:383 · F-1480의 코드별 권한 검증에서
  REF_OTHER_NOT_TAKEN, REF_COLUMN_NOT_FOUND, REF_TYPE_MISMATCH, REF_TYPE_UNKNOWN이 빠졌습니다. 각 코드를 실제 계획에서 발
  생시켜 열람 가능한 조회자의 원문과 권한 회수 후 응답을 대조하세요.
  코드 치환은 저장된 행 수·lv·막힘 판정을 유지합니다. 조회자 권한으로 계획을 다시 계산하면 범위 밖 부모 경고가 참조 행마
  다 생기므로, 복합 FK 경고 한 건을 치환한 결과와는 건수와 표시 열이 달라질 수 있습니다.
  기존 msg·where·why 문자열 호환과 공개 헬퍼의 사용처를 확인했습니다. 변경된 기존 규칙 테스트는 where의 정확한 단언을 유
  지하고 matches 단언을 추가했습니다. git diff --check는 통과했고 테스트는 실행하지 않았습니다.
```

## 조정자 판정
- TP4XLSR-01(치명) · 02(높음): 막는 실패 — 이번에 고친다.
- 리뷰어 참고(코드 치환은 저장된 행 수 · lv · 막힘을 유지 — 다시 계산하지 않음)는 지금 방식 채택. 건수 · 표시 열 차이는 지적 아님.

## 고칠 것(각 항목 RED → GREEN 증거)
1. TP4XLSR-01: issue-view.ts:78 — matches · refTable(부모 출처)가 없는 옛 REF_NOT_PK · REF_COLUMN_NOT_FOUND · REF_TYPE_* · REF_PARTIAL_PK(그 밖 다른 영역 부모일 수 있는 REF_*) 행: 부모가 이 가져오기의 같은 영역(행에 남은 정보로 확실히 판정 가능할 때만)이면 원문, **판정할 수 없으면 msg · params · where · why에서 부모 테이블 · 컬럼 · 타입 · 키 이름을 지우고 안전한 문구(REF_OTHER_UNAVAILABLE 숨김 문구와 같은 방식)로 다시 만든다** — XLSP 수정 2(영역 id 없는 옛 행은 항상 가림)와 같은 기준. 저장된 lv · 막힘은 유지. 단위 시험: 출처 없는 옛 행 코드마다 민감 필드가 응답 어디에도 없음.
2. TP4XLSR-02: apps/api/test/integration/model-imports.test.ts:383 근처 — REF_OTHER_NOT_TAKEN · REF_COLUMN_NOT_FOUND · REF_TYPE_MISMATCH · REF_TYPE_UNKNOWN도 실제 계획에서 발생시켜(엑셀 파일로 — DB 직접 insert 금지), 볼 수 있는 조회자는 원문 · 권한 회수 뒤(또는 못 보는 조회자)는 이름 · 컬럼 · 타입이 응답 어디에도 없음을 코드마다 단언.

## 범위(쓰기 허용)
apps/api/src/model-imports/* · apps/api/test · (필요 시) packages/rules/src/model-def-plan.ts · packages/rules/test.

## 금지
PERMS · 다른 계약 · apps/web · 마이그레이션 · 목업 · infra/ · package.json · package-lock.json · main 병합/push.

## 검사(수정 회차 — 실패했던 시험 + 고친 범위만)
- npm run typecheck · npm run lint · 바꾼 vitest 파일(VITEST_MAX_FORKS=2) · npm run test:integration -- model-imports(여유 메모리 5GB 이상). 명령마다 통과 · 실패 · 건너뜀 수.

## 보고 → worker_done
항목별 고친 내용 · RED 증거 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 1.
