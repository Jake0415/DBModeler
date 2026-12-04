import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { schema } from '@neodb/db';
import { apiError } from '@neodb/domain';
import { addUser, appUrl, startApi, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P1-F138 수정 2 — TPF138-01 측정(참고): 실패 세 갈래(없는 ID · 틀린 비밀번호 · SSO)의 실제 응답 시간. 판정은 단위 시험(auth.login.test.ts 가짜 시계)이 한다.
// 바닥 없음(AUTH_FAIL_FLOOR_MS=0)과 기본 바닥을 각각 n회 재어 중앙값 · 최대 · 갈래 사이 차이를 남긴다 — 기본 바닥 값의 근거.
const N = 15;
const WRONG = 'Wrong!pass1';
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]!; };
const r1 = (x: number) => Math.round(x * 10) / 10;

describe('통합: 로그인 실패 응답 시간 — 갈래 사이 차이(측정)', () => {
  let pg: TestPg;
  let raw: TestApi;
  let floored: TestApi;
  const prev = process.env.AUTH_FAIL_FLOOR_MS;

  beforeAll(async () => {
    pg = await startMigratedPg();
    process.env.AUTH_FAIL_FLOOR_MS = '0';
    try { raw = await startApi(appUrl(pg)); } finally { if (prev === undefined) delete process.env.AUTH_FAIL_FLOOR_MS; else process.env.AUTH_FAIL_FLOOR_MS = prev; }
    floored = await startApi(appUrl(pg)); // 기본 바닥
    await addUser(pg.db, { id: 'tm-local' });
    await addUser(pg.db, { id: 'tm-sso' });
    await pg.db.update(schema.users).set({ auth: 'sso', pwHash: null }).where(eq(schema.users.id, 'tm-sso'));
  });
  afterAll(async () => { await floored?.close(); await raw?.close(); await pg?.stop(); });

  /** 갈래마다 N회 — 실제 계정은 매번 잠기지 않게 실패 횟수를 되돌린다(재는 구간 밖) */
  const measure = async (api: TestApi) => {
    const out: Record<string, number[]> = { '없는 ID': [], '틀린 비밀번호': [], 'SSO': [] };
    for (let i = 0; i < N; i++) {
      for (const [k, id] of [['없는 ID', 'tm-nobody'], ['틀린 비밀번호', 'tm-local'], ['SSO', 'tm-sso']] as const) {
        if (id === 'tm-local') await pg.db.update(schema.users).set({ fails: 0, status: 'active', lockUntil: null }).where(eq(schema.users.id, id));
        const t0 = performance.now();
        const r = await api.login(id, WRONG);
        out[k]!.push(performance.now() - t0);
        expect([r.status, r.body], k).toEqual([401, apiError('AUTH_INVALID_CREDENTIALS')]);
      }
    }
    const med = Object.fromEntries(Object.entries(out).map(([k, v]) => [k, r1(median(v))]));
    const max = Object.fromEntries(Object.entries(out).map(([k, v]) => [k, r1(Math.max(...v))]));
    const ms = Object.values(med);
    return { med, max, spread: r1(Math.max(...ms) - Math.min(...ms)), all: Object.values(out).flat() };
  };

  it('[TPF138-01] 바닥 없음 · 기본 바닥 — 각 갈래 n회 중앙값 · 최대 · 차이(기본 바닥에서는 모든 실패가 바닥 이상 · 중앙값 차이 20ms 미만)', async () => {
    await measure(raw); // 데우기(첫 연결 · JIT)
    const a = await measure(raw);
    const b = await measure(floored);
    console.info(`[TPF138-01 측정] n=${N}\n  바닥 없음  중앙값 ${JSON.stringify(a.med)} 최대 ${JSON.stringify(a.max)} 중앙값 차이 ${a.spread}ms\n  기본 바닥  중앙값 ${JSON.stringify(b.med)} 최대 ${JSON.stringify(b.max)} 중앙값 차이 ${b.spread}ms`);
    expect(Math.min(...b.all)).toBeGreaterThanOrEqual(249); // setTimeout 정밀도 1ms
    expect(b.spread).toBeLessThan(20);
  });
});
