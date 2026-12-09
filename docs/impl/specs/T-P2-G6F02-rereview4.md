역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 재리뷰 3 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F02-rereview3.md, 수정 4 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F02-fix4.md, 결정 D:/project/DBModeler/docs/impl/decisions/D-056-p2-407f-identity-change-cache.md
작업: T-P2-G6F02 재리뷰 4 — 범위 `c116732...b416fb1`(worktree t-p2-g6f02, 커밋 1건 — apps/web/src/pages/model-confirm/ConfirmPanel.tsx + apps/web/test/modelConfirmHarness.tsx · model-confirm-g6f02-fix3.test.ts · model-confirm-g6f02-fix4.test.ts(새 파일)). 수정 4가 TPG6F02-R3-01(높음)을 고쳤는지 + 고친 부분만 본다.
모델 · effort: gpt-6.2-sol · high (수정 4 회차)
## 규칙(속도 규칙 1)
- 이전 지적 1건(R3-01)이 고쳐졌는지 ‘고쳐짐 / 안 고쳐짐(근거 줄)’.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패로 적는다. 그 밖의 새 지적은 ‘참고’로 따로 모은다(5건 이내).
- R3-02(대상 없음 안내보다 판정 대기 안내가 먼저)는 followups(F-715)이니 다시 적지 않는다.
## 중점
- **항목 1 — 계정이 바뀌면 앞 계정의 입력을 넘기지 않는다**(ConfirmPanel.tsx 27 ~ 37 — 껍데기 `ConfirmPanel` + 안쪽 `ConfirmPanelBody`에 `key={ctl.me.id}`): 계정 id가 바뀌는 순간 사유(why) · 참조자 고름(ccPick) · 간직한 신청(unsettled) · 멱등 키 · 진행 표시 · 안내 띠가 **첫 렌더부터** 처음 값인지(effect 뒤가 아니라 key로 새로 만들어짐), key 밖(껍데기 · 상위 ModelPage · 모듈 전역 · 캐시)에 앞 계정의 값이 남아 새 안쪽으로 넘어가는 칸이 없는지. `ctl.me`가 아직 없는(로그인 확인 전) 첫 렌더의 key가 무엇이고 그때 쓴 입력이 로그인 확인 뒤 지워지거나 다른 계정에 남는 길.
- **항목 2 — POST 바로 앞 계정 확인**(123 ~ 129 `startEpoch` · `halted()`, 152 ~ 156 간직본 재전송 길, 196 ~ 198 새 신청 길, 204): `go()`가 시작할 때 잡은 epoch와 **POST 바로 앞**의 epoch를 견주는지, 확인과 POST 사이에 await가 끼는지(두 길 모두), epoch만 다르면 본문 · 멱등 키를 만들지 않고 조용히 끝나며 진행 표시 · 실행 잠금이 풀리는지. 안쪽이 사라진 뒤(key 교체) 끝난 조회가 POST를 보내거나 새 안쪽의 상태를 건드리는 길(있으면 치명 — 앞 계정의 사유 · 참조자로 새 계정 이름의 신청이 나감).
- **작업자가 정한 것**(조정자는 받을 생각이다 — 이 선택으로 남는 노출 길만 본다): ① 안쪽을 새로 만드는 기준은 **계정 id**다. 같은 사람의 역할 · 담당 범위만 바뀌어 epoch가 오른 경우 자기 입력은 남기고, 진행 중 요청은 항목 2가 끊고 간직본은 수정 3의 epoch 비교가 버린다. ② POST 앞 순서는 `refused()` 먼저 · epoch 비교 나중(권한이 빠진 사람에게 R2-03의 이유 안내 유지). ③ 참조자 후보 조회 키(`['model-confirm-cc', areaId]`)는 계정별이 아니다(정체가 바뀌면 applyIdentity가 캐시를 비움).
- **회귀**: 같은 계정으로 /auth/me만 다시 확인하면 입력 · 간직본이 남고 재전송은 같은 본문 · 같은 키인지(수정 3 시험 10건의 기대가 느슨해지지 않았는지 — `[D-056]` 시험 한 건은 실제 계정 전환 + 본문 단언으로 고친 것이 맞는지), R2-03 · R1-07 · R1-02 길을 건드리지 않았는지.
- **시험**(model-confirm-g6f02-fix4.test.ts · modelConfirmHarness.tsx `setMe`): 도우미가 제품 함수 `applyIdentity`를 지나 epoch를 올리는지(시험만의 지름길이 아닌지), ‘POST 0건’ 단언이 조회가 실제로 끝난 뒤에 보는지(끝나기 전에 세어 항상 통과하는 시험이 아닌지). 도우미가 캐시 비우기를 임시 캐시에 하는 것(작업자 보고 — 안내 순서 R3-02 때문)이 제품과 다른 결과를 숨기는지.
- 조정자가 아는 것(지적하지 않음): E2E를 이번 회차에 돌리지 않음 · 가져온 보강 시험 파일은 커밋하지 않음 · 시험 도우미 첫 수정을 node 스크립트로 함(결과는 diff 그대로).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 40줄 이내(접두 TPG6F02-R4-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
