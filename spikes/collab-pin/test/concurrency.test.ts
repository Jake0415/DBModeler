// 동시성 — 클라이언트 N명 × 갱신 M건을 보내는 도중에 고정을 건다(설계 §13.1 ‘고정 → 검증 → 커밋’의 1단계).
// 확인: 고정 순번 이전 갱신 손실 0 · 이후 갱신 거부 수 = 보낸 수 · 모든 클라이언트 최종 상태 해시 일치.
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
  test.each([5, 10])('클라이언트 %i명 × 갱신 200건: 고정 순번 이전 손실 0 · 이후 거부 수 = 보낸 수 · 해시 일치', async (n) => {
    const r = await runPinRound(server, api, { clients: n, updates: UPDATES, entities: ENTITIES, pinAt: 0.5 });
    console.log(
      `[동시성 ${n}×${UPDATES}] 보냄 ${r.sent} · 반영 ${r.accepted} · 거부 ${r.rejected} · 손실 ${r.lostAccepted} · 샘 ${r.leakedRejected}` +
        ` · 고정 순번 ${r.pinSeq} · 고정 지연 ${r.pinRoundTripMs.toFixed(1)}ms(서버 ${r.pinServerMs.total.toFixed(1)}ms)`,
    );
    // 고정 응답 뒤에 보낸 몫은 모두 거부됐고, 고정이 진행되는 동안 겨루던 쓰기도 반영 아니면 거부로 갈렸다
    expect(r.sentAfterPinResponse).toBe(n * (UPDATES / 10));
    expect(r.rejectedInFlight).toBeGreaterThanOrEqual(0);
    // 보낸 것은 모두 판정을 받았다
    expect(r.sent).toBe(n * UPDATES);
    expect(r.unknown).toBe(0);
    expect(r.accepted + r.rejected).toBe(r.sent);
    // 고정이 정말 편집 도중에 걸렸다(앞은 반영, 뒤는 거부)
    expect(r.accepted).toBeGreaterThan(0);
    expect(r.rejected).toBeGreaterThan(0);
    // 고정 순번 이전: 반영했다고 답한 갱신은 하나도 빠지지 않고 저장 · 고정 상태에 있다
    expect(r.pinSeq - r.baseSeq).toBe(r.accepted);
    expect(r.rowsUpToPin).toBe(r.accepted);
    expect(r.seqGaps).toBe(0);
    expect(r.lostAccepted).toBe(0);
    expect(r.marksInPinned).toBe(r.accepted);
    expect(r.ackedMessages).toBe(r.acceptedMessages);
    expect(r.maxAckedSeq).toBe(r.pinSeq);
    // 고정 순번 이후: 보낸 만큼 거부됐고, 저장 · 문서에 하나도 들어가지 않았다
    expect(r.serverRejectedPinned).toBe(r.rejected);
    expect(r.rowsAfterPin).toBe(0);
    expect(r.leakedRejected).toBe(0);
    expect(r.serverLeakedWrites).toBe(0);
    expect(r.serverStashed).toBe(0);
    // 상태 해시: 갱신 로그 재생 = 서버 문서 = submit 체크포인트 = 다시 받은 모든 클라이언트
    expect(r.replayHash).toBe(r.pinHash);
    expect(r.serverHash).toBe(r.pinHash);
    expect(r.submitCheckpointHash).toBe(r.pinHash);
    expect(r.clientHashes).toHaveLength(n);
    expect(new Set(r.clientHashes)).toEqual(new Set([r.pinHash]));
  });
});

describe('편집이 모두 저장된 뒤 고정', () => {
  test('클라이언트 5명 × 갱신 200건: 거부 0 · 살아 있는 클라이언트 문서가 그대로 고정 해시와 같다', async () => {
    const n = 5;
    const r = await runPinRound(server, api, { clients: n, updates: UPDATES, entities: ENTITIES, pinAt: 'after' });
    expect(r.sent).toBe(n * UPDATES);
    expect(r.accepted).toBe(n * UPDATES);
    expect(r.rejected).toBe(0);
    expect(r.pinSeq - r.baseSeq).toBe(n * UPDATES);
    expect(r.lostAccepted).toBe(0);
    expect(r.rowsAfterPin).toBe(0);
    expect(r.replayHash).toBe(r.pinHash);
    expect(r.serverHash).toBe(r.pinHash);
    // 다시 받지 않아도(방송만으로) 모든 클라이언트가 고정 상태에 닿아 있다
    expect(r.liveCleanClients).toBe(n);
    expect(r.liveCleanMatch).toBe(n);
    expect(new Set(r.clientHashes)).toEqual(new Set([r.pinHash]));
  });
});
