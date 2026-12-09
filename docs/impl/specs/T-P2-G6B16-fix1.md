역할: qa
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: 작업 지시서 docs/impl/specs/T-P2-G6B16.md, 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6B16-review.md, 장부 D:/project/DBModeler/docs/impl/g6b-ledger.md(G6B16 결정 · 실패 · 재배정 행) — main 체크아웃에 있다.
작업: T-P2-G6B16 수정 1 — 같은 worktree · 브랜치(Jake0415/t-p2-g6b16, 마지막 9bfdcef)에서 이어서.
모델 · effort: claude-opus-5-5 · medium (수정 1)
## 조정자 판정 — 높음 14건(TPG6B16-01 ~ 14) 모두 채택(리뷰 제안대로, 근거 문서 · 목업이 기준)
- 01 직렬 묶음을 풀어 각 시험이 자기 전제 모델 상태를 스스로 준비(API · 화면 — DB 직접 insert 금지). 앞 시험 실패가 뒤 추적 행을 건너뛰게 하지 않는다.
- 02 PN-12(‘코드’ 칩 — P3 재배정)와 MD-01 단어 신청을 다른 시험으로 나눈다. PN-12 시험은 P2 칩만 확인한다.
- 03 MD-06: 등록 단어로 분해되지만 1음절을 품은 입력 → ‘의심’ 배지 · 자동 적용 안 됨(BH-dictionary-122).
- 04 MD-36: 저장 메뉴 안에서 고유 이름 입력 · 맨 위 저장 항목 다시 열어 조건 복원(dictionary.html 766). 조건부로 지나가지 않는다.
- 05 PN-21 · MD-23: 서로 다른 이전 · 이후 값을 만들고 결재 상세 · 버전 비교에서 둘 다 단언 + 결재 상세 검사 결과.
- 06 DG-R01: 기존 엔터티를 새 보기에 배치 · 한 보기에서 고친 값이 다른 보기에 반영(BH-model-393).
- 07 PN-31G 일괄편집 · 바꾸기 · 비대상 지정 결과 / PN-32 끌어 놓기 · 후보 등록 결과(BH-model-380 ~ 383).
- 08 PH-R01 · :224: 방금 만든 관계의 물리 제약에서 부모 · 컬럼 · 순번을 품은 FK 이름(BH-model-291).
- 09 MD-52: 일부 행만 골라 적용 → 변경 값 · 미선택 행 그대로 · 반영 버전.
- 10 R-14 감사 기록(파일 · 버전 · 보안 컬럼 수)을 감사 화면 · API로 / R-20 area.info · area.manage 허용 · 거부를 옮기기 · 복제 · 중지 · 삭제까지.
- 11 OUT-R04 유형 · 범위를 각각 바꿔 결과 확인 / ST-R08 상태가 섞인 모델에서 기대 준수율 값 · 위반 바로가기.
- 12 MD-54: 용어 미지정 · 물리명 불일치 · 접미 불일치를 각각 준비해 대상별 정확한 사유(장부 결정 — 사양 30-metadata-design 168).
- 13 R-18: 담당 시스템이 다른 계정으로 표준 맞추기 · DDL 가져오기 · 엑셀 가져오기 세 진입점의 기본 영역.
- 14 MD-40 시스템 등록에서 정한 표준 기준을 다시 열어 확인 / MD-41 기관 사전 이름 · 결재선 템플릿 · 메일 설정 저장 뒤 다시 열어 확인(settings.html 59 ~ 124 · 171).
- 구현 결함에 막히는 단언은 실패로 둔다 — skip · fixme · force 클릭 · 우회 금지(aria-disabled 단언 뒤 누르는 것만 허용). 화면 정상 경로로 닿을 수 없는 것은 ‘판정 없음’ + 이유.
## 검사
- `npm run typecheck` · 실행 전 여유 메모리 7GB 이상을 5분마다 확인(최대 60분) 뒤 `npx playwright test e2e/behaviors/req-g6b16-a.spec.ts e2e/behaviors/req-g6b16-b.spec.ts e2e/behaviors/req-g6b16-c.spec.ts --workers=1`. 메모리로 멈추면 다시 돌리지 말고 판정 없는 행을 표시해 보고. 끝나면 서버 · worker · 브라우저를 끈다.
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.
- 커밋 메시지에 ‘수정 1 · opus medium · TPG6B16-01 ~ 14’.
보고: 지적마다 고침 / 안 고침 · 행별 결과 표(바뀐 것만) · 커밋 SHA → worker_done.
