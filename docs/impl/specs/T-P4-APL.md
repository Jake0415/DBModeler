# T-P4-APL 결재 이력 문구 · 감사 종류 계약 + 서버 — F-1439 · F-1449 · F-1450 · F-1451

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: contract + be(공용 패키지를 건드리는 계약 작업 — 지금 이것 하나만). 제품 작업.
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다.
- worktree t-p3-104, 브랜치 Jake0415/t-p4-apl(main c4403e48). 먼저 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Reset -Seed -TestAccounts`(이 worktree DB만).
- 모델 claude-opus-5-5 · medium · 회차 처음.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.

먼저 읽기: docs/impl/roles/_common.md · roles/contract.md · roles/be.md, 아래 followups 행, 리뷰 기록 docs/impl/reviews/T-P4-205-review.md · T-P4-206-review.md · T-P4-203-review.md, 목업 docs/ux/mockups/approvals.html · audit.html + assets/app.js(결재 이력 문구 · 감사 칩 · 감사 행 꼬리), 결정 D-123.

## followups 행(전문)
| F-1439 | [205 리뷰 1 TP4205-01 · 205 보고] domain apprActLabel(packages/domain/src/approval.ts:95) 반려 문구 "DA 반려" · "업무 검토 반려"가 목업(app.js 940 "반려 (대리 — …)")과 다름. 계약 작업으로 목업에 맞춤(rules daIds · bizIds 정규식 · 서버 저장 라벨 · 시험 함께). BH-approvals-041 행 문장을 감리 존재 숨김(404)에 맞춤 | 높음 | 계약 · UX | P4 G6 전 |
| F-1449 | [206 보고] apps/api audit/kinds.ts ACT_KIND에 결재 이력 act(신청 · DA 승인 · 업무 승인 · 최종 승인 · 반려 · 회수 · 의견) 없음 — ‘결재’ · ‘자기 승인’ · 모델 확정 칩이 결재 이력을 못 거름 · CSV 종류 칸 빔. BH-audit-012 fixme | 높음 | BE(+ F-1439 계약과 함께) | P4 G6 전 — T-P4-APL |
| F-1450 | [206 보고] 감사 목록 항목에 문서 단계 · 종류 · before 값이 없어 BH-audit-005 꼬리(· 확정본 · 사전 반영) · 008 ‘(종류) 항목 영구 삭제 · 근거 REQ-…’ 링크를 못 그림 · 206 리뷰 1 TP4206-03(목업 57줄 · BH-audit-005 완료 결재 꼬리) | 높음 | BE · FE | P4 G6 전 — T-P4-APL |
| F-1451 | [203 수정 2 보고] 새 감사 문구 ‘이름 · 부서 수정 요청’ · ‘역할 · 담당 변경 요청’을 apps/api audit/kinds.ts 종류 표에 — 감사 칩 · CSV 종류 | 중간 | BE | T-P4-APL |

## 만들 것
1. F-1439: packages/domain apprActLabel 반려 문구를 목업(app.js 940 근처 "반려 (대리 — …)")에 맞춘다. @neodb/rules daIds · bizIds가 이력 문구 정규식으로 단계 승인자를 고르므로 바뀐 문구에서도 같은 결과인지 시험으로 고정. 서버가 이력 문구를 저장하거나 비교하는 곳(apps/api approvals)도 함께. 문구를 쓰는 기존 시험(단위 · 통합 · e2e/behaviors/p4-205-* · p4-106-* 의 반려 문구 단언)은 새 목업 문구로 바꾼다(약하게 하지 않음 — 정확한 문자열). BH-approvals-041 행 문장은 감리 존재 숨김(404)에 맞춘다.
2. F-1449 · F-1451: apps/api/src/audit/kinds.ts ACT_KIND(종류 표)에 결재 이력 act(신청 · DA 승인 · 업무 승인 · 최종 승인 · 반려 · 회수 · 의견)와 새 감사 문구(이름 · 부서 수정 요청 · 역할 · 담당 변경 요청 · 관리 변경 확인 요청)를 넣어 감사 칩(결재 · 자기 승인 · 모델 확정 등) 필터와 CSV 종류 칸이 채워지게. 목업 audit 칩 목록과 같은 종류 이름.
3. F-1450(서버 몫만): 감사 목록 · CSV 항목에 문서 단계 · 문서 종류 · before 값(영구 삭제 항목 종류 · 근거 REQ 번호 등 목업 행 꼬리를 그릴 자료)을 내려준다. API 계약(contract/fragments audit* · openapi)을 함께 갱신하고 npm run api:export · api:generate 결과를 커밋. 화면(apps/web pages/audit rows.ts) 표시는 이번 작업이 아니다 — 206 병합 뒤 따로 한다. 보고에 화면이 쓸 필드 이름을 적는다.
- 감사 조회 범위(D-123 · 감리 범위 · 기관 관리 기록 제외)는 바꾸지 않는다. 새 필드가 감리 범위 밖 정보(다른 시스템 코드 · 이름)를 드러내지 않는지 시험으로 단언.
- 마이그레이션을 만들지 않는다(T-P4-105b가 0040을 쓰는 중). 꼭 필요하면 만들지 말고 조정자에게 orca orchestration ask로 묻는다.

## 범위(쓰기 허용)
packages/domain · packages/rules(문구 판정 부분) · contract/fragments(audit*) · apps/api/src(audit · approvals) · apps/api/openapi · packages/api-client/src/generated · 각 test · e2e/behaviors/p4-205-* · p4-106-*의 반려 문구 단언만.

## 금지
packages/db/migrations · PERMS 표 변경 · apps/web/src · 목업 · infra/ · package.json · package-lock.json · main 병합/push.

## 권한 영향
감사 칩 · CSV에 새 종류가 생겨도 감리 · 조회만 계정의 조회 범위(scope.ts)는 그대로인지, 대리 반려 이력이 감리에게 원 담당자를 드러내는 방식이 목업과 같은지 시험으로 단언.

## 검사(G1)
- npm run typecheck · npm run lint · VITEST_MAX_FORKS=2 npx vitest run packages/domain packages/rules apps/api/test(바꾼 부분) · npm run test:integration(감사 · 결재 관련 파일, 여유 메모리 5GB 이상) · 바꾼 E2E 파일 하나씩 --workers=1.
- 바꾼 파일 커버리지 80% · RED→GREEN. 명령마다 통과 · 실패 · 건너뜀 수.

## 보고 → worker_done
바꾼 파일 · 각 F 항목 처리 · 화면이 쓸 새 필드 이름 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 처음.
