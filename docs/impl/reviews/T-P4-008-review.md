# T-P4-008 리뷰

## 리뷰 1(gpt-6.2-sol · medium)

```
• 치명 0 · 높음 7 · 중간 3 · 낮음 0
  [TP4008-01] 높음 · e2e/behaviors/p4-008-excel-import.spec.ts:169 — BH-excel-import-033은 미확인 열을 기존 설명에 덧
  붙이는 동작입니다. 시험은 설명 열을 뺀 파일에서 비고가 빈 설명을 채우는지만 확인하므로 기존 설명을 덮어써도 통과합니
  다. 설명과 비고를 함께 넣고 기본 선택에서는 기존 설명만, 선택 변경 후에는 두 값 모두 남는지 확인하세요.
  [TP4008-02] 높음 · e2e/behaviors/p4-008-excel-import.spec.ts:205 — BH-excel-import-075의 도메인명 변경 표시 실패는
  사양과 일치하는 기대입니다. 서버는 계산된 이름을 저장하지만 fixed에는 직접 편집한 길이만 기록합니다. 계산된 이름과
  영문약어명 끝자리의 이전 값·새 값을 모두 표시하고, 현재 파일에 없는 약어도 시험에 넣으세요. 근거는 행 정의와 excel-
  import.html:380입니다.
  [TP4008-03] 높음 · e2e/behaviors/p4-008-excel-import.spec.ts:228 — BH-excel-import-076에서 이름을 고친 뒤 T-UNKWORD
  사유에 미등록 단어가 빠지는 것은 제품 결함입니다. 행 정의와 목업 357행은 미등록 단어명을 요구합니다. 이름 수정 재판
  정에서 분해 결과를 보존하고, 미등록 오류와 선행 승인 보류를 독립 사례로 나눠 첫 실패 뒤에도 약어 재계산과 보류를 확
  인하세요.
  [TP4008-04] 높음 · e2e/behaviors/p4-008-excel-import.spec.ts:118 — MD-38은 검증 진행률과 취소를 요구합니다. 시험은
  검증 시작에서 결과 검토로 바로 넘어가므로 진행률과 취소 버튼이 사라져도 통과합니다. 검증 응답을 제어해 진행률 표시와
  취소 후 열 매핑 복귀를 확인하세요.
  [TP4008-05] 높음 · e2e/behaviors/p4-008-flow.spec.ts:136 — MD-37에서 상태 건수·처리 항목 수·평균 처리 시간은 레이블
  이나 보조 문구만 확인합니다. Admin은 continue로 빠져 집계 데이터가 전혀 표시되지 않아도 통과합니다. 알려진 문서로 실
  제 집계값과 기간 필터 결과를 확인하고, Admin의 문서 가시 범위에 따른 기대값도 명시하세요.
  [TP4008-06] 높음 · e2e/behaviors/p4-008-flow.spec.ts:106 — MD-42는 등록한 후보의 세트 귀속과 해당 모델 속성의 ‘후보
  대기’를 요구합니다. 시험은 발생 위치 이름으로 찾은 후보 유형과 모델 상단의 합계만 확인합니다. 정확한 후보명·세트·속
  성 ID를 확인하고, 빙글코드 속성 자체에 대기 상태가 표시되는지 단언하세요.
  [TP4008-07] 높음 · e2e/behaviors/p4-008-flow.spec.ts:86 — MD-56은 선택 또는 필터에 해당하는 행만 넘겨 ②에서 바로 분
  석해야 합니다. ents 존재와 안내 띠만 검사하므로 같은 엔터티의 다른 행을 넘겨도 통과합니다. term-wizard.spec.ts:300의
  기존 E2E를 활용해 다른 행이 있는 데이터에서 rows, ② 진입, 실제 포함 행을 확인하세요.
  [TP4008-08] 중간 · e2e/behaviors/dictionary-g6b08.spec.ts:760 — F-1277의 복사 직후 단언은 분석 완료 뒤로 옮겨져 강화
  됐습니다. 다만 같은 페이지의 networkidle은 새 분석 완료를 보장하지 않고, 재입력 후 원본과 다르다는 검사만으로는 빈
  값도 통과합니다. 새 분석의 완료 표시
```

- 높음 7건 → 수정 1(T-P4-008-fix1). 중간 08 → F-1299. 중간 09 · 10은 갈무리에서 잘려 재리뷰에서 다시 받는다.
- 작업자가 보고한 제품 결함 · 기능 없음 행 → F-1300 ~ F-1303(002 · 003 · 005 · 303), 판단 필요 2건 → [D-125](../decisions/D-125-p4-008-rows.md).

## 재리뷰 1(gpt-6.2-sol · medium) — deed62df

