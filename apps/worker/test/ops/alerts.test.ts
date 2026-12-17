import { describe, expect, it, vi } from 'vitest';
import { OPS_LIMITS } from '@neodb/domain';
import type { OpsCheckResult } from '../../src/ops/checks.js';
import { OPS_ALERT_TOPIC, opsAlertBizKey, opsAlertTopicReady, planAlert, writeOpsAlertOutbox, type OpenAlertRow } from '../../src/ops/alerts.js';

// T-P6-201 — 알림 전이 계획(rules opsAlertStep → ops.alerts 조건부 갱신 계획). §8.7 전이표 · §8.10 T-07(열림 1 → 재통지 1 → ok 3회 뒤 해결 1 → 새 발생).
const T0 = new Date('2026-12-18T00:00:00Z');
const at = (min: number) => new Date(T0.getTime() + min * 60_000);
const res = (level: OpsCheckResult['level'], over: Partial<OpsCheckResult> = {}): OpsCheckResult =>
  ({ key: 'disk.data', level, value: {}, message: '', measuredAt: T0.toISOString(), input: level, what: level === 'ok' ? null : `데이터 ${level}`, mode: 'write', ...over });
const TO = ['admin', 'owner'] as const;

/** 행 상태를 계획대로 바꾸며 차례로 돌린다(DB 없이 — 실행기는 통합 시험) */
function run(seq: Array<[OpsCheckResult, Date, { ack?: boolean }?]>) {
  let failStreak = 0;
  let open: OpenAlertRow | null = null;
  let nextId = 1;
  const events: string[] = [];
  for (const [r, now, o] of seq) {
    if (o?.ack && open) open = { ...open, acked: true, rev: open.rev + 1 };
    const p = planAlert(r, { failStreak }, open, [...TO], now);
    failStreak = p.failStreak;
    if (p.event) events.push(`${p.event}${p.plan.kind === 'open' ? `#${nextId}` : open ? `#${open.id}` : ''}`);
    const pl = p.plan;
    if (pl.kind === 'open') open = { id: String(nextId++), level: pl.level, okStreak: 0, notifiedAt: now.toISOString(), acked: false, count: 1, rev: 1 };
    else if (pl.kind === 'resolve') open = null;
    else if (open && pl.kind !== 'none') open = { ...open, ...(pl.kind === 'raise' ? { level: 'fail' as const } : {}), okStreak: pl.okStreak, notifiedAt: pl.notifiedAt ?? open.notifiedAt, count: open.count + (pl.bad ? 1 : 0), rev: open.rev + (pl.bump ? 1 : 0) };
  }
  return { events, open, failStreak };
}

describe('[T-P6-201] 알림 전이 계획(planAlert)', () => {
  it('[T-07] fail 2회 연속에 열림 1 → 24시간 뒤 재통지 1(5분마다 중복 없음) → ok 3회에 해결 1 → 다시 fail 2회면 새 발생으로 열림', () => {
    const seq: Array<[OpsCheckResult, Date]> = [[res('fail'), at(0)], [res('fail'), at(5)]];
    for (let m = 10; m <= 24 * 60; m += 5) seq.push([res('fail'), at(m)]);
    seq.push([res('fail'), at(24 * 60 + 5)]);
    seq.push([res('ok'), at(24 * 60 + 10)], [res('ok'), at(24 * 60 + 15)], [res('ok'), at(24 * 60 + 20)]);
    seq.push([res('fail'), at(24 * 60 + 25)], [res('fail'), at(24 * 60 + 30)]);
    expect(run(seq).events).toEqual(['open#1', 'renotify#1', 'resolve#1', 'open#2']);
  });

  it('[§8.7] 주의는 바로 열림 → 장애로 수준 상승(같은 발생, rev +1 · 글 · 받는 사람 갱신) · 확인하면 재통지 멈춤', () => {
    const r = run([[res('warn'), at(0)], [res('fail'), at(5)], [res('fail'), at(10), { ack: true }], [res('fail'), at(60 * 30)]]);
    expect(r.events).toEqual(['open#1', 'raise#1']);
    expect(r.open).toMatchObject({ level: 'fail', acked: true });
    const p = planAlert(res('fail', { what: '장애 글' }), { failStreak: 0 }, { id: 'a', level: 'warn', okStreak: 1, notifiedAt: at(0).toISOString(), acked: false, count: 3, rev: 4 }, ['admin'], at(5));
    expect(p.plan).toEqual({ kind: 'raise', id: 'a', rev: 4, what: '장애 글', to: ['admin'], okStreak: 0, notifiedAt: at(5).toISOString(), bad: true, bump: true });
  });

  it('[§8.7] ok가 2번 뒤 다시 fail이면 ok 연속이 처음부터(해결 안 됨) · 이어지는 fail은 횟수만(rev 그대로 — 확인 If-Match가 5분마다 깨지지 않게)', () => {
    const open: OpenAlertRow = { id: 'a', level: 'fail', okStreak: 2, notifiedAt: at(0).toISOString(), acked: false, count: 5, rev: 2 };
    const p = planAlert(res('fail'), { failStreak: 0 }, open, ['admin'], at(10));
    expect(p).toMatchObject({ event: null, plan: { kind: 'touch', id: 'a', rev: 2, okStreak: 0, bad: true, bump: false } });
    const ok = planAlert(res('ok'), { failStreak: 0 }, open, ['admin'], at(10));
    expect(ok).toMatchObject({ event: 'resolve', plan: { kind: 'resolve', id: 'a', rev: 2 } });
  });

  it('stale · 읽기 실패 · 출처 없음은 전이 없음(열린 알림 그대로, 연속 수 그대로) · 표시 전용 키(db.size · backup.verify)는 알림 없음', () => {
    const open: OpenAlertRow = { id: 'a', level: 'fail', okStreak: 1, notifiedAt: at(0).toISOString(), acked: false, count: 2, rev: 1 };
    expect(planAlert(res('fail', { input: 'stale' }), { failStreak: 1 }, open, ['admin'], at(5))).toEqual({ failStreak: 1, event: null, plan: { kind: 'none' } });
    expect(planAlert(res('unk', { mode: 'error' }), { failStreak: 1 }, null, ['admin'], at(5))).toEqual({ failStreak: 1, event: null, plan: { kind: 'none' } });
    expect(planAlert(res('fail', { key: 'db.size' }), { failStreak: 1 }, null, ['admin'], at(5))).toEqual({ failStreak: 0, event: null, plan: { kind: 'none' } });
    // 첫 fail은 열지 않는다(연속 1)
    expect(planAlert(res('fail'), { failStreak: 0 }, null, ['admin'], at(5))).toEqual({ failStreak: 1, event: null, plan: { kind: 'none' } });
    expect(OPS_LIMITS.failToOpen).toBe(2);
  });

  it('[§8.7] 알림 outbox — 토픽이 계약(OUTBOX_TOPICS_DB)에 생기기 전에는 쓰지 않는다(켜는 자리), 생기면 업무 키 = 발생 · 사건 · 회차', async () => {
    expect(OPS_ALERT_TOPIC).toBe('ops.alert');
    // 업무 키 = 계약 T-P6-103 domain opsAlertBizKey(회차 = 1 이상 정수 — 재통지는 바뀐 뒤 rev)
    expect(opsAlertBizKey({ alertId: 'a1', event: 'renotify', round: 3 })).toBe('ops:a1:renotify:3');
    expect(() => opsAlertBizKey({ alertId: 'a1', event: 'renotify', round: 0 })).toThrow();
    const insert = vi.fn(async () => ({ written: true, id: 1 }));
    const r = await writeOpsAlertOutbox({} as never, { alertId: 'a1', event: 'open', key: 'disk.data', level: 'fail', round: 1 }, { ready: () => false, write: insert });
    expect(r).toBe(false);
    expect(insert).not.toHaveBeenCalled();
    const w = await writeOpsAlertOutbox({} as never, { alertId: 'a1', event: 'open', key: 'disk.data', level: 'fail', round: 1 }, { ready: () => true, write: insert });
    expect(w).toBe(true);
    expect(insert).toHaveBeenCalledWith({}, { bizKey: 'ops:a1:open:1', topic: 'ops.alert', payload: { alertId: 'a1', event: 'open', key: 'disk.data', level: 'fail' } });
    // T-P6-103 합침 — 토픽이 켜졌다
    expect(opsAlertTopicReady()).toBe(true);
  });
});
