// BH-_shell-061 · TP4004-01 · 02 · 04 · R2 — 서버 세션 연장 확인 · 탭 사이 마지막 활동 공유 · 절전 복귀 첫 입력 · 세션 표지
import { describe, expect, it } from 'vitest';
import {
  IDLE_MS,
  KEEP_TEXT,
  PING_MS,
  RETRY_MS,
  SEEN_LAG_MS,
  SESSION_KEY,
  SHARED_KEY,
  TICK_MS,
  TOUCH_KEY,
  WARN_MS,
  CONFIRM_MS,
  CONFIRM_UNTIL_MS,
  WAIT_MS,
  AUTO_KEY,
  claimAuto,
  claimOnce,
  endSession,
  idleWatch,
  readSession,
  readShared,
  startSession,
  writeShared,
  type TouchResult,
} from '../src/shell/idleRules';

const T0 = 1_000_000;
const mapStore = (m: Map<string, string>) => ({ getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) });
type Confirm = (key: string, send: () => void, still: () => boolean) => void;
function rig(o: { shared?: { v: number }; touched?: { v: number }; session?: { v: string }; auto?: Map<string, string>; confirm?: Confirm; busy?: () => boolean; track?: (p: Promise<TouchResult>) => Promise<TouchResult> } = {}) {
  let t = T0;
  const log: string[] = [];
  const texts: string[] = [];
  const shared = o.shared ?? { v: 0 };
  const touched = o.touched ?? { v: 0 };
  const pend: Array<(r: TouchResult) => void> = [];
  const wakes: number[] = [];
  const w = idleWatch({
    now: () => t,
    warn: (x) => (log.push('warn'), texts.push(x)),
    dropWarn: () => log.push('drop'),
    kept: () => log.push(`kept:${KEEP_TEXT}`),
    expire: (why) => log.push(why === 'server' ? 'expire:server' : 'expire'),
    ...(o.session ? { session: () => o.session!.v } : {}),
    ...(o.busy ? { busy: o.busy } : {}),
    // 탭 사이 자동 확인 한 번(R31) — 공유 저장소 모의(잠금 안 = 동기 실행)
    ...(o.confirm ? { confirmOnce: o.confirm } : o.auto ? { confirmOnce: (key: string, send: () => void) => void (claimOnce(mapStore(o.auto!), key) && send()) } : {}),
    touch: () => {
      log.push('touch');
      const p = new Promise<TouchResult>((res) => pend.push(res));
      return o.track ? o.track(p) : p;
    },
    readShared: () => shared.v,
    writeShared: (x) => (shared.v = x),
    readTouched: () => touched.v,
    writeTouched: (x) => (touched.v = x),
    wake: (ms) => void wakes.push(ms),
  });
  const answer = async (r: TouchResult) => {
    pend.shift()!(r);
    await Promise.resolve();
    await Promise.resolve();
  };
  return { w, log, texts, shared, touched, answer, pend, wakes, at: (ms: number) => (t = T0 + ms) };
}

/**
 * 서버 모의(apps/api session.service resolve 그대로): lastSeen에서 30분이 넘으면 401, 60초가 넘었을 때만 lastSeen을 다시 쓴다.
 * 재기는 offset부터 TICK_MS마다(IdleWatch의 setInterval처럼 입력 시각과 어긋난다). run(until)은 until까지의 입력 · 재기를 차례로 처리한다.
 */
function serverRig(o: { seen: number; offset?: number; reply?: 'ok' | 'fail' }) {
  let t = 0;
  let tickAt = o.offset ?? 0;
  // reply 'fail' — 요청은 서버에 닿아 lastSeen을 갱신했지만 응답이 실패(서버 활동 연장이 가장 큰 경우)
  const s = { lastSeen: o.seen, warnedAt: -1, warnText: '', lastInput: 0, touchAt: [] as number[], expiredAt: -1 };
  const log: string[] = [];
  const w = idleWatch({
    now: () => t,
    warn: (x) => {
      s.warnText = x;
      s.warnedAt = t;
      log.push('warn');
    },
    dropWarn: () => log.push('drop'),
    kept: () => log.push('kept'),
    expire: (why) => {
      s.expiredAt = t;
      log.push(`expire:${why}`);
    },
    touch: () => {
      log.push('touch');
      s.touchAt.push(t);
      if (t - s.lastSeen > IDLE_MS) return Promise.resolve<TouchResult>('expired');
      if (t - s.lastSeen > 60e3) s.lastSeen = t;
      return Promise.resolve<TouchResult>(o.reply ?? 'ok');
    },
    readShared: () => 0,
    writeShared: () => undefined,
  });
  const flush = async () => {
    for (let i = 0; i < 4; i++) await Promise.resolve();
  };
  const run = async (until: number, o2: { inputs?: number[]; stopOnWarn?: boolean } = {}) => {
    const q = [...(o2.inputs ?? [])];
    for (;;) {
      if (o2.stopOnWarn && s.warnedAt >= 0) return;
      const next = Math.min(q[0] ?? Infinity, tickAt);
      if (next > until) break;
      t = next;
      if (q[0] === t) {
        q.shift();
        if (s.warnedAt < 0) s.lastInput = t;
        w.input();
        await flush();
      }
      if (tickAt === t) {
        tickAt += TICK_MS;
        w.tick();
        await flush();
      }
    }
    t = until;
  };
  /** 지금 입력([계속 쓰기] · 키) */
  const press = async () => {
    w.input();
    await flush();
  };
  return { w, s, log, run, press, now: () => t };
}
/** 화면을 연 뒤 서버 확인까지 마친 상태(확인을 보낸 시각 − SEEN_LAG_MS = 연 시각 — 서버 lastSeen ≥ 연 시각) — 알림은 입력 기준 25분 */
const OPENED = T0 + SEEN_LAG_MS;
const opened = () => rig({ touched: { v: OPENED } });
const WARN_AT = WARN_MS;