```
• 치명 0 · 높음 3 · 중간 1 · 낮음 0
  T-P4-008 재리뷰에서 deed62df의 변경분과 이전 지적 TP4008-01~07을 정적으로 대조했습니다. git diff --check는 통과했고,
  Playwright는 실행하지 않았습니다.
  • [TP4008-01] 고침. 기본 선택에서 기존 설명만 남고, ‘설명에 덧붙이기’를 선택하면 기존 설명 뒤에 비고가 붙는지 확인합니
    다. p4-008-excel-import.spec.ts:224 (e2e/behaviors/p4-008-excel-import.spec.ts#L224)
  • [TP4008-02] 일부 · 중간, 후속. 약어 열이 없는 파일로 도메인명의 변경 표시를 검사합니다. 약어는 상세 행 전체에서 _V91
    과 _V93을 찾으므로 두 값의 위치가 뒤바뀌거나 접미사 뒤에 문자가 붙어도 통과합니다. BH-excel-import-075에 맞춰 이전 값
    과 보정 값의 각 칸에서 접미사를 확인해야 합니다. p4-008-excel-import.spec.ts:257 (e2e/behaviors/p4-008-excel-
    import.spec.ts#L257)
  • [TP4008-03] 고침. 미등록 오류와 선행 승인 보류를 독립 시험으로 나눴습니다. 첫 시험은 T-UNKWORD와 미등록 단어가 포함된
    사유를 확인하고, 두 번째는 보류 사유와 재계산된 약어를 확인합니다. p4-008-excel-import.spec.ts:270 (e2e/behaviors/p4-
    008-excel-import.spec.ts#L270)
  • [TP4008-04] 고침. 50% 진행률, 현재 검증 단계, 취소 안내와 열 매핑 복귀를 단언합니다. 새 시험의 타이밍 문제는 아래
    TP4008-R1에 남겼습니다. p4-008-excel-import.spec.ts:130 (e2e/behaviors/p4-008-excel-import.spec.ts#L130)
  • [TP4008-05] 일부 · 높음. 기간별 상태 건수와 항목 수, 신청자별 집계, Admin의 0건 빈 상태를 확인합니다. MD-37의 평균 처
    리 시간은 여전히 끝난 문서 n건 기준만 검사하므로 화면이 잘못된 평균값을 표시해도 통과합니다. 경과 시간을 알 수 있는
    문서로 표시값을 단언해야 합니다. p4-008-flow.spec.ts:204 (e2e/behaviors/p4-008-flow.spec.ts#L204) · MD-37 (docs/spec/
    da-feature-spec/30-metadata-design.md#L190)
  • [TP4008-06] 일부 · 높음. 정확한 후보명, 발생 위치의 속성·엔터티 ID, 빙글코드 행의 후보 표시를 확인합니다. /
    candidates?area=…는 발생 위치를 영역으로 거르므로 MD-42가 요구하는 사전 세트 귀속은 검증하지 못합니다. 후보가 해당 모
    델의 사전 세트에 등록됐는지 확인할 근거가 필요합니다. p4-008-flow.spec.ts:258 (e2e/behaviors/p4-008-
    flow.spec.ts#L258) · MD-42 (docs/spec/da-feature-spec/30-metadata-design.md#L157)
  • [TP4008-07] 고침. 선택 행과 현재 필터 경로에서 rows, ② 단계 직행, 실제 포함 행과 같은 엔터티의 제외 행을 확인합니다.
    p4-008-flow.spec.ts:89 (e2e/behaviors/p4-008-flow.spec.ts#L89)
  [TP4008-R1] 높음 · MD-38 취소 시험에서 리비전 경합. 새 시험은 GET 응답만 reading으로 바꾸고 실제 워커는 계속 실행합니
  다. GET 이후 취소 요청 전에 워커가 완료되면 서버 리비전이 올라가고, 취소 요청은 이전 리비전을 보내 정상 제품에서도 거절
  될 수 있습니다. 진행 중 응답과 취소 요청이 같은 검증 상태를 보도록 제어해야 합니다. p4-008-excel-import.spec.ts:132
  (e2e/behaviors/p4-008-excel-import.spec.ts#L132) · 워커 완료 처리 (apps/worker/src/jobs/dict-batch.ts#L352) · 취소 리비
  전 검사 (apps/api/src/dict-batch/dict-batch.service.ts#L595)
  expect.soft는 실패를 기록한 뒤 후속 단언을 실행하므로 해당 단언의 실패 판정은 유지됩니다. 작업자가 보고한 제품 결함 자
  체는 건수에서 제외했습니다. TP4008-09·10은 제공된 기록에서 내용을 확인할 수 없어 복원하지 못했습니다.
```

- 05 일부 · R1(회귀) → 수정 2. 06 세트 귀속은 계약 칸이 없어 [D-126](../decisions/D-126-p4-wave2.md) ② → F-1311. 02(중간) → F-1310. 제품 결함 실패 4건(033 · 075 · 076a · MD-42)은 002 · 003 · F-1312로.

