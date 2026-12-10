# T-P3-029 리뷰 (gpt-6.2-sol · medium, 대상 aeb985d3)

치명 0 · 높음 4 · 중간 1 · 낮음 2

**T-P3-029 · `aeb985d3` · outcome `failed`**

- **[TP3029-01] 높음 · [model-p3cov.spec.ts:199](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-029/e2e/behaviors/model-p3cov.spec.ts:199)** — BH-ddl-024는 SQL 컨테이너의 표시와 복사 버튼 속성만 확인하므로 빈 미리보기나 복사 실패를 놓친다. 행 사양과 `ddl.html:308–315`에 따라 준비한 테이블의 SQL, 실제 복사 결과, 내려받기 버튼의 이유 툴팁을 단언한다. 확정본 준비는 목업의 권한 판정 순서와 맞는다.
- **[TP3029-02] 높음 · [model-p3cov.spec.ts:283](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-029/e2e/behaviors/model-p3cov.spec.ts:283)** — BH-model-036은 대기 문구와 Esc 뒤 문구 부재만 확인한다. `model.json:507–510`과 `model.html:860,970`에 따라 창이 열린 동안 서버본이 그대로인지, 해소를 확정한 뒤 관계와 FK가 한 번에 저장되는지 확인한다.
- **[TP3029-03] 높음 · [model-g6b02.spec.ts:1230](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-029/e2e/behaviors/model-g6b02.spec.ts:1230)** — BH-model-435 태그가 이름 변경 시험에 붙었고 별도 `fixme`도 속성 추가를 시도한다. `model.json:6068–6071`은 이름·속성·삭제 외 편집을 요구한다. 이름 변경은 BH-model-157로 두고, 목업 `model.html:1265`의 인덱스 추가 같은 편집에서 차단 토스트를 시험한다.
- **[TP3029-04] 높음 · [model-recover-page.test.ts:201](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-029/apps/web/test/model-recover-page.test.ts:201)** — BH-model-034가 단위 시험에 머물렀다. 작업 지시서는 화면에 표시되는 결과의 E2E를 요구하며, 기존 `collab-permissions.spec.ts:467–523`에서 실제 담당 범위 회수와 열린 연결 종료를 재현한다. 브라우저에 미확인 편집을 남긴 상태에서 같은 API를 호출해 복구 사본, 저장 상태, 토스트, 서버 미저장을 확인한다.
- **[TP3029-05] 중간 · [model-p3cov.spec.ts:213](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-029/e2e/behaviors/model-p3cov.spec.ts:213)** — 담당 시스템 복원은 `finally`에 있으나 PATCH 응답을 검사하지 않는다. 파일 종료 시 시드 복원과 별개로 즉시 복원 응답이 200인지 확인한다.
- **[TP3029-06] 낮음 · [model-p3cov.spec.ts:504](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-029/e2e/behaviors/model-p3cov.spec.ts:504)** — BH-model-078·080의 사유는 버튼이 없다고 적었지만 `DictTab.tsx:177`에 비활성 버튼이 있다. 후보 큐 API가 없어 등록을 실행할 수 없다고 적는다.
- **[TP3029-07] 낮음 · [model-p3cov.spec.ts:379](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-029/e2e/behaviors/model-p3cov.spec.ts:379)** — BH-model-190의 사유는 보기 데이터에 숨김 필드가 없다고 적었지만 `view-ops.ts:2,31`에 저장 표현이 있다. 트리 명령이 비활성이고 캔버스에 숨김 상태가 연결되지 않았다고 적는다.

BH-model-055의 엔터티 두 개 준비와 197의 관계 도구 경로는 행 의도에 맞는다. BH-ddl-042·044, BH-model-228·237의 `fixme` 근거를 확인했다. 003·035는 영역 수명주기, 418은 사용자 진입 경로가 빠져 있고, 030은 실제 저장소 실패를 재현할 E2E 준비 경로를 확인하지 못했다. import-excel-006은 서버 파일 처리, 032·429는 공동 편집 병합을 근거로 의도된 차이 후보로 둘 수 있다.

