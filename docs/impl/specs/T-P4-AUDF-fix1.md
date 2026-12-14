# T-P4-AUDF 수정 1 — 리뷰 1 높음 1건(TP4AUDF-01)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: fe(+ 맡은 E2E 파일)
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다. 수정 회차 = 실패했던 시험 + 고친 범위만.
- worktree t-p3-107, 브랜치 Jake0415/t-p4-audf(지금 커밋 6d74563d 위에 이어서). DB는 이미 배정됨 — -Reset 하지 않음.
- 모델 claude-opus-5-5 · medium · 회차 수정 1. 제품 작업.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.

## 리뷰 1 결과(Sol medium)
```
  상대 경로 파일:줄로 짧게 적는다. 보고는 15줄 안으로.
▸ Worked for 2m 20s • 2:56 PM
• 치명 0 · 높음 1 · 중간 1 · 낮음 0
  [TP4AUDF-01] 높음 · e2e/behaviors/p4-206-audit-scope.spec.ts:600 · 두 문서의 링크만 확인하므로 신청 행이 전부 빠져도 통
  과한다. D-094 §6과 BH-audit-012에 맞춰 ‘결재’ 칩을 클릭하고 f=appr, 선택 상태, 신청·승인·반려 배지, 다른 종류 행의 제외
  를 단언한다.
  [TP4AUDF-02] 중간 · apps/web/src/pages/audit/AuditPage.tsx:176 · 렌더 갱신 전에 감시 콜백이 두 번 실행되면 같은 커서 요
  청이 재발행된다. 감시 해제 뒤 늦게 도착한 콜백도 무효화하고, cancelRefetch: false로 진행 중 요청을 재사용하도록 한다.
  완료 결재와 영구 삭제 꼬리는 서버 필드를 사용한다. f=dict에 사전 문서를 완료한 승인 행을 포함하는 것은 목업과 APL 계약
  에 부합한다. 역할별 조회 범위 표시와 근거 번호 마스킹을 확인했고, 404 비활성 처리와 감리 범위 문구도 지시와 일치한다.
  정적 리뷰와 TanStack Query의 동일 커서 중복 호출을 확인했다. E2E는 재실행하지 않았다.
```

## 조정자 판정
- TP4AUDF-01: 막는 실패 — 이번에 고친다.
- TP4AUDF-02(중간): followups F-1483으로. 이번에 고치지 않는다.

## 고칠 것(RED → GREEN 증거)
1. TP4AUDF-01: e2e/behaviors/p4-206-audit-scope.spec.ts:600 근처 BH-audit-012 — ‘결재’ 칩을 실제로 클릭하고, 주소 f=appr · 칩 선택 상태(aria-pressed 또는 목업과 같은 표시) · 신청 · 승인 · 반려 배지 행이 각각 보임 · 다른 종류(사전 · 모델 등) 행이 목록에서 빠짐을 단언(D-094 §6, 목업 audit.html 종류 칩 규칙). 신청 행이 빠지면 실패하는지 RED 증거(일부러 기대값을 바꿔 실패 확인 후 되돌림).
- 제품 코드가 단언과 다르면(목업과 어긋남) 제품 코드를 목업대로 고치되 apps/web/src/pages/audit/* 안에서만.

## 범위(쓰기 허용)
e2e/behaviors/p4-206-audit-scope.spec.ts · apps/web/src/pages/audit/* · apps/web/test/audit-*.test.ts.

## 금지
packages/* · apps/api · 마이그레이션 · PERMS · 목업 · infra/ · package.json · package-lock.json · main 병합/push.

## 검사(수정 회차 — 실패했던 시험 + 고친 범위만)
- npm run typecheck · npm run lint · npx playwright test e2e/behaviors/p4-206-audit-scope.spec.ts --workers=1(여유 메모리 5GB 이상) · 제품 코드를 바꿨으면 바꾼 vitest 파일(VITEST_MAX_FORKS=2). 명령마다 통과 · 실패 · 건너뜀 수.

## 보고 → worker_done
고친 내용 · RED 증거 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 1.
