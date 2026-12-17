# T-P6-603 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, main...8545843a)

치명 0 · 높음 1 · 중간 2 · 낮음 0

**[TP6603-01] 높음 · [scripts/scan-verdict-lib.mjs:50](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-101/scripts/scan-verdict-lib.mjs:50)**  
F-257 ②의 저장소 정규화가 `registry-1.docker.io/postgres:16.4`를 `docker.io/library/postgres:16.4`와 같은 대상으로 처리합니다. 선언 대상이 `postgres:16.4`일 때 이 출처의 보고서는 기준 커밋에서 `not-run`이었지만, `8545843a`에서는 기본·엄격 모드 모두 `pass`였습니다. Docker의 참조 정규화 규칙대로 명시된 `registry-1.docker.io`와 저장소 경로를 보존하고, 이 조합을 거부하는 회귀 시험을 추가하세요. [Docker Distribution 참조 정규화](https://github.com/distribution/reference/blob/v0.6.0/normalize.go#L114-L159)

**[TP6603-02] 중간 · [scripts/scan-verdict-lib.mjs:36](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-101/scripts/scan-verdict-lib.mjs:36)**  
F-257 ③의 공통 검증이 잘못된 참조 `postgres:5000:16.4`를 허용합니다. 경로가 없는 이름에도 포트가 허용되어, 해당 값을 `expected`와 보고서 출처에 넣으면 직접 호출이 `pass`를 반환합니다. 기준 커밋에도 있던 문제입니다. 레지스트리 포트는 뒤에 `/저장소`가 있는 경우에만 허용하고, 이 입력이 `not-run`이 되는지 시험하세요.

**[TP6603-03] 중간 · [scripts/test/scan-images.test.ts:255](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-101/scripts/test/scan-images.test.ts:255)**  
작업자 보고에서 `scan-images.mjs`의 커버리지는 자식 프로세스 미계측으로 0%입니다. 변경 파일별 80%를 요구하는 시험 계획 §2 G1의 충족 근거가 빠져 있습니다. CLI 자식 프로세스의 커버리지를 수집해 결과를 기록하세요. [시험 계획 §2](D:/project/DBModeler/docs/impl/03-test-plan.md:42)

`main...8545843a`의 4개 파일을 검토했습니다. 기존 단언에서 확인한 기대값 변경은 출처 없는 보고서를 `pass`에서 `not-run`으로 바꾼 한 건으로, F-257 ④와 일치합니다. 파일을 쓰지 않는 방식으로 `scan-verdict` 시험 35개를 실행해 기준 코드에서 28개 통과·7개 실패, 리뷰 코드에서 35개 통과를 확인했습니다. CLI 시험의 RED → GREEN은 작업자 보고에 근거하며 이번 세션에서는 재실행하지 않았습니다.

- 조정자 판정: 높음 1(TP6603-01 registry-1.docker.io 거짓 통과 — 이번 정규화의 회귀) → 수정 1(opus-5-5 medium, 도구 작업). 중간 2 → F-1808 · F-1809.

## 수정 1 (opus-5-5 medium, 8545843a..41f4fc32) — 조정자 확인
- canonicalRepo에서 registry-1.docker.io → docker.io 치환 삭제(index.docker.io만 — distribution/reference normalize.go와 같음) + 기본 · 엄격 모드 거부 회귀 시험 5 · canonicalRepo 직접 시험. RED 1 실패 → GREEN 53 통과. 한 줄 회귀 수정이라 재리뷰 생략(조정자가 차이 확인) → 병합.