describe('세션 만료 감시 — 서버 연장(TP4004-01)', () => {
  it('[BH-_shell-061] 알림 중 입력 → 서버 확인 요청, 성공한 뒤에만 알림을 닫고 ‘세션을 이어 갑니다’', async () => {
    const { w, log, at, answer } = opened();
    at(WARN_AT);
    w.tick();
    at(WARN_AT + 1000);
    w.input();
    expect(log).toEqual(['warn', 'touch']);
    // 확인 중 다른 입력은 요청을 겹치지 않는다
    w.input();
    expect(log.filter((x) => x === 'touch')).toHaveLength(1);
    await answer('ok');
    expect(log).toEqual(['warn', 'touch', 'drop', `kept:${KEEP_TEXT}`]);
  });

  it('[BH-_shell-061] 서버가 세션이 끝났다고 답하면(401) 만료 화면 — 이어 간다는 안내 없음 · 서버가 끝낸 것으로 알린다(추가 로그아웃 없음 — R1)', async () => {
    const { w, log, at, answer } = opened();
    at(WARN_AT);
    w.tick();
    w.input();
    await answer('expired');
    expect(log).toEqual(['warn', 'touch', 'expire:server']);
    w.input();
    w.tick();
    expect(log.filter((x) => x.startsWith('expire'))).toHaveLength(1);
  });

  it('[BH-_shell-061] 확인 실패(네트워크 · 5xx) → 활동 · 확인 시각을 갱신하지 않는다 — 다음 재기에도 알림이 남고, 다음 입력에서 곧바로 다시 확인', async () => {
    const { w, log, at, answer, shared, touched } = opened();
    at(WARN_AT);
    w.tick();
    const sharedBefore = shared.v;
    at(WARN_AT + 1000);
    w.input();
    await answer('fail');
    expect(log).toEqual(['warn', 'touch']);
    // 실패한 입력은 활동이 아니다 — 공유 활동 · 공유 확인 시각 그대로
    expect(shared.v).toBe(sharedBefore);
    expect(touched.v).toBe(OPENED);
    // 타이머가 돌아도 알림을 닫지 않는다
    at(WARN_AT + 1000 + TICK_MS);
    w.tick();
    at(WARN_AT + 1000 + 2 * TICK_MS);
    w.tick();
    expect(log).toEqual(['warn', 'touch']);
    // 재시도는 막히지 않는다(알림 중에는 기다리지 않음)
    w.input();
    expect(log).toEqual(['warn', 'touch', 'touch']);
    await answer('ok');
    expect(log).toEqual(['warn', 'touch', 'touch', 'drop', `kept:${KEEP_TEXT}`]);
    expect(touched.v).toBe(T0 + WARN_AT + 1000 + 2 * TICK_MS);
    expect(shared.v).toBe(T0 + WARN_AT + 1000 + 2 * TICK_MS);
  });

  it('[BH-_shell-061] 알림 전 확인이 실패해도 공유 확인 시각을 쓰지 않고, RETRY_MS 뒤 입력에서 다시 보낸다', async () => {
    const { w, log, at, answer, touched } = rig();
    at(PING_MS);
    w.input();
    expect(log).toEqual(['touch']);
    await answer('fail');
    expect(touched.v).toBe(0);
    at(PING_MS + RETRY_MS - 1);
    w.input();
    expect(log).toEqual(['touch']);
    at(PING_MS + RETRY_MS);
    w.input();
    expect(log).toEqual(['touch', 'touch']);
    await answer('ok');
    expect(touched.v).toBe(T0 + PING_MS + RETRY_MS);
  });

  it('[BH-_shell-061] 알림 전 입력도 PING_MS마다 한 번 서버 활동을 갱신한다(조용히)', async () => {
    const { w, log, at, answer } = rig();
    at(PING_MS - 1);
    w.input();
    expect(log).toEqual([]);
    at(PING_MS);
    w.input();
    expect(log).toEqual(['touch']);
    await answer('ok');
    at(PING_MS + 10);
    w.input();
    expect(log).toEqual(['touch']);
    at(2 * PING_MS + 10);
    w.input();
    expect(log).toEqual(['touch', 'touch']);
    await answer('expired');
    expect(log.at(-1)).toBe('expire:server');
  });

  /**
   * 서버 모의 — 어떤 입력 순서 · 재기 어긋남에서도
   * ① 서버 만료(lastSeen + 30분 초과)가 화면이 스스로 끝내는 시각(마지막 입력 + 30분 하나 — 수정 4 R32)보다 먼저 오지 않고
   * ② 그 직전의 [계속 쓰기]는 서버 확인이 성공해 이어 가며(로그아웃 없음)
   * ③ 그 직후에는 화면이 스스로 끝낸다(확인 요청 없이 — 입력 기준 30분이 지났다).
   */
  it('[BH-_shell-061] 서버 모의 — 만료 시각(마지막 입력 + 30분) 경계: 직전 [계속 쓰기]는 서버 세션을 실제로 잇고, 직후에는 화면이 끝낸다(서버 만료가 먼저 오지 않음)', async () => {
    const schedules: Array<{ seen: number; inputs: number[] }> = [
      { seen: -59e3, inputs: [] }, // 화면을 연 요청이 lastSeen을 다시 쓰지 않았다(바로 앞 요청이 59초 전)
      { seen: -59e3, inputs: Array.from({ length: 12 }, (_, i) => (i + 1) * 37e3) }, // 37초마다 입력하다 멈춤
      { seen: 0, inputs: [PING_MS - 1, PING_MS + 59e3, 2 * PING_MS + 50e3, 3 * PING_MS + 70e3] },
      { seen: -30e3, inputs: [61e3, 125e3, 179e3, 241e3, 299e3] },
    ];
    for (const sc of schedules) {
      for (const offset of [0, 5300, 14_900]) {
        const tag = `${sc.inputs.length}회 입력 · 재기 +${offset}ms`;
        const near = serverRig({ seen: sc.seen, offset });
        await near.run(2 * IDLE_MS, { inputs: sc.inputs, stopOnWarn: true });
        const { warnedAt, lastInput } = near.s;
        expect(warnedAt, `알림이 떠야 한다(${tag})`).toBeGreaterThan(0);
        expect(near.s.warnText, tag).toMatch(/^5분 뒤 세션이 끝납니다 — 25분 동안 입력이 없었습니다/);
        // 보통은 입력 기준 25분에 뜬다(재기 간격만큼 늦을 수 있음)
        expect(warnedAt - lastInput, tag).toBeGreaterThanOrEqual(WARN_MS);
        expect(warnedAt - lastInput, tag).toBeLessThan(WARN_MS + TICK_MS);
        // 만료 시각은 하나 — 알림이 재기 간격만큼 늦게 떴어도 미루지 않는다(R32)
        const endAt = lastInput + IDLE_MS;
        // ① 서버 만료가 화면이 끝내는 시각보다 먼저 오지 않는다
        expect(near.s.lastSeen + IDLE_MS, `서버 만료가 안내보다 먼저 오지 않음(${tag})`).toBeGreaterThanOrEqual(endAt);
        // ② 직전(1초 전)의 [계속 쓰기] — 화면은 끝내지 않았고, 서버 세션이 실제로 이어진다
        await near.run(endAt - 1000);
        expect(near.log.some((x) => x.startsWith('expire')), tag).toBe(false);
        await near.press();
        expect(near.log.slice(-3), `직전 [계속 쓰기]는 확인 요청 → 성공 → 이어 감(${tag})`).toEqual(['touch', 'drop', 'kept']);
        expect(near.s.lastSeen, tag).toBe(endAt - 1000);
        // ③ 직후 — 입력 없이 재면 화면이 끝낸다(확인 요청 없이), 그 뒤의 입력은 아무것도 하지 않는다
        const after = serverRig({ seen: sc.seen, offset });
        await after.run(2 * IDLE_MS, { inputs: sc.inputs, stopOnWarn: true });
        await after.run(endAt + TICK_MS);
        const tail = after.log.slice(after.log.indexOf('warn') + 1);
        expect(tail, `직후 — 화면이 스스로 끝냄(${tag})`).toEqual(['expire:idle']);
        await after.press();
        expect(after.log.at(-1)).toBe('expire:idle');
        expect(after.log.filter((x) => x.startsWith('expire'))).toHaveLength(1);
      }
    }
  });

  it('[BH-_shell-061] TP4004-R21 — 경고 뒤 4분 55초에 [계속 쓰기] → 확인 요청이 성공하면 로그아웃하지 않고 이어 간다(서버 세션이 살아 있음)', async () => {
    // 화면을 연 요청이 lastSeen을 다시 쓰지 않았다(59초 전 요청) · 재기는 연 뒤 15초마다(알림 = 입력 기준 25분 — 4분 55초 뒤도 만료 시각 전)
    const r = serverRig({ seen: -59e3, offset: 0 });
    await r.run(2 * IDLE_MS, { stopOnWarn: true });
    expect(r.s.warnedAt).toBeGreaterThan(0);
    await r.run(r.s.warnedAt + 4 * 60e3 + 55e3);
    expect(r.log.some((x) => x.startsWith('expire'))).toBe(false);
    await r.press();
    expect(r.log.slice(-3), '[계속 쓰기] → 확인 요청 → 성공 → 이어 감').toEqual(['touch', 'drop', 'kept']);
    expect(r.log.some((x) => x.startsWith('expire')), '로그아웃 안 됨').toBe(false);
    // 이어 간 뒤 다시 25분 — 그 전에는 알림 없음
    const keptAt = r.now();
    await r.run(keptAt + WARN_MS - 10e3);
    expect(r.log.filter((x) => x === 'warn')).toHaveLength(1);
    await r.run(keptAt + WARN_MS + TICK_MS);
    expect(r.log.filter((x) => x === 'warn')).toHaveLength(2);
  });

  it('[BH-_shell-061] 보수적 추정 시각(서버 확인 − 60초)이 30분을 넘어도 입력 기준 30분 전에는 스스로 끝내지 않는다 — 입력이 오면 확인부터', async () => {
    // 확인이 계속 실패(네트워크) → 서버 확인 시각은 화면을 연 때 그대로, 입력은 그 뒤에도 있었다
    const { w, log, texts, at, answer } = rig();
    at(PING_MS);
    w.input(); // 활동(확인 요청 — 실패)
    await answer('fail');
    at(PING_MS + RETRY_MS);
    w.input();
    await answer('fail');
    // 보수적 추정(연 시각 − 60초)으로 25분 — 입력 기준(마지막 입력 PING_MS + RETRY_MS)으로는 아직 21분대
    // 재기가 늦게 돌아 입력 + CONFIRM_UNTIL_MS가 지났다 — 자동 확인 없이 바로 이른 알림(R31)
    at(WARN_MS - SEEN_LAG_MS);
    w.tick();
    expect(log).toEqual(['touch', 'touch', 'warn']);
    expect(texts[0], 'D-127 — 실제 입력 없는 분(내림) · 남은 시간은 입력 기준 만료 시각까지(R32)').toBe(
      '9분 뒤 세션이 끝납니다 — 21분 동안 입력이 없었습니다. 계속 쓰려면 [계속 쓰기]를 누르세요(아무 입력이나 해도 이어집니다).',
    );
    // 추정 30분(연 시각 − 60초 + 30분)이 지나도 입력 기준 30분 전이면 끝내지 않는다
    at(IDLE_MS);
    w.tick();
    expect(log.some((x) => x.startsWith('expire'))).toBe(false);
    // 입력 → 확인 요청부터, 성공이면 알림을 닫고 이어 간다
    w.input();
    expect(log.at(-1)).toBe('touch');
    await answer('ok');
    expect(log.slice(-2)).toEqual(['drop', `kept:${KEEP_TEXT}`]);
    expect(log.some((x) => x.startsWith('expire'))).toBe(false);
  });

  it('[BH-_shell-061] 확인되지 않은 활동은 CONFIRM_MS(60초 + 재기 한 번) 뒤 한 번 조용히 확인 → 보통은 입력 기준 25분에 알림(24분 50초에는 알림 없음)', async () => {
    const { w, log, texts, at, answer, touched } = rig();
    at(CONFIRM_MS - 1);
    w.tick();
    expect(log).toEqual([]);
    at(CONFIRM_MS);
    w.tick();
    expect(log, '화면을 연 요청을 서버가 확인했을 가장 이른 시각이 연 시각이 되도록 한 번').toEqual(['touch']);
    await answer('ok');
    expect(touched.v).toBe(T0 + CONFIRM_MS);
    at(3 * PING_MS);
    w.tick();
    at(WARN_MS - 10e3);
    w.tick();
    expect(log, '더 보내지 않음 · 24분 50초 알림 없음').toEqual(['touch']);
    at(WARN_MS);
    w.tick();
    expect(log).toEqual(['touch', 'warn']);
    expect(texts[0]).toBe('5분 뒤 세션이 끝납니다 — 25분 동안 입력이 없었습니다. 계속 쓰려면 [계속 쓰기]를 누르세요(아무 입력이나 해도 이어집니다).');
  });

  it('[BH-_shell-061] 재기가 늦게 와도(절전 · 시계 건너뜀) — 입력 + CONFIRM_UNTIL_MS 안이면 확인 한 번, 지났으면 확인 없이 보수적 추정으로 알림(R31) · 401이면 만료', async () => {
    const a = rig();
    a.at(4 * 60e3);
    a.w.tick();
    expect(a.log, '기한 안의 늦은 재기 — 확인 한 번').toEqual(['touch']);
    await a.answer('ok');
    a.at(WARN_MS - 10e3);
    a.w.tick();
    expect(a.log, '확인됨 — 입력 기준 24분 50초에는 알림 없음').toEqual(['touch']);
    a.at(WARN_MS);
    a.w.tick();
    expect(a.log).toEqual(['touch', 'warn']);

    const b = rig();
    b.at(WARN_MS - 10e3);
    b.w.tick();
    expect(b.log, '기한 지남 — 확인 없이 보수적 추정(연 시각 − 60초)으로 바로 알림').toEqual(['warn']);
    expect(b.texts[0]).toBe('6분 뒤 세션이 끝납니다 — 24분 동안 입력이 없었습니다. 계속 쓰려면 [계속 쓰기]를 누르세요(아무 입력이나 해도 이어집니다).');

    const c = rig();
    c.at(WARN_MS + 60e3);
    c.w.tick();
    expect(c.log).toEqual(['warn']);
    expect(c.texts[0]).toBe('4분 뒤 세션이 끝납니다 — 25분 동안 입력이 없었습니다. 계속 쓰려면 [계속 쓰기]를 누르세요(아무 입력이나 해도 이어집니다).');
    c.w.input();
    await c.answer('expired');
    expect(c.log).toEqual(['warn', 'touch', 'expire:server']);

    // 확인 답이 RETRY_MS 넘게 늦으면 보수적 추정으로 알림 — 늦게 온 성공으로 알림이 필요 없어지면 조용히 닫는다(그 요청을 보낸 입력은 알림 전이라 ‘이어 갑니다’ 없음)
    const d = rig();
    d.at(WARN_MS - 60e3);
    d.w.input(); // 알림 전 입력 — 확인 요청(답이 늦음)
    d.at(WARN_MS - 60e3 + 5e3);
    d.w.tick();
    expect(d.log, '확인 중에는 이른 알림을 미룬다').toEqual(['touch']);
    d.at(WARN_MS - 60e3 + RETRY_MS);
    d.w.tick();
    expect(d.log).toEqual(['touch', 'warn']);
    await d.answer('ok');
    expect(d.log).toEqual(['touch', 'warn', 'drop']);
    // 알림 중 입력은 그 늦은 요청을 기다리지 않고 새 확인을 보낸다
    const e = rig();
    e.at(WARN_MS - 60e3);
    e.w.input();
    e.at(WARN_MS - 60e3 + RETRY_MS);
    e.w.tick();
    e.w.input();
    expect(e.log).toEqual(['touch', 'warn', 'touch']);
    await e.answer('ok'); // 늦은 확인 — 확인 시각만
    await e.answer('ok'); // 알림 중 입력의 확인
    expect(e.log).toEqual(['touch', 'warn', 'touch', 'drop', `kept:${KEEP_TEXT}`]);
  });

  it('[BH-_shell-061] TP4004-R2 — 늦게 온 성공 응답은 더 최신 공유 확인 시각을 덮지 않고, 그 사이 세션 표지가 바뀌었으면 쓰지 않는다', async () => {
    const a = rig({ session: { v: 's1' } });
    a.at(PING_MS);
    a.w.input();
    a.touched.v = T0 + PING_MS + 30e3; // 다른 탭의 더 최신 확인
    a.at(PING_MS + 40e3);
    await a.answer('ok');
    expect(a.touched.v, '더 최신 값은 그대로').toBe(T0 + PING_MS + 30e3);

    const session = { v: 's1' };
    const b = rig({ session });
    b.at(PING_MS);
    b.w.input();
    // 다른 탭이 다시 로그인 — 새 표지 · 지난 공유 시각 비움
    session.v = 's2';
    b.touched.v = 0;
    await b.answer('ok');
    expect(b.touched.v, '지난 세션의 응답은 새 세션의 공유 시각을 쓰지 않는다').toBe(0);

    const c = rig({ session: { v: 's1' } });
    c.at(PING_MS);
    c.w.input();
    await c.answer('ok');
    expect(c.touched.v, '같은 표지 · 더 최신이면 쓴다').toBe(T0 + PING_MS);
  });
});

