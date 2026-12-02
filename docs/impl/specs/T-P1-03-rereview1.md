역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md(§5 재리뷰), AGENTS.md
작업: T-P1-03 재리뷰 1 — 수정 1(목업 문구 · 실패 문구 검사 · LOCK_HELD 409) 확인
난이도: L1
모델 · effort: gpt-6.2-sol · low (읽기 전용 터미널)   회차: 수정 1 재리뷰
기준 문서: 수정 지시서 docs/impl/specs/T-P1-03-fix1.md · docs/ux/01-design-guide.md §11.2 · 목업 docs/ux/mockups/assets/app.js 288 · 450 · 2776 · 3278 · 3770줄 · mypage.html 139 ~ 142 · login.html
검토 대상: worktree t-p1-03(브랜치 Jake0415/t-p1-03) · 범위 a887224..05ee99b(직전 검토 SHA a887224)
바뀐 파일: packages/domain/src/errors.ts · packages/domain/src/messages.ts · packages/domain/test/errors.test.ts · packages/domain/test/messages-mockup.test.ts(새) · docs/impl/test-runs/20261202-1643_T-P1-03_수정1.json · .md
명령: `git diff a887224..05ee99b`
추적 ID: 없음

앞 회차 지적: [TP103-01] 높음 — 목업 같은 상황 문구를 다르게 씀(구현자: 5개를 목업 글자 그대로 notice, 목업 줄과 글자 비교 시험). [TP103-02] 높음 — 실패 문구 검사 허술 · passwordWeak 두 문장(구현자: 정확히 세 문장 · 첫 문장 ‘…지 않았습니다’ · ‘못했습니다’는 이름 붙인 키만). 조정자 방향 LOCK_HELD 409(구현자 반영). [TP103-03] → F-085 · [TP103-05] → F-086(다시 보지 않음).

볼 것: ① 두 지적 해결 여부 ② **같은 상황인지 판단**: 목업 문구를 가져온 5개가 서버 응답과 정말 같은 상황인가 — 특히 `error.conflict.state`(목업 3770 ‘다른 탭에서 상태가 바뀌었습니다’ = 다른 탭 알림)를 서버 409(다른 사용자가 먼저 바꿈)에 그대로 쓰면 사실과 다른 글이 나간다(구현자도 우려 보고). 첫 리뷰 TP103-01은 ‘상태 변경은 다른 탭 토스트와 서버 응답이 공존 가능’이라 했다 — 다른 상황이면 서버 문구는 §11.2 실패 형식이 맞는지 판정 ③ 고친 부분의 새 문제(auditFailed 자리표시 verb 변경 · checkMessage 예외 목록이 빈틈인지) ④ 커밋된 G1 요약에 비밀 값 · 사용자 이름 · 홈 경로 없음. 그 밖은 다시 보지 않는다. 새 중간 · 낮음은 ‘후속’ 표시.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record 실행. 읽기 · git diff · git show · `npx vitest run packages/domain/test`(쓰기 없이 될 때만)만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 이전 지적마다 `해결 | 미해결 — 이유 한 줄`, 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP103-). 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
