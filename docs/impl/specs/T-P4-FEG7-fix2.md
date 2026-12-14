# T-P4-FEG7 수정 2 — 재리뷰 1 TP4FEG7-R01(높음, 수정 1 회귀)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: fe
- worktree t-p3-109, 브랜치 Jake0415/t-p4-feg7(수정 1 f1d1cf0f 위에 이어서).
- 모델 claude-opus-5-5 · medium · 회차 수정 2.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.

## 재리뷰 1 결과(전문)
```
• 치명 0 · 높음 1 · 중간 0 · 낮음 0
  • TP4FEG7-01 고침 · apps/web/test/p4-feg7.test.ts:176 · 재조회 응답 전에는 초안과 beforeunload 차단이 유지되고, 같은 값
    이 오면 둘 다 해제되는지 단언합니다.
  • TP4FEG7-02 고침 · apps/web/test/p4-feg7.test.ts:309 · 필터 변경 뒤 이전 감시 콜백은 요청을 보내지 않고, 새 감시만 다
    음 페이지를 한 번 요청하는지 단언합니다.
  • TP4FEG7-03 일부 · apps/web/src/pages/settings/system/SystemTab.tsx:240 · 재조회 성공 시 데이터 참조가 같아도 마지막
    입력과 직접 비교하지만, 재조회 실패 시에도 비교가 실행됩니다.
  • [TP4FEG7-R01] 높음 · apps/web/src/pages/settings/system/SystemTab.tsx:241 · 저장 요청 중 마지막 입력을 낡은 캐시 값으
    로 되돌린 뒤 409가 발생하고 재조회까지 실패하면, 이번 수정이 낡은 캐시를 읽어 초안과 이탈 차단을 없앱니다. F-1475에
    따라 재조회 성공이 확인된 값으로만 비교하고, 실패 시 초안을 유지하세요.
  검증 · 대상 Vitest 7개 통과. 재조회 실패 후에도 완료 콜백에서 낡은 캐시가 읽히는 동작을 별도로 확인했습니다.
```

## 고칠 것
1. TP4FEG7-R01 · 03 일부: SystemTab.tsx:240 ~ 241 — 409 뒤 재조회가 성공해 확인된 서버 값으로만 마지막 입력과 비교한다. 재조회가 실패하면(낡은 캐시를 읽지 않고) 초안과 이탈 차단을 그대로 유지한다. 시험: 저장 중 입력을 낡은 캐시 값으로 되돌림 → 409 → 재조회 실패 시 초안 · beforeunload 차단이 남는지 RED → GREEN.
- 범위 · 금지 · 검사는 처음 지시서(T-P4-FEG7.md)와 같다. 수정 회차라 p4-feg7.test.ts와 SystemTab 관련 기존 시험만 다시 돌린다.

## 보고 → worker_done
고친 내용 · RED → GREEN 증거 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 2.