describe('세션 만료 감시 — 탭 사이 공유(TP4004-02)', () => {
  it('[BH-_shell-061] 입력은 공유 시각에 쓰고, 다른 탭이 쓴 최신 활동이 있으면 30분이 지나도 끝내지 않는다', async () => {
    const shared = { v: 0 };
    const touched = { v: OPENED };
    const a = rig({ shared, touched });
    const b = rig({ shared, touched });
    a.at(1000);
    b.at(1000);
    a.w.input();
    expect(shared.v).toBe(T0 + 1000);
    // 다른 탭(b)은 입력이 없다 — 20분 뒤 a에서 입력(서버 확인 성공)
    a.at(20 * 60e3);
    a.w.input();
    await a.answer('ok');
    expect(touched.v).toBe(T0 + 20 * 60e3);
    // a 탭은 입력 뒤 CONFIRM_MS에 한 번 더 확인했다(서버 lastSeen ≥ a의 마지막 입력)
    a.at(20 * 60e3 + CONFIRM_MS);
    a.w.tick();
    await a.answer('ok');
    expect(touched.v).toBe(T0 + 20 * 60e3 + CONFIRM_MS);
    b.at(IDLE_MS + 1000);
    b.w.tick();
    expect(b.log).toEqual([]);
    // 25분 알림도 공유 시각 기준 — a의 마지막 입력에서 25분 · 30분
    b.at(20 * 60e3 + WARN_AT - 1);
    b.w.tick();
    expect(b.log).toEqual([]);
    b.at(20 * 60e3 + WARN_AT);
    b.w.tick();
    expect(b.log).toEqual(['warn']);
    b.at(20 * 60e3 + IDLE_MS - 1);
    b.w.tick();
    expect(b.log).toEqual(['warn']);
    b.at(20 * 60e3 + IDLE_MS);
    b.w.tick();
    expect(b.log).toEqual(['warn', 'expire']);
  });

  it('[BH-_shell-061] 알림 중에 다른 탭이 이어 가면(활동 + 서버 확인) 이 탭의 알림은 조용히 닫힌다(이어 간다는 안내는 그 탭에서)', () => {
    const shared = { v: 0 };
    const touched = { v: OPENED };
    const b = rig({ shared, touched });
    b.at(WARN_AT);
    b.w.tick();
    // 다른 탭의 입력만으로는(서버 확인 전) 닫지 않는다
    shared.v = T0 + WARN_AT + 500;
    b.at(WARN_AT + 600);
    b.w.tick();
    expect(b.log).toEqual(['warn']);
    touched.v = T0 + WARN_AT + 550; // 그 탭의 서버 확인 성공
    b.at(WARN_AT + 700);
    b.w.tick();
    expect(b.log).toEqual(['warn', 'drop']);
  });

  it('[BH-_shell-061] 공유 저장소 — 키 하나에 시각, 못 읽으면 0 · 쓰기 실패는 삼킨다', () => {
    const m = new Map<string, string>();
    const st = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    expect(readShared(st)).toBe(0);
    writeShared(st, 12345);
    expect(readShared(st)).toBe(12345);
    m.set([...m.keys()][0]!, 'x');
    expect(readShared(st)).toBe(0);
    const bad = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('full'); } };
    expect(readShared(bad)).toBe(0);
    expect(() => writeShared(bad, 1)).not.toThrow();
  });

  it('[BH-_shell-061] 세션 표지(R2) — 로그인하면 새 표지 · 지난 세션의 공유 시각을 비우고, 로그아웃하면 모두 지운다 · 저장소 오류는 삼킨다', () => {
    const m = new Map<string, string>([
      [SHARED_KEY, '5'],
      [TOUCH_KEY, '6'],
    ]);
    const st = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
    startSession(st, 's1');
    expect(readSession(st)).toBe('s1');
    expect(m.get(SESSION_KEY)).toBe('s1');
    expect(m.has(SHARED_KEY) || m.has(TOUCH_KEY)).toBe(false);
    startSession(st);
    expect(readSession(st)).not.toBe('s1');
    expect(readSession(st)).not.toBe('');
    m.set(SHARED_KEY, '7');
    endSession(st);
    expect(readSession(st)).toBe('');
    expect([...m.keys()]).toEqual([]);
    const bad = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('full'); }, removeItem: () => { throw new Error('denied'); } };
    expect(readSession(bad)).toBe('');
    expect(() => startSession(bad)).not.toThrow();
    expect(() => endSession(bad)).not.toThrow();
  });
});

