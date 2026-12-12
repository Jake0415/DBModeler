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

## 재리뷰 2 — a4daefa0 · gpt-6.2-sol medium

```
• 치명 0 · 높음 1 · 중간 1 · 낮음 0
  • TP4004-01 — 일부. 경고 중 네트워크 오류나 5xx가 발생하면 경고가 남고, 공유 시각을 갱신하지 않으며, 다음 입력에서 즉시
    재시도합니다. 다만 화면에 표시된 5분 안에도 앱이 세션을 먼저 종료할 수 있습니다. idleRules.ts (/C:/Users/ysh/orca/
    workspaces/DBModeler/t-p3-111/apps/web/src/shell/idleRules.ts:166)
  • TP4004-R1 — 고침. 이전 세션의 authGetMe 401이 재로그인 뒤 도착해도 authLogout을 호출하지 않습니다. 자체 만료 시에도
    세션 표지가 바뀌었으면 로그아웃을 건너뜁니다. IdleWatch.tsx (/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-111/apps/
    web/src/shell/IdleWatch.tsx:58) · shell-idle-watch.test.ts (/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-111/apps/
    web/test/shell-idle-watch.test.ts:53)
  • TP4004-R2 — 일부. 로그인 시 새 표지를 쓰고 공유 시각을 비우며, 로그아웃과 같은 세션의 자체 만료 때 표지와 시각을 지웁
    니다. 이전 요청의 성공 응답이 뒤늦게 도착하면 공유 확인 시각을 다시 쓸 수 있습니다. idleRules.ts (/C:/Users/ysh/orca/
    workspaces/DBModeler/t-p3-111/apps/web/src/shell/idleRules.ts:88) · IdleWatch.tsx (/C:/Users/ysh/orca/workspaces/
    DBModeler/t-p3-111/apps/web/src/shell/IdleWatch.tsx:63)
  [TP4004-R21] 높음 · idleRules.ts:193 · 이번 수정에서 발생한 조기 로그아웃
  마지막 성공 확인 시각에서 60초를 뺀 값을 경고와 자체 로그아웃에 모두 적용합니다. 가상 시계로 확인한 결과, 서버 세션이
  살아 있는데도 경고가 뜬 지 4분 54.7초에 [계속 쓰기]를 누르면 확인 요청을 보내기 전에 자체 로그아웃으로 진행합니다.
  BH-_shell-061은 입력이 30분간 없을 때 만료하고 5분 전에 알리도록 정합니다. 보수적으로 계산한 시각은 경고에 사용하고, 그
  시각에 도달해도 서버가 세션을 유지하고 있으면 [계속 쓰기]를 허용해야 합니다. idleRules.ts (/C:/Users/ysh/orca/
  workspaces/DBModeler/t-p3-111/apps/web/src/shell/idleRules.ts:193) · _shell.json (/C:/Users/ysh/orca/workspaces/
  DBModeler/t-p3-111/docs/impl/trace/behaviors/_shell.json:807)
  E2E는 화면과 응답에 대한 단언을 유지했지만, 경고가 없어야 하는 확인 시점을 24분 50초에서 23분 50초로 옮겨 입력 기준 25
  분 경계를 더 이상 검증하지 않습니다. 서버 모의 시험도 경고 후 5분에서 15초를 뺀 시점까지만 확인합니다. 같은 이유로 25분
  전에 경고가 뜨는 경우 ‘25분 동안 입력이 없었습니다’는 실제 경과 시간과 어긋납니다. 문구는 별도 차단 지적으로 집계하지
  않았습니다. shell-p3.spec.ts  ·
  shell-idle-share.test.ts 
  · idleRules.ts 
  [TP4004-R22] 중간 · activity.ts:37 · 후속
  모델 화면의 활동 요청은 성공 응답을 받으면 화면이 이미 닫혔는지 확인하기 전에 공유 시각을 씁니다. 이전 세션의 응답이 재
  로그인과 새 세션의 확인 뒤에 도착하면 새 세션의 확인 시각을 이전 값으로 덮어쓸 수 있습니다. 셸의 성공 응답도 시각을 쓸
  때 세션 표지를 확인하지 않습니다. 요청을 보낸 세션과 현재 표지가 일치할 때만 공유 시각을 갱신하고, 더 최신인 값을 유지
  하는 방향이 적절합니다. activity.ts (/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-111/apps/web/src/pages/model/collab/
  activity.ts:37) · IdleWatch.tsx 
  커밋 a4daefa0의 변경과 관련 사양을 검토했습니다. 조기 종료는 가상 시계로 재현했으며, Vitest와 Playwright는 이번 리뷰에
  서 재실행하지 않았습니다.
```

