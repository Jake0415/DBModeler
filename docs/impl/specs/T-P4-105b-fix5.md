# T-P4-105b 수정 5(마지막) — 재리뷰 4 높음 1(TP4105b-R401 — 겹친 저장에서 B 실패가 먼저 오면 A 성공이 무시됨)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: fe(apps/web 초안 처리만). 제품 작업 — 회차: 수정 5(마지막), 모델 Codex gpt-6.2-astra · **high**(D-153).
- worktree t-p3-106, 브랜치 Jake0415/t-p4-105b(지금 f04c7df5, 이어서 커밋). DB는 이 worktree 것만. 다른 브랜치 병합 금지.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.
- Codex 작업자 안내: 시험 먼저 → RED 확인 → 고침 → GREEN 순서. orca worker_done이 권한 오류(EPERM · sandbox)로 안 되면 대화 마지막에 첫 줄 '수정 4 완료 — 커밋 <해시>'로 같은 보고를 텍스트로 남긴다.

## 조정자 원인 점검(수정 5)
- 원인: 수정 3 · 4가 겹친 저장을 응답 순서별로 따로 맞추는 방식이라, 성공 · 실패 · 순서 조합마다 새 구멍이 나온다(R202 → R301 → R401). 같은 종류의 실패가 세 번 반복됐다.
- 결정: 경우를 더 늘리지 않고 **겹친 저장 자체를 없앤다** — 공통 컬럼 저장은 한 번에 하나(직렬화). 저장 요청이 진행 중이면 다른 시스템을 포함한 모든 공통 컬럼 [저장]이 응답이 올 때까지 비활성(목업 저장 중 표시와 같은 방식 — 새 문구를 만들지 않는다). 시스템 전환 · 체크 변경은 막지 않는다. 진행 중 요청이 끝나면(성공 · 실패 모두) 그 요청의 시스템 초안만 정리 · 유지한다.
- 이렇게 하면 R301 · R401의 응답 순서 경우가 생기지 않는다. 수정 4에서 넣은 순서별 처리 코드는 직렬화로 필요 없어지면 걷어낸다(단순하게).

먼저 읽기: 수정 4 지시서 docs/impl/specs/T-P4-105b-fix4.md(없으면 scratchpad) · 아래 재리뷰 4 전문 · docs/impl/specs/T-P2-405-fix3.md:8.

## 재리뷰 4 전문(gpt-6.2-sol · high)
```
• 치명 0 · 높음 1 · 중간 0 · 낮음 0
  • R301 일부 고침 · 두 성공 응답의 도착 순서와 If-Match는 검증했습니다. B가 먼저 실패하면 A의 뒤늦은 성공으로 초안을 정
    리하지 못합니다.
  • R302 고침 · 되돌리기 직후 저장 바와 이탈 확인이 사라집니다. 성공·409·403 응답과 저장 요청이 없는 경우를 검증했습니다.
  • [TP4105b-R401] 높음 · apps/web/src/pages/settings/system/sysDrafts.ts:74 · A 저장 중 B에서 저장한 뒤 체크를 A가 보낸
    값으로 맞추고 B의 409가 먼저 오면, 뒤늦은 A 성공이 무시됩니다. 사용자 탭에서는 이미 저장된 값이 초안으로 남아 이탈 확
    인이 닫히지 않습니다.
  • 근거 docs/impl/specs/T-P2-405-fix3.md:8 · 공통 컬럼 저장을 직렬화하거나, 진행 중인 요청을 각각 추적해 마지막 성공 시
    초안과 이탈 확인을 정리하세요.
  • 검증 · 작업 트리의 API 클라이언트 소스를 사용해 Vitest 85건(R202 포함) 통과. 새 회귀는 수정 전후 SysDrafts 실행으로
    재현했고 git diff --check를 통과했습니다.
```

## 고칠 것(각 칸 RED → GREEN 증거)
   | 경우 | 기대 |
   |---|---|
   | A 저장 중 B로 전환 | B 체크 변경은 됨 · B [저장] 비활성 |
   | A 저장 성공 응답 | [저장] 다시 활성 · A 초안 정리(응답 값 = 마지막 입력이면) · B 초안 유지 |
   | A 저장 실패(409 · 403) | [저장] 다시 활성 · A 입력 그대로 초안 · 오류 안내 |
   | A 저장 중 되돌리기(R302) | 수정 4 동작 그대로 |
   | R202 경우표 다섯 칸 · R302 세 칸 | 그대로 통과(회귀 금지) |
   | R401 재현 경우(A 중 B 저장 시도) | B 저장 요청이 나가지 않음 — 요청 수 단언 |

## 범위(쓰기 허용)
apps/web/src/pages/settings/system/* · apps/web/test/(settings-system* · 같은 폴더 시험 도우미).

## 금지
apps/api · apps/worker · packages/* · 마이그레이션 · PERMS · 목업 · infra/ · package.json · package-lock.json · main 병합/push.

## 검사(G1)
- npm run typecheck · npm run lint · 바꾼 vitest 파일(VITEST_MAX_FORKS=2). 명령마다 통과 · 실패 · 건너뜀 수. 바꾼 파일 커버리지 80%.

## 보고 → worker_done
칸별 시험 이름 · RED 증거 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + gpt-6.2-astra high · 수정 5 · 재리뷰 4 높음 1.
