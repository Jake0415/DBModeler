역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 지시서 docs/impl/specs/T-P2-009.md
작업: T-P2-009 리뷰 — 범위 `main...8cd78d0`(worktree t-p2-009, scripts/test/release-bundle.test.ts 1파일, 도구 작업 — 수정 2회까지)
모델 · effort: gpt-6.2-sol · medium
## 볼 것
- 시험 71개의 단언 · 제목 · 추적 태그가 그대로인지(전/후 같은 수). 속도를 위해 단언이 약해지거나 검사가 건너뛰어지지 않았는지 — 특히 가짜 stat · id를 bash 함수로 바꾼 부분이 신뢰 경계 검사(경로 조상 권한)를 실제로 시험하는지, '시험 임시 폴더 조상의 고정 권한을 시작 때 한 번 읽어 넘김'이 검사 대상을 바꾸지 않는지.
- 가짜 docker의 표 찾기 · manifest 읽기를 셸 내장으로 바꾼 뒤 동작(출력 · 종료 코드)이 같은지.
- 비동기 spawn + 동시 실행 상한(NEODB_TEST_BASH_JOBS) + describe.concurrent + Promise.all에서 시험끼리 임시 폴더 · 환경 변수 · 포트 · 전역 상태를 공유해 불안정해질 곳이 없는지.
- 시간 제한을 describe 15분 하나로 바꾼 것이 멈춘 시험을 늦게 잡는 것 말고 다른 문제를 만들지 않는지.
- 목표(5분 이하) 미달 598초는 지적하지 않는다(조정자 판단).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright · docker build · release-bundle 시험 실행(약 10분 · 메모리 부족 위험). 읽기 · git diff · git show만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2009-). outcome: 막는 실패 0이면 succeeded. 보고 전송
