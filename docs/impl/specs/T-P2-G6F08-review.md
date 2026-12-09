역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F08.md, 목업 docs/ux/mockups/model.html · assets/app.js(필요한 줄만 — 목업 = 사양)
작업: T-P2-G6F08 리뷰 — worktree t-p2-g6f08. 커밋 `140d94f8`(`git diff dd2b1f0a..140d94f8`, 26 파일).
모델 · effort: gpt-6.2-sol · medium (처음)
## 규칙
- 지적은 심각도(치명 · 높음 · 중간 · 낮음) + 근거 줄. 막는 실패 = 치명 · 높음. 중간 · 낮음은 8건 이내로.
## 중점
- **docView.ts readEntity**(근본 원인 수정): 새로 읽는 칸(s · cand · defaultValue · reqDoc · term · ix · uks · xDiff · ref.ver)이 model-doc 형식과 맞는지, 옛 문서(칸 없음)에서 깨지지 않는지, 화면 값이 liveItems와 같아지는지.
- **ModelPage.tsx attrCommit 쓰기**(973 ~ 1005): s ok/unreg · FK 타입 유지 · PK → 자식 FK 전파가 collab 쓰기 검증과 맞는지, 잘못 쓰면 문서를 깨거나 다른 사용자 편집을 덮는 길.
- **relOps.ts planFk**(noFk 관계는 부모 키를 받지 않음) · KeyBand 영향 목록: 기존 관계 동작 회귀.
- **edits.ts · dictPort.ts**: 공용 함수 이름 · 인자를 바꾸지 않았는지(G6F09 · 다른 화면이 씀), 새 함수가 권한 없는 계정에 쓰기를 여는 길(model.edit · 잠금 · 읽기 전용 탭).
- **권한**: 읽기 전용(model.view만 · 잠금 · ref-modified) 상태에서 새 편집 경로(사전 탭 · 표 보기 · 상세)가 쓰기를 보내지 않는지.
- **시험**: 새 단언이 결과(값 · 문구 · 쓰기 내용)를 직접 보는지.
- 조정자가 아는 것(지적하지 않음): 작업자 보고의 남은 실패 행(249 계약 공백 · 291 rules 명명 · 264 · 157 ~ 159 다른 작업 · 071 · 163 BE 검색 · 371 · PN-31G · PH-R04 시험 쪽 · 226 G6F09) — 따로 처리.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n. 보고는 50줄 이내(접두 TPG6F08-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
