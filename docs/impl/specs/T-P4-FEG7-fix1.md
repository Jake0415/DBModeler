# T-P4-FEG7 수정 1 — 리뷰 1 높음 2(시험 약함) + F-1475 본체(TP4FEG7-03)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: fe
- worktree t-p3-109, 브랜치 Jake0415/t-p4-feg7(처음 구현 df6811b9 위에 이어서). worktree-env는 이미 했으면 다시 하지 않아도 된다.
- 모델 claude-opus-5-5 · medium · 회차 수정 1.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.

## 리뷰 1 결과(전문)
```
• 치명 0 · 높음 2 · 중간 1 · 낮음 0
  • [TP4FEG7-01] 높음 · apps/web/test/p4-feg7.test.ts:182 · 409 뒤 초안 정리 로직을 제거해도 저장 바 문구만 사라져 시험이
    통과합니다. 재조회 응답 전에는 초안이 유지되고 응답 후에는 beforeunload 차단이 풀리는지 단언하세요. 근거는 D-094 §6입
    니다.
  • [TP4FEG7-02] 높음 · apps/web/test/p4-feg7.test.ts:223 · 이미 요청에 사용한 콜백만 다시 호출하므로, 감시 해제 시 무효
    화 코드를 제거해도 통과합니다. 필터를 바꾼 뒤 한 번도 실행하지 않은 이전 콜백이 요청을 보내지 않고 새 감시만 다음 쪽
    을 받는지 단언하세요. 근거는 F-1483과 D-094 §6입니다.
  • [TP4FEG7-03] 중간 · apps/web/src/pages/settings/system/SystemTab.tsx:168 · 저장 응답 전에 재조회가 최신 값을 반영하
    면, 409 뒤 재조회에서 같은 데이터 참조가 유지되어 비교 효과가 다시 실행되지 않습니다. 서버 값과 마지막 입력이 같은데
    도 페이지 이탈 확인이 남는 것을 재현했습니다. 409 뒤 재조회 성공 시 응답값과 마지막 입력을 직접 비교하세요. 근거는 F-
    1475입니다.
  검증은 Vitest 158건 통과, 변경 전 로직을 메모리에서 재현했을 때 신규 시험 5건 실패, git diff --check 통과입니다.
  Playwright는 실행하지 않았습니다.
```

## 고칠 것
1. TP4FEG7-01: p4-feg7.test.ts:182 — 409 뒤 재조회 응답 전에는 초안(입력)이 유지되고 beforeunload 차단이 남는지, 응답 뒤 서버 값과 같으면 차단이 풀리는지 직접 단언. 초안 정리 로직을 지우면 실패하는 RED 증거.
2. TP4FEG7-02: p4-feg7.test.ts:223 — 필터를 바꾼 뒤 한 번도 실행하지 않은 이전 감시 콜백이 요청을 보내지 않고 새 감시만 다음 쪽을 받는지 단언. 해제 무효화 코드를 지우면 실패하는 RED 증거.
3. TP4FEG7-03(F-1475 본체라 함께): SystemTab.tsx:168 — 409 뒤 재조회 성공 시 응답 값과 마지막 입력을 직접 비교(같은 데이터 참조라 비교 효과가 다시 안 도는 경우 포함). 리뷰어 재현 경우를 시험으로 RED → GREEN.
- 범위 · 금지 · 검사는 처음 지시서(T-P4-FEG7.md)와 같다. 수정 회차라 실패했던 시험 + 고친 범위만 다시 돌린다.

## 보고 → worker_done
지적별 고친 내용 · RED → GREEN 증거 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 1.
