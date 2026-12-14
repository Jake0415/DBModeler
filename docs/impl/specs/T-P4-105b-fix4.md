# T-P4-105b 수정 4 — 재리뷰 3 높음 2(TP4105b-R301 · R302 — 수정 3 초안 처리 회귀)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: fe(이번 수정은 apps/web 초안 처리만). 제품 작업 — 회차: 수정 4, 모델 Codex gpt-6.2-astra · **high**(2026-12-14 사용자 지시 — 수정 3 ~ 5 구현은 Astra, D-153).
- worktree t-p3-106, 브랜치 Jake0415/t-p4-105b(지금 253722db, 이어서 커밋). DB는 이 worktree 것만. 다른 브랜치 병합 금지(main 포함 — 조정자가 병합).
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.
- Codex 작업자 안내: 시험 먼저 → RED 확인 → 고침 → GREEN 순서. orca worker_done이 권한 오류(EPERM · sandbox)로 안 되면 대화 마지막에 첫 줄 '수정 4 완료 — 커밋 <해시>'로 같은 보고를 텍스트로 남긴다.

## 조정자 원인 점검(수정 4)
- 원인: 수정 3이 저장 중 표시(saving)와 공유 초안을 시스템 하나 · 저장 하나 기준으로 만들었다. 시스템을 바꿔 저장이 겹치거나, 저장 중 '되돌리기'로 폼만 비우는 경로가 경우표에 없었다. 사양 · 계약 · 크기 · 환경 · 의견 충돌 문제는 아님.
- 이번에도 아래 경우표 모든 칸을 단위 시험으로 단언하고 범위를 넓히지 않는다. 수정 3의 R202 경우표 다섯 칸은 그대로 통과해야 한다(회귀 금지).

먼저 읽기: docs/impl/specs/T-P4-105b-fix3.md(없으면 scratchpad) · 아래 재리뷰 3 전문 · docs/ux/mockups/settings.html:194 근처(되돌리기).

## 재리뷰 3 전문(gpt-6.2-sol · high)
```
• 치명 0 · 높음 2 · 중간 2 · 낮음 0
  • R201 고침 · 수동·자동 영구 삭제 모두 기한이 지난 대기 요청을 expired로 처리하고 자동 취소 감사와 신청자 알림을 남깁니
    다.
  • R202 일부 · 한 화면에서 단일 저장 중 체크를 되돌리면 마지막 입력이 유지됩니다. 시스템 전환과 되돌리기 버튼에는 회귀가
    있습니다.
  • ① R201의 네 경우와 정기 작업 후 expired 중복 방지를 단언합니다. 기존 요청 행 잠금과 삭제 트랜잭션을 재사용합니다.
  • ② R202의 다섯 경우에 대응하는 시험이 있습니다. 단일 저장 재시도의 If-Match는 확인하지만, 시스템을 바꾼 뒤 저장 요청이
    겹치는 경우는 확인하지 않습니다.
  • [TP4105b-R301] 높음 · apps/web/src/pages/settings/system/sysDrafts.ts:68 · 시스템을 바꿔 두 번째 저장을 시작하면 첫
    응답이 저장 중 표시를 해제해 마지막 입력이 사라질 수 있습니다. 공통 컬럼 저장을 공유 상태에서 직렬화하세요.
  • [TP4105b-R302] 높음 · apps/web/src/pages/settings/system/SystemTab.tsx:210 · 저장 중 ‘되돌리기’를 누르면 성공 응답 뒤
    저장 바는 사라져도 숨은 초안 때문에 이탈 확인이 뜹니다. 폼과 공유 초안을 함께 정리하세요. 근거 docs/ux/mockups/
    settings.html:194.
  • [TP4105b-R303] 중간 · apps/web/src/pages/settings/system/SystemTab.tsx:239 · 실제 409 충돌에서 낡은 캐시와 값이 같으
    면 마지막 입력을 지웁니다. 최신 서버 값을 확인할 때까지 입력을 보존하세요.
  • [TP4105b-R304] 중간 · apps/api/test/integration/system-life.test.ts:394 · 정기 작업 뒤 stale 요청의 알림 중복은 확인
    하지 않습니다. 작업 전후 알림도 비교하세요.
  253722db 재리뷰와 git diff --check를 완료했습니다. 초안 상태 전이는 별도로 재현했으며 프로젝트 테스트는 재실행하지 않았
  습니다.
```

## 고칠 것(각 칸 RED → GREEN 증거)
1. TP4105b-R301 — 공통 컬럼 저장을 공유 상태에서 직렬화(또는 저장마다 고유 id로 자기 응답만 자기 표시를 해제):
   | 경우 | 기대 |
   |---|---|
   | 시스템 A 저장 중 → 시스템 B로 바꿔 저장 시작 → A 응답 도착 → B 응답 도착 | A 응답이 B의 저장 중 표시 · 입력을 지우지 않음. B 마지막 입력 유지, B 응답 뒤 정리 |
   | 같은 경우에서 B 응답이 먼저 | A 응답 도착 뒤 B 값이 A 응답으로 덮이지 않음 |
   | 겹친 두 저장의 If-Match | 각 요청이 자기 시스템의 버전을 보냄 |
2. TP4105b-R302 — 저장 중 '되돌리기':
   | 경우 | 기대 |
   |---|---|
   | 저장 중 되돌리기 → 성공 응답 | 저장 바 사라짐 · 공유 초안도 비어 이탈 확인 없음 |
   | 저장 중 되돌리기 → 실패 응답(409 · 403) | 폼은 되돌린 값 · 초안 없음 · 오류 안내 |
   | 되돌리기(저장 없음) | 기존 동작 그대로(목업 settings.html:194) |
- R303 · R304(중간)는 고치지 않는다 — followups로 간다.

## 범위(쓰기 허용)
apps/web/src/pages/settings/system/* · apps/web/test/(settings-system* · 같은 폴더 시험 도우미).

## 금지
apps/api · apps/worker · packages/* · 마이그레이션 · PERMS · 목업 · infra/ · package.json · package-lock.json · main 병합/push.

## 검사(G1)
- npm run typecheck · npm run lint · 바꾼 vitest 파일(VITEST_MAX_FORKS=2). 명령마다 통과 · 실패 · 건너뜀 수. 바꾼 파일 커버리지 80%.

## 보고 → worker_done
칸별 시험 이름 · RED 증거 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + gpt-6.2-astra high · 수정 4 · 재리뷰 3 높음 2.
