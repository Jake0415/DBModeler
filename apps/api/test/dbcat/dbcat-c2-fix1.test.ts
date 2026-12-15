import { describe, expect, it, vi } from 'vitest';
import { dbcatPickSource, type Actor, type DbcatEnv, type DbcatSourceStatus } from '@neodb/domain';

// T-P5-204 수정 1 — DB 없이: 원천 후보 순서 하나(TP5204-03) · 요약 · 산출물이 기록된 실행 집계를 다시 쓴다(TP5204-06, 50만 행 상한에서 메모리 · 시간)
vi.mock('../../src/dbcat/dbcat-access.js', async (orig) => ({
  ...(await orig<typeof import('../../src/dbcat/dbcat-access.js')>()),
  sysState: vi.fn(async (_db: unknown, code: string) => ({ code, name: code, dbms: 'Oracle', off: false, deleted: false })),
}));
const { orderSources } = await import('../../src/dbcat/dbcat-access.js');
const { DbcatMatchService, conformFigures, matchFigures } = await import('../../src/dbcat/dbcat-match.service.js');

const ADMIN: Actor = { id: 'tadm', name: '관리자', roles: ['admin'], systems: [], status: 'active', kind: 'in' } as Actor;
type Fn = (...a: unknown[]) => Promise<unknown>;

describe('[TP5204-03][C2X-12] 원천 후보 순서 하나 — 환경(운영 → 검증 → 개발) → id', () => {
  it('운영 판이 없고 검증 · 개발 판이 둘 다 있으면 검증 — id 순서(DV < QA)나 행 순서와 상관없이', () => {
    const rows = [{ id: 'SRC-QDS-DV', env: 'DV' }, { id: 'SRC-QDS-QA', env: 'QA' }, { id: 'SRC-QDS-OP', env: 'OP' }];
    expect(orderSources(rows).map((x) => x.id)).toEqual(['SRC-QDS-OP', 'SRC-QDS-QA', 'SRC-QDS-DV']);
    expect(orderSources([...rows].reverse()).map((x) => x.id)).toEqual(['SRC-QDS-OP', 'SRC-QDS-QA', 'SRC-QDS-DV']);
    const label: Record<string, DbcatEnv> = { OP: '운영', QA: '검증', DV: '개발' };
    const cand = (r: { id: string; env: string }) => ({ ...r, env: label[r.env]!, st: '사용' as DbcatSourceStatus, snaps: r.env === 'OP' ? 0 : 1 });
    expect(dbcatPickSource(orderSources(rows).map(cand))!.id).toBe('SRC-QDS-QA');
    expect(dbcatPickSource(orderSources([...rows].reverse()).map(cand))!.id).toBe('SRC-QDS-QA');
    // 모르는 환경 코드는 맨 뒤, 같은 환경이면 id 순
    expect(orderSources([{ id: 'B', env: 'ZZ' }, { id: 'B2', env: 'QA' }, { id: 'A2', env: 'QA' }]).map((x) => x.id)).toEqual(['A2', 'B2', 'B']);
  });
});

describe('[TP5204-06] 기록된 실행 집계 → 요약 숫자', () => {
  it('비교 · 준수 summary 모양 — 맞으면 집계, 틀리면 null(다시 계산)', () => {
    expect(matchFigures({ rate: 66.7, same: 6, total: 9, counts: {} })).toEqual({ rate: 66.7, same: 6, total: 9 });
    expect(matchFigures({ rate: null, same: 0, total: 0 })).toEqual({ rate: null, same: 0, total: 0 });
    expect(matchFigures({ same: 1, total: 2 })).toBeNull();
    expect(matchFigures(null)).toBeNull();
    expect(matchFigures('x')).toBeNull();
    expect(conformFigures({ rate: { org: 42.9, common: 28.6 }, ok: 3, judged: 7 })).toEqual({ org: 42.9, common: 28.6, ok: 3, judged: 7 });
    expect(conformFigures({ rate: { org: null, common: null }, ok: 0, judged: 0 })).toEqual({ org: null, common: null, ok: 0, judged: 0 });
    expect(conformFigures({ rate: 1, ok: 3, judged: 7 })).toBeNull();
    expect(conformFigures({ rate: { org: 1, common: 1 }, ok: '3', judged: 7 })).toBeNull();
    expect(conformFigures(undefined)).toBeNull();
  });
});

