역할: reviewer
먼저 읽기: 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-702.md, 완료 보고 C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/T-P3-702-report.md, 701 수정 보고 같은 폴더 T-P3-701-fix1-report.md(702가 지킬 약속), packages/api-client/contract/fragments/notify.openapi.json, docs/arch/01-backend-architecture-v1.md §13
작업: T-P3-702 알림 모듈 · worker · SSE · 집계 API 리뷰 — `git diff 4cf4e49e...HEAD`(702 커밋 9ab34693 · d6aee980만, 701은 이미 통과). worktree t-p3-702.
모델 · effort: gpt-6.2-sol · medium (리뷰)

## 볼 것
- **열람 · 권한**: 목록 · 개수 · SSE · 읽음이 세션 본인 것만이고 줄마다 지금 권한으로 다시 판정하는지(지워진 영역 포함). 다른 사람의 알림 id로 존재 여부나 내용이 새는 길.
- **SSE**: 세션 회수 · 로그아웃 · 권한 회수 때 끊김, 연결 · LISTEN · 타이머 자원 정리(연결이 끊긴 뒤 새는 것, 한 사람 여러 탭, 여러 프로세스), 하트비트가 유휴 시각을 늘리지 않는지, Last-Event-ID 재연결 때 빠지거나 겹치는 알림, 느린 클라이언트에 메모리가 쌓이는지.
- **auth 4개 파일 변경**(session.service 등): 기존 세션 만료 · 회수 판정이 느슨해지지 않았는지.
- **worker**: appr.notify에서 기존 판정 깨우기와 새 알림이 한쪽 실패 · 재시도 때 중복되거나 빠지지 않는지, 중복 막기 키, 같은 rev의 의견 여러 건, job.done 실패 포함, 보관 정리가 30일 지난 알림만 지우는지.
- 쓰는 쪽: outbox 쓰기가 본 트랜잭션 안인지, workDone 알림이 열람 없는 사람에게 가지 않는지.
- 결재 집계: 열람 거른 문서만, 큰 자료에서 느려지지 않는지.
- 시험이 실제 실패를 잡는지.
- 조정자 판단(지적하지 않음): 사전 엑셀 검증 job.done은 main 병합 때 붙인다 · neodb_events 채널 이름은 followup · Admin 집계가 비어 보임(D-106).

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3702-, 파일:줄 · 문제 · 근거 · 제안. 12줄 이내.
