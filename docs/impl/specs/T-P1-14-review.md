역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-14 리뷰 — collab 고정 · 제출 스파이크(Hocuspocus 4 · 인증 · readOnly · 고정 순번 · 재시작)
난이도: L4
모델 · effort: gpt-6.2-astra · xhigh (읽기 전용 터미널)   회차: 처음
기준 문서: 지시서 docs/impl/specs/T-P1-14.md · docs/arch/01-backend-architecture-v1.md §13.1 · §13.2 · §13.6 · §13.8 · spikes/README.md · spikes/yjs-sync/
검토 대상: worktree t-p1-14(브랜치 Jake0415/t-p1-14) · 범위 3a560bf..b7c55ee
바뀐 파일: spikes/collab-pin/** 22개(새 폴더 — 폴더 밖 변경 0이라고 보고)
명령: `git diff 3a560bf..b7c55ee --stat` · `git diff 3a560bf..b7c55ee -- spikes/collab-pin ':!spikes/collab-pin/package-lock.json'`

이 작업은 측정용 시제품이다 — 제품 품질 구조는 보지 않는다. 보는 것은 **측정 결과가 믿을 만한가**와 **설계에 주는 결론이 근거와 맞는가**다.
중점:
1. **불변식 단언이 실제로 위반을 잡는가**: 고정 순번 이전 손실 0 · 이후 거부 수 = 보낸 수 · 해시 일치 · 재시작 뒤 같음. 시험 도구를 GREEN 단계에서 고쳤다(보고: 시점 의존 2건 — 마지막 10%를 고정 응답 뒤에 보냄 · 강제 종료 시점을 저장 ACK 100건으로). 이 고침이 단언을 약하게 만들어 거짓 통과가 되지 않는가(예: 거부를 ‘반드시 생기게’ 만든 방식이 겨루는 구간을 피해 간 것은 아닌가 — 결과 표의 ‘겨루다 n’이 실제 경쟁인가).
2. **측정 방법**: 손실 · 거부를 서버와 클라이언트가 각자 센 값의 대조 · 해시 계산 대상(갱신 로그 재생 = 서버 문서 = 체크포인트 = 클라이언트) · 고정 지연 p50/p95 계산(표본 수 · 첫 회 포함 여부) · 재시작 복구 ms의 시작 · 끝 지점.
3. **거부 경로**: 만료 · 회수 · 범위 밖 · 읽기 전용 쓰기 · 고정 중 쓰기 · 크기 상한 · review 전환 — 각 시험이 거부 이유를 단언하는가, 아니면 연결 끊김만 보는가. ‘해제 뒤 재접속 동기화로 거부분이 다시 반영’(보고 조정자에게 2)이 고정 순번 불변식을 깨지 않는가.
4. **설계 결론의 근거**: README ‘설계에 주는 결론’ — §13.1 규칙 8개(특히 게이트를 beforeSync에서 동기 판정 · 문을 DB 커밋보다 먼저 닫음 · 거부된 문서의 보류 갱신이 조용히 저장 안 됨 · 저장 ACK는 SyncStatus와 별개)가 시험 · 변형 확인으로 뒷받침되는가. §13.8 TS 기본안 유지 결론이 숫자와 맞는가(과장 · 범위 밖 일반화).
5. 안전: DB 이름이 neodb_…가 아니면 거부 · 스키마 spike_collab만 만들고 지움 · 다른 스키마 · 개발 DB neodb를 건드릴 길 · 비밀 값 · 홈 경로가 result.json · README에 없음 · node_modules 추적 없음 · lock의 resolved 주소가 공개 레지스트리.

금지: 파일 수정 · 커밋 · npm i · npm test · bench 실행(DB · 서버를 띄움). 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적마다 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(ID 접두 TP114-). 측정이 틀렸으면 높음, 결론 문장의 과장은 중간. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