- R1 고침. 01 · R2 일부. **R21(높음, 이번 수정이 만든 회귀 — 속도 규칙 1로 막는 실패)** → 수정 3(high, [지시서](../specs/T-P4-004-fix3.md)). R22(중간) → F-1317. 경고 문구는 [D-127](../decisions/D-127-idle-warning-wording.md).

## 재리뷰 3 — 4eaf76be · gpt-6.2-sol high

```
4eaf76be 재리뷰 3 결과, 수정 필요.
  이전 지적
  • TP4004-R21 고침. 보수적 추정 시각이 지나도 실제 입력 기준 만료 전이면 [계속 쓰기]가 서버 확인을 요청합니다. 경고
    후 4분 55초에 확인이 성공하면 세션을 이어 가는 시험이 추가됐습니다. idleRules.ts:168 (/C:/Users/ysh/orca/
    workspaces/DBModeler/t-p3-111/apps/web/src/shell/idleRules.ts:168) · shell-idle-share.test.ts:256 (/C:/Users/ysh/
    orca/workspaces/DBModeler/t-p3-111/apps/web/test/shell-idle-share.test.ts:256)
  • TP4004-01 일부. 서버 401은 만료 화면으로 연결됩니다. 다만 만료 1초 전에 누른 [계속 쓰기]의 성공 응답이 만료 시각을
    지나 도착하면, 타이머가 먼저 로그아웃하고 성공 응답은 버려집니다. 가상 시계로 확인했습니다. idleRules.ts:194 (/C:/
    Users/ysh/orca/workspaces/DBModeler/t-p3-111/apps/web/src/shell/idleRules.ts:194) · idleRules.ts:226 (/C:/Users/
    ysh/orca/workspaces/DBModeler/t-p3-111/apps/web/src/shell/idleRules.ts:226)
  • TP4004-R2 · R22 고침. 셸과 모델 화면 모두 요청 시점과 응답 시점의 세션 표지를 비교하고, 유효한 최신 공유 확인 시각
    을 유지합니다. idleRules.ts:200 (/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-111/apps/web/src/shell/
    idleRules.ts:200) · activity.ts:42 (/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-111/apps/web/src/pages/model/
    collab/activity.ts:42)
  새 지적
  • [TP4004-R31] 높음 · 자동 확인이 입력 없이 반복되고 서버 유휴 만료를 늦춥니다. 자동 확인에 마지막 입력별 시도 기록
    이나 전송 기한이 없습니다. 확인이 실패하면 이후 타이머가 같은 입력에 대해 다시 요청하고, 절전 등으로 타이머가 늦으
    면 유휴 만료 직전에도 활동으로 기록되는 요청을 보낼 수 있습니다. 따라서 서버 활동 시각 연장은 작업자가 적은 약 75
    초로 제한되지 않습니다. 확인 성공 후 타이머만으로 무기한 연장되는 경로는 확인되지 않았습니다. 마지막 입력마다 자동
    확인을 한 번으로 제한하고 늦게 실행된 타이머에서도 원래 유휴 만료 시각을 적용해야 합니다. idleRules.ts:229 (/C:/
    Users/ysh/orca/workspaces/DBModeler/t-p3-111/apps/web/src/shell/idleRules.ts:229) · session.service.ts:157 (/C:/
    Users/ysh/orca/workspaces/DBModeler/t-p3-111/apps/api/src/auth/session.service.ts:157) · BH-_shell-061 (/C:/Users/
    ysh/orca/workspaces/DBModeler/t-p3-111/docs/impl/trace/behaviors/_shell.json:807)
  • [TP4004-R32] 높음 · 늦게 표시된 경고가 30분 만료를 수분 미룹니다. 타이머가 늦어 29분 45초에 경고를 처음 띄우면 화
    면에는 ‘1분 뒤’라고 표시되지만, 입력이 없어도 34분 45초에 자체 종료합니다. 가상 시계로 확인했습니다. 타이머가 크게
    지연된 경우에도 만료 판정과 화면 안내에 같은 종료 시각을 적용해야 합니다. idleRules.ts:168 (/C:/Users/ysh/orca/
    workspaces/DBModeler/t-p3-111/apps/web/src/shell/idleRules.ts:168) · BH-_shell-061 (/C:/Users/ysh/orca/workspaces/
    DBModeler/t-p3-111/docs/impl/trace/behaviors/_shell.json:807)
  • [TP4004-R33] 중간 · 후속 · E2E가 24분 50초의 조기 경고를 놓칠 수 있습니다. 24분 50초로 검사 시점을 되돌리고 200 응
    답을 단언했지만, 응답이 도착한 뒤에만 경고를 검사하며 ‘25분 동안 입력이 없었습니다’가 포함된 경고만 찾습니다. 따라
    서 D-127 문구로 잠시 떴다가 응답과 함께 닫힌 경고도 시험을 통과할 수 있습니다. 공유 입력 기준으로 storage 이벤트
    시험의 만료 기대값을 30분으로 되돌린 변경은 사양에 맞고, 사전 서버 확인을 설정한 기존 단위 시험의 분기는 별도 시험
    에서 검사합니다. shell-p3.spec.ts:715 (/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-111/e2e/behaviors/shell-
    p3.spec.ts:715) · D-094 §6 (/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-111/docs/impl/decisions/D-094-p3-
    coverage-fill.md:14)
  변경분과 관련 사양을 읽고 가상 시계로 두 가지 화면 동작을 확인했습니다. Vitest와 Playwright는 재실행하지 않았습니다.
```

