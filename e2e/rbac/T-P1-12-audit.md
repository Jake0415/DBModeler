# T-P1-12 권한 감사

**G1 실패.** 권한표 826칸 중 28칸을 실행해 11칸이 일치했고 17칸이 불일치했다. 결재 행위 112행에는 연결할 API가 없었다. 검사 코드 커밋은 `e7d6afed3dafaaa666670c13c32c5a4e019fa249`이다.

## 분모

| 기준표 | 전체 | 실행 | 통과 | 실패 | 표면 없음 |
|---|---:|---:|---:|---:|---:|
| perms | 826칸 · 권한 31종 | 28 | 11 | 17 | 798 |
| acts | 112행 · 사례 8종 | 0 | 0 | 0 | 112 |

| 단계 | 표면 | 권한별 칸 수 | 합계 |
|---|---|---|---:|
| P1 | 연결 | `audit.view` 14 (통과 11 · 실패 3), `users` 14 (실패 14) | 28 |
| P2 | 없음 | `model.view` 42, `model.edit` 42, `area.create` 42, `area.info` 42, `area.manage` 14, `model.submit` 42, `out.export` 42, `dict.view` 14, `dict.request` 14, `type.std` 14, `type.add` 14, `type.map` 42, `appr.da` 42, `appr.biz` 42, `appr.final` 42, `appr.viewall` 42, `settings` 14 | 546 |
| P3 | 없음 | `cand.decide` 14, `dict.publish` 14, `dict.purge` 14, `dict.group` 14, `dict.common` 14, `excel.viewall` 14, `type.request` 42, `rules.edit` 14 | 140 |
| P4 | 없음 | `admin.confirm` 14 | 14 |
| P5 | 없음 | `dbcat.view` 42, `dbcat.collect` 42, `dbcat.source` 14 | 98 |

`users`는 OpenAPI 목록 조회에 P1 목업의 ‘사용자 · 역할’ 버튼 계약을 연결했다. 실제 설정 화면에 버튼이 없고 제목과 내용 자리만 표시된다. 두 권한의 표면과 전체 행 배정은 [연결표](surface-map.json)에 있다.

| 결재 사례 | 단계 | 표면 | 미실행 |
|---|---|---|---:|
| `da:model:ERP:req=tmod` | P2 | 없음 | 14 |
| `da:model:ERP:req=tmulti` | P2 | 없음 | 14 |
| `da:model:ERP:req=tmulti:selfOff` | P2 | 없음 | 14 |
| `final:model:ERP:req=tmod,da=tda` | P2 | 없음 | 14 |
| `final:dict:req=town2,da=tda` | P2 | 없음 | 14 |
| `biz:model:ERP:req=tmod,da=tda` | P2 | 없음 | 14 |
| `biz:model:RQMS:req=tmodin,da=tda2` | P2 | 없음 | 14 |
| `final:model:RQMS:req=tmodin,da=tda2` | P2 | 없음 | 14 |

## 불일치 17칸

worktree의 시드와 스냅샷 준비 후 `npm run e2e -- --workers=1 e2e/rbac/permissions.spec.ts --grep "<계정> · <권한>"`으로 해당 칸을 실행한다. 아래 각 계정과 권한의 대상은 기준표의 `-`이다.

| 계정 | 권한 | 기대 | 실제 | 확인 경로 |
|---|---|---|---|---|
| texp | `audit.view` | 403 · 기한 만료 이유 | 401 · `AUTH_REQUIRED`. 로그인에서 기한 만료 이유 안내 | `GET /api/v1/audit/events` |
| tstop | `audit.view` | 403 · 사용 중지 이유 | 401 · `AUTH_REQUIRED`. 로그인에서 사용 중지 이유 안내 | `GET /api/v1/audit/events` |
| tdatmp | `audit.view` | 2xx · 감사 로그 화면 | 403 · `SESSION_PASSWORD_CHANGE_REQUIRED`, 로그인으로 이동 | `GET /api/v1/audit/events` · `/audit` |
| tadm | `users` | 2xx · ‘사용자 · 역할’ 버튼 표시 | API 성공. ‘설정’ 제목만 표시되고 버튼 없음 | `GET /api/v1/users` · `/settings#users` |
| tda, tda2, tmod, tmodin, town, town2, taud, tview, tmulti, tbiz (10칸) | `users` | 403 · 역할 이유, 버튼 숨김 · 직접 열면 403 안내 | API 403 · `FORBIDDEN`. 버튼은 숨김. 직접 열면 ‘설정’ 제목이 표시되고 403 안내 없음 | `GET /api/v1/users` · `/settings#users` |
| texp | `users` | 403 · 기한 만료 이유 | 401 · `AUTH_REQUIRED`. 로그인에서 기한 만료 이유 안내 | `GET /api/v1/users` |
| tstop | `users` | 403 · 사용 중지 이유 | 401 · `AUTH_REQUIRED`. 로그인에서 사용 중지 이유 안내 | `GET /api/v1/users` |
| tdatmp | `users` | 403 · 역할 이유, 버튼 숨김 · 직접 열면 403 안내 | 403 · `SESSION_PASSWORD_CHANGE_REQUIRED`, 로그인으로 이동 | `GET /api/v1/users` · `/settings#users` |

