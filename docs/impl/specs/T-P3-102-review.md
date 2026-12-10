역할: reviewer
먼저 읽기: 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-102.md, 계약 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-101.md · T-P3-101-fix1.md, docs/ux/07-dict-excel-roundtrip(있으면) · docs/ux/02-flows.md §3.3, 결정 F-991(행 서명 키) 기록(docs/impl/followups.md)
작업: T-P3-102 리뷰 — `git diff c2848fbd f0a40a1c`(102 구현 커밋만 — c2848fbd는 101 합침이라 제외). worktree t-p3-102. apps/worker(jobs/dict-batch* · intake/csv-reader · xlsx-reader · read-model-def · jobs/index) + 시험.
모델 · effort: gpt-6.2-sol · medium (리뷰)
## 볼 것
- 판정 정확성: 스트리밍 판정이 rules classifyDictRows와 같은 결과인지(색인으로 좁힌 dict가 판정을 바꾸지 않는지 — 이름 안 단어 · 금칙어 · 약어 앞자리 후보 누락), X-ZERO · X-NAMEDUP · X-DUPID, 빠진 행(missing) 값.
- 행 서명: HMAC-SHA256(DICT_ROW_SIG_KEY, dictRowSigBody) · timingSafeEqual · 키가 없으면 숨김 ID를 믿지 않음. 키 값이 로그에 남지 않는지.
- 마감 트랜잭션: counts · token(dictBatchTokenBody — dictRev · checkVer · fixRev) · holds · status ready · expires_at, 실패 시 부분 상태가 남지 않는지, 다시 검증(reading 재진입) 때 보정 칸 · choice · pick · unuse_why 승계, 중복 실행(singletonKey · bizKey) 안전성.
- 보류 해제: appr.notify(docId) → wait_doc 행만 다시 판정, 권한 없는 사용자에게 문서 번호를 넘기지 않는지(canUserSeeDoc).
- 파일 오류: HEADER_MISSING · FILE_TOO_MANY_ROWS(데이터 행 100,000 경계) · CSV 인코딩 · 읽기 상한(압축 폭탄 · 셀 수 · 시간) — 보안상 상한이 우회되지 않는지.
- 성능: 행 배열을 메모리에 들지 않는지, 2,000행 묶음 INSERT의 SQL 안전성(매개변수).
- 시험이 실제 실패를 잡는지(단언 약화 · 태그).
- **조정자 판단(지적하지 않음)**: worktree typecheck가 main dist를 보는 환경 문제(101 병합 뒤 풀림). .xls 미지원 · ctx 조립 중복 · checkVer 정책 판 · 보류 해제 알림 미발송은 이미 followups 후보.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3102-, 파일:줄 · 문제 · 근거 · 제안. 15줄 이내. outcome: 치명 · 높음 0이면 succeeded.