- R21 · R2 · R22 고침(F-1317 닫음), 01 일부. **R31 · R32(높음, 이번 수정의 회귀)** → 수정 4(high, [지시서](../specs/T-P4-004-fix4.md)). 조정자 원인 점검: 클라이언트 만료 추정 타이머 경계 사례 — 세 고정 규칙(만료 시각 하나 · 자동 확인 입력당 1회 · 진행 중 확인 대기)으로 좁힘. 수정 5 뒤에도 남으면 범위 축소 결정. R33(중간) → 수정 4에서 함께, 아니면 F-1322.

## 재리뷰 4 — ade0a1ac · gpt-6.2-sol high

```
• 치명 0 · 높음 2 · 중간 1 · 낮음 0
  T-P4-004 재리뷰 4 (ade0a1ac) — 수정 필요.
  • TP4004-R31 일부 · 높음. 한 탭에서는 마지막 입력마다 자동 확인을 한 번만 보내고, 실패해도 재시도하지 않으며, 5분이
    지나면 전송하지 않습니다. 다만 시도 기록인 confirmedFor는 탭마다 따로 관리됩니다. 같은 세션의 두 탭이 첫 응답 전에
    같은 공유 입력 시각을 확인하면 각각 요청을 보냅니다. 가상 시계로 요청 2건을 확인했습니다. 수정 4 규칙 2에 맞게 세
    션과 마지막 입력을 기준으로 탭 사이에서도 전송을 한 번으로 제한해야 합니다. idleRules.ts:164 (/C:/Users/ysh/orca/
    workspaces/DBModeler/t-p3-111/apps/web/src/shell/idleRules.ts:164) · 수정 4 지시서:13 (/D:/project/DBModeler/docs/
    impl/specs/T-P4-004-fix4.md:13)
  • TP4004-R32 고침. 경고가 29분 45초에 처음 뜨면 15초 뒤로 표시하고, 미결 확인이 없으면 마지막 입력 + 30분에 만료합니
    다. 기존 시험이 만료 경계를 마지막 입력 + 30분으로 옮긴 것은 사양 변경을 반영한 것입니다. 재기 오프셋별 만료 직전
    연장과 직후 종료 단언도 유지됩니다. idleRules.ts:184 (/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-111/apps/web/
    src/shell/idleRules.ts:184) · shell-idle-share.test.ts:233 (/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-111/apps/
    web/test/shell-idle-share.test.ts:233)
  • TP4004-01 일부. 제한 시간 안의 성공 응답은 세션을 이어 가고, 실패와 401은 만료 처리합니다. 10초 상한은 아래 R41에
    서 여전히 열려 있습니다. idleRules.ts:215 (/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-111/apps/web/src/shell/
    idleRules.ts:215) · shell-idle-share.test.ts:754 (/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-111/apps/web/test/
    shell-idle-share.test.ts:754)
  • TP4004-R33 고침. E2E는 확인 요청 전에 경고 기록을 시작하고, 24분 50초까지 남은 시간과 유휴 시간 문구가 달라도 잠깐
    나타났다가 닫힌 경고를 잡습니다. shell-p3.spec.ts:717 (/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-111/e2e/
    behaviors/shell-p3.spec.ts:717)
  [TP4004-R41] 높음 · 만료 후 10초를 넘긴 성공 응답으로 세션이 이어집니다. 타이머 콜백이 지연되면 settle()이 대기 마감
  시각을 확인하기 전에 보류 입력을 활동 시각으로 반영합니다. 가상 시계에서 만료 후 10.001초에 성공 응답을 타이머보다
  먼저 처리하자 만료 대신 ‘세션을 이어 갑니다’가 기록됐습니다. 또한 대기 타이머는 만료를 감지한 뒤에만 등록하므로, 15
  초 주기 재기가 늦게 걸리면 만료 후 10초 시점에 재기 자체가 없을 수 있습니다. 수정 4 규칙 3의 절대 마감 시각을 타이머
  와 응답 처리 양쪽에 적용해야 합니다. idleRules.ts:188 (/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-111/apps/web/
  src/shell/idleRules.ts:188) · idleRules.ts:232 (/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-111/apps/web/src/shell/
  idleRules.ts:232) · 수정 4 지시서:14 
  [TP4004-R42] 중간 · 후속 · 1분 미만 경고의 단위가 목업과 다릅니다. 목업은 최소 1분 뒤로 표시하고 구현은 15초 뒤처럼
  표시합니다. 초 단위는 수정 4 지시서가 명시한 동작이므로, 목업 문구와 지시서를 맞추는 후속 사항입니다.
  idleRules.ts:66  · 목업
  app.js:3848  · 수정 4 지시서:16 (/D:/project/DBModeler/
  docs/impl/specs/T-P4-004-fix4.md:16)
  검증은 변경된 Vitest 3개 파일에서 40건 통과했습니다. 기본 프로세스 실행이 EPERM으로 막혀 스레드 풀로 재실행했습니다.
  git diff --check는 통과했고 Playwright E2E는 실행하지 않았습니다.
```

