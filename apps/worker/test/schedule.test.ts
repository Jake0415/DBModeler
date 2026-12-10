import { describe, expect, it } from 'vitest';
import { installBossOptions, runtimeBossOptions } from '../src/boss.js';
import { syncSchedules, type ScheduleBoss } from '../src/install.js';
import { createOutboxDispatchJob, OUTBOX_DISPATCH_CRON } from '../src/jobs/outbox.js';
import { productionRegistry } from '../src/jobs/index.js';
import { JUDGE_SCAN, JUDGE_SCAN_KEY } from '../src/judge/scan.js';
import { JobDefinitionError, createRegistry, defineJob } from '../src/jobs/registry.js';

// T-P2-203 — outbox 전달 깨우기(조정자 결정): 작업 정의의 예약(cron) 칸 → 설치(worker:install)가 pg-boss schedule로 등록 · 런타임은 예약 감시만.
const ok = async () => {};

describe('[T-P2-203] 작업 정의 예약(cron)', () => {
  it('[ARCH-13.5] outbox.dispatch는 1분 cron(* * * * *) — 등록표가 정본', () => {
    expect(OUTBOX_DISPATCH_CRON).toBe('* * * * *');
    expect(createOutboxDispatchJob(() => { throw new Error('풀 없음'); }).cron).toBe('* * * * *');
    expect(productionRegistry().get('outbox.dispatch')?.cron).toBe('* * * * *');
  });

  it.each(['* * * *', 'every minute', '* * * * * *', '61 * * * *;drop', ''])('[ARCH-13.5] 5칸 cron이 아니면(%s) 등록 단계에서 거부한다', (cron) => {
    expect(() => defineJob({ name: 'test.cron', timeoutSec: 10, handler: ok, cron })).toThrow(JobDefinitionError);
  });

  it('[ARCH-13.5] 예약 없는 작업은 cron 칸이 없다', () => {
    expect(defineJob({ name: 'test.plain', timeoutSec: 10, handler: ok })).not.toHaveProperty('cron');
    expect(defineJob({ name: 'test.cron', timeoutSec: 10, handler: ok, cron: '*/5 0-6 * * 1,3' }).cron).toBe('*/5 0-6 * * 1,3');
  });
});

/** 시험용 pg-boss — schedule은 (이름, 키) 하나에 한 행(pg-boss upsert와 같음) */
class FakeBoss implements ScheduleBoss {
  rows = new Map<string, { name: string; cron: string; tz: string }>();
  calls: string[] = [];
  async schedule(name: string, cron: string, _data: object, o: { tz: string }) { this.calls.push(`schedule ${name}`); this.rows.set(name, { name, cron, tz: o.tz }); }
  async unschedule(name: string) { this.calls.push(`unschedule ${name}`); this.rows.delete(name); }
  async getSchedules() { return [...this.rows.values()].map((r) => ({ name: r.name, key: '', cron: r.cron })); }
}

describe('[T-P2-203] 설치의 예약 등록(syncSchedules)', () => {
  const cronJob = defineJob({ name: 'outbox.dispatch', timeoutSec: 10, handler: ok, cron: '* * * * *' });
  const plain = defineJob({ name: 'test.plain', timeoutSec: 10, handler: ok });

  it('[ARCH-13.5] cron 작업을 UTC로 예약하고, 다시 실행해도 같은 예약 하나(멱등)', async () => {
    const b = new FakeBoss();
    const reg = createRegistry([cronJob, plain]);
    expect(await syncSchedules(b, reg)).toEqual({ scheduled: ['outbox.dispatch'], removed: [] });
    expect(await syncSchedules(b, reg)).toEqual({ scheduled: ['outbox.dispatch'], removed: [] });
    expect([...b.rows.values()]).toEqual([{ name: 'outbox.dispatch', cron: '* * * * *', tz: 'UTC' }]);
  });

  it('[ARCH-13.5] 정의에서 예약을 뺀 등록표 작업의 옛 예약은 지운다(등록표 밖 예약은 건드리지 않음)', async () => {
    const b = new FakeBoss();
    b.rows.set('test.plain', { name: 'test.plain', cron: '0 * * * *', tz: 'UTC' });
    b.rows.set('other.job', { name: 'other.job', cron: '0 0 * * *', tz: 'UTC' });
    expect(await syncSchedules(b, createRegistry([cronJob, plain]))).toEqual({ scheduled: ['outbox.dispatch'], removed: ['test.plain'] });
    expect([...b.rows.keys()].sort()).toEqual(['other.job', 'outbox.dispatch']);
  });

  it('[ARCH-13.5] 런타임 옵션은 예약 감시를 켠다(기본값) · 설치 인스턴스는 예약을 돌리지 않는다', () => {
    expect(runtimeBossOptions('postgres://x').schedule).not.toBe(false);
    expect(installBossOptions('postgres://x').schedule).toBe(false);
  });
});

describe('[F-570] 예약에도 작업의 singletonKey', () => {
  /** 넘긴 옵션을 그대로 기록하는 pg-boss */
  class OptsBoss extends FakeBoss {
    opts = new Map<string, object>();
    override async schedule(name: string, cron: string, data: object, o: { tz: string }) { this.opts.set(name, o); await super.schedule(name, cron, data, o); }
  }

  it('[F-570] judge.scan 1분 cron은 다른 경로 훑기와 같은 singletonKey(scan)로 등록 — exclusive 큐에서 겹치지 않는다 · 키 없는 작업은 키 없이', async () => {
    const b = new OptsBoss();
    await syncSchedules(b, productionRegistry());
    expect(b.opts.get(JUDGE_SCAN)).toEqual({ tz: 'UTC', singletonKey: JUDGE_SCAN_KEY });
    expect(b.opts.get('outbox.dispatch')).toEqual({ tz: 'UTC' });
  });
});