describe('[TP5204-06] 시스템 요약 · 산출물 — 50만 행 판에서도 기록된 실행이 있으면 판을 다시 읽지 않는다(메모리 · 시간)', () => {
  const ROWS = 500_000;
  /** 계산 경로 대역 — 부르면 50만 행 결과를 만든다(판 전체를 읽어 비교하는 비용) */
  const heavy = () => Array.from({ length: ROWS }, (_, i) => ({ area: 'A', t: `T${i % 5000}`, c: `C${i}`, kind: 'same', items: [] as string[] }));
  const setup = (recorded: { match: unknown; conform: unknown }) => {
    const svc = new DbcatMatchService({} as never) as unknown as Record<string, Fn>;
    const snap = { id: 'CAT-RQMS-OP-1', seq: 1, at: new Date() };
    svc.sourcesWithSnaps = vi.fn(async () => [{ id: 'SRC-RQMS-OP', env: '운영', st: '사용', snaps: 1, last: snap }]);
    svc.runKeys = vi.fn(async () => ({ match: 'match|conf|ex1|types:t1.m0|A:conf:v1', conform: 'conform|ex1|dict:d1.t1.m0' }));
    svc.findRun = vi.fn(async (_s: unknown, kind: unknown) => (kind === 'match' ? recorded.match : recorded.conform));
    const runMatch = vi.fn(async () => { const rows = heavy(); return { runId: 'r1', res: { rows, sys: { rate: 50, same: ROWS / 2, total: ROWS } } }; });
    const runConform = vi.fn(async () => { const rows = heavy(); return { runId: 'r2', res: { rows, rate: { org: 40, common: 30 }, counts: { ok: 4 }, judged: 10 } }; });
    svc.runMatch = runMatch;
    svc.runConform = runConform;
    return { svc: svc as unknown as InstanceType<typeof DbcatMatchService>, runMatch, runConform };
  };

  it('기록이 있으면 계산하지 않는다 — 요약 · 산출물 50번에 힙 증가 16MiB 미만 · 1초 미만', async () => {
    const { svc, runMatch, runConform } = setup({ match: { rate: 66.7, same: 333_500, total: ROWS, counts: {} }, conform: { rate: { org: 42.9, common: 28.6 }, ok: 3, judged: 7 } });
    globalThis.gc?.();
    const h0 = process.memoryUsage().heapUsed, t0 = performance.now();
    let sum: Awaited<ReturnType<typeof svc.systemSummary>> | null = null;
    for (let i = 0; i < 25; i++) {
      sum = await svc.systemSummary(ADMIN, 'RQMS');
      await svc.outputs(ADMIN, 'RQMS');
    }
    const ms = performance.now() - t0, grow = (process.memoryUsage().heapUsed - h0) / 1048576;
    expect(runMatch).not.toHaveBeenCalled();
    expect(runConform).not.toHaveBeenCalled();
    expect(sum).toMatchObject({ source: { id: 'SRC-RQMS-OP' }, snapshot: { id: 'CAT-RQMS-OP-1' }, match: { rate: 66.7, same: 333_500, total: ROWS }, conform: { rate: 42.9, ok: 3, judged: 7 } });
    const out = await svc.outputs(ADMIN, 'RQMS');
    expect(out.items.map((x) => x.rate)).toEqual([66.7, 42.9]);
    expect(out.items[1]!.summary).toContain('그중 공통표준 28.6%');
    expect(ms).toBeLessThan(1000);
    expect(grow).toBeLessThan(16);
  });

  it('기록이 없거나 모양이 틀리면 그때만 계산(한 번씩) — 계산 결과로 요약', async () => {
    const { svc, runMatch, runConform } = setup({ match: null, conform: { rate: 'x' } });
    const s = await svc.systemSummary(ADMIN, 'RQMS');
    expect(runMatch).toHaveBeenCalledTimes(1);
    expect(runConform).toHaveBeenCalledTimes(1);
    expect(s).toMatchObject({ match: { rate: 50, same: ROWS / 2, total: ROWS }, conform: { rate: 40, ok: 4, judged: 10 } });
  });
});
