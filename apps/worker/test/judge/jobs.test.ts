import { describe, expect, it } from 'vitest';
import { queueOptions, type JobSender } from '../../src/jobs/registry.js';
import { chunkRows, createJudgeBuildJob, JUDGE_BUILD, JUDGE_WRITE_CHUNK, judgeBuildKey } from '../../src/judge/build.js';
import { createJudgeScanJob, JUDGE_SCAN, JUDGE_SCAN_CRON, JUDGE_SCAN_KEY, JUDGE_WAKE_CHANNEL } from '../../src/judge/scan.js';
import { createJudgeOutboxHandler, sendJudgeScan } from '../../src/judge/wake.js';
import type { ProjectedRows } from '../../src/judge/rows.js';

const recorder = () => {
  const calls: Array<{ name: string; data: object; opts: { singletonKey?: string } }> = [];
  const s: JobSender = { send: async (name, data, opts) => { calls.push({ name, data, opts }); return 'id'; } };
  return { s, calls };
};

describe('[ARCH-13.3] 판정 작업 정의 · 깨우기', () => {
  it('[ARCH-13.3] judge.scan — 이름 규칙 · singletonKey scan(exclusive) · 1분 cron · 재시도 1회', () => {
    const j = createJudgeScanJob(() => { throw new Error('부르지 않음'); });
    expect([j.name, j.cron, j.dedupeKey?.({}), j.retry.limit, j.timeoutSec]).toEqual([JUDGE_SCAN, JUDGE_SCAN_CRON, JUDGE_SCAN_KEY, 1, 120]);
    expect(JUDGE_SCAN).toBe('judge.scan');
    expect(queueOptions(j as never).policy).toBe('exclusive');
  });
  it('[ARCH-13.3] judge.build — singletonKey <areaId>:<ver> · 재시도 3회(지수) · cron 없음', () => {
    const j = createJudgeBuildJob(() => { throw new Error('부르지 않음'); });
    expect([j.name, j.cron, j.retry.limit, j.retry.backoff, j.timeoutSec]).toEqual([JUDGE_BUILD, undefined, 3, true, 600]);
    expect(j.dedupeKey?.({ areaId: 'A', ver: 2, mode: 'items' })).toBe('A:2');
    expect(judgeBuildKey({ areaId: 'A', ver: 2 })).toBe('A:2');
    expect(queueOptions(j as never).policy).toBe('exclusive');
  });
  it('[ARCH-13.3] 깨우기 채널 · dict.applied 처리기 — 몇 번 불려도 훑기 보내기만(singletonKey scan — 멱등)', async () => {
    expect(JUDGE_WAKE_CHANNEL).toBe('neodb_judge_wake');
    const { s, calls } = recorder();
    const h = createJudgeOutboxHandler(() => s);
    const e = { id: 1, bizKey: 'dict.applied:D1', topic: 'dict.applied', payload: { docId: 'D1' }, attempt: 1 };
    await h(e, {});
    await h(e, {});
    await sendJudgeScan(s);
    expect(calls).toEqual(Array(3).fill({ name: 'judge.scan', data: {}, opts: { singletonKey: 'scan' } }));
  });
});

describe('[ARCH-13.3] 쓰기 묶음 나누기(chunkRows)', () => {
  const attr = (id: string) => ({ itemId: id, entId: 'e', name: id, phys: '', t: null, len: null, scale: null, termId: null, domainId: null, st: 'unreg' as const, code: 'W-UNREG' as const, reason: null, cand: null, s: 'unreg' as const, gone: false, xt: null });
  const ent = (id: string) => ({ itemId: id, systemCode: 'S', name: id, phys: 'T', termId: null, st: null, code: null, reason: null });
  it('[ARCH-13.3] 항목 묶음마다 그 항목의 역참조만 · 엔터티 먼저 · 빈 입력도 묶음 하나', () => {
    const rows: ProjectedRows = { entities: [ent('e1')], attrs: [attr('a1'), attr('a2'), attr('a3')] };
    const refs = [{ itemId: 'a3', refKind: 'word' as const, refKey: 'name:x' }, { itemId: 'e1', refKind: 'entity_term' as const, refKey: 'name:e' }, { itemId: 'a1', refKind: 'term' as const, refKey: 'name:a' }];
    const ch = chunkRows(rows, refs, 2);
    expect(ch.map((c) => [c.rows.entities.map((x) => x.itemId), c.rows.attrs.map((x) => x.itemId), c.refs.map((r) => r.itemId)])).toEqual([
      [['e1'], ['a1'], ['e1', 'a1']],
      [[], ['a2', 'a3'], ['a3']],
    ]);
    expect(chunkRows({ attrs: [], entities: [] }, [])).toEqual([{ rows: { attrs: [], entities: [] }, refs: [] }]);
    expect(JUDGE_WRITE_CHUNK).toBe(500);
  });
});
