# T-P5-302 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 커밋 9a9d68ac)

치명 0 · 높음 4 · 중간 0 · 낮음 0

- [TP5302-01] 높음 · [OutputsPage.tsx:331](apps/web/src/pages/outputs/OutputsPage.tsx:331) · 확정본·제출 사본의 요약 수치는 서버가 사본의 `check_ver`로 계산하지만, 화면의 검수 기준 표기와 상세 행은 현재 정책을 사용합니다. 정책 변경 후에는 같은 화면의 요약과 상세, 생성 파일이 서로 달라질 수 있습니다. BH-outputs-013·035에 맞춰 사본의 유효 정책을 함께 사용하고, 사본 생성 후 정책을 바꾼 경우를 E2E에 추가하세요.
- [TP5302-02] 높음 · [apxRows.ts:87](apps/web/src/pages/outputs/apxRows.ts:87) · 편집 중 작업본의 미매핑 표는 현재 사전의 삭제 용어와 엔터티 용어 연결을 판정에 반영하지 않습니다. 연결 용어가 삭제되면 API 요약의 미준수 수와 표의 건수가 달라져 BH-outputs-035를 위반합니다. 요약과 상세에 같은 서버 판정 입력을 사용하세요.
- [TP5302-03] 높음 · [OutputsPage.tsx:335](apps/web/src/pages/outputs/OutputsPage.tsx:335) · ‘선택한 테이블’로 범위를 좁혀도 부록 미리보기는 전체 영역을 집계합니다. 생성 파일은 선택한 테이블만 집계하므로 OUT-R05의 미리보기와 파일 값이 달라집니다. T-P5-301의 `byEnt` 판정은 전체 사본에서 만들고, 요약과 미매핑 집계에 선택 범위를 적용하세요.
- [TP5302-04] 높음 · [OutputsPage.tsx:431](apps/web/src/pages/outputs/OutputsPage.tsx:431) · 화면에서 서버의 `renderMeta.pages`를 사용하지 않습니다. 037 E2E는 부록을 붙였을 때 서버 쪽 수가 증가하는지만 비교해 최종 PDF와의 불일치를 잡지 못합니다. T-P5-302 완료 조건대로 서버 값을 그대로 표시하고, 내려받은 PDF의 실제 쪽 수와 일치하는지 단언하세요.

준수검사와 미매핑은 `packages/rules` 함수를 재사용합니다. XLSX E2E는 생성 파일과 화면의 실제 값을 비교하며, 추가된 E2E에는 빈 단언·태그만 있는 시험·DB 직접 삽입이 없습니다. 038의 `force: true`는 `aria-disabled`에 대한 Playwright의 대기를 건너뛰어 실제 포인터 클릭을 보내고, 이유 토스트·POST 미발생·직접 API 호출의 403을 확인합니다. 정적 리뷰로 확인했으며 테스트는 재실행하지 않았습니다.
### 조정자 판정
- 01 ~ 04 모두 막는 실패로 인정 → 수정 1(opus-5-5 medium, docs/impl/specs/T-P5-302-fix1.md). 01은 생성 타입에 사본 checkVer가 있어 화면 몫 — 그 판 정책 본문 operation이 없으면 작업자가 ask.

## 재리뷰 1 (gpt-6.2-sol · medium, 커밋 40f99cd7) — 치명 0 · 높음 2
- TP5302-01 · 03 · 04 고쳐짐. 새 E2E 3건 실제 값 비교 확인.
- TP5302-02 안 됨(높음) — apxRows.ts:71, dict-links의 사용 중단(retired) 용어도 준수로 셈 · API는 연결 끊김.
- [TP5302-05] 높음 · 회귀 — OutputsPage.tsx:1041, 선택 범위 준수율 부록만 켠 채 사본 · 검수 기준 조회 실패 시 ‘불러오는 중…’ 고정 · 재시도 없음.

### 조정자 판정
- 02(이전 지적 남음) · 05(수정 1 회귀) 둘 다 막는 실패 → 수정 2 docs/impl/specs/T-P5-302-fix2.md(opus-5-5 medium).
- 수정 2 중 작업자 질문: 02는 dict-links 응답에 용어 상태가 없어 웹 범위로 못 고침 → D-171 범위 축소, F-1685(계약 · BE · FE, G6 전). 수정 2는 05만.
