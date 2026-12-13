# T-P4-G4F1 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 커밋 a1302698)

```
• 치명 0 · 높음 1 · 중간 1 · 낮음 0
  [TPG4F1-01] 높음 · activity.ts (/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-111/apps/web/src/pages/model/collab/
  activity.ts:36)
  셸이 먼저 보낸 요청이 실패하거나 응답하지 않으면 모델 화면의 5분 확인이 반복해서 누락됩니다. 첫 확인 시점부터 15초마다
  포인터 입력이 들어오고 셸 요청에 응답이 없는 경우, 매번 셸이 먼저 요청을 보내 모델 요청을 건너뜁니다. 가상 시계에서 셸
  8회, 모델 0회를 확인했습니다. T-P2-406w의 F-393 인수 기준은 5분 동안 활동이 있으면 1회, 없으면 0회입니다. 기존 화면 시
  험은 두 출처의 합계를 세므로 셸 요청만으로도 통과할 수 있습니다. T-P4-G4F1 지시서에 따라 시험에서 호출 출처를 구분하고,
  모델 요청의 5분 경계와 무활동 0회를 직접 검증하세요.
  [TPG4F1-02] 중간 · idleRules.ts 
  모델 확인이 먼저 진행 중이면 셸 입력 확인은 생략되지만 경고 판단은 셸 자체의 pinging만 봅니다. 보수적 경고 시각 직전에
  모델 확인이 시작되고 새 입력 직후 타이머가 돌면, 셸은 응답을 기다리는 동안에도 만료 경고를 띄웁니다. 가상 시계에서 해당
  분기 적용 전후의 경고 0회와 1회를 확인했습니다. 기존 유휴 감시의 확인 대기 규칙을 유지하고, 같은 시계에서 실제 두 요청
  경로를 연결해 경고 시점을 검증하세요. 현재 추가 시험은 busy를 직접 주입해 발송 여부까지만 확인합니다.
  a1302698의 관련 Vitest 3개 파일에서 71개 시험이 통과했습니다. ST-R02의 ScopeDeniedDetail은 실제 OpenAPI 문서와 계약 조
  각이 일치하며 toEqual 비교도 유지됩니다. [계속 쓰기]는 새 busy 검사보다 먼저 처리되며, 두 경로의 401 처리 분기는 코드상
  유지됩니다.
```

- 조정자 판정: 막는 실패 1(TPG4F1-01 높음) → 수정 1. 02(중간)는 같은 곳이라 함께 고쳐도 되고, 아니면 F-1347.

## 재리뷰 1 (gpt-6.2-sol · medium, 커밋 9e252591)

```
• 치명 0 · 높음 1 · 중간 0 · 낮음 1
  • [TPG4F1-01] 일부 · 높음. 셸 확인이 실패하면 모델 요청을 즉시 보내지만, 응답이 없으면 10초가 지난 뒤에도 새 입력이
    있어야 보냅니다. 가상 시계에서 15초마다 입력하면 첫 10분 동안 모델 요청은 5분 15초에 1회만 나갔고, 마지막 입력이 5
    분 경계에 들어오면 0회였습니다. 추가 시험도 5분 15초 발송을 기대하므로 F-393의 5분 인수 기준 위반을 잡지 못합니다.
    activity.ts:44  ·
    shell-idle-share.test.ts:984 (/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-111/apps/web/test/shell-idle-
    share.test.ts:984) · 수정 1 지시서:9 
  • [TPG4F1-02] 고침. 모델 확인을 기다리는 동안 셸은 만료 경고를 미룹니다. 두 경로를 연결한 시험에서 성공하면 경고가
    뜨지 않고, 실패하면 다음 재기에 경고가 뜨는 것을 확인했습니다. idleRules.ts:326 (/C:/Users/ysh/orca/workspaces/
    DBModeler/t-p3-111/apps/web/src/shell/idleRules.ts:326) · shell-idle-share.test.ts:1046 (/C:/Users/ysh/orca/
    workspaces/DBModeler/t-p3-111/apps/web/test/shell-idle-share.test.ts:1046)
  • [TPG4F1-R11] 낮음 · 후속. 셸 확인이 401을 받으면 셸이 서버 만료 처리를 시작한 직후 모델이 authGetMe를 한 번 더 보
    냅니다. 가상 시계에서 이 순서를 확인했습니다. 위임 결과에서 401을 재시도 가능한 실패와 구분하면 추가 요청을 막을
    수 있습니다. idleRules.ts:64 
    · activity.ts:57 
  커밋 9e252591 기준으로 관련 Vitest 3개 파일에서 65개가 통과했습니다. 기본 프로세스 풀이 spawn EPERM으로 시작하지 못
  해 스레드 풀에서 실행했습니다.
```

- 조정자 판정: TPG4F1-01 일부(높음) → 수정 2(도구 · 운영 작업 마지막 회차). R11(낮음)은 같은 곳이라 함께 고쳐도 됨, 아니면 F-1347.

## 재리뷰 2 — 통과 (gpt-6.2-sol · medium, 커밋 ea890c79)

```
• 치명 0 · 높음 0 · 중간 1 · 낮음 0
  ea890c79 재리뷰 2 통과.
  • TPG4F1-01 · 고침. 셸 확인이 무응답이면 5분 경계에서 마지막 입력이 끝나도 10초 뒤 모델 요청을 1회 보냅니다. 처음부
    터 무활동이면 0회이며, 화면을 떠날 때는 stop()이 대기 타이머를 취소합니다. activity.ts
    workspaces/DBModeler/t-p3-111/apps/web/src/pages/model/collab/activity.ts:78) · session.ts
    workspaces/DBModeler/t-p3-111/apps/web/src/pages/model/collab/session.ts:830) · 회귀 테스트
    workspaces/DBModeler/t-p3-111/apps/web/test/shell-idle-share.test.ts:986)
  • TPG4F1-R11 · 고침. 대기 중 셸 확인이 401을 반환하면 타이머를 취소하고 모델의 추가 authGetMe 호출은 0회입니다. 유휴
    경고, [계속 쓰기], 401 만료 화면 전환은 기존 셸 처리 경로를 따릅니다. activity.ts
    DBModeler/t-p3-111/apps/web/src/pages/model/collab/activity.ts:84) · IdleWatch.tsx
    DBModeler/t-p3-111/apps/web/src/shell/IdleWatch.tsx:39) · 회귀 테스트
    p3-111/apps/web/test/shell-idle-share.test.ts:1041)
  • [TPG4F1-R21] 중간 · 후속. 셸 확인을 기다리는 10초 사이에 다른 탭에서 로그인 세션이 바뀌면, 이전 세션의 입력으로 예
    약된 타이머가 새 세션에서 authGetMe를 1회 호출합니다. 가상 시계에서 새 세션에 입력이 없어도 요청이 나가고, 성공 시
    공유 확인 시각이 갱신되는 것을 확인했습니다. 위임할 때 세션 표지를 저장하고, 타이머가 실행될 때 표지가 바뀌었으면
    요청을 취소하는 방향을 제안합니다. activity.ts
    pages/model/collab/activity.ts:78)
  웹 회귀 테스트는 77개 통과했습니다. API 클라이언트를 포함한 실행은 652개 통과했고, 22개는 읽기 전용 환경의 임시 디렉
  터리 생성 제한(EPERM)으로 실패했습니다.
```

- 조정자 판정: 통과 → main 병합. R21(중간) → F-1347.
