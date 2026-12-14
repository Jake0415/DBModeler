# T-P4-105b 수정 1 — 리뷰 1 치명 1 · 높음 5(TP4105b-01 ~ 06)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: contract + be + fe(105b와 같은 범위). 제품 작업 — 회차: 수정 1, 모델 claude-opus-5-5 · medium.
- worktree t-p3-106, 브랜치 Jake0415/t-p4-105b(지금 1e60b37c). DB는 이 worktree 것만. 다른 브랜치 병합 금지(main 포함 — 조정자가 병합 때 맞춘다).
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.

## 리뷰 1 결과(전문)
```
• 치명 1 · 높음 5 · 중간 1 · 낮음 0
  [TP4105b-01] 치명 · apps/api/src/catalog/system-life.controller.ts:98 · 자동 정리 응답이 호출자의 조회 범위와 무관하
  게 영구 삭제된 시스템의 이름·코드와 담당 배정·사업 건수를 반환합니다. PERMS model.view와 D-123 ⑤에 맞춰 응답에서 범
  위 밖 세부 정보를 제외하세요.
  [TP4105b-02] 높음 · apps/api/src/catalog/system-life.service.ts:270 · 코드 재사용 후 옛 시스템의 결재선 변경 요청을
  승인하면 같은 코드의 새 시스템에서 최종 승인이 꺼질 수 있습니다. apps/api/src/org/admin-requests.service.ts:264의 적
  용 대상을 시스템 생성 단위로 구분하거나, 영구 삭제 트랜잭션에서 해당 대기 요청을 무효화하세요. 근거는 docs/ux/
  mockups/settings.html:312입니다.
  [TP4105b-03] 높음 · apps/web/src/pages/settings/system/SystemTab.tsx:434 · 사용 중지한 시스템의 정보를 저장하면 공용
  목록 캐시에 그 시스템이 다시 추가되어 상단 선택 목록에 나타납니다. 설정 목록에만 저장값을 반영하고 상단 목록은 서버
  에서 다시 읽으세요. 근거는 BH-settings-072입니다.
  [TP4105b-04] 높음 · apps/web/src/pages/settings/system/SystemTab.tsx:166 · 시스템 컬럼 체크의 미저장 변경이 시스템이
  나 탭을 바꾸면 사라지고, 화면을 떠날 때 확인도 뜨지 않습니다. 공통 설정 초안을 설정 페이지에서 관리해 기존 이동 확인
  에 포함하세요. 근거는 BH-settings-050과 apps/web/src/pages/settings/SettingsPage.tsx:387입니다.
  [TP4105b-05] 높음 · e2e/behaviors/p4-105-settings-sys-perms.spec.ts:88 · BH-settings-072는 API로 직접 중지해 화면의
  확인 클릭과 성공 알림을 검증하지 않습니다. BH-settings-152도 통합 시험만 남아 화면의 예약 해제 거절 안내가 빠졌습니
  다. 두 화면 경로의 단언을 복원하세요. 근거는 D-094 §6입니다.
  [TP4105b-06] 높음 · e2e/behaviors/p4-105-settings-sys-perms.spec.ts:324 · BH-settings-075는 fixme로 남았고 대체 시험
  은 명명 저장·신규 등록의 모의 403을 확인합니다. 시스템 정보 저장·정리에서 권한이 바뀐 경우의 거부와 안내를 검증하세
  요. 근거는 BH-settings-075와 F-1427입니다.
  [TP4105b-07] 중간 · apps/api/src/catalog/system-life.service.ts:89 · 설정 목록의 두 SELECT 사이에 자동 영구 삭제가
  커밋되면 상태 행이 없어 목록이 500으로 실패할 수 있습니다. 시스템과 상태를 같은 쿼리에서 읽으세요.
  커밋 1e60b37c 정적 리뷰와 git diff --check를 완료했습니다. 마이그레이션 적용과 테스트는 재실행하지 않았습니다.
```

## 고칠 것(각각 실패하는 시험 먼저 → RED → 고침)
- 01(치명): 자동 정리 응답 · 감사 기록이 호출자 조회 범위 밖 시스템의 이름 · 코드 · 담당 배정 · 사업 건수를 내주지 않게 — 응답은 호출자가 볼 수 있는 것만(또는 건수만). PERMS model.view · D-123 ⑤(존재 숨김). 범위 밖 계정으로 호출하는 통합 시험.
- 02: 영구 삭제 트랜잭션에서 그 시스템을 대상으로 한 대기 중 관리 변경 요청(결재선 · 최종 승인 끄기 등)을 무효화(상태 · 감사)하거나 요청 적용 대상을 시스템 생성 단위(id)로 구분 — 코드 재사용 뒤 옛 요청 승인이 새 시스템에 적용되지 않음을 통합 시험으로. 목업 settings.html:312 근처 문구와 맞춤. apps/api/src/org/admin-requests.service.ts 수정 허용.
- 03: 사용 중지 시스템 정보를 저장해도 상단 선택 목록(공용 캐시)에 다시 나타나지 않게 — 설정 목록에만 반영, 상단 목록은 서버에서 다시 읽기(BH-settings-072).
- 04: 시스템 컬럼 체크 미저장 변경을 설정 페이지 공통 초안(SettingsPage.tsx 387 근처 이동 확인)에 넣어 시스템 · 탭 바꿈 · 떠나기 확인에 포함(BH-settings-050).
- 05: BH-settings-072는 화면에서 [사용 중지] → 확인 클릭 → 성공 알림 · 목록 표시까지, BH-settings-152는 화면의 예약 해제 거절 안내까지 E2E로 단언(API 직접 호출로 대신하지 않음).
- 06(조정자 판정): 열린 화면의 Admin 권한만 빼는 경로가 없으므로(권한을 빼면 세션 끝) BH-settings-075는 시스템 정보 저장 · 정리 · 사용 중지 · 영구 삭제 요청에 page.route로 서버 403(실제 서버 오류 본문 형식 그대로)을 돌려주고 화면 안내(흐리게+이유 또는 안내 문구 · 목록 다시 읽기)를 단언 — fixme 해제. 서버 재검사 403은 통합 시험(역할 행 삭제 뒤 403)으로 이미 덮였는지 보고에 시험 이름 적기.
- 07(중간)은 followups F-1458로 넘김 — 손대지 않는다.

## 검사(G1)
- npm run typecheck · npm run lint · 바꾼 vitest(VITEST_MAX_FORKS=2) · 바꾼 통합 시험 파일(여유 메모리 5GB 이상 — 전체 통합은 하지 않음) · E2E p4-105-settings-sys-perms --workers=1. 명령마다 통과 · 실패 · 건너뜀 수. API를 바꾸면 npm run api:export · api:generate 결과 커밋.

## 보고 → worker_done
지적별 고친 내용 · RED 증거 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 1.