describe('세션 만료 감시 — 절전 복귀(TP4004-04)', () => {
  it('[BH-_shell-061] 30분 넘게 멈췄다 돌아온 첫 입력은 시각을 덮지 않고 만료로 간다', () => {
    const { w, log, at } = rig();
    at(IDLE_MS + 5 * 60e3);
    w.input();
    expect(log).toEqual(['expire']);
  });
});

describe('세션 만료 감시 — 서버 확인 시각 공유(F-393과 겹치지 않음)', () => {
  function rig2(touched: { v: number }, result: () => Promise<TouchResult> = () => Promise.resolve('ok')) {
    let t = T0;
    const log: string[] = [];
    const w = idleWatch({
      now: () => t,
      warn: () => log.push('warn'),
      dropWarn: () => log.push('drop'),
      kept: () => log.push('kept'),
      expire: () => log.push('expire'),
      touch: () => (log.push('touch'), result()),
      readShared: () => 0,
      writeShared: () => undefined,
      readTouched: () => touched.v,
      writeTouched: (x) => (touched.v = x),
    });
    return { w, log, at: (ms: number) => (t = T0 + ms) };
  }
  const flush = async () => {
    await Promise.resolve();
    await Promise.resolve();
  };

  it('[BH-_shell-061] 다른 탭 · 모델 화면이 최근에 서버를 확인했으면 보내지 않고, 성공하면 보낸 시각을 공유한다', async () => {
    const touched = { v: 0 };
    const { w, log, at } = rig2(touched);
    touched.v = T0 + PING_MS; // 다른 곳에서 확인
    at(PING_MS + 10);
    w.input();
    expect(log).toEqual([]);
    at(2 * PING_MS + 10);
    w.input();
    expect(log).toEqual(['touch']);
    await flush();
    expect(touched.v).toBe(T0 + 2 * PING_MS + 10);
  });

  it('[BH-_shell-061] 지금보다 뒤의 공유 값(시계 어긋남)은 믿지 않는다 — 확인을 건너뛰거나 만료를 미루지 않음', () => {
    const touched = { v: 9e15 };
    const { w, log, at } = rig2(touched);
    at(PING_MS);
    w.input();
    expect(log).toEqual(['touch']);
    const shared = { v: 9e15 };
    const b = rig({ shared, touched: { v: 9e15 } });
    b.at(IDLE_MS);
    b.w.tick();
    expect(b.log).toEqual(['expire']);
  });

  it('[F-393] 모델 화면 활동 요청 — 공유된 최근 확인이 간격 안이면 보내지 않고, 성공했을 때만 보낸 시각을 공유한다', async () => {
    const { createActivity, ACTIVITY_GAP } = await import('../src/pages/model/collab/activity');
    let now = 0;
    const box = { v: 0 };
    const calls: number[] = [];
    let next: () => Promise<unknown> = () => Promise.resolve({ ok: true as const, status: 200 });
    const a = createActivity({
      now: () => now,
      onDenied: () => undefined,
      touch: () => (calls.push(now), next()) as never,
      touched: { read: () => box.v, write: (t) => (box.v = t) },
    });
    box.v = ACTIVITY_GAP - 1000; // 셸이 방금 확인
    now = ACTIVITY_GAP + 10;
    a.poke();
    expect(calls).toEqual([]);
    now = 2 * ACTIVITY_GAP;
    a.poke();
    expect(calls).toEqual([2 * ACTIVITY_GAP]);
    await flush();
    expect(box.v).toBe(2 * ACTIVITY_GAP);
    box.v = 9e15; // 미래 값은 무시
    now = 3 * ACTIVITY_GAP;
    a.poke();
    expect(calls).toHaveLength(2);
    await flush();
    // 실패(5xx · 네트워크)는 공유 확인 시각을 쓰지 않는다 — 셸의 재확인을 막지 않게
    box.v = 0;
    next = () => Promise.resolve({ ok: false as const, status: 503, error: { code: 'X' } });
    now = 4 * ACTIVITY_GAP;
    a.poke();
    await flush();
    expect(box.v).toBe(0);
    next = () => Promise.reject(new Error('net'));
    now = 5 * ACTIVITY_GAP;
    a.poke();
    await flush();
    expect(calls).toHaveLength(4);
    expect(box.v).toBe(0);
  });

  it('[F-393] F-1346 — 같은 탭에서 답을 기다리는 확인(셸 감시 · 모델 화면 활동 요청)이 있으면 같은 입력에 겹쳐 보내지 않는다', async () => {
    const { createActivity, ACTIVITY_GAP } = await import('../src/pages/model/collab/activity');
    const { trackTouch, touchInFlight } = await import('../src/shell/idleRules');
    let now = 10 * ACTIVITY_GAP;
    const box = { v: 0 };
    const calls: number[] = [];
    const a = createActivity({
      now: () => now,
      onDenied: () => undefined,
      touch: () => (calls.push(now), Promise.resolve({ ok: true as const, status: 200 })) as never,
      touched: { read: () => box.v, write: (t) => (box.v = t) },
    });
    // 셸 감시가 방금 같은 입력으로 확인을 보냈다(아직 답 없음)
    let done!: () => void;
    void trackTouch(now + ACTIVITY_GAP, new Promise<void>((r) => (done = r)));
    now += ACTIVITY_GAP;
    expect(touchInFlight(now)).toBe(true);
    a.poke();
    expect(calls, '셸 확인이 진행 중이면 보내지 않는다').toEqual([]);
    done();
    await flush();
    await flush();
    await flush();
    expect(touchInFlight(now)).toBe(false);
    // 셸 확인이 끝났는데 성공하지 않았다(공유 시각 없음) — 다음 활동을 기다리지 않고 곧 보낸다(TPG4F1-01 — 간격은 그대로, 첫 요청 뒤 5분)
    expect(calls).toEqual([now]);
    a.poke();
    expect(calls, '이미 보냈다 — 같은 주기에 다시 보내지 않는다').toEqual([now]);
    // 모델 화면 요청이 답을 기다리는 동안은 셸 감시도 이 탭의 진행 중 확인으로 본다
    let held!: () => void;
    let bNow = now;
    const b = createActivity({ now: () => bNow, onDenied: () => undefined, touch: () => new Promise((r) => (held = () => r({ ok: true as const, status: 200 } as never))) as never, touched: { read: () => 0, write: () => undefined } });
    bNow = now + ACTIVITY_GAP;
    b.poke();
    expect(touchInFlight(now + ACTIVITY_GAP)).toBe(true);
    held();
    await flush();
    expect(touchInFlight(now + ACTIVITY_GAP)).toBe(false);
    // 보낸 지 RETRY_MS가 넘은 진행 중 확인은 막지 않는다(답이 없는 요청 하나가 영영 막지 않게) · 지금보다 뒤의 값도 믿지 않는다
    void trackTouch(now, new Promise(() => undefined));
    expect(touchInFlight(now + RETRY_MS)).toBe(false);
    expect(touchInFlight(now - 1)).toBe(false);
  });

  it('[F-393] F-1346 — 셸 감시는 이 탭의 다른 확인이 진행 중이면(busy) 입력 확인을 보내지 않고, 끝나면 다음 입력에서 보낸다', () => {
    let busy = true;
    const { w, log, at } = rig({ busy: () => busy });
    at(PING_MS);
    w.input();
    expect(log).toEqual([]);
    busy = false;
    at(PING_MS + 1000);
    w.input();
    expect(log).toEqual(['touch']);
  });

  it('[F-393] TP4004-R22 — 모델 화면 활동 요청의 늦은 성공도 요청을 보낸 세션 표지 = 지금 표지이고 더 최신일 때만 공유 확인 시각을 쓴다', async () => {
    const { createActivity } = await import('../src/pages/model/collab/activity');
    let now = 0;
    const box = { v: 0 };
    const mark = { v: 's1' };
    const pend: Array<() => void> = [];
    const a = createActivity({
      now: () => now,
      gap: 1000,
      onDenied: () => undefined,
      touch: () => new Promise((res) => pend.push(() => res({ ok: true as const, status: 200 } as never))) as never,
      touched: { read: () => box.v, write: (t) => (box.v = t) },
      session: () => mark.v,
    });
    now = 5000;
    a.poke();
    box.v = 6000; // 그 사이 셸이 더 최신 확인
    now = 7000;
    pend.shift()!();
    await flush();
    expect(box.v, '더 최신 값은 그대로').toBe(6000);
    now = 9000;
    a.poke();
    mark.v = 's2'; // 다른 탭이 다시 로그인 — 지난 공유 시각 비움
    box.v = 0;
    pend.shift()!();
    await flush();
    expect(box.v, '지난 세션의 응답은 쓰지 않는다').toBe(0);
    now = 11000;
    a.poke();
    pend.shift()!();
    await flush();
    expect(box.v, '같은 표지 · 더 최신이면 쓴다').toBe(11000);
  });
});

