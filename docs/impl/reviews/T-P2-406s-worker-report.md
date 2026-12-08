# T-P2-406s 완료 보고 — collab 반영 순번 알림

- 커밋: 9a4c013 (브랜치 Jake0415/t-p2-406s) · 모델 claude-opus-5-5 · medium · 회차 처음

## 알림 모양
`{ t: 'seq'; seq: number }` — ServerNotice에 새 종류로 추가(하위 호환: 모르는 클라이언트는 무시, 기존 알림은 그대로).
의미: 이 알림 앞까지 이 연결로 받은 Y 갱신(첫 동기화 SyncStep2 포함)을 모두 반영하면, 그 문서는 저장 순번 seq까지 저장된 내용을 **빠짐없이 담는다**.
seq 뒤에 아직 저장 중인 갱신을 더 담을 수는 있다(Yjs는 반영 즉시 방송하고 저장은 그 뒤라 ‘정확히 같다’는 보장할 수 없음). 더 담긴 것은 서버가 baseSeq 뒤 변경으로 검사하므로 안전한 쪽이다.

## 보내는 시점
| 때 | 받는 연결 | seq 값 | 순서 보장 |
|---|---|---|---|
| 첫 동기화 응답(SyncStep1 읽기 → SyncStep2) 직후 | 그 연결만(afterHandleMessage) | 그때 lastSeq | SyncStep2는 이미 보냄 → 그 뒤 |
| 사용자 갱신 저장 커밋 뒤(DocCtl.run) | 문서의 모든 연결(쓴 사람 포함) | 커밋한 묶음의 마지막 순번(여러 갱신을 한 커밋으로 묶으면 하나) | Document.flush()로 쌓인 Y 갱신 방송 먼저 |
| 서버 묶음 반영 뒤(applyBatch — import_excel · restore · bulk · checkpoint_restore) | 모든 연결 | 묶음 seqTo | flush → batch 알림 → seq |
| 저장 실패 · 갱신 없는 ACK만 저장 | 보내지 않음 | — | — |
- 모두 보내는 문(asContent)을 지난다: 서버가 닫은 연결(review-hidden 등) · 문서에서 떨어진 연결은 버림, review 열람 판정 중이면 앞선 내용과 함께 순서대로 붙든다. 첫 동기화용 sendSeq는 closedReason이 있으면 보내지 않는다.

## 클라이언트 도우미(@neodb/model-doc)
```ts
export function appliedSeqOf(n: ServerNotice | null): number | null;      // seq 알림의 음 아닌 정수만
export interface StatelessSource { on(event: 'stateless', fn: (e: { payload: string }) => void): unknown; off(...): unknown } // HocuspocusProvider 모양
export interface AppliedSeq { readonly seq: number | null; dispose(): void }
export function trackAppliedSeq(src: StatelessSource, onChange?: (seq: number) => void): AppliedSeq; // 가장 큰 값 보관
```

## FE가 baseSeq로 쓰는 방법(406r2 연결 — 이 작업 범위 밖)
1. provider를 만들 때 `const applied = trackAppliedSeq(provider)`(그 Y.Doc · provider마다 하나, provider를 버릴 때 `applied.dispose()`). 문서를 새 Y.Doc으로 다시 받으면 새로 만든다.
2. 시점 비교 창을 열 때 **같은 동기 구간에서** `const base = applied.seq`와 비교 문서(`checkpointDiff(cp, ydoc)`)를 함께 잡는다. 되돌리기 요청의 baseSeq = 그 base. HTTP `/changes` toSeq는 baseSeq로 쓰지 않는다.
3. `applied.seq === null`(아직 첫 동기화 알림 전)이면 되돌리기를 흐리게 + ‘동기화 중’으로 둔다. D-065 C 분기(min(toSeq, ackSeq))는 지운다.
4. 비교 창을 열어 둔 동안 seq가 커지면(onChange) 재비교 안내 또는 다시 계산 — 서버는 base 뒤 변경을 409로 막으므로 그대로 보내도 안전.

## 검사(G1)
| 명령 | 통과 | 실패 | 건너뜀 |
|---|---|---|---|
| `npm run typecheck` | 성공(오류 0) | 0 | — |
| `npm run lint` | No issues | 0 | — |
| `VITEST_MAX_FORKS=2 npx vitest run apps/collab packages/model-doc` | 413 (30파일) | 0 | 0 |
| `npx vitest run -c vitest.integration.config.ts apps/collab/test/integration`(collab 통합 전체 7파일) | 96 | 0 | 0 |
| 같은 통합 1회째 · 커버리지 실행 | 95 | 1 | 0 |
- 실패 1 = collab.server.test.ts ‘재판정 조회가 기한(COLLAB_AUTH_VERIFY_TIMEOUT_MS)을 넘기면 …’ — 5.3 ~ 5.5초로 vitest 시험 기한 5초를 넘김(부하 · 커버리지 계측 때). 단독 실행 · 일반 전체 재실행은 통과. 이번 변경이 닿지 않는 인증 단계(등록 전, 동기화 없음) — 불안정한 시험으로 판단, followups 후보.
- 커버리지(줄): protocol.ts 100% · doc-ctl.ts 96.2% · server.ts 93.5%(통합 실행).

## TDD 증거
- RED: `npx vitest run packages/model-doc/test/seq-406s.test.ts apps/collab/test/seq-406s.test.ts` → 8 실패 · 2 통과(`trackAppliedSeq is not a function` · `ctl.sendSeq` 없음 · seq 알림 없음).
- GREEN: 같은 명령 → 10 통과. 통합 시험(checkpoint.restore.test.ts의 T-P2-406s)은 구현 뒤 작성 — 1 통과(RED 기록 없음).

## 시험 내용
- model-doc 단위(seq-406s): 파싱 · appliedSeqOf(옛 알림 ack · batch · hello는 null, 음수 · 소수 · 문자열 거부) · trackAppliedSeq(null 시작 · 갱신 · 작은 값 무시 · onChange · dispose).
- collab 단위(seq-406s): 커밋 뒤 Y 갱신 → seq · 한 묶음이면 마지막 순번 하나 · 저장 실패 동안 없음 → 재시도 커밋 뒤 · ACK만이면 없음 · applyBatch 순서 u → batch → seq · sendSeq(닫은 연결 제외).
- collab 통합: 두 연결 A · B — 첫 동기화 seq = DB 저장 순번 · B 편집 → A는 Y 갱신 뒤 seq 1 · 가져오기 → u → batch → seq(seqTo) · 전체 되돌리기 → u → batch → seq · seq를 받은 순간 A 상태가 DB의 seq 이하 체크포인트 · 갱신을 모두 포함(snapshotContainsUpdate) · 되돌리기 직후 상태가 시점 값 · 나중 연결 C의 첫 seq = 그때 순번.

## 스스로 정한 것
- 의미를 ‘같다’ 대신 ‘seq까지의 저장 내용을 모두 담는다(더 담을 수 있음)’로 정의 — baseSeq 안전에는 이것이 필요충분.
- 저장 커밋 뒤 seq는 쓴 사람을 포함한 모든 연결에 보냄(쓴 사람은 ack도 받음). 도우미는 ack · batch의 seq를 쓰지 않고 seq 알림만 씀.
- seq 알림도 내용 알림처럼 보내는 문을 지나게 함(asContent) — 내용이 버려진 연결에 순번만 가지 않게.
- 도우미는 가장 큰 값을 보관(Y 내용은 사라지지 않음).
- 통합 시험은 새 파일 대신 doImport · restore 도우미가 있는 checkpoint.restore.test.ts에 추가.
