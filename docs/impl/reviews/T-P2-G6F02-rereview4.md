치명 1 · 높음 0 · 중간 1 · 낮음 1

T-P2-G6F02 재리뷰 4 · `c116732...b416fb1` · outcome `failed`

**TPG6F02-R3-01 — 안 고쳐짐.** `/auth/me`에서 계정 전환을 확인하면 `key={ctl.me.id}`가 사유·참조자 선택·간직본·멱등 키·진행 표시·안내 띠를 첫 렌더부터 초기화합니다. 로그인 확인 전에는 패널이 렌더링되지 않습니다. 두 제출 경로는 POST 전에 epoch를 비교하고, 비교부터 전송까지 `await`가 없습니다. 이미 시작한 요청은 epoch 불일치 시 새 본문·키를 만들기 전에 종료하고 `finally`에서 실행 잠금을 풉니다. [ConfirmPanel.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f02/apps/web/src/pages/model-confirm/ConfirmPanel.tsx:33)

**[TPG6F02-R4-01] 치명 · `ConfirmPanel.tsx:124,198–210`**  
다른 탭에서 로그인해 세션 쿠키가 바뀌고 원래 탭의 `/auth/me` 응답이 아직 오지 않은 동안에는 패널의 계정 ID와 epoch가 그대로입니다. 진행 중인 신청이 이 구간에 재개되면 이전 계정의 사유·참조자가 현재 쿠키로 전송됩니다. 서버는 POST의 쿠키에서 신청자를 정하므로, 새 계정도 해당 영역의 신청 권한이 있고 나머지 검증을 충족하면 새 계정 명의로 기록될 수 있습니다. 수정 4 지시서 §「고칠 것」 1·2의 계정 경계를 충족하려면 서버에서 신청을 시작한 계정과 현재 인증 계정이 일치하는지 쓰기 전에 확인해야 합니다. [SessionGate.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f02/apps/web/src/session/SessionGate.tsx:54), [인증 가드](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f02/apps/api/src/auth/guards.ts:48), [신청 저장](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f02/apps/api/src/model-versions/model-versions.service.ts:408)

**참고**

- **[TPG6F02-R4-02] 중간 · `modelConfirmHarness.tsx:55–60`** — `setMe`는 제품의 `applyIdentity`를 호출해 epoch를 올리지만 임시 캐시를 비웁니다. 제품에서는 담당 범위만 바뀌어도 영역·시스템 캐시가 초기화되고, 재조회가 늦으면 `ModelPage`가 편집기를 내리면서 같은 계정의 입력과 간직본도 사라집니다. 따라서 담당 범위 변경 시험의 입력 유지 결과는 패널이 계속 떠 있는 조건에 한정됩니다. [시험 도우미](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f02/apps/web/test/modelConfirmHarness.tsx:55), [ModelPage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f02/apps/web/src/pages/model/ModelPage.tsx:84)
- **[TPG6F02-R4-03] 낮음 · `model-confirm-g6f02-fix4.test.ts:193–212`** — POST 0건 단언은 응답을 보류한 Promise를 해제하고 60ms를 기다린 뒤 실행합니다. 조회 진입과 응답 완료를 직접 기다리면 두 조회 구간을 확실하게 검증할 수 있습니다. [계정 전환 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f02/apps/web/test/model-confirm-g6f02-fix4.test.ts:193)

수정 3 시험 10건 중 `[D-056]` 시험만 계정 전환과 본문·키 단언을 강화했습니다. 같은 정체를 재확인한 뒤 동일 본문·키를 재사용하는 단언과 R2-03·R1-07·R1-02의 검사 순서도 확인했습니다. `git diff --check` 종료 코드는 0입니다. 시험은 실행하지 않았습니다.