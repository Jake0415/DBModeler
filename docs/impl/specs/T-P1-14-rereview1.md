역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md(§5 재리뷰), AGENTS.md
작업: T-P1-14 재리뷰 1 — 수정 1(TP114-01 ~ 07: 경쟁 구간 · 참가자 문서 · 종료 전 미저장 복구 · 부분 반영 ACK · DB 안전 · 실제 범위 밖 문서 · 회수 지연 이름) 확인
난이도: L4
모델 · effort: gpt-6.2-astra · xhigh (읽기 전용 터미널)   회차: 수정 1 재리뷰
기준 문서: 수정 지시서 docs/impl/specs/T-P1-14-fix1.md · 원래 지시서 T-P1-14.md · 설계 docs/arch/01-backend-architecture-v1.md §13.1 · §13.6
검토 대상: worktree t-p1-14(브랜치 Jake0415/t-p1-14) · 범위 b7c55ee..16826f9(직전 검토 SHA b7c55ee)
바뀐 파일(모두 spikes/collab-pin/): README.md · result.json · src/{bench,client,collab,db,env,harness,protocol,scenario}.ts · src/verify.ts(새) · test/{concurrency,pin,reject,restart}.test.ts · test/{db-safety,partial,verify}.test.ts(새)
명령: `git diff b7c55ee..16826f9 -- spikes/collab-pin` · `git diff --name-only b7c55ee..16826f9`
추적 ID: 없음(스파이크)

구현자 요약: 01 프레임을 ‘고정 요청 전 · 응답 대기 중 · 응답 뒤’로 나눠 키별 대조 + 서버 pinning 중 처리 수(rejected.whilePinning) + 회차 검산(verify.ts) — 경쟁 0건 회차는 실패 · 02 참가자 편집 문서 = 고정 상태 + 자기 거부 편집(250/250), 거부 편집을 떼고 다시 받은 활성 문서 = 고정 해시 · 03 종료 직전 전송 · ACK 키 보관 → 종료 전 미저장(150)과 오프라인(500) 복구 따로 단언, 미저장 0건이면 실패 · 04 쓰기 메시지를 적용 전에 의존 검사(빠짐없이 반영될 때만 받음, 아니면 통째 거부 · ACK 없음), 적용 뒤 보류 재확인 → late 거부, 고정은 보류 0일 때만 · 05 .env DB를 worktree-env 배정 기록(git 공용 디렉터리 neodb-worktrees.json, 읽기만)과 대조 + 같은 연결 한 트랜잭션에서 current_database() 대조 + 정리는 표 하나씩 지운 뒤 DROP SCHEMA … RESTRICT · 06 실제 편집 중인 범위 밖 문서와 없는 문서의 거부가 구별 불가(시험만 보강) · 07 네 시각으로 구간별 값, 이름 변경(requestStartToCloseObservedMs 등). 구성 변경(5명 초당 2,500건 · 고정 30% 시점 · 응답까지 계속 전송 — 조정자: 경쟁 구간을 덮기 위한 것으로 받아들임). TP114-08 ~ 10은 README 문구만 실측 범위로 좁힘, TP114-11은 후속.

볼 것: ① 01 ~ 07 해결 여부 — 특히 검산(verify.ts)이 스스로 거짓 통과할 길(경쟁 판정이 클라이언트 시각만 믿는지 · 서버 측 수와 대조하는지), 04의 의존 검사가 Yjs 갱신 구조(삭제 집합 · 다른 작성자 선행)에서 빠뜨리는 경우와 거짓 거부 ② 03의 ‘종료 전 미저장’이 실제로 생기는지(같은 틱 추가 전송이 OS 버퍼에서 사라지는 경우 포함) ③ 05의 대조가 우회되는 경우(배정 기록 없음 · 형식 다름 → 거부인지) ④ 변형 확인(구현자 보고 3건)이 주장과 맞는지 — 코드를 읽어 판단 ⑤ README 결론이 result.json 숫자와 맞고 측정 범위를 넘지 않는지 ⑥ 고친 부분의 새 문제 · 범위 밖 파일 없음 · 커밋에 비밀 값 · 사용자 이름 · 홈 경로 · DB 비밀번호 없음. 그 밖은 다시 보지 않는다. 새 중간 · 낮음은 ‘후속’ 표시.
금지: 파일 수정 · 커밋 · npm install · npm test · bench 실행(이 worktree DB에 스키마를 만든다). 읽기 · git diff · git show · `npx tsc --noEmit -p spikes/collab-pin`(쓰기 없이 될 때만)만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 이전 지적마다 `해결 | 미해결 — 이유 한 줄`, 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP114-, 12부터). 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