const TAIL = '계속 쓰려면 [계속 쓰기]를 누르세요(아무 입력이나 해도 이어집니다).';
describe('세션 만료 감시 — 고정 규칙(수정 4 — TP4004-R32 · R31 · 01)', () => {
  it('[BH-_shell-061] R32 — 만료 시각은 하나(마지막 입력 + 30분): 타이머가 늦어 29분 45초에 첫 경고를 띄워도 30분에 만료 · 안내는 목업대로 최소 ‘1분 뒤’(R42)', () => {
    const { w, log, texts, at } = opened();
    at(IDLE_MS - 15e3);
    w.tick();
    expect(log).toEqual(['warn']);
    expect(texts[0]).toBe(`1분 뒤 세션이 끝납니다 — 25분 동안 입력이 없었습니다. ${TAIL}`);
    at(IDLE_MS - 1);
    w.tick();
    expect(log).toEqual(['warn']);
    at(IDLE_MS);
    w.tick();
    expect(log, '경고를 보인 시간과 상관없이 입력 기준 30분에 만료').toEqual(['warn', 'expire']);
  });

  it('[BH-_shell-061] R32 — 이른 경고(D-127)도 남은 시간은 입력 기준 만료 시각에서 세고, 만료도 그 시각 그대로', async () => {
    const { w, log, texts, at, answer } = rig();
    at(CONFIRM_MS);
    w.tick();
    await answer('fail'); // 확인 실패 — 보수적 추정(연 시각 − 60초)으로 일찍 경고
    at(WARN_MS - SEEN_LAG_MS);
    w.tick();
    expect(log).toEqual(['touch', 'warn']);
    expect(texts[0]).toBe(`6분 뒤 세션이 끝납니다 — 24분 동안 입력이 없었습니다. ${TAIL}`);
    at(IDLE_MS - 1);
    w.tick();
    expect(log.some((x) => x.startsWith('expire'))).toBe(false);
    at(IDLE_MS);
    w.tick();
    expect(log.at(-1)).toBe('expire');
  });

  it('[BH-_shell-061] R31 — 자동 확인은 같은 마지막 입력에 한 번: 실패해도 다시 보내지 않고 보수적 추정으로 경고(D-127) · 30분에 만료', async () => {
    const { w, log, at, answer } = rig();
    at(CONFIRM_MS);
    w.tick();
    expect(log).toEqual(['touch']);
    await answer('fail');
    for (let ms = CONFIRM_MS + TICK_MS; ms < IDLE_MS; ms += TICK_MS) {
      at(ms);
      w.tick();
    }
    expect(log.filter((x) => x === 'touch'), '같은 입력으로 다시 보내지 않음').toHaveLength(1);
    expect(log).toEqual(['touch', 'warn']);
    at(IDLE_MS);
    w.tick();
    expect(log.at(-1)).toBe('expire');
  });

  it('[BH-_shell-061] R31 — 늦게 돈 타이머: 입력 + CONFIRM_UNTIL_MS(5분)가 지났으면 자동 확인을 보내지 않는다(확인 없이 보수적 추정으로 경고)', () => {
    expect(CONFIRM_UNTIL_MS).toBe(5 * 60e3);
    const a = rig();
    a.at(CONFIRM_UNTIL_MS - 1);
    a.w.tick();
    expect(a.log, '기한 안 — 한 번').toEqual(['touch']);
    const b = rig();
    b.at(CONFIRM_UNTIL_MS);
    b.w.tick();
    expect(b.log, '기한 지남 — 보내지 않음').toEqual([]);
    b.at(WARN_MS - 10e3);
    b.w.tick();
    expect(b.log, '24분 50초 — 확인 없이 보수적 추정으로 경고').toEqual(['warn']);
    expect(b.texts[0]).toBe(`6분 뒤 세션이 끝납니다 — 24분 동안 입력이 없었습니다. ${TAIL}`);
  });

  it('[BH-_shell-061] R31 — 서버 모의: 응답이 계속 실패해도(요청은 서버에 닿음) 입력 없이 보낸 요청은 입력 사이마다 한 번 · 서버 활동은 마지막 입력 + CONFIRM_MS + 재기 한 번을 넘지 않는다', async () => {
    const inputs = [61e3, 4 * 60e3 + 7e3, 9 * 60e3 + 500];
    const lastInput = inputs.at(-1)!;
    for (const offset of [0, 5300, 14_900]) {
      const tag = `재기 +${offset}ms`;
      const r = serverRig({ seen: 0, offset, reply: 'fail' });
      await r.run(2 * IDLE_MS, { inputs });
      const bounds = [0, ...inputs, Infinity];
      for (let i = 0; i + 1 < bounds.length; i++) {
        const quiet = r.s.touchAt.filter((x) => x > bounds[i]! && x < bounds[i + 1]!);
        expect(quiet.length, `입력 없는 요청은 입력 사이마다 한 번까지(${tag} · ${i})`).toBeLessThanOrEqual(1);
      }
      expect(r.s.lastSeen, `서버 활동 연장 상한(${tag})`).toBeLessThanOrEqual(lastInput + CONFIRM_MS + TICK_MS);
      expect(r.log.filter((x) => x.startsWith('expire')), tag).toEqual(['expire:idle']);
      expect(r.s.expiredAt, tag).toBeGreaterThanOrEqual(lastInput + IDLE_MS);
      expect(r.s.expiredAt, tag).toBeLessThan(lastInput + IDLE_MS + TICK_MS);
    }
  });

  it('[BH-_shell-061] 01 — 만료 1초 전 [계속 쓰기]의 확인이 만료 시각을 지나 성공하면 로그아웃하지 않고 이어 간다(최대 10초 기다림)', async () => {
    expect(WAIT_MS).toBe(10e3);
    const { w, log, at, answer, wakes } = opened();
    at(WARN_AT);
    w.tick();
    at(IDLE_MS - 1000);
    w.input();
    expect(log).toEqual(['warn', 'touch']);
    at(IDLE_MS);
    w.tick();
    expect(wakes, '기다림이 끝나는 때 다시 잰다').toContain(WAIT_MS);
    at(IDLE_MS + 3000);
    w.input();
    w.tick();
    expect(log, '답을 기다린다 — 로그아웃하지 않고 새 요청도 보내지 않음').toEqual(['warn', 'touch']);
    at(IDLE_MS + 4000);
    await answer('ok');
    expect(log).toEqual(['warn', 'touch', 'drop', `kept:${KEEP_TEXT}`]);
    // 새 만료 시각 = [계속 쓰기] 입력 + 30분
    at(2 * IDLE_MS - 1000 - 1);
    w.tick();
    expect(log.some((x) => x.startsWith('expire'))).toBe(false);
    at(2 * IDLE_MS - 1000);
    w.tick();
    expect(log.at(-1)).toBe('expire');
  });

  it('[BH-_shell-061] 01 — 기다리는 확인이 실패 · 401 · 10초 넘게 답이 없으면 만료 처리', async () => {
    const start = () => {
      const r = opened();
      r.at(WARN_AT);
      r.w.tick();
      r.at(IDLE_MS - 1000);
      r.w.input();
      r.at(IDLE_MS + 2000);
      r.w.tick();
      expect(r.log).toEqual(['warn', 'touch']);
      return r;
    };
    const a = start();
    await a.answer('fail');
    expect(a.log).toEqual(['warn', 'touch', 'expire']);
    const b = start();
    await b.answer('expired');
    expect(b.log).toEqual(['warn', 'touch', 'expire:server']);
    const c = start();
    c.at(IDLE_MS + WAIT_MS - 1);
    c.w.tick();
    expect(c.log).toEqual(['warn', 'touch']);
    c.at(IDLE_MS + WAIT_MS);
    c.w.tick();
    expect(c.log).toEqual(['warn', 'touch', 'expire']);
    await c.answer('ok'); // 늦은 성공은 아무것도 하지 않는다
    expect(c.log).toEqual(['warn', 'touch', 'expire']);
  });
});

