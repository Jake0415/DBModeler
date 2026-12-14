# T-P4-G4F8 리뷰

## 리뷰 1 (gpt-6.2-sol · medium) — 통과 · 중간 2 · 낮음 1(→ F-1477 ~ F-1479)
```
• 치명 0 · 높음 0 · 중간 2 · 낮음 1
  [TP4G4F8-01] 중간 · vitest.config.ts:13 · main의 render.tsx 캐시에 다른 worktree의 api-client 경로가 남아 있다. 다만
  Vitest 5.1.2는 캐시 키에 루트와 모듈 ID를 포함하며 두 체크아웃의 캐시 키도 달랐다. main 캐시에 외부 경로가 기록된 당시
  의 의존성 해석 경로를 확인하고 원인 설명을 고친다.
  [TP4G4F8-02] 중간 · spikes/collab-pin/vitest.config.ts:6 · 독립 실행 시 여전히 루트 junction을 통해 공용
  node_modules/.vitest-cache를 쓴다. 스파이크에도 체크아웃 내부 캐시 경로를 지정하고 회귀 검사에 포함한다.
  [TP4G4F8-03] 낮음 · scripts/test/vitest-module-cache.test.ts:20 · Windows에서 체크아웃이 C:이고 캐시가 D:이면
  relative()가 절대 경로를 반환해 두 단언이 모두 통과한다. 기대 경로인 <체크아웃>/.vitest-cache와 직접 비교한다.
  Vitest 5.1.2의 타입과 구현에서 fsModuleCachePath 적용을 확인했다. 기본·느린·통합 설정은 체크아웃 내부 경로로 해석됐다.
  테스트는 실행하지 않았다.
```

## 수정 1 재리뷰 1 (gpt-6.2-sol · medium) — 통과 · 중간 1(→ F-1481)
```
• 치명 0 · 높음 0 · 중간 1 · 낮음 0
  병합 판정 · 통과. G4 7회차 URL 오류는 재현되지 않았고, F-1479 캐시 경로 테스트 4개는 루트와 scripts/에서 모두 통과했다.
  [TP4G4F8-R101] 중간 · 후속 · vitest.config.ts:15, vitest.integration.config.ts:7
  file:이 아닌 URL을 가정하고 scripts/에서 경로 계산을 재현하니 캐시와 패키지 별칭이 scripts/ 기준으로 잡혔다. 이 분기에
  서도 설정 파일이 속한 체크아웃 루트를 기준으로 삼도록 권고한다.
  검증 환경 · 기본 forks는 spawn EPERM으로 실행이 막혔다. threads로 실행한 13개 중 11개가 통과했고, Allure 2개는 임시 폴
  더 생성 권한 오류로 실패했다.
```