- R32 · R33 고침(F-1322 닫음). R31 일부 · **R41(높음)** → 수정 5(마지막, high, [지시서](../specs/T-P4-004-fix5.md)). 둘 다 상한이 있는 경계(탭 수만큼 자동 확인 1회씩 · 만료 뒤 10초 근처 늦은 성공) — 세션 무기한 연장 경로 없음(재리뷰 3 확인). R42(중간) → 수정 5에서 목업대로 '1분 뒤'(D-127 덧붙임). 수정 5 뒤 남은 막는 실패는 조정자 결정(D-xxx).


## 재리뷰 5 (수정 5, 커밋 344d0a8a · Sol high) — 2026-12-13
```
• 치명 0 · 높음 2 · 중간 1 · 낮음 0
  T-P4-004 재리뷰 5 · 344d0a8a · 수정 필요
  ### 이전 지적
  • TP4004-R31 고침. Web Locks를 사용할 수 있으면 같은 세션과 같은 공유 입력 시각에 대해 두 탭 중 한 탭만 자동 확인을 보
    냅니다. 잠금 요청이 콜백 실행 전에 거절되면 공유 저장소로 대체하는 경로도 시험을 통과했습니다. IdleWatch.tsx:58 · shell-idle-share.test.ts:790 (/
    C:/Users/ysh/orca/workspaces/DBModeler/t-p3-111/apps/web/test/shell-idle-share.test.ts:790) · shell-idle-
    watch.test.ts:169 
  • TP4004-R41 일부 · 높음. 요청과 함께 마감 타이머를 등록합니다. 다만 응답 처리에서 저장된 마감과 최신 공유 입력 기준 만
    료를 모두 검사합니다. 가상 시계에서 B 탭의 확인이 먼저 성공해 공유 시각을 갱신하자, A 탭은 자기 마감을 1ms 넘긴 성공
    응답으로 보류 입력을 공유하고 ‘세션을 이어 갑니다’를 표시했습니다. 요청별 응답 수락에는 발송 시 고정한 마감을 적용하
    고, 다른 탭의 유효한 활동은 세션 유지 판단에 반영해야 합니다. 수정 5 지시서:13 · idleRules.ts:235 · idleRules.ts:260
  • TP4004-01 일부. 제한 내 성공과 401 처리는 유지됩니다. 공유 입력이 갱신되는 경로에서는 10초 상한이 남아 있습니다. 같은
    원인이므로 R41에 합산했습니다. idleRules.ts:244
  • TP4004-R42 고침. 남은 시간이 15초나 1ms여도 목업과 같이 ‘1분 뒤’를 표시합니다. idleRules.ts:68 · 목업 app.js:3848
  ### 새 지적
  • [TP4004-R51] 높음 · idleRules.ts:290. 잠금 대기에 들어갈 때만 자동 확인의 5분 상한을 검사합니다. 입력 4분 59초에 잠금
    을 요청하고 5분 1ms에 콜백을 실행하자 자동 확인이 전송됐습니다. 잠금을 얻은 뒤 공유 기록을 쓰기 전에 입력 시각과 전송
    가능 시간을 다시 확인해야 합니다. 수정 4 지시서:13  ·
    idleRules.ts:287 
  • [TP4004-R52] 중간 · 후속 · IdleWatch.tsx:60. 자동 확인 시점과 보수적 경고 시점이 같은 재기에 겹치면, 잠금 콜백 전에
    경고가 뜹니다. 이어 콜백이 공유 기록을 쓰지만 send()는 경고 상태 때문에 전송을 건너뜁니다. 가상 시계에서 즉시 실행 경
    로는 요청 1건, 잠금 콜백 경로는 경고 1건과 요청 0건을 확인했습니다. 전송을 건너뛴 탭이 공유 기록을 남기지 않도록 조정
    해야 합니다. IdleWatch.tsx:58 
    · idleRules.ts:289 
  Vitest 3개 파일 47건과 git diff --check가 통과했습니다. 가상 시계에서 잠금 대기 중에도 경고와 만료가 진행됐고, 마감 타
  이머·15초 재기·늦은 응답이 겹쳐도 한 감시 인스턴스의 만료 처리는 한 번이었습니다. Playwright E2E는 실행하지 않았습니다.
```

- R31 · R42 고침. **R41 일부(높음) · 새 R51(높음, 수정 5 회귀)** 남음 · R52 중간. 수정 5가 마지막이므로 조정자 결정 [D-128](../decisions/D-128-idle-edge-accept.md): 상한 있는 경계 사례로 받아들이고 병합 — F-1329 ~ F-1332.
- 규칙 위반 기록: 수정 5 작업자가 시험 import 한 줄을 `sed -i`로 고침(지시서 금지 — 내용 영향 없음, 확인함).