describe('세션 만료 감시 — 수정 5(TP4004-R31 탭 사이 · R41 절대 마감)', () => {
  it('[BH-_shell-061] R31 — 같은 세션의 두 탭이 첫 응답 전에 같은 공유 입력 시각을 보아도 자동 확인 요청은 1건(세션 표지 + 마지막 공유 입력 시각)', async () => {
    const shared = { v: 0 };
    const touched = { v: 0 };
    const session = { v: 's1' };
    const auto = new Map<string, string>();
    const a = rig({ shared, touched, session, auto });
    const b = rig({ shared, touched, session, auto });
    a.at(CONFIRM_MS);
    b.at(CONFIRM_MS);
    a.w.tick();
    b.w.tick(); // A의 답이 오기 전
    const touches = () => [...a.log, ...b.log].filter((x) => x === 'touch').length;
    expect(touches(), '두 탭 합쳐 한 번').toBe(1);
    expect(auto.get(AUTO_KEY)).toBe(`s1:${T0}`);
    await a.answer('fail');
    for (let ms = CONFIRM_MS + TICK_MS; ms < CONFIRM_UNTIL_MS; ms += TICK_MS) {
      a.at(ms);
      b.at(ms);
      a.w.tick();
      b.w.tick();
    }
    expect(touches(), '실패 뒤에도 다른 탭이 같은 입력으로 다시 보내지 않음').toBe(1);
    // 새 입력(B) — 그 입력의 자동 확인은 다시 한 번(두 탭 합쳐). 1분 전 공유 확인이 있어 입력 자체는 PING_MS 확인을 보내지 않는다
    touched.v = T0 + 9 * 60e3;
    b.at(10 * 60e3);
    b.w.input();
    const next = 10 * 60e3 + CONFIRM_MS;
    a.at(next);
    b.at(next);
    b.w.tick();
    a.w.tick();
    expect(touches(), '새 입력에 한 번').toBe(2);
    expect(auto.get(AUTO_KEY)).toBe(`s1:${T0 + 10 * 60e3}`);
    // 다시 로그인(표지가 바뀜) — 같은 입력 시각이어도 새 세션의 한 번은 보낸다
    expect(claimOnce(mapStore(auto), `s2:${T0 + 10 * 60e3}`)).toBe(true);
    expect(claimOnce(mapStore(auto), `s2:${T0 + 10 * 60e3}`)).toBe(false);
    // 저장소를 못 쓰면 이 탭만으로(보낸다)
    const bad = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('full'); } };
    expect(claimOnce(bad, 'x')).toBe(true);
  });

  it('[BH-_shell-061] R31 — 로그인 · 로그아웃은 자동 확인 기록도 지운다', () => {
    const m = new Map<string, string>([[AUTO_KEY, 's0:1']]);
    const st = { ...mapStore(m), removeItem: (k: string) => void m.delete(k) };
    startSession(st, 's1');
    expect(m.has(AUTO_KEY)).toBe(false);
    m.set(AUTO_KEY, 's1:2');
    endSession(st);
    expect(m.has(AUTO_KEY)).toBe(false);
  });

  it('[BH-_shell-061] R41 — 대기 마감은 확인을 보내는 순간의 절대 시각(만료 시각 + 10초): 만료 후 10.001초의 성공 답을 타이머보다 먼저 처리해도 만료', async () => {
    const { w, log, at, answer } = opened();
    at(WARN_AT);
    w.tick();
    at(IDLE_MS - 1000);
    w.input();
    expect(log).toEqual(['warn', 'touch']);
    // 재기 · 대기 타이머가 늦어 아무것도 돌지 않은 채 성공 답이 먼저 온다
    at(IDLE_MS + WAIT_MS + 1);
    await answer('ok');
    expect(log, '마감을 넘긴 성공 답 — 이어 가지 않고 만료').toEqual(['warn', 'touch', 'expire']);
  });

  it('[BH-_shell-061] R41 — 대기 타이머는 요청과 함께 마감 시각에 맞춰 건다: 15초 재기가 늦어 만료 시각에 돌지 않아도 마감에 만료', async () => {
    const { w, log, at, wakes } = opened();
    at(WARN_AT);
    w.tick();
    at(IDLE_MS - 1000);
    w.input();
    expect(wakes, '확인을 보내는 순간 — 마감(만료 시각 + 10초)까지').toEqual([WAIT_MS + 1000]);
    // 만료 시각의 재기 없이 마감 타이머만 돈다
    at(IDLE_MS + WAIT_MS);
    w.tick();
    expect(log).toEqual(['warn', 'touch', 'expire']);
  });

  it('[BH-_shell-061] R41 — 마감 전 성공 답은 그대로 이어 간다(마감 1ms 전)', async () => {
    const { w, log, at, answer } = opened();
    at(WARN_AT);
    w.tick();
    at(IDLE_MS - 1000);
    w.input();
    at(IDLE_MS + WAIT_MS - 1);
    await answer('ok');
    expect(log).toEqual(['warn', 'touch', 'drop', `kept:${KEEP_TEXT}`]);
  });

  it('[F-1329] TP4004-R41 — 다른 탭 확인으로 공유 입력 시각이 갱신돼도 마감을 넘긴 성공 답은 받아들이지 않는다(이 탭 입력을 활동으로 쓰지 않음 · 이어 간다 안내 없음)', async () => {
    const shared = { v: 0 };
    const { w, log, at, answer } = rig({ shared, touched: { v: OPENED } });
    at(WARN_AT);
    w.tick();
    at(IDLE_MS - 1000);
    w.input(); // 알림 중 입력 — 마감 = 만료 시각(T0 + 30분) + 10초
    expect(log).toEqual(['warn', 'touch']);
    // 다른 탭의 확인이 성공해 그 탭의 입력(이 탭 입력보다 1초 앞)을 공유 기록에 썼다 — 세션은 그 탭 활동으로 이어진다
    const other = T0 + IDLE_MS - 2000;
    shared.v = other;
    at(IDLE_MS + WAIT_MS + 1);
    await answer('ok');
    expect(log, '만료하지 않고(다른 탭 활동) 알림만 조용히 닫는다 — 이어 간다 안내 없음').toEqual(['warn', 'touch', 'drop']);
    expect(shared.v, '마감을 넘긴 답의 입력 시각은 공유 기록에 쓰지 않는다').toBe(other);
    // 세션 유지 판단은 다른 탭 활동 기준 — 그 입력에서 30분이면 만료(이 탭 입력 기준 30분이 아니라)
    at(other - T0 + IDLE_MS);
    w.tick();
    expect(log.at(-1)).toBe('expire');
  });

  it('[F-1329] TP4004-R41 — 마감 전 성공 답은 다른 탭 기록이 있어도 이 탭 입력을 활동으로 쓴다(더 최신이면 공유)', async () => {
    const shared = { v: 0 };
    const { w, log, at, answer } = rig({ shared, touched: { v: OPENED } });
    at(WARN_AT);
    w.tick();
    at(IDLE_MS - 1000);
    w.input();
    shared.v = T0 + IDLE_MS - 2000;
    at(IDLE_MS + WAIT_MS - 1);
    await answer('ok');
    expect(log).toEqual(['warn', 'touch', 'drop', `kept:${KEEP_TEXT}`]);
    expect(shared.v).toBe(T0 + IDLE_MS - 1000);
  });

  // 잠금(Web Locks) 대기를 흉내 낸다 — confirmOnce는 줄에 넣고, 잠금을 얻으면(flush) IdleWatch와 같은 claimAuto로 차지 · 보낸다
  const locked = (auto: Map<string, string>) => {
    const q: Array<() => void> = [];
    const confirm: Confirm = (key, send, still) => void q.push(() => claimAuto(mapStore(auto), key, send, still));
    return { confirm, flush: () => q.splice(0).forEach((f) => f()) };
  };

  it('[F-1330] TP4004-R51 — 자동 확인 잠금을 기다리는 사이 5분 상한을 넘기면, 잠금을 얻은 뒤 공유 기록 · 요청 없이 그만둔다', () => {
    const auto = new Map<string, string>();
    const L = locked(auto);
    const { w, log, at } = rig({ session: { v: 's1' }, confirm: L.confirm });
    at(CONFIRM_MS);
    w.tick(); // 잠금 대기 진입(상한 안)
    expect(log).toEqual([]);
    at(CONFIRM_UNTIL_MS); // 잠금을 얻었을 때는 이미 상한
    L.flush();
    expect(log, '요청 없음').toEqual([]);
    expect(auto.has(AUTO_KEY), '공유 기록(차지)도 쓰지 않는다 — 다른 탭의 같은 입력 확인을 막지 않게').toBe(false);
  });

  it('[F-1330] TP4004-R51 — 잠금 대기 중 새 입력이 들어오면 옛 입력의 확인은 보내지 않는다(새 입력이 제 차례에 한 번)', () => {
    const auto = new Map<string, string>();
    const L = locked(auto);
    const { w, log, at } = rig({ session: { v: 's1' }, confirm: L.confirm });
    at(CONFIRM_MS);
    w.tick();
    at(CONFIRM_MS + 1000);
    w.input(); // PING_MS 전이라 입력 자체는 확인을 보내지 않는다
    L.flush();
    expect(log).toEqual([]);
    expect(auto.has(AUTO_KEY)).toBe(false);
  });

  it('[F-1330] TP4004-R51 — 잠금을 상한 안에 얻으면 그대로 차지하고 한 번 보낸다', () => {
    const auto = new Map<string, string>();
    const L = locked(auto);
    const { w, log, at } = rig({ session: { v: 's1' }, confirm: L.confirm });
    at(CONFIRM_MS);
    w.tick();
    at(CONFIRM_UNTIL_MS - 1);
    L.flush();
    expect(log).toEqual(['touch']);
    expect(auto.get(AUTO_KEY)).toBe(`s1:${T0}`);
  });
});