## 직접 접근과 추적 ID

- 감사 로그 역할 거부 4칸에서 메뉴 숨김, 주소 직접 입력 시 403 안내, 직접 API 403 및 역할 이유를 확인했다.
- 변경 전용 세션 별도 시험에서 `tdatmp`를 로그인하면 비밀번호 변경 화면이 열리고, 두 API는 403과 변경 필요 이유를 반환하며, 두 주소 직접 입력은 로그인으로 이동했다. 결재·신청 표면은 미구현이라 R-05 전체 확인은 남았다.
- `texp`와 `tstop`은 두 화면의 직접 주소에서 로그인으로 이동했다. 로그인 401 응답과 화면에는 사유가 있었고 이후 API는 401과 로그인 필요 이유를 반환했다.
- P1에 연결된 두 권한은 대상이 `-`인 전역 권한이다. 시스템 범위 밖 주소, 범위 사유에 따른 흐리게 표시, 단축키·오른쪽 클릭 동작, 권한 회수 전후 세션은 실행 범위에 포함된 케이스가 없었다.
- R-15는 `town` · `town2` · `taud`의 감사 로그 API 및 화면 허용을 확인했다. R-04의 `type.std` · `type.add` · `type.map`(P2), `dict.group` · `dict.purge`(P3)는 OpenAPI 요청이 없어 미실행이다.

## G1 실행

- `worktree-env.ps1 -Seed -TestAccounts`와 `npm run e2e:db:reset -- --snapshot` 종료 0. 검사 파일 시작에 TEMPLATE 복원을 등록했다. 최초 Docker 접근이 거부돼 권한 상승으로 재시도했다.
- `npm run lint` 및 E2E 시험 파일 별도 TypeScript 검사 종료 0.
- `npm run e2e -- --workers=1` 종료 1. 전체 44개 중 27개 통과, 17개 실패, 건너뜀 0, 예상 실패 0. 분모 밖의 변경 전용 세션 별도 시험 1개 통과.
- 추적 실행의 단위 러너는 `apps/web/test/login.test.ts`에서 8분간 응답이 없어 해당 Vitest 워커를 종료했다. 분리한 로그인 단위 시험 42개와 스레드 풀에서 재실행한 전체 단위 시험 1,747개가 모두 통과했다. 최초 추적 실행의 러너 결과는 그대로 기록했다.
- 추적 실행의 통합 러너는 219개 통과, 실패 0, 건너뜀 0. Playwright는 워커 1개에서 직접 실행과 같은 27개 통과, 17개 실패, 건너뜀 0, 예상 실패 0을 기록했다. `trace:test` 종료 1, 러너별 종료 코드는 Vitest 1 · 통합 0 · Playwright 1이다.
- G1 첫 회 `test:record` 종료 1. 전체 기록은 통과 1,958 · 실패 18(권한 칸 17 및 Vitest 워커 오류 1) · 건너뜀 35(중단된 단위 시험의 pending)이다. 지시서의 `docs/*` 쓰기 제한에 맞춰 요약 JSON·Markdown은 이 worktree의 `.trace/t-p1-12-record/docs/impl/test-runs/20261204-1219_T-P1-12_처음`에 저장했다. 원본 러너 결과는 `.trace/runs/2026-12-04T03-19-05-201Z/`에 있다.
- 추적 도구가 `changedDuringRun`을 기록했다. 변경 목록은 모두 Playwright가 만든 `test-results/` 산출물이다. `git check-ignore`가 가운데점이 든 경로를 이스케이프해 반환했고, 감시 코드는 이 출력을 원본 경로 문자열과 비교했다. 실행 전후 `git status`와 시험 커밋 기준 `git diff`는 비어 있었다.
