# T-P3-009 리뷰 기록

## 리뷰 1 (gpt-6.2-sol · medium, `git diff 707a3700..416b3a69`)

치명 0 · 높음 5 · 중간 4 · 낮음 0

- [TP3009-01] 높음 · `apps/web/src/pages/dictionary/cond.ts:163` — 빈 결과의 [모두 지우기]가 최근 변경으로 돌아가고, `dict-page.test.ts:163`도 그 동작을 기대한다. 목업 `dictionary.html:322`는 `all=1`로 전체 사전을 연다. 구현과 시험에서 주소와 전체 사전 안내를 확인하도록 고친다.
- [TP3009-02] 높음 · `apps/web/src/pages/dictionary/DictionaryPage.tsx:383` — 최근 변경 8건을 모두 고르면 [필터에 맞는 전체 고르기]가 화면 밖 기관 항목까지 일괄 작업에 포함할 수 있다. 목업 `dictionary.html:288,329`는 최근 변경 결과 안에서만 고른다. 최근 모드에서는 추가 선택을 막는다.
- [TP3009-03] 높음 · `apps/web/src/pages/dictionary/request/change.ts:51` — 코드의 변경 폼과 같은 값 일괄 변경에서 적용 범위를 바꿀 수 없다. D-073, T-P3-008 인계, 목업 `assets/app.js:1104`에 따라 코드에도 적용 범위와 대상 시스템을 연결한다.
- [TP3009-04] 높음 · `apps/web/src/pages/dictionary/request/values.ts:49` — 도메인그룹을 바꿔 담아도 신청에서 `after.groupId`가 빠져 변경이 반영되지 않는다. F-398과 T-P3-008 인계에 따라 단건·일괄 변경에도 선택한 그룹 ID를 보낸다.
- [TP3009-05] 높음 · `apps/web/src/pages/dictionary/request/RequestPanel.tsx:356` — 미리 검사로 채운 용어 약어가 이름을 고친 뒤에도 남고, 엔터티 용어에는 미리 검사 자동 채움이 없다. F-373·F-798과 목업 `dictionary.html:615,649`에 따라 두 폼에서 현재 이름의 분해 결과를 적용한다.
- [TP3009-06] 중간 · `apps/web/src/pages/dictionary/DictionaryPage.tsx:323` — `dict.request`가 없는 조회자는 기본 그룹만 골라 기관에서 추가한 도메인 그룹으로 검색할 수 없다. 목업 `dictionary.html:234`처럼 `dict.view`로 실제 그룹 목록을 읽을 경로를 마련한다.
- [TP3009-07] 중간 · `apps/web/src/pages/dictionary/DictionaryPage.tsx:750` — 공통표준 판과 현재 받은 행에 없는 기관 제정 차수는 팝오버에서 고를 수 없다. BH-dictionary-219와 목업 `dictionary.html:238`에 따라 현재 결과와 독립적으로 사전에 존재하는 차수를 제공한다.
- [TP3009-08] 중간 · `apps/web/src/pages/dictionary/DictionaryPage.tsx:865` — 영문명이 비면 설명을 표시하고 시험도 이를 기대한다. BH-dictionary-213과 목업 `dictionary.html:318`에 따라 영문명이 빈 행은 셀도 비워 둔다.
- [TP3009-09] 중간 · `apps/web/src/pages/dictionary/request/values.ts:115` — 신규 폼에서 기관 공통을 선택하면 적용 범위가 신청 본문에서 생략된다. 이번 리뷰 지시의 공통 명시 요건에 맞춰 `scope: 'common', targetSystem: null`을 보낸다.

결과 `failed`. 지정된 세 커밋을 정적 검토했고 `git diff --check`를 통과했습니다. 시험은 실행하지 않았습니다.

### 조정자 판정
- 막는 실패 7: 높음 01 ~ 05 + **08(BH-dictionary-213은 이 작업이 닫는 행 — 실행되는 시험이 목업과 다른 값을 단언: D-094 6)** + **09(지시서 · D-073 ‘공통 = null 명시’ 요건 위반)** → 수정 1(medium).
- 06 · 07 → F-984 · F-985.
- 010이 이 브랜치를 합쳐 진행 중 — 수정 1 뒤 010에 다시 합치게 알림.