describe('F-393 모델 화면 활동 요청 — 셸 확인과 출처 구분(T-P4-G4F1 수정 1 · TPG4F1-01 · 02)', () => {
  const flush = async () => {
    for (let i = 0; i < 8; i++) await Promise.resolve();
  };
  const okRes = { ok: true as const, status: 200 };
  /**
   * 셸 감시(IdleWatch처럼 trackTouch로 감싼 확인)와 모델 화면 활동 요청을 같은 가상 시계 c(= base + ms)로 잇는다.
   * of(출처) = 그 출처(shell · model)가 보낸 시각(ms). 실행마다 base를 달리 해 답 없는 요청이 다른 시험의 진행 중 확인으로 보이지 않게 한다.
   */
  async function pair(base: number) {
    const { createActivity } = await import('../src/pages/model/collab/activity');
    const { trackTouch, touchInFlight } = await import('../src/shell/idleRules');
    let c = base;
    const calls: Array<['shell' | 'model', number]> = [];
    const s = rig({ busy: () => touchInFlight(c), track: (p) => (calls.push(['shell', c - base]), trackTouch(c, p, (r) => r === 'ok', (r) => r === 'expired')) });
    const mt = { v: 0 };
    // 가상 시계의 타이머(setTimeout 대신) — go(ms)가 그 사이 마감된 타이머를 마감 시각에 차례로 돌린다
    const timers: Array<{ at: number; fn: () => void }> = [];
    const a = createActivity({
      now: () => c,
      onDenied: () => undefined,
      session: () => '',
      touched: { read: () => mt.v, write: (x) => (mt.v = x) },
      touch: () => (calls.push(['model', c - base]), Promise.resolve(okRes)) as never,
      later: (fn, ms) => {
        const e = { at: c + ms, fn };
        timers.push(e);
        return () => {
          const i = timers.indexOf(e);
          if (i >= 0) timers.splice(i, 1);
        };
      },
    });
    const go = (ms: number) => {
      for (;;) {
        const due = timers.filter((e) => e.at <= base + ms).sort((x, y) => x.at - y.at)[0];
        if (!due) break;
        timers.splice(timers.indexOf(due), 1);
        c = due.at;
        s.at(due.at - base);
        due.fn();
      }
      c = base + ms;
      s.at(ms);
    };
    const of = (src: 'shell' | 'model') => calls.filter((x) => x[0] === src).map((x) => x[1]);
    return { s, a, go, of, timers };
  }

  it('[F-393] TPG4F1-01 — 셸 확인이 무응답으로 이어져도(15초마다 입력) 모델 요청은 5분 주기 안에 나간다(겹친 요청에 한 번만 맡긴다)', async () => {
    const { ACTIVITY_GAP } = await import('../src/pages/model/collab/activity');
    const { s, a, go, of } = await pair(1e9);
    for (let ms = 15_000; ms <= 2 * ACTIVITY_GAP; ms += 15_000) {
      go(ms);
      s.w.input(); // 셸이 먼저 보낸다(답 없음)
      a.poke();
      a.poke(); // 같은 입력의 다른 이벤트(키 · 포인터) — 맡긴 확인을 RETRY_MS 동안은 기다린다
      await flush();
    }
    expect(of('shell').length, '셸은 입력마다 확인을 보냈다(모두 무응답)').toBeGreaterThanOrEqual(8);
    expect(
      of('model').filter((t) => t < ACTIVITY_GAP),
      '5분 전에는 모델 요청 0회',
    ).toEqual([]);
    // 5분 경계에서 진행 중인 셸 확인에 한 번 맡겼고, 그 확인이 RETRY_MS 안에 답하지 않았으니 새 입력을 기다리지 않고 그 자리에서 모델이 보낸다(5분 + RETRY_MS)
    // 다음 주기는 그 5분 뒤(10분 10초)부터라 10분 안에는 한 번뿐
    expect(of('model'), '10분 동안 모델 요청 — 5분 + RETRY_MS 안').toEqual([ACTIVITY_GAP + RETRY_MS]);
  });

  it('[F-393] TPG4F1-01 — 마지막 입력이 5분 경계이고 셸 확인이 무응답이면 입력이 더 없어도 5분 + RETRY_MS에 모델 요청 1회, 그 뒤 무활동이면 더 없다', async () => {
    const { ACTIVITY_GAP } = await import('../src/pages/model/collab/activity');
    const { s, a, go, of } = await pair(6e9);
    for (let ms = 15_000; ms <= ACTIVITY_GAP; ms += 15_000) {
      go(ms);
      s.w.input(); // 셸이 먼저 보낸다(답 없음)
      a.poke();
      await flush();
    }
    // 5분 경계 입력이 마지막 — 이후 입력 없음(셸 재기만)
    go(ACTIVITY_GAP + RETRY_MS - 1);
    await flush();
    expect(of('model'), 'RETRY_MS 직전에는 아직 셸 확인을 기다린다').toEqual([]);
    for (let ms = ACTIVITY_GAP + TICK_MS; ms <= 3 * ACTIVITY_GAP; ms += TICK_MS) {
      go(ms);
      await flush();
    }
    expect(of('model'), '5분 + RETRY_MS에 1회, 그 뒤 무활동 0회').toEqual([ACTIVITY_GAP + RETRY_MS]);
  });

  it('[F-393] TPG4F1-01 — 맡긴 뒤 화면을 떠나면(stop) 타이머를 치워 모델 요청을 보내지 않는다', async () => {
    const { ACTIVITY_GAP } = await import('../src/pages/model/collab/activity');
    const { s, a, go, of, timers } = await pair(7e9);
    go(ACTIVITY_GAP);
    s.w.input();
    a.poke();
    await flush();
    expect(timers.length, '셸 확인에 맡기며 RETRY_MS 타이머를 걸었다').toBe(1);
    a.stop();
    expect(timers.length, 'stop이 타이머를 치웠다').toBe(0);
    go(ACTIVITY_GAP + 2 * RETRY_MS);
    await flush();
    expect(of('model')).toEqual([]);
  });

  it('[F-393] TPG4F1-R11 — 맡긴 셸 확인이 401(만료)이면 셸이 만료를 처리하므로 모델은 다시 보내지 않는다', async () => {
    const { ACTIVITY_GAP } = await import('../src/pages/model/collab/activity');
    const { s, a, go, of, timers } = await pair(8e9);
    go(ACTIVITY_GAP);
    s.w.input();
    a.poke();
    await s.answer('expired');
    await flush();
    expect(timers.length, '결과를 받았으니 타이머를 치웠다').toBe(0);
    go(ACTIVITY_GAP + 2 * RETRY_MS);
    await flush();
    expect(of('model'), '401 뒤 모델 authGetMe 0회').toEqual([]);
  });

  it('[F-393] TPG4F1-01 — 겹친 셸 확인이 실패하면 모델 요청을 곧(다음 입력을 기다리지 않고) 보낸다 — 5분마다 1회', async () => {
    const { ACTIVITY_GAP } = await import('../src/pages/model/collab/activity');
    const { s, a, go, of } = await pair(2e9);
    for (let ms = 15_000; ms <= 2 * ACTIVITY_GAP; ms += 15_000) {
      go(ms);
      s.w.input();
      a.poke(); // 셸 확인이 진행 중이면 그 결과에 맡긴다
      while (s.pend.length) await s.answer('fail'); // 그 뒤 셸 확인 실패
      await flush();
    }
    expect(of('shell').length).toBeGreaterThanOrEqual(8);
    expect(of('model'), '실패를 안 그 자리(5분 · 10분 경계)에서 1회씩').toEqual([ACTIVITY_GAP, 2 * ACTIVITY_GAP]);
  });

  it('[F-393] TPG4F1-01 — 겹친 셸 확인이 성공하면 모델 요청은 그 주기를 채운 것으로 보고 보내지 않는다', async () => {
    const { ACTIVITY_GAP } = await import('../src/pages/model/collab/activity');
    const { s, a, go, of } = await pair(3e9);
    go(ACTIVITY_GAP);
    s.w.input();
    a.poke();
    await s.answer('ok');
    await flush();
    go(ACTIVITY_GAP + 15_000);
    a.poke();
    go(2 * ACTIVITY_GAP - 1);
    a.poke();
    await flush();
    expect(of('shell')).toEqual([ACTIVITY_GAP]);
    expect(of('model'), '겹친 셸 확인이 성공 — 다음 모델 요청은 그 시각에서 5분 뒤').toEqual([]);
    go(2 * ACTIVITY_GAP);
    a.poke();
    await flush();
    expect(of('model')).toEqual([2 * ACTIVITY_GAP]);
  });

  it('[F-393] TPG4F1-01 — 모델 요청 5분 경계(직전 0 · 직후 1)와 활동이 없으면 0회(셸 재기만 돈다)', async () => {
    const { ACTIVITY_GAP } = await import('../src/pages/model/collab/activity');
    const idle = await pair(4e9);
    for (let ms = TICK_MS; ms <= 2 * ACTIVITY_GAP; ms += TICK_MS) {
      idle.go(ms);
      idle.s.w.tick();
      await flush();
    }
    expect(idle.of('model'), '활동이 없으면 모델 요청 0회').toEqual([]);
    const { a, go, of } = await pair(5e9);
    go(ACTIVITY_GAP - 1);
    a.poke();
    await flush();
    expect(of('model'), '5분 직전 0회').toEqual([]);
    go(ACTIVITY_GAP);
    a.poke();
    await flush();
    expect(of('model'), '5분 직후 1회').toEqual([ACTIVITY_GAP]);
    go(2 * ACTIVITY_GAP - 1);
    a.poke();
    await flush();
    expect(of('model')).toEqual([ACTIVITY_GAP]);
  });

  it('[BH-_shell-061] TPG4F1-02 — 모델 요청이 답을 기다리는 동안은 셸도 확인 대기로 보아 만료 경고를 미루고, 성공하면 띄우지 않으며 실패하면 띄운다', async () => {
    const { createActivity } = await import('../src/pages/model/collab/activity');
    const { trackTouch, touchInFlight } = await import('../src/shell/idleRules');
    // 보수적 추정 = 화면을 연 확인(T0) − SEEN_LAG_MS — 그 25분 직전에 모델 요청이 나가고 같은 입력의 셸 확인은 건너뛴다
    const X = WARN_MS - SEEN_LAG_MS - 1000;
    const run = async (ok: boolean) => {
      let c = T0;
      const touched = { v: 0 };
      const s = rig({ touched, busy: () => touchInFlight(c), track: (p) => trackTouch(c, p, (r) => r === 'ok') });
      const mp: Array<(v: boolean) => void> = [];
      const a = createActivity({
        now: () => c,
        onDenied: () => undefined,
        session: () => '',
        touched: { read: () => touched.v, write: (x) => (touched.v = x) },
        touch: () => new Promise((res) => mp.push((v) => res((v ? okRes : { ok: false, status: 503, error: { code: 'UNAVAILABLE' } }) as never))) as never,
      });
      const go = (ms: number) => {
        c = T0 + ms;
        s.at(ms);
      };
      go(X);
      a.poke();
      s.w.input();
      expect(mp, '모델 요청이 나갔다').toHaveLength(1);
      go(X + 2000);
      s.w.tick();
      expect(s.log, '모델 확인 대기 중 — 셸 확인은 겹쳐 보내지 않고 경고도 미룬다').toEqual([]);
      mp.shift()!(ok);
      await flush();
      go(X + 2000 + TICK_MS);
      s.w.tick();
      return s.log;
    };
    expect(await run(true), '모델 확인 성공 — 서버가 이어 갔으니 경고 없음').toEqual([]);
    expect(await run(false), '모델 확인 실패 — 경고(기존 규칙: 실패한 확인은 아무 시각도 갱신하지 않는다)').toEqual(['warn']);
  });
});
