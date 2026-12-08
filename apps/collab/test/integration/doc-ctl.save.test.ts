// T-P2-403 수정 2 — 저장 흐름의 커밋 결과 확인(TP2403-R1-04 · 05). DB 없이 저장소를 흉내 내 ‘커밋은 됐는데 응답은 오류’ · ‘확인 조회 실패 · 멈춤’을 만든다.
// (통합 설정에서 돈다 — @neodb/model-doc 별칭이 통합 설정에만 있어서. 컨테이너는 쓰지 않는다)
import { Document } from '@hocuspocus/server';
import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config.js';
import { DocCtl } from '../../src/doc-ctl.js';
import type { Store, UpdateRow } from '../../src/store.js';
import { waitFor } from './client.js';

/** 커밋된 행(흉내 DB) */
interface Row { seq: number; update: Buffer }

function fakeStore(o: {
  /** n번째(1부터) saveBatch를 ‘커밋하고 오류로 답함’ */
  commitThenFail?: number[];
  /** n번째 readUpdates 동작 — fail: 오류 · hang: 끝나지 않음 · (없으면) 정상 */
  read?: Record<number, 'fail' | 'hang'>;
}) {
  const db: Row[] = [];
  let saves = 0, reads = 0, inflight = 0, maxInflight = 0;
  const store = {
    async saveBatch(_a: string, _v: number, rows: readonly UpdateRow[]) {
      saves++;
      if (rows.some((r) => db.some((d) => d.seq === r.seq))) {
        throw Object.assign(new Error('duplicate key'), { code: '23505', constraint: 'ydoc_updates_pkey' });
      }
      for (const r of rows) db.push({ seq: r.seq, update: Buffer.from(r.update) });
      if (o.commitThenFail?.includes(saves)) throw new Error('커밋 뒤 연결 끊김(흉내)');
    },
    async readUpdates(_a: string, _v: number, from: number, to: number) {
      reads++;
      const how = o.read?.[reads];
      if (how === 'fail') throw new Error('확인 조회 실패(흉내)');
      if (how === 'hang') { inflight++; maxInflight = Math.max(maxInflight, inflight); return new Promise<never>(() => undefined); }
      return db.filter((d) => d.seq >= from && d.seq <= to).sort((x, y) => x.seq - y.seq);
    },
    async insertCheckpoint() { /* 체크포인트는 이 시험에서 보지 않는다 */ },
  };
  return { store: store as unknown as Store, db, counts: () => ({ saves, reads, inflight, maxInflight }) };
}

const ctls: DocCtl[] = [];
afterEach(() => { for (const c of ctls.splice(0)) c.dispose(); });

function makeCtl(store: Store, env: Record<string, string> = {}) {
  const cfg = loadConfig({ DATABASE_URL: 'postgres://x@y/z', COLLAB_RETRY_BASE_MS: '10', COLLAB_RETRY_MAX_MS: '20', COLLAB_SAVE_OP_TIMEOUT_MS: '50', COLLAB_CHECKPOINT_EVERY: '100000', ...env });
  const doc = new Document('model:00000000-0000-4000-8000-000000000001:1');
  const ctl = new DocCtl(doc.name, doc, '00000000-0000-4000-8000-000000000001', 1, 'HR', 'edit', store, cfg);
  ctl.attach();
  ctls.push(ctl);
  return { ctl, doc };
}

describe('수정 2 — 커밋 결과 확인(TP2403-R1-04 · 05)', () => {
  it('[RP-R02][ARCH-13.1] 커밋 뒤 오류 + 확인 조회 실패 · 그사이 새 갱신 → 최초 묶음을 그대로 확인해 커밋으로 판정 — owner-conflict 아님 · seq 연속', async () => {
    const f = fakeStore({ commitThenFail: [1], read: { 1: 'fail' } });
    const { ctl, doc } = makeCtl(f.store);
    doc.getMap('m').set('a', 1); // 묶음 1 — 커밋되지만 오류로 답함 → 확인 조회 실패
    await waitFor(() => f.counts().reads >= 1, 2000, '첫 확인 조회');
    doc.getMap('m').set('b', 2); // 그사이 새 갱신 — 다음 묶음이어야 한다
    await waitFor(() => ctl.lastSeq === 2 || ctl.dead, 3000, '저장 완료');
    expect(ctl.dead).toBe(false);
    expect(f.db.map((d) => d.seq)).toEqual([1, 2]);
    expect(ctl.stats.stored).toBe(2);
  });

  it('[RP-R02][ARCH-13.1] 확인 조회가 끝나지 않으면 기한(COLLAB_SAVE_OP_TIMEOUT_MS)으로 실패로 세어 save-failed로 넘어간다', async () => {
    const f = fakeStore({ commitThenFail: [1], read: { 1: 'hang', 2: 'hang', 3: 'hang', 4: 'hang', 5: 'hang', 6: 'hang', 7: 'hang', 8: 'hang' } });
    const { ctl, doc } = makeCtl(f.store, { COLLAB_SAVE_FAIL_MS: '150' });
    doc.getMap('m').set('a', 1);
    await waitFor(() => ctl.saveFailed, 3000, 'save-failed');
    expect(ctl.dead).toBe(false);
  });

  it('[RP-R02][ARCH-13.1] 보정 묶음을 모으는 중(stage ~ 대기열)에는 주기 체크포인트를 뜨지 않는다(TP2403-R1-03)', async () => {
    const f = fakeStore({});
    let cps = 0;
    (f.store as unknown as { insertCheckpoint: () => Promise<void> }).insertCheckpoint = async () => { cps++; };
    const { ctl, doc } = makeCtl(f.store);
    doc.getMap('m').set('a', 1);
    await waitFor(() => ctl.lastSeq === 1, 2000, '저장');
    ctl.stage();
    doc.getMap('m').set('b', 2); // 모으는 중 — 대기열에 아직 없다
    await ctl.maybePeriodic(true);
    expect(cps).toBe(0);
    ctl.unstage();
    await waitFor(() => ctl.lastSeq === 2, 2000, '묶음 저장');
    await ctl.maybePeriodic(true);
    expect(cps).toBe(1);
  });

  it('[RP-R02][ARCH-13.1] 수정 3(TP2403R2-02) — 끝나지 않는 확인 조회 중 재시도는 새 조회를 열지 않는다(같은 조회를 기다림 · 동시 조회 1 이하)', async () => {
    const hang: Record<number, 'hang'> = {};
    for (let i = 1; i <= 50; i++) hang[i] = 'hang';
    const f = fakeStore({ commitThenFail: [1], read: hang });
    const { ctl, doc } = makeCtl(f.store, { COLLAB_SAVE_FAIL_MS: '150' });
    doc.getMap('m').set('a', 1);
    await waitFor(() => ctl.saveFailed, 3000, 'save-failed');
    await new Promise((r) => setTimeout(r, 200)); // 재시도가 여러 번 돈다(대기 10 ~ 20ms · 기한 50ms)
    expect(f.counts().reads).toBe(1);
    expect(f.counts().maxInflight).toBeLessThanOrEqual(1);
    expect(f.counts().saves).toBe(1);
  });
});
