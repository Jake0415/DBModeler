# T-P4-G4F8 수정 1 — G4 7회째 vitest 실패 1파일(G4F8이 만든 회귀)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: qa(시험 설정 — 루트 vitest 설정 · scripts/test 쓰기 허용)
- worktree t-p3-105, 브랜치 Jake0415/t-p4-g4f6(main 315fc275에 병합됨 — 먼저 git checkout -q -B Jake0415/t-p4-g4f8b main 으로 새 브랜치에서 시작).
- 모델 claude-opus-5-5 · medium · 회차 수정 1. 도구 · 운영 작업(수정 2회까지).
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.

## 실패(G4 7회째, main 315fc275 — 다른 시험 10997건은 모두 통과)
```
 FAIL  scripts/test/allure-vitest-dom-safe.test.ts [ scripts/test/allure-vitest-dom-safe.test.ts ]
TypeError: The URL must be of scheme file
 ❯ vitest.config.ts:16:34
     16| export const fsModuleCachePath = fileURLToPath(new URL('./.vitest-cache', import.meta.url));
 ❯ scripts/test/allure-vitest-dom-safe.test.ts:17:1
```

## 고칠 것(RED → GREEN 증거)
1. allure-vitest-dom-safe 시험이 vitest.config.ts를 불러오는 환경에서도 캐시 경로 계산이 깨지지 않게 — 설정 파일 위치를 file: URL에 기대지 않는 방식(예: 설정 파일 디렉터리를 안전하게 얻는 공용 도우미, 또는 import.meta.url이 file:이 아니면 process.cwd() 기준)으로. 결과 경로는 여전히 <체크아웃>/.vitest-cache여야 한다(scripts/test/vitest-module-cache.test.ts 통과 유지).
2. 같은 패턴이 vitest.integration.config.ts에도 있으니 함께.
3. (함께, 낮음 F-1479) scripts/test/vitest-module-cache.test.ts:20 — relative() 대신 기대 경로 <체크아웃>/.vitest-cache와 직접 비교.

## 범위(쓰기 허용)
vitest.config.ts · vitest.integration.config.ts · scripts/test/(vitest-module-cache · allure-vitest-dom-safe).test.ts.

## 금지
apps/* · packages/* · 마이그레이션 · PERMS · 목업 · infra/ · package.json · package-lock.json · main 병합/push.

## 검사(G1)
- npm run typecheck · npm run lint · VITEST_MAX_FORKS=2 npx vitest run scripts/test(release-bundle 제외) · VITEST_MAX_FORKS=2 npx vitest run apps/web/test/mypage-profile.test.ts apps/web/test/mypage.test.ts(G4 6회째 실패 재발 없음). 명령마다 통과 · 실패 · 건너뜀 수.

## 보고 → worker_done
고친 내용 · RED 증거 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 1.
