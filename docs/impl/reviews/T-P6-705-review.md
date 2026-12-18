# T-P6-705 리뷰 기록

## 리뷰 1(Sol medium · 범위 main...db9a8c43)

치명 0 · 높음 1 · 중간 1 · 낮음 0

**[TP6705-01] 높음 · [scripts/prod-lib.mjs:893](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/scripts/prod-lib.mjs:893)**  
F-1893은 준비 확인의 최대 시도 횟수로 `2`를 요구하지만, `checkNginxConf`는 `2` 이상을 허용합니다. 메모리에서 `proxy_next_upstream_tries 2;`를 `3;`과 `20;`으로 각각 바꾸자 둘 다 위반 0건이었습니다. 기존 단언은 유지됐지만 `2`보다 큰 값의 거부를 확인하는 시험이 없습니다. 검사에서 `2`를 요구하고 `3`을 거부하는 시험을 추가하세요. [T-P6-705 사양 2항](D:/project/DBModeler/docs/impl/specs/T-P6-705.md:11)

**[TP6705-02] [참고] 중간 · [scripts/prod-lib.mjs:724](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/scripts/prod-lib.mjs:724)**  
검사기가 `api:4310`을 가진 첫 upstream을 `/api/`용으로 간주합니다. 메모리에서 `neodb_api_ready` 선언을 `neodb_api` 앞으로 옮기자 실제 `proxy_pass` 값이 그대로인데도 준비 확인과 `/api/`에 대해 위반 2건이 나왔습니다. `/api/`의 `proxy_pass`가 지목한 upstream을 찾아 준비 확인용 upstream과 비교하세요.

저장소 설정에서 `/_neodb_ready`는 `max_fails=0`인 전용 upstream을 사용하고, `/api/`와 `/api/healthz`는 기존 upstream을 사용합니다. `/index.html`의 413은 `@too_large`로 연결됩니다. 정적 검사에서 문서 점검 페이지, `/api/`의 503 JSON, `neodb_doc` 한도, `/_neodb_ready`와 `/maintenance.html`의 외부 접근 차단을 확인했습니다. 시간 제한은 `6s`를 통과시키고 `1s`, `5s`, `7s`, `2000ms`, `0`, 누락을 잡았습니다.

**시험 결과**

- `npm run lint`, `git diff --check` 통과.
- `maintenance-page`와 `prod-edge` 합계 **127 통과 · 2 실패 · 23 건너뜀**. 실패 2건은 포트 확인용 자식 프로세스 실행이 `EPERM`으로 차단된 환경 오류입니다. 건너뛴 23건은 컨테이너를 실행하는 시험입니다.
- `compose-prod`와 `prod-run`은 임시 디렉터리 생성이 `EPERM`으로 차단되어 **253건 미실행**입니다.
- 실제 nginx 장애 전환과 즉시 복구는 컨테이너 생성 금지로 재실행을 건너뛰었습니다. 작업자 보고에는 통과로 기록되어 있습니다. `release-bundle`은 여유 메모리 948 MiB로 사양의 7 GB 조건을 충족하지 않아 건너뛰었습니다.

### 판정(조정자)
- TP6705-01(높음 — tries 2 초과 허용, F-1893 미충족)은 막는 실패 → 수정 1(도구 작업 — 2회까지, opus-5-5 medium). TP6705-02(참고 중간) → F-1895. 리뷰어 환경 EPERM으로 못 돌린 시험(포트 · 임시 디렉터리 · 컨테이너 · release-bundle)은 작업자 보고 결과로 보고 G6에서 다시 확인.

## 재리뷰 1(Sol medium · 범위 db9a8c43..f0f9f4bd)

치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

**TP6705-01 고침.** `f0f9f4bd`에서 `/_neodb_ready`의 `proxy_next_upstream_tries`는 `2`만 통과하고, 누락·`0`·`1`·`3`·`20`은 각각 위반 1건으로 판정했습니다. 기존 단언이 유지됐으며, 이전 조건을 메모리에서 복원하자 새 회귀 시험이 `3`에서 위반을 놓쳐 예상대로 실패했습니다. [검사 코드](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/scripts/prod-lib.mjs:894) · [회귀 시험](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/scripts/test/maintenance-page.test.ts:265)

- **Vitest** 128 통과 · 2 실패 · 23 건너뜀. 실패 2건은 샌드박스의 자식 프로세스 생성 차단(`EPERM`)으로 포트 확인 중 발생했습니다. Docker가 필요한 23건은 실행에서 제외했습니다.
- **ESLint 및 `git diff --check`** 통과.

### 판정(조정자)
- 통과 → 병합. 리뷰어 환경 EPERM 실패 2 · 건너뜀 23(컨테이너)은 작업자 실행(release-bundle 77 · 실제 nginx)으로 보고 G6에서 다시 확인.
- 병합 20a84e85 · G4 통과(796 파일 · 13366 시험).