## 재리뷰 2(gpt-6.2-sol · medium) — dab9eb3b

```
• 치명 0 · 높음 1 · 중간 1 · 낮음 0
  • TP4008-R1 · 일부. Windows에서 worker를 종료한 뒤 검증을 시작하고, 취소 API의 200과 discarded, 화면의 열 매핑 복귀를
    확인한다. 정상 경로에서는 worker를 다시 띄운다. 재기동 도중 시험이 시간 초과되면 종료 훅이 새 worker를 놓칠 수 있다.
    취소 단언 (e2e/behaviors/p4-008-excel-import.spec.ts:148) · 재기동 (e2e/behaviors/p4-008-excel-import.spec.ts:156)
  • TP4008-05 · 고침. 반려 문서의 createdAt부터 doneAt까지 실측해 DA와 기관 담당자의 기간별 기대 평균을 계산한다. 화면 표
    시와 API의 평균 밀리초 및 종료 문서 수를 확인한다. G6는 E2E 파일을 순차 실행하고 이 파일은 시작 시 DB를 복원하므로,
    다른 시험이 같은 기간에 만든 문서가 집계에 섞이는 경로는 확인되지 않았다. 처리 시간 측정 (e2e/behaviors/p4-008-
    flow.spec.ts:209) · 화면·API 단언 (e2e/behaviors/p4-008-flow.spec.ts:235) · G6 러너 (scripts/trace-runner.mjs:100) ·
    순차 실행 설정 (playwright.config.ts:57)
  [TP4008-R2a] 높음 · e2e/behaviors/p4-008-excel-import.spec.ts:156
  재기동한 자식 프로세스는 준비 완료 후에야 worker에 저장된다. 그 전에 시험의 150초 제한이 끝나면 afterAll은 null을 받아
  DB 복원으로 넘어간다. 새 worker가 이후 준비에 성공하면 시작 실패 처리도 실행되지 않아, 다음 G6 시험이 같은 DB에서 검증
  을 시작할 때 남은 worker가 작업을 가져갈 수 있다. 자식 프로세스를 생성 즉시 정리 훅에서 접근할 수 있게 등록하고, 시간
  초과 시 종료를 확인한 뒤 DB를 복원해야 한다. G6는 파일별 시험이 같은 관문 DB를 순차 사용한다. [종료 훅]
  [TP4008-R2b] 중간 · 후속 · e2e/behaviors/p4-008-excel-import.spec.ts:132
  Windows 외 환경에서는 stopImportWorker가 SIGTERM을 보낸 직후 반환한다. worker는 비동기 정리를 거쳐 큐 소비를 멈추므로,
  그 사이 검증 작업을 가져가면 MD-38의 취소 경합이 재발할 수 있다. 검증 요청 전에 자식 프로세스 종료를 확인하면 이 경합을
  닫을 수 있다. 종료 대상은 해당 파일이 띄운 자식 PID로 한정된다. 종료 헬퍼 (e2e/fixtures/import-worker.ts:39) · worker
  종료 순서 (apps/worker/src/runtime.ts:131)
  dab9eb3b를 정적 검토했다. 커밋에 MD-38 3회 통과와 MD-37 통과가 기록돼 있으며, 이번 리뷰에서 E2E를 재실행하지 않았다.
```

- R2a(회귀, 높음) → 수정 3(high). R2b(중간) → F-1316.

## 재리뷰 3 — 7905baef · gpt-6.2-sol high

```
• 치명 0 · 높음 1 · 중간 1 · 낮음 0
  TP4008-R2a · 일부 · 높음. 준비 대기 중 이미 생성된 worker는 onSpawn으로 등록되고, 종료를 확인한 뒤 DB 복원이 시작됩
  니다. 두 경로에서는 worker가 살아 있는 상태로 DB 복원이 시작될 수 있습니다. import-worker.ts (/C:/Users/ysh/orca/
  workspaces/DBModeler/t-p3-107/e2e/fixtures/import-worker.ts:18)
  • 정리 시작 뒤 재기동. 정리 훅은 spawned를 한 번만 복사해 기다립니다. 그 뒤 재기동이 이어지면 worker:install과 spawn
    이 먼저 실행되고, track은 종료를 요청한 뒤 exit를 기다리지 않습니다. 재기동 진입점에서 closing을 확인해 설치 전에
    중단해야 합니다. p4-008-excel-import.spec.ts (/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/e2e/behaviors/p4-
    008-excel-import.spec.ts:26) · import-worker.ts (/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/e2e/fixtures/
    import-worker.ts:10)
  • 종료 실패. taskkill이 실패하고 종료 대기가 오류를 던져도 Playwright 1.65.2는 다음 afterAll을 실행합니다. DB 복원
    훅이 worker 종료 확인에 성공한 경우에만 진행하도록 연결해야 합니다. workerProcessEntry.js (/C:/Users/ysh/orca/
    workspaces/DBModeler/t-p3-107/node_modules/playwright/lib/worker/workerProcessEntry.js:1775) · scenario-db.ts (/
    C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/e2e/fixtures/scenario-db.ts:215)
  [TP4008-R3a] 중간 · 후속 — 종료 대기 함수의 기본 15초 제한에 taskkill 실행 시간은 포함되지 않습니다. Windows 외 환경
  에서는 7.5초 후 SIGKILL을 보내고 다시 최대 15초를 기다립니다. 종료 요청부터 exit 확인까지 하나의 제한 시간을 적용해
  야 합니다. import-worker.ts 
  taskkill /T /F는 이 테스트 파일이 생성해 등록한 자식 PID를 대상으로 호출됩니다. 위 세 경로는 Playwright의 훅 실행 코
  드와 모의 프로세스로 확인했습니다. 실제 MD-38 E2E는 재실행하지 않았습니다.
```

