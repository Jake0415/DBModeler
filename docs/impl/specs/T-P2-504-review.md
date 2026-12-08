역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 지시서 docs/impl/specs/T-P2-504.md(덧붙임 포함), 결정 docs/impl/decisions/D-055-*.md · D-048-*.md, 목업 docs/ux/mockups/standardize.html(SC-34) · model.html PN-33 부분 · assets/app.js 해당 부분(필요한 줄만), 계약 조각 packages/api-client 의 std-align.openapi.json
작업: T-P2-504 리뷰 — 범위 `00253c2...f5a82ac`(worktree t-p2-504, 브랜치 Jake0415/t-p2-504). FE L3: 표준 맞추기 화면(SC-34) · 모델 화면 PN-33(속성 상태 점 · 이름 즉시 판정 · [표준 맞추기]) · 엑셀 가져오기 완료 연결 + E2E standardize.spec.ts.
모델 · effort: gpt-6.2-sol · medium
## 중점
- 목업 일치: 행 · 칩 · 처리 고르기 · 예외 사유 · 일괄 막대(#sd-bar) · 적용 창(#mo-apply · #ap-rev) 동작과 문구가 목업 · BH-standardize와 같은지. 기본 체크 · 사용자 변경(touched) 유지.
- 권한: model.edit 없음 · 담당 밖 · 결재 중 버전 → 조회 전용(체크 · 처리 칸 · 일괄 막대 숨김), 범위 밖 403 화면, dict.request 없음 → 용어 신청 흐리게+이유. 세션 중 403 STALE_PERMISSION · 409 LOCK_HELD · CONFLICT_STATE · CONFLICT_FROZEN 처리.
- 포트: port.ts가 계약 조각(주소 · 본문 · Idempotency-Key · was 키 · 409 ALIGN_BASIS_CHANGED)과 정확히 같은지 — 503b가 붙으면 그대로 동작할지. 멱등 키 재사용(재시도 시 같은 키).
- PN-33: 편집 가능일 때만 판정 호출, 즉시 판정의 경합(입력 중 오래된 응답이 새 결과를 덮지 않음).
- 406r · 603w와 겹친 ModelPage.tsx 변경이 기존 동작을 깨지 않는지.
- 시험 강도: 통과만 하는 시험 · 숨은 skip(E2E 1 건너뜀은 503b 미병합 — 사유 확인), 폴링 시험 불안정 후보.
- 조정자 결정(지적하지 않음): D-055(SC-35 자동분석 숨김 · 후보 등록 준비 중 · 603 몫 배지 등), 503b 미병합이라 생성물 대신 api.request(병합 뒤 전환), 목록 · 적용 E2E는 503b · 503c 뒤, 제정 차수 표시 없음(서버 값 없음).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2504-). 60줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
