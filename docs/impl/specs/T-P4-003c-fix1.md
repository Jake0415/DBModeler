# T-P4-003c 수정 1 — 리뷰 1 높음 1 · 중간 3 · 낮음 1

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크를 바꾸지 않는다. 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만**(다른 작업자도 E2E를 돌린다). E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).
- worktree t-p3-102, 이 작업 브랜치 그대로(main 다시 합치지 않음). 역할 fe. 모델 claude-opus-5-5 · medium. 지시서 docs/impl/specs/T-P4-003c.md 그대로. 리뷰 docs/impl/reviews/T-P4-003c-review.md.

## 고칠 것
- **TP4003c-01(높음)**: 새 단위 시험의 추적 태그가 단언과 맞지 않는다 — dict-grid-first-tab.test.ts:97의 BH-dict-grid-006(작성 방식 전환 · 붙여넣기 안내 닫힘 항목)을 URL 진입 시험에 붙임, std-common-fail.test.ts:33의 SC-18(정상 목록 · 검색 · 상세 흐름)을 400 문구 시험에 붙임. **새 시험은 F-1343 · F-1344 태그로**, 기존 E2E(dict-grid-g6b13.spec.ts:251 · req-g6b16-a.spec.ts:603)의 태그 · 단언은 그대로.
- **TP4003c-02(중간)**: 도메인 변경 행만 담긴 바구니를 `/dict-grid?mode=basket`(탭 없음)으로 열면 단어 탭 + 찾기 종류 ‘전체’로 남음 — 목업 dict-grid.html:990: URL 탭 유무와 관계없이 초기 변경 보기의 **찾기 종류를 최종 탭에 맞춘다**. 탭 · 필터를 함께 단언.
- **TP4003c-03(중간)**: `?mode=basket&tab=class`로 들어온 뒤 상세 응답 전에 탭 클릭 · 화살표 이동이 편집 세대를 올려 바구니 응답이 버려지고 화면이 잠긴 채 남음 — 초기 로딩과 탭 선택을 함께 처리(목업 930 · 986). 지연 응답 중 키보드 이동 시험.
- **TP4003c-04(중간)**: 새 상태에서 `/dict-grid?ids=<도메인 ID>&tab=class` — ids 로딩 전에 단어 탭이 골라지고, 읽은 뒤에도 ‘URL에 탭이 있다’ 조건 때문에 도메인 탭으로 안 감 → **ids 로딩이 끝난 뒤 첫 탭 규칙 적용 + 찾기 종류 맞춤**(목업 979 · 989).
- **TP4003c-05(낮음)**: std-common-fail.test.ts:25 — 일시 오류 · NOT_FOUND 시험이 공통 첫 문장만 단언 → 전체 문구를 오류 사전과 비교.
- 02 ~ 04는 grid.ts editTabOf(첫 탭 규칙 하나)로 모아 모든 진입 경로(직접 등록 · 바구니 · URL tab · ids)에 같은 순서(읽기 끝 → 규칙 → 찾기 종류)로 적용한다.

## G1
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/dict-grid* apps/web/test/std-common*` · E2E `--workers=1`(여유 5GB 이상): dict-grid-g6b13.spec.ts · req-g6b16-a.spec.ts — 명령마다 통과 · 실패 · 건너뜀 수. RED→GREEN.
