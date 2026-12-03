// 동시성 — 클라이언트 N명 × 갱신 M건을 보내는 도중에 고정을 건다(설계 §13.1 ‘고정 → 검증 → 커밋’의 1단계).
// 확인: 고정 순번 이전 갱신 손실 0 · 이후 갱신 거부 수 = 보낸 수 · 모든 참가자 최종 상태 해시 일치.
// 보낸 프레임은 선에 실린 순간으로 '고정 요청 전 · 응답 대기 중(경쟁 구간) · 응답 뒤'로 나누고, 키마다 판정 · 저장 순번과 대조한다.
// 스파이크 시험이라 추적 ID 태그는 달지 않는다(행 판정은 T-P2-602 제품 시험에서).
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type pg from 'pg';
import { makePool } from '../src/db.ts';
import { Api, startServer } from '../src/harness.ts';
import type { ServerHandle } from '../src/harness.ts';
import { runPinRound } from '../src/scenario.ts';

const UPDATES = 200;
const ENTITIES = 300;

let pool: pg.Pool;
let api: Api;
let server: ServerHandle;

beforeAll(async () => {
  pool = makePool(3);
  api = new Api(pool);
  server = await startServer();
});
afterAll(async () => {
  await server?.kill();
  await pool?.end();
});

describe('편집 도중 고정', () => {
  test.each([5, 10])('클라이언트 %i명 × 갱신 200건: 경쟁 구간이 실제로 있고 · 고정 순번 이전 손실 0 · 응답 뒤 전송은 전부 거부 · 참가자 문서 해시 일치', async (n) => {
    // 30% 시점에 고정을 요청한다 — 그 뒤로도 일정 속도 전송이 이어져, 응답이 올 때까지 쓰기가 끊기지 않는다
    const r = await runPinRound(server, api, { clients: n, updates: UPDATES, entities: ENTITIES, pinAt: 0.3 });
    console.log(
      `[동시성 ${n}×${UPDATES}] 보냄 ${r.sent} = 요청 전 ${r.sentBeforePinRequest} + 대기 중 ${r.sentDuringPin} + 응답 뒤 ${r.sentAfterPinResponse}` +
        ` · 반영 ${r.accepted}(대기 중 ${r.acceptedDuringPin}) · 거부 ${r.rejected}(요청 전 ${r.rejectedBeforePinRequest} · 대기 중 ${r.rejectedDuringPin} · 응답 뒤 ${r.rejectedAfterPinResponse})` +
        ` · 서버 pinning 중 처리 ${r.serverRejectedWhilePinning} · 손실 ${r.lostAccepted} · 샘 ${r.leakedRejected}` +
        ` · 참가자 활성 문서 일치 ${r.activeDocsMatchingPin}/${r.participants} · 고정 순번 ${r.pinSeq} · 고정 지연 ${r.pinRoundTripMs.toFixed(1)}ms`,
    );
    // 회차 검산(src/verify.ts) — 어긋난 것이 하나도 없다
    expect(r.violations).toEqual([]);

    // ── 경쟁이 실제로 있었다: 고정 요청을 보낸 뒤 응답을 받기 전에 선에 실린 프레임, 서버가 pinning 상태에서 처리한 쓰기
    expect(r.sentDuringPin).toBeGreaterThanOrEqual(1);
    expect(r.serverRejectedWhilePinning).toBeGreaterThanOrEqual(1);
    // 응답이 올 때까지 전송이 끊기지 않았다 — 고정 구간 전체(대기 갱신 저장 · 해시 · DB 커밋)에 쓰기가 들어왔다
    expect(r.sendersActiveAtPinResponse).toBe(n);
    // 보낸 것은 모두 세 구간 가운데 하나에 있고, 모두 판정을 받았다
    expect(r.sent).toBeGreaterThanOrEqual(n * UPDATES); // 응답이 늦으면 응답이 올 때까지 더 보낸다
    expect(r.sentBeforePinRequest + r.sentDuringPin + r.sentAfterPinResponse).toBe(r.sent);
    expect(r.unknown).toBe(0);
    expect(r.accepted + r.rejected).toBe(r.sent);
    expect(r.accepted).toBeGreaterThan(0);
    // ── 응답 뒤에 보낸 것은 전부 거부(마지막 10%는 반드시 응답 뒤에 보낸다) · 한 번 거부된 뒤로는 다시 반영되지 않는다
    expect(r.sentAfterPinResponse).toBeGreaterThanOrEqual(n * (UPDATES / 10));
    expect(r.acceptedAfterPinResponse).toBe(0);
    expect(r.rejectedAfterPinResponse).toBe(r.sentAfterPinResponse);
    expect(r.nonMonotoneClients).toBe(0);
    // ── 고정 순번 이전: 반영했다고 답한 키는 하나도 빠짐없이 (시작 순번, 고정 순번] 행에 있다(행 하나 = 반영 키 하나)
    expect(r.pinSeq - r.baseSeq).toBe(r.accepted);
    expect(r.rowsUpToPin).toBe(r.accepted);
    expect(r.acceptedNotStoredUpToPin).toBe(0);
    expect(r.rowsNotAccepted).toBe(0);
    expect(r.seqGaps).toBe(0);
    expect(r.lostAccepted).toBe(0);
    expect(r.marksInPinned).toBe(r.accepted);
    expect(r.ackedMessages).toBe(r.acceptedMessages);
    expect(r.maxAckedSeq).toBe(r.pinSeq);
    // ── 고정 순번 이후: 거부한 키는 로그 어디에도 없고, 서버가 센 거부 수 = 클라이언트가 받은 거부 수
    expect(r.serverRejectedPinned).toBe(r.rejected);
    expect(r.serverRejectedWhilePinning).toBeLessThanOrEqual(r.rejectedBeforePinRequest + r.rejectedDuringPin);
    expect(r.rejectedStored).toBe(0);
    expect(r.rowsAfterPin).toBe(0);
    expect(r.leakedRejected).toBe(0);
    expect(r.serverLeakedWrites).toBe(0);
    expect(r.serverStashed).toBe(0);
    expect(r.serverPending).toBe(0);
    // ── 상태 해시: 갱신 로그 재생 = 서버 문서 = submit 체크포인트 = 고정 응답
    expect(r.replayHash).toBe(r.pinHash);
    expect(r.serverHash).toBe(r.pinHash);
    expect(r.submitCheckpointHash).toBe(r.pinHash);
    // ── 편집 참가자 문서: 편집하던 그 문서는 정확히 '고정 상태 + 자기가 거부당한 편집'이고(그래서 고정 해시와 다르다),
    //    거부 편집을 복구 사본으로 떼어 내고 서버본을 다시 받으면 참가자 N명의 활성 문서가 모두 고정 해시와 같다
    expect(r.participants).toBe(n);
    expect(r.participantsWithRejected).toBe(n);
    expect(r.liveDocsExact).toBe(n);
    expect(r.liveDocsMatchingPinBeforeRecovery).toBe(0);
    expect(r.recoveryCopyKeys).toBe(r.rejected);
    expect(r.activeDocHashes).toHaveLength(n);
    expect(new Set(r.activeDocHashes)).toEqual(new Set([r.pinHash]));
    expect(r.activeDocsMatchingPin).toBe(n);
    expect(r.rejectedKeysInActiveDocs).toBe(0);
    // 그 활성 문서는 '교체된 그 연결'의 것이다 — 연결 수가 아니라 연결 id로 본다: 참가자마다 서버가 본 연결은 새 연결 하나(그 연결이 서버에서 받은 id와 같다),
    // 닫은 옛 연결은 다른 id였고 서버에 없다. 그 연결로 물어 그 연결로 받은 응답이 같은 id · 고정 해시다. 서버가 본 문서 연결 수 = 참가자 수
    expect(r.activeConnectionIds.every((id) => typeof id === 'string')).toBe(true);
    expect(new Set(r.activeConnectionIds).size).toBe(n);
    expect(r.replacedConnectionIds.every((id, i) => typeof id === 'string' && id !== r.activeConnectionIds[i])).toBe(true);
    expect(r.serverConnectionIdsPerParticipant).toEqual(r.activeConnectionIds.map((id) => [id]));
    expect(r.probeConnectionIds).toEqual(r.activeConnectionIds);
    expect(r.probeHashes).toEqual(Array(n).fill(r.pinHash));
    expect(r.serverConnectionsAtSwap).toBe(n);
    // 서버의 작업용 사본도 같은 상태다(어긋난 적 없음)
    expect(r.serverShadowHash).toBe(r.pinHash);
    expect(r.serverShadowDrift).toBe(0);
    // 보조: 편집에 참가하지 않은 새 연결도 같은 상태를 받는다
    expect(new Set(r.freshHashes)).toEqual(new Set([r.pinHash]));
  });

  test('사람 속도(10명 × 40건 · 한 사람 50ms 간격)에서도 응답 대기 중에 보낸 프레임이 있고 그 판정이 저장과 맞는다', async () => {
    const r = await runPinRound(server, api, { clients: 10, updates: 40, entities: ENTITIES, pinAt: 0.5, paceMs: 50 });
    console.log(
      `[사람 속도 10×40] 요청 전 ${r.sentBeforePinRequest} · 대기 중 ${r.sentDuringPin}(반영 ${r.acceptedDuringPin} + 거부 ${r.rejectedDuringPin}) · 응답 뒤 ${r.sentAfterPinResponse}` +
        ` · 서버 pinning 중 처리 ${r.serverRejectedWhilePinning} · 고정 지연 ${r.pinRoundTripMs.toFixed(1)}ms`,
    );
    expect(r.violations).toEqual([]);
    expect(r.sentDuringPin).toBeGreaterThanOrEqual(1);
    expect(r.serverRejectedWhilePinning).toBeGreaterThanOrEqual(1);
    expect(r.sendersActiveAtPinResponse).toBe(10);
    // 응답 대기 중에 보낸 것은 응답 뒤에 보낸 것과 섞이지 않는다 — 예정한 흐름의 대부분은 응답 뒤에 나간다
    expect(r.sentDuringPin).toBeLessThan(r.sentAfterPinResponse);
    expect(r.rejectedAfterPinResponse).toBe(r.sentAfterPinResponse);
    expect(r.lostAccepted).toBe(0);
    expect(r.activeDocsMatchingPin).toBe(10);
    expect(r.serverConnectionIdsPerParticipant).toEqual(r.activeConnectionIds.map((id) => [id]));
    expect(r.probeConnectionIds).toEqual(r.activeConnectionIds);
    expect(r.probeHashes).toEqual(Array(10).fill(r.pinHash));
  });
});

