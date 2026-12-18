# T-P6-G6B5 수정 1 — 리뷰 1 높음 01 · 02 · 03(04는 D-198로 넘김)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번 — 빈 heredoc도 금지), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit). 생성물은 `npm run api:export` · `npm run api:generate`로만.** **RED 확인은 시험으로 — 시험을 먼저 커밋하고 그 상태에서 실패를 본 뒤 src를 고친다(src를 먼저 고치지 않는다 · 잠시 끄거나 되돌리지 않는다 · 임시 git worktree를 만들지 않는다).** **추적 태그 · 단언을 약하게 하지 않는다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 목업 수정 금지. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다. 로그는 worktree 안(무시되는 폴더)이나 스크래치에만 쓴다.**
> **통합 · E2E는 파일 하나씩, 시작 직전 여유 메모리 5GB 이상일 때만**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 값을 보고). 5GB 미만이면 1분 기다렸다 다시 재고, 세 번 미만이면 그 파일은 건너뛰고 보고한다.

역할: FE(apps/web) + 운영 검사(scripts) + E2E. 모델 claude-opus-5-5 · medium · **수정 1**.
- worktree t-p3-106, 브랜치 그대로 `Jake0415/t-p6-g6b5`(`git log --oneline -1`이 1cd7b868). DB 이름 기존 `Jake0415/t-p6-302d`.
- 리뷰 전문: C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/review-g6b5-r1.md — 01 · 02 · 03을 고친다. 04(F-1763 BH-061 전체 파일 — 시험 자료 격리)는 D-198 'G6 1회차 결과와 함께'로 넘김 — 고치지 않는다. 05 · 06(중간)은 조정자가 followups로 — 고치지 않는다(단 01을 고치며 '실제로 바뀐 속성이 있을 때만 알림'이 자연히 되면 그대로 둬도 된다).

## 할 것 — 항목마다 RED → GREEN(시험 먼저 커밋 → 실패 확인 → src)
1. **TP6G6B5-01**(F-1855, apps/web/src/pages/model/cand/useModelCands.tsx:64): 후보 정리 효과가 렌더 때 계산한 canWrite를 그대로 써서, 같은 커밋에서 usePhysSync가 쓰기를 막아도(물리 기준 생성 중 — T-P6-R06 TP6R06-03) 속성을 comb로 바꾸고 성공 토스트를 띄운다. 변경 직전에 writable()을 다시 보고, 쓰기 금지가 풀리면 정리 효과가 다시 돌게 한다. 시험(이름에 TP6G6B5-01): 기준 생성 응답을 지연한 동안 속성 · 토스트 그대로 → 응답 뒤 한 번만 처리.
2. **TP6G6B5-02**(F-1580, scripts/test/prod-edge.test.ts:141 · scripts/prod-lib.mjs checkNginxConf): 미리보기(엑셀 올리기) 위치의 proxy_pass를 `return 404`로 바꾼 설정도 검사를 통과한다. checkNginxConf(기동 검사)가 그 위치가 API 업스트림으로 proxy_pass 하는지 · 101 MiB 제한 · 일반 API 위치는 기존 2 MiB 제한인지 확인하게 하고, 깨진 설정(return 404 · 다른 업스트림 · 제한 누락)마다 실패하는 시험을 더한다. **실제 nginx를 띄워 100 MiB 멀티파트를 보내는 시험은 하지 않는다**(메모리 · 환경 — 조정자가 G7 운영 묶음으로 넘김).
3. **TP6G6B5-03**(F-1388 BH-settings-088, apps/web/src/pages/settings/UserPanel.tsx:629): 기관 인증 방식이 'SSO만'이면 사용자 등록 안내가 임시 비밀번호 발급이 아니라 '시스템 비밀번호를 만들지 않는다' 안내여야 한다. 문구는 목업 그대로(`grep -n "BH-settings-088" docs/impl/trace/behaviors/settings.json` · docs/ux/mockups/assets/app.js 해당 분기). 단위 시험(SSO만 · 로컬 허용 두 경우) + 기존 사용자 등록 E2E에 SSO만 사례 단언(설정은 API로 — DB 직접 insert 금지, 끝나면 원래 방식으로 되돌림). 시험 이름에 TP6G6B5-03 · BH-settings-088.

## 제출(G1 — 수정 회차)
`npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run <바꾼 web 시험> scripts/test/prod-edge.test.ts` · E2E 바꾼 파일 하나만(5GB 이상, `npm run e2e:db:reset -- --snapshot` 뒤) · 바꾼 파일 커버리지 80% — 명령마다 통과 · 실패 · 건너뜀 + 시작 직전 메모리. 커밋 후 `worker_done`(항목별 · RED 증거 · 시험 수 · 지시 위반 자진 보고). 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 1 · G6 보강.