변경은 `e2e/**` 두 파일이며, `model-g6b02`는 태그만 바뀌었다. DB 직접 삽입과 030·031 작업 파일 변경은 없다. 읽기 전용으로 검토했으며 Playwright는 실행하지 않았다.

### 조정자 판정
- D-094 6 기준: 실행되는 시험의 단언 · 태그 정확성 → 막는 실패 = TP3029-01 · 02 · 03 → 수정 1.
- TP3029-04: D-094 덧붙임 1에서 BH-model-034는 unit 유지로 조정자가 결정 → 막지 않음, followup F-912.
- TP3029-05(중간) · 06 · 07(낮음) → followups F-913 · F-914 · F-915.

## 재리뷰 1 (gpt-6.2-sol · medium, aeb985d3..248adb80)

치명 0 · 높음 1 · 중간 0 · 낮음 0

- **TP3029-01 고쳐짐** — DDL 미리보기의 테이블·열 이름, 실제 클립보드 값, 복사 줄 수 토스트, 내려받기 툴팁을 확인한다. 클립보드 비교는 CRLF만 LF로 바꾸고 나머지 문자열을 그대로 비교한다.
- **[TP3029-R1-01] 높음 · `model-p3cov.spec.ts:318` — TP3029-02 남음.** 창이 열려 있을 때는 자식 속성 ID만, Esc 뒤에는 관계 부재만 확인한다. 취소 과정에서 자식 속성만 저장돼도 통과한다. 확정 뒤 관계와 FK 짝은 같은 서버본에서 확인한다. 근거는 재리뷰 지시의 Esc 뒤 서버본 유지 조건과 `model.html:860,970–972`다. 창을 열기 전 서버본을 기준으로 열린 동안과 Esc 뒤의 관계 및 자식 속성 전체를 비교한다.
- **TP3029-03 고쳐짐** — 이름 변경 시험에는 BH-model-157만 남았다. BH-model-435는 F-921로 기록된 버튼 숨김을 `fixme` 사유로 두고, 클릭 시 차단 토스트와 인덱스 미생성을 단언한다. 목업 `model.html:550,1265`와 일치한다.
- **[TP3029-R1-02] followup 후보 · `model-p3cov.spec.ts:220`** — `DO_PRNT_NO`를 미리보기 전체에서 찾으므로 자식 테이블의 해당 열이 빠져도 부모 테이블에서 검출된다. `cleanModel`의 시드에 맞춰 각 `CREATE TABLE` 본문에서 열을 확인한다.

**Outcome `failed`** · 지정 커밋 범위와 관련 사양을 정적으로 검토했다. Playwright는 실행하지 않았다.

### 조정자 판정
- TP3029-02 남음(R1-01 높음) → 수정 2. R1-02 → F-922.


## 재리뷰 2 (gpt-6.2-sol · medium, 248adb80..351833ff)

치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

- **TP3029-R1-01 — 고쳐짐.** 창을 열기 전 서버본의 관계 전체와 자식 속성 전체를 창이 열린 동안과 Esc 직후 안정화 대기 뒤에 각각 비교한다. 자식 속성만 저장돼도 비교가 실패하며, 확정 뒤 관계 1개와 FK 짝 및 자식 속성 단언도 유지된다. [model-p3cov.spec.ts:321](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-029/e2e/behaviors/model-p3cov.spec.ts:321)
- **F-922 — 고쳐짐.** 부모 `CREATE TABLE` 본문에서 `DO_PRNT_NO`를, 자식 본문에서 `DO_CHLD_NO`와 `DO_PRNT_NO`를 확인한다. [model-p3cov.spec.ts:222](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-029/e2e/behaviors/model-p3cov.spec.ts:222)
- **TP3029-R2-01 — followup 후보.** 본문에서 열 이름만 찾으므로 열 선언이 빠져도 `PRIMARY KEY` 참조가 남으면 통과할 수 있다. `ddl.html:287–291`의 열 선언 형식에 맞춰 줄 시작의 열 이름과 자료형을 함께 확인할 수 있다. [model-p3cov.spec.ts:231](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-029/e2e/behaviors/model-p3cov.spec.ts:231)


### 조정자 판정
- 통과 → 병합. R2-01 → F-933.