describe('편집이 모두 저장된 뒤 고정', () => {
  test('클라이언트 5명 × 갱신 200건: 거부 0 · 편집하던 문서가 그대로 고정 해시와 같다(다시 받지 않아도)', async () => {
    const n = 5;
    const r = await runPinRound(server, api, { clients: n, updates: UPDATES, entities: ENTITIES, pinAt: 'after' });
    expect(r.violations).toEqual([]);
    expect(r.sent).toBe(n * UPDATES);
    expect(r.sentBeforePinRequest).toBe(n * UPDATES);
    expect(r.sentDuringPin).toBe(0);
    expect(r.accepted).toBe(n * UPDATES);
    expect(r.rejected).toBe(0);
    expect(r.pinSeq - r.baseSeq).toBe(n * UPDATES);
    expect(r.lostAccepted).toBe(0);
    expect(r.rowsAfterPin).toBe(0);
    expect(r.replayHash).toBe(r.pinHash);
    expect(r.serverHash).toBe(r.pinHash);
    // 받지 않은 편집이 없으므로 복구할 것이 없다 — 편집하던 문서 = 활성 문서 = 고정 상태
    expect(r.participantsWithRejected).toBe(0);
    expect(r.recoveryCopyKeys).toBe(0);
    expect(r.liveDocsMatchingPinBeforeRecovery).toBe(n);
    expect(r.liveDocsExact).toBe(n);
    expect(r.activeDocsMatchingPin).toBe(n);
    expect(new Set(r.activeDocHashes)).toEqual(new Set([r.pinHash]));
    // 교체할 것이 없다 — 편집하던 연결이 그대로 활성 연결이다(닫은 연결 없음). 서버가 본 연결도 그 연결 하나이고, 그 연결의 응답이 같은 id · 고정 해시다
    expect(r.replacedConnectionIds).toEqual(Array(n).fill(null));
    expect(r.activeConnectionIds.every((id) => typeof id === 'string')).toBe(true);
    expect(r.serverConnectionIdsPerParticipant).toEqual(r.activeConnectionIds.map((id) => [id]));
    expect(r.probeConnectionIds).toEqual(r.activeConnectionIds);
    expect(r.probeHashes).toEqual(Array(n).fill(r.pinHash));
    expect(r.serverConnectionsAtSwap).toBe(n);
  });
});
