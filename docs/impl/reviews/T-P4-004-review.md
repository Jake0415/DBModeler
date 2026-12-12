# T-P4-004 리뷰

## 리뷰 1(gpt-6.2-sol · medium) — 82592637 · 39158668

```
• 치명 0 · 높음 2 · 중간 3 · 낮음 0
  [TP4004-01] 높음 · IdleWatch.tsx:29 (apps/web/src/shell/IdleWatch.tsx:29) · [계속 쓰기]가 서버 세션을 연장하지 않음
  [계속 쓰기]와 일반 입력은 브라우저 타이머만 초기화합니다. 서버는 인증 요청의 lastSeen을 기준으로 만료하므로, 사전 화
  면에서 API 요청 없이 계속 쓰기를 누르면 연장 안내 뒤에도 기존 만료 시각에 세션이 끊길 수 있습니다. 서버가 활동 갱신
  을 확인한 뒤 연장을 안내하고, 서버 유휴 만료도 지정된 만료 화면으로 연결해야 합니다. 현재 E2E는 브라우저 시계만 이동
  하므로 서버 연장을 검증하지 못합니다. 근거는 BH-_shell-061, 목업 app.js 3833–3834, 백엔드 설계 §7입니다.
  [TP4004-02] 높음 · IdleWatch.tsx:36 (apps/web/src/shell/IdleWatch.tsx:36) · 유휴 탭이 작업 중인 탭까지 로그아웃시킴
  각 탭은 입력을 따로 세지만 authLogout은 브라우저 탭들이 공유하는 서버 세션을 종료합니다. 한 탭에서 계속 작업해도 다
  른 탭의 타이머가 30분에 도달하면 작업 중인 탭도 끊깁니다. 같은 세션의 탭 간 마지막 활동 시각을 공유하고, 만료 직전에
  최신 활동을 확인해야 합니다. 근거는 BH-_shell-061과 백엔드 설계 §7입니다.
  [TP4004-03] 중간 · AttrCode.tsx:51 (apps/web/src/pages/model/code/AttrCode.tsx:51) · 사라짐을 확인한 코드 이름이 남
  을 수 있음
  개별 조회가 404·400 또는 다른 시스템 전용임을 확인하면 후보 목록에서 코드를 빼지만, 이름을 표시할 때는 캐시된 전체
  조회 look을 우선합니다. 개별 조회가 먼저 갱신되면 이전 이름이 계속 표시될 수 있습니다. gone이면 이름도 코드 ID로 표
  시하고, 이전 전체 조회와 최신 개별 조회가 엇갈리는 경우를 검증해야 합니다. 근거는 F-1233입니다.
  [TP4004-04] 중간 · idleRules.ts:38 (apps/web/src/shell/idleRules.ts:38) · 절전 복귀 직후 입력이 지난 만료 시각을 덮
  어씀
  30분을 넘겨 절전 상태에 있다가 타이머보다 입력 이벤트가 먼저 처리되면, 기존 유휴 시간을 검사하기 전에 last가 현재 시
  각으로 바뀝니다. 복귀와 첫 입력에서 이전 활동 시각으로 만료 여부를 먼저 확인해야 합니다. 근거는 BH-_shell-061입니다.
  [TP4004-05] 중간 · model-g6b05.spec.ts:949 (apps/web/e2e/behaviors/model-g6b05.spec.ts:949) · 기존 실패 조건을 더 긴
  대기로 통과할 수 있음
  G6 기록에서 시간 초과가 난 버튼은 회수 창의 [회수]가 아니라 재신청의 [확정 신청 계속]이었습니다. 변경 후에는 같은 버
  튼의 활성화를 최대 30초 기다리므로, 기존 10초 안에 활성화되는지 확인할 수 없습니다. 기존 제한 안에서 버튼 활성화를
  단언하고, 원본 순번 없는 판정 응답 뒤 화면이 스스로 다시 조회하는지도 확인해야 합니다. 근거는 F-1280, P3 G6 2회차 결
  과, D-094 §6입니다.
  from은 오류·로그인 화면의 safeReturnTo 검사를 거칩니다. 정적 검토에서 FK 토스트 문구는 수정된 목업과 일치했고, FK 메
  뉴 표지·토스트 CSS·한국 날짜 변환에서 추가 지적은 없었습니다. BH-model-300은 클릭 대상 검증을 추가하면서 제목 단언을
  유지했고, 538·086은 단언을 보강했습니다. 089·103의 fixme는 F-1232에 명시된 미구현 범위에 해당합니다.
  두 커밋의 정적 리뷰
```

