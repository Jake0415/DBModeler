# T-P4-MPG6 수정 1 — 리뷰 1 TP4MPG6-01(높음, 세션 만료 재확인)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: be
- worktree t-p3-111, 브랜치 Jake0415/t-p4-mpg6(2d3b3105 위에 이어서). worktree-env는 이미 했으면 다시 하지 않는다.
- 모델 claude-opus-5-5 · medium · 회차 수정 1.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.

## 리뷰 1 결과(전문)
```
• 치명 0 · 높음 1 · 중간 1 · 낮음 0
  • [TP4MPG6-01] 높음 · apps/api/src/iam/me-profile.service.ts:51 · F-1486. 가드 통과 후 잠금 대기 중 세션이 만료되어도
    행과 리비전이 남아 있으면 프로필 저장과 세션 로그아웃이 진행됩니다. FOR SHARE 획득 직후 절대 만료와 유휴 만료를 확인
    해 401을 반환하고, 두 경로의 만료 시험을 추가하세요.
  • [TP4MPG6-02] 중간 · apps/web/src/pages/mypage/profileForm.ts:84 · F-1488. 이메일 중복 확인 응답을 기다리는 동안 주소
    를 바꾸면, 이전 주소의 중복 오류가 새 주소에 표시되고 해당 칸으로 초점이 이동합니다. 응답이 현재 입력값과 일치할 때만
    오류와 초점을 적용하고, 입력이 바뀐 경우 새 값은 다음 저장에서 검사하세요.
  정적 리뷰를 완료했습니다. 통합·E2E 시험은 재실행하지 않았습니다.
```

## 고칠 것
1. TP4MPG6-01: apps/api/src/iam/me-profile.service.ts:51 — FOR SHARE로 세션 행을 얻은 직후 회수뿐 아니라 절대 만료 · 유휴 만료도 확인해 401(가드와 같은 판정 함수 · 같은 오류 코드를 재사용, 판정 기준이 둘로 갈라지지 않게). 프로필 저장 · 세션 로그아웃 두 경로 모두. 통합 시험: 잠금 대기 중 만료 시각이 지나는 경우(시계 고정 또는 DB 시각 조정 — 이 worktree DB만) 두 경로 각각 RED → GREEN.
- TP4MPG6-02(중간)는 followups — 고치지 않는다.
- 범위 · 금지는 처음 지시서(T-P4-MPG6.md)와 같다. 수정 회차라 p4-203b 통합 · api/test/iam vitest · typecheck · lint만 다시 돌린다.

## 보고 → worker_done
고친 내용 · RED → GREEN 증거 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 1.
