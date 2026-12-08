역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-406c.md
작업: T-P2-406c 리뷰 — 범위 `16dad0f...83c520b`(worktree t-p2-406c, 브랜치 Jake0415/t-p2-406c). FE L3(관계 도구 · 중복 속성 해소 창 LG-R07 · 관계 패널 · PK 끄기 = FK만 끊기 · 논리/물리/통합 · 게이트 A · 제약·인덱스 탭 · 참조 엔터티 · 시스템 전체 ERD). 28파일 +4007.
모델 · effort: gpt-6.2-sol · medium
## 중점
- 목업(docs/ux/mockups/model.html · assets/app.js — 작업자 보고의 줄 번호 907 ~ 968 · 1112 · 1177 · 2186 ~ 2211 · 2946 ~ 3141)과 동작 · 문구 · 권한 일치: 편집 명령 숨김/흐리게+이유(R-17), tview 관계 패널 읽기만 + 이유.
- 관계 계획기(relOps · relEdits · flows): FK 전파(식별 → 손자 전파) · 순환 막음 · 1:1 UK · M:N 해소 · FK 짝 바꾸기가 transactAtomic 한 건(되돌리기 한 번)인지, 항목 맵 delete 금지(F-474) 규칙을 지키는지(FK 짝은 새 맵으로 교체).
- 해소 창(DupDialog · ChildPicker): 창이 열린 동안 문서를 쓰지 않음(BH-model-036) · Esc = 리비전 그대로 · aria-invalid/describedby · 초점 복원(F-009 · F-011).
- PK 끄기/지움 = FK만 끊기(keys.ts · KeyBand): 관계는 유지, 확인 띠.
- 물리(physView · gateA · usePhys · Gate): 타입 매핑을 읽는 동안 [물리]·[통합] 흐리게, 게이트 A는 경고만 · 한 번 확인 뒤 다시 묻지 않음 · 참조 엔터티 제외. 제약 이름은 namesFor(F-282) 결과 그대로.
- 406 확장 자리 변경(registry.ts · ModelPage.tsx · AttrTab.tsx · EntityNode.tsx · toFlow.ts · ext/index.ts)이 406 동작(캔버스 · 되돌리기 · 자동 배치 · 이름 바꾸기)을 깨지 않는지 — 회귀 위주. model-page.test.ts에서 바꾼 1건(BH-model-270)이 정당한지.
- 접근성: 키보드(관계 도구 · Alt+2) · 초점 · aria.
- 조정자 결정(지적하지 않음): ① 계약 칸이 없어 못 덮은 BH(092 · 187 · 208 ~ 210 · 313 · 293 · 500 · 501 · 508 · 101 대기 띠 · F-008 용어 id · 180/248/249 원본 판)는 화면에서 숨김 — F-498(model-doc 계약 보강)로 넘김. ② P5(시스템 컬럼) · 601 대기 항목 숨김. ③ 406 · 406g 파일이 필요한 BH(141 · 155 · 166 · 167 · 188 · 460 · 104 · 400 ~ 411)는 이 작업 범위 밖. ④ 406g와 ModelPage.tsx 겹침은 병합 때 조정자가 처리. ⑤ 브라우저 목업 비교 미실시(실제 collab 연결은 406w) — UX · 407 E2E 몫.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2406c-). 보고는 60줄 이내로. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