- 높음 01 · 02 → 수정 1. 중간 03 · 05 → F-1306 · F-1307(04는 수정 1에서 함께 고침).

## 재리뷰 1(gpt-6.2-sol · medium) — 3017b81c

```
• 치명 0 · 높음 2 · 중간 1 · 낮음 0
  T-P4-004 재리뷰 1 · 3017b81c · 수정 필요
  ### 이전 지적
  • [TP4004-01] 높음 · 일부. authGetMe는 인증 가드에서 서버 세션을 확인하고, lastSeen이 60초 넘게 지났으면 갱신합니다.
  다만 연장 요청이 네트워크 오류나 5xx로 실패하면 다음 타이머가 경고를 닫습니다. 실패한 입력이 이미 브라우저 활동 시각
  을 갱신했고, 실패한 요청의 시각도 공유 저장소에 남아 다음 입력의 재시도를 막습니다. Node로 이 경로를 확인했습니다.
  정상 응답만 있는 경우에도 서버 만료가 화면의 5분 안내보다 먼저 올 수 있습니다. 실패 뒤 타이머를 거쳐도 경고와 재시도
  가 유지되는지, 안내한 시간 안에 실제 서버 세션을 연장할 수 있는지 검증이 필요합니다. idleRules.ts:105 (/C:/Users/
  ysh/orca/workspaces/DBModeler/t-p3-111/apps/web/src/shell/idleRules.ts:105) · idleRules.ts:145 (/C:/Users/ysh/orca/
  workspaces/DBModeler/t-p3-111/apps/web/src/shell/idleRules.ts:145) · 인증 가드:53 (/C:/Users/ysh/orca/workspaces/
  DBModeler/t-p3-111/apps/api/src/auth/guards.ts:53) · session.service.ts:157 (/C:/Users/ysh/orca/workspaces/
  DBModeler/t-p3-111/apps/api/src/auth/session.service.ts:157) · BH-_shell-061 (/C:/Users/ysh/orca/workspaces/
  DBModeler/t-p3-111/docs/impl/trace/behaviors/_shell.json:807)
  • [TP4004-02] 고침. 같은 세션의 탭이 마지막 입력 시각을 공유합니다. 각 탭은 경고와 만료를 판정하기 직전에 공유 값을
    다시 읽습니다. idleRules.ts:88 (/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-111/apps/web/src/shell/
    idleRules.ts:88) · idleRules.ts:136 (/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-111/apps/web/src/shell/
    idleRules.ts:136)
  • [TP4004-04] 고침. 절전 복귀 후 첫 입력은 기존 활동 시각으로 30분 경과를 확인한 뒤 새 시각을 기록합니다.
    idleRules.ts:127 
  ### 새 지적
  • **[TP4004-R1] 높음 · IdleWatch.tsx:39
  • [TP4004-R1] 높음 · IdleWatch.tsx:39. 이전 세션에서 보낸 authGetMe의 401이 다른 탭의 재로그인 뒤 도착하면, 후속
  authLogout은 그때의 새 쿠키로 전송됩니다. 서버는 요청에 실린 쿠키의 세션을 종료하므로 새 로그인까지 끊길 수 있습니
  다. 401이 확인한 세션에만 종료 처리를 적용하고, 이미 만료된 세션의 401은 추가 로그아웃 없이 만료 화면으로 연결해야
  합니다. IdleWatch.tsx:37  ·
  IdleWatch.tsx:45  ·
  auth.controller.ts:123  ·
  auth.controller.ts:132 
  • [TP4004-R2] 중간 · 후속 · idleRules.ts:25. 두 공유 키에 세션 구분이 없고 로그아웃 시
```

- 01 일부 · R1(회귀, 높음) → 수정 2. R2(중간) → F-1308(수정 2에서 함께 고칠 수 있음).
