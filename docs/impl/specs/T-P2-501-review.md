역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-501.md, 결정 docs/impl/decisions/D-048-*.md
작업: T-P2-501 리뷰 — 범위 `22a786f...7a7b28b`(worktree t-p2-501, 브랜치 Jake0415/t-p2-501). 계약 L3: 판정 투영 스키마(마이그레이션 0013 — judge_gens · judge_dirty · judge_heads · attr_idx · entity_idx · judge_refs, 세대 트리거 judge_bump · judge_touch, judge_name_key) + db judge-store(신선도 쓰기 도우미) + domain std-align(상수 · 사유 · 오류 ALIGN_BASIS_CHANGED 409) + rules std-align 순수 계산 · ddl.ts DdlExtra 선택 칸 + api-client 조각 std-align.openapi.json(5 operation) + F-515(package.json · package-lock.json).
모델 · effort: gpt-6.2-sol · medium
## 중점
- 마이그레이션 0013: 손으로 쓴 트리거 · 함수가 안전한가 — SECURITY DEFINER 소유 · search_path 고정 · 권한 부여(앱 역할에 필요한 것만), 같은 트랜잭션 세대 1번만 올림(xid8 비교), TRUNCATE 처리, 기존 표 트리거가 기존 쓰기 경로 성능 · 실패를 만들지 않는지. 데이터를 지우는 변경 없음 확인. 0000 ~ 0012와 snapshot · journal 일관성.
- 신선도: ‘오래된 결과가 새 결과를 덮지 못함’이 judge-store의 모든 쓰기(머리 · 행 · items 모드)에서 지켜지는지, 경합(두 작업자 동시 쓰기)에서 빈틈 없는지. 검사 제약(src_kind별 칸 · failed일 때만 error_code · code/reason 짝)이 지시서와 맞는지.
- judge_name_key(SQL)와 domain judgeNameKey(TS)가 모든 입력에서 같은지(NFC · 공백 종류 · 대소문자 범위).
- domain · rules: STD_REASONS · 판정 코드 · code→reason 대응이 D-048 결정과 목업(BH-model · MD-53 · MD-54)과 맞는지. rules 순수 계산이 결정적인지(정렬 · 입력 변이 없음).
- 조각: 5 operation의 권한(model.view · model.edit) · 403 FORBIDDEN_SCOPE · 409 ALIGN_BASIS_CHANGED · 입력 상한(이름 최대 50) · 페이지 커서가 지시서 · §13과 맞는지, 기존 계약 검사 규칙(api:check) 위반 없는지.
- F-515: 잠금 파일 변경이 지시서 범위 안인지(불필요한 패키지 승격 · 버전 변경 없음).
- 시험 강도: 통합 judge.integration 12건 · 단위가 실제 동작을 단언하는지(통과만 하는 시험 · 숨은 skip 없음).
- 조정자 결정(지적하지 않음): ① D-048의 7개 결정(세대 = DB 트리거, 목업 판정 코드 + reason, 전체 다시 짓기 = settings, 적용과 용어 신청 분리, 신선도 실패 = 409 ALIGN_BASIS_CHANGED 등). ② 화면 · API 동작은 502 · 503 · 504 몫. ③ api-client real-contract 시험 1건 실패는 이 브랜치 기준점(22a786f)이 main 생성물 갱신(eaa7ff2) 이전이라 생긴 것 — 병합 뒤 G4에서 확인. ④ db 스키마의 RED 증거 없음은 보고만(막는 실패 아님).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2501-). 보고는 60줄 이내로. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