- R2a 일부(높음) → 수정 4(high, [지시서](../specs/T-P4-008-fix4.md)). 조정자 원인 점검: 시험 고정물 수명 주기 경계 사례(사양 · 계약 문제 아님) — 두 경로만 닫고, 재리뷰 4에서도 새 높음이면 조정자 결정. R3a(중간) → F-1320(수정 4에서 함께 고치면 닫음). 작업자가 import 한 줄을 sed -i로 바꿈(규칙 위반, 결과는 Edit와 같음) — 수정 4 지시서에 다시 금지.

## 재리뷰 4 — 7636b143 · gpt-6.2-sol high

```
• 치명 0 · 높음 0 · 중간 1 · 낮음 0
  T-P4-008 재리뷰 4 통과. 커밋 7636b143에 후속 지적 1건이 있습니다.
  • TP4008-R2a · 고침. 정리가 시작된 뒤에는 worker:install과 spawn 직전에 재기동을 차단합니다. 정리 훅은 등록된 worker가
    모두 종료될 때까지 기다립니다. 종료 확인이 실패하면 같은 afterAll에서 오류를 보고하고 DB 복원을 건너뜁니다.
    beforeRestore를 넘기지 않는 호출의 초기화·복원 순서와 오류 처리는 기존과 같습니다. import-worker.ts:17 (/C:/Users/
    ysh/orca/workspaces/DBModeler/t-p3-107/e2e/fixtures/import-worker.ts:17) · p4-008-excel-import.spec.ts:34 (/C:/Users/
    ysh/orca/workspaces/DBModeler/t-p3-107/e2e/behaviors/p4-008-excel-import.spec.ts:34) · scenario-db.ts:226 (/C:/Users/
    ysh/orca/workspaces/DBModeler/t-p3-107/e2e/fixtures/scenario-db.ts:226)
  • TP4008-R3a · 고침. Windows의 taskkill 실행과 비 Windows의 SIGKILL 이후 대기에 모두 같은 종료 시한의 남은 시간을 적용
    합니다. import-worker.ts:64 
  [TP4008-R4a] 중간 · 후속 · scenario-db.ts:251. 종료를 확인하지 못해도 DB 잠금
  다음 시험 파일의 beforeAll이 같은 DB를 다시 만들 때 그 worker가 재접속해 후속 시험에 영향을 줄 수 있습니다. 이번 수정
  전에도 종료 실패 뒤 잠금이 해제되던 경로입니다. 현재 실행의 관문은 Playwright의 비정상 종료 코드를 실패로 집계합니다.
  후속으로는 종료를 확인하지 못한 DB를 다음 시나리오에서 사용하기 전에 실행을 중단하는 처리가 필요합니다. 잠금 해제 (/C:/
  Users/ysh/orca/workspaces/DBModeler/t-p3-107/e2e/fixtures/scenario-db.ts:251) · 다음 파일의 초기화 (/C:/Users/ysh/orca/
  workspaces/DBModeler/t-p3-107/e2e/fixtures/scenario-db.ts:196) · 관문 판정 (/C:/Users/ysh/orca/workspaces/DBModeler/t-
  p3-107/scripts/trace-runner.mjs:113)
  git diff --check를 통과했고, 모의 worker와 DB로 재기동 차단, 복원 생략, 잠금 해제, 종료 시한을 확인했습니다. 실제 E2E는
  재실행하지 않았습니다.
```

- **통과** — R2a · R3a 고침. R4a(중간) → F-1323. main 병합 6a4ccebc. 남은 E2E 실패 3(033 · 075 · 076)은 제품 결함: 075 · 076은 002 · 003 병합 뒤 확인, 033은 T-P4-101 계약 뒤.
