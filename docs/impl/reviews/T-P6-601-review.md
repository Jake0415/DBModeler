# T-P6-601 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 커밋 bf78b6eb)

치명 0 · 높음 1 · 중간 2 · 낮음 0

**[TP6601-01] 높음 · `vitest.config.ts:15` · `vitest.integration.config.ts:7`**

- 문제 · Vite의 기본 `bundle` 로더는 CommonJS 설정에서 통째로 전달한 `import.meta`를 `{}`로 바꾼다. F-1481에서 고치려던 설정 파일 기준 경로가 사라져 실행 위치로 폴백한다. `D:\project\DBModeler`에서 worktree의 설정을 절대 경로로 지정해 로드하니 두 설정 모두 main의 `.vitest-cache`를 반환했고, 통합 설정의 `@neodb/db` 별칭도 main을 가리켰다. F-1481의 체크아웃 분리 요건을 위반한다.
- 고칠 방향 · `import.meta.url`과 `import.meta.dirname`을 호출부에서 직접 읽어 전달한다. 다른 체크아웃에서 절대 경로로 설정을 로드해 캐시와 별칭이 설정 파일 쪽을 가리키는지 검증한다.

**[TP6601-02] 중간 · `scripts/playwright-reporters.mjs:110`**

- 문제 · Windows의 `/inheritance:r`은 상속된 ACE만 제거하고, `/grant:r`은 지정 계정의 명시적 허용 권한만 교체한다. 기존 빈 파일에 다른 계정이나 그룹의 명시적 읽기 권한이 있으면 `icacls`가 성공해도 그 권한이 남은 채 비밀을 기록한다. 현재 시험은 빈 파일에 별도 ACE를 부여하지 않아 F-630의 이 경우를 놓친다. [Microsoft `icacls` 문서](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/icacls)
- 고칠 방향 · 비밀을 쓰기 전에 파일의 DACL을 현재 계정만 허용하도록 설정하고, 다른 주체의 명시적 읽기 ACE가 있는 기존 빈 파일로 검증한다. 권한 설정 실패 시 기록을 중단하는 처리는 적절하며, 오류 경로에서 생성된 비밀 값을 출력하는 코드도 발견하지 못했다.

**[TP6601-03] 중간 · `scripts/allure-vitest-dom-safe.mjs:63`**

- 문제 · F-853의 DOM 축약은 재현 사례에서 동작한다. 다만 관문에서 일반 `JSON.stringify`도 호출마다 스택을 캡처한다. DOM 없는 객체를 10만 번 직렬화한 점검에서 캡처는 10만 번 발생했지만, F-800 시험이 읽는 `stackCheckCount()`는 0이었다. 이 시험은 스택 생성 횟수 대신 스택을 문자열로 읽고 판별한 횟수를 세므로 비용 회귀를 잡지 못한다.
- 고칠 방향 · Allure 직렬화 진입점에 호출 문맥을 표시해 일반 직렬화의 스택 수집을 피하고, F-800 시험에서 실제 캡처 횟수를 검증한다.

`main...bf78b6eb`에서 `trace-check`·`trace-test`의 통과 조건이나 시험 층을 낮춘 변경은 발견하지 못했다. F-852는 `0`·`abc`를 거부하고 빈 값은 폴백한다. F-1559는 CRLF 중복 키를 잡았고, F-255는 종료 128과 stdout이 함께 주어져도 오류로 중단했다.

기존 처리 근거도 확인했다. F-1479는 경로를 직접 비교하며, F-650은 같은 판과 해시를 다시 넣을 때 건너뛰는 분기가 있다. F-854·F-633·F-1420은 작업 범위 밖이고, F-1722·F-1723은 E2E 단언이 필요하다. F-397은 테스트 별칭만으로 worktree의 typecheck·dev 링크 문제까지 해결할 수 없어 보류가 타당하다.

읽기 전용으로 설정 로드와 개별 동작을 확인했다. 전체 Vitest·Playwright·G6 및 Windows ACL 실동작 시험은 실행하지 않았다.
- 조정자 판정: 높음 1(TP6601-01) → 수정 1(도구 작업 — 수정 2회까지). 중간 02 · 03 → F-1739 · F-1740.

## 재리뷰 1 (gpt-6.2-sol · medium, 커밋 8157424c) — 통과(막는 지적 없음)

치명 0 · 높음 0 · 중간 1 · 낮음 1

**TP6601-01 해결.** 두 설정 파일이 `import.meta.url`과 `import.meta.dirname`을 직접 읽어 전달합니다. 메인 체크아웃을 작업 디렉터리로 두고 실제 Vite `bundle` 로더로 두 설정을 불러온 결과, 캐시와 패키지 별칭이 모두 `t-p3-108`을 가리켰습니다. 두 위치 정보가 모두 없을 때 오류가 발생하는 것도 확인했습니다.

- **[TP6601-RR1-01] 중간 · 후속 · [scripts/test/vitest-config-loader.test.ts:39](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-108/scripts/test/vitest-config-loader.test.ts:39)** 회귀 시험은 로더가 반환한 경로를 부모 프로세스에서 `resolve()`합니다. 부모 프로세스가 체크아웃 루트에서 실행되면 `.vitest-cache` 같은 상대 경로도 기대값과 일치해 시험을 통과할 수 있습니다. 반환값이 절대 경로인지 먼저 확인하거나, 반환값을 기대 절대 경로와 직접 비교하세요.
- **[TP6601-RR1-02] 낮음 · 후속 · [scripts/test/vitest-config-loader.test.ts:31](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-108/scripts/test/vitest-config-loader.test.ts:31)** 로더 회귀 시험의 추적 ID가 `describe` 제목에만 있습니다. 프로젝트의 추적 규칙에 맞춰 각 `it` 제목에 `[F-1481][TP6601-01]`을 넣으세요. [작업 에이전트 공통 규칙](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-108/docs/impl/roles/_common.md:25)

`bf78b6eb...8157424c` 범위의 `git diff --check`가 통과했습니다. Vitest 스위트는 직접 재실행하지 않았습니다.
- 조정자 판정: 통과 · 중간 1 · 낮음 1 → F-1741 · F-1742. 병합.
