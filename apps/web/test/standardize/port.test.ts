// 표준 맞추기 포트 — 목록 cursor 이어 받기 · 실패 전달 · 이름 즉시 판정(PN-33) 요청 모양(계약 조각 std-align.openapi.json 그대로).
import { describe, expect, it } from 'vitest';
import { createApiClient } from '@neodb/api-client';
import { judgeNames, listStdAll } from '../../src/pages/standardize/port';
import { BASIS, ROWS, countsOf } from './stdServer';

function client(answer: (url: URL, init: RequestInit) => { status: number; body: unknown }) {
  const sent: Array<{ url: URL; init: RequestInit }> = [];
  const api = createApiClient({
    fetch: async (input, init = {}) => {
      const url = new URL(String(input), 'http://x');
      sent.push({ url, init });
      const a = answer(url, init);
      return new Response(JSON.stringify(a.body), { status: a.status, headers: { 'content-type': 'application/json' } });
    },
  });
  return { api, sent };
}
const head = { state: 'fresh', basis: BASIS, counts: countsOf(ROWS), builtAt: null, stale: false };

describe('stdAlignList 이어 받기', () => {
  it('[SC-34] nextCursor를 따라 모든 쪽을 합친다 — 머리 · 가져오기는 첫 쪽 것', async () => {
    const { api, sent } = client((u) => {
      const c = u.searchParams.get('cursor');
      return { status: 200, body: { head, items: c ? [ROWS[1]] : [ROWS[0]], nextCursor: c ? null : 'p2', import: null } };
    });
    const r = await listStdAll(api, 'a1', 4, { st: 'todo' });
    expect(r.ok && r.data.items.map((x) => x.itemId)).toEqual(['E2', 'at1']);
    expect(sent.map((s) => s.url.searchParams.get('cursor'))).toEqual([null, 'p2']);
    expect(sent[0]!.url.searchParams.get('st')).toBe('todo');
    expect(sent[0]!.url.pathname).toBe('/api/v1/areas/a1/versions/4/std-align');
  });
  it('[SC-34] 다음 쪽이 실패하면 그 실패를 돌려준다', async () => {
    const { api } = client((u) => (u.searchParams.get('cursor') ? { status: 503, body: { code: 'SERVER_UNAVAILABLE', message: 'x' } } : { status: 200, body: { head, items: [], nextCursor: 'p2', import: null } }));
    const r = await listStdAll(api, 'a1', 4);
    expect(r).toMatchObject({ ok: false, status: 503, error: { code: 'SERVER_UNAVAILABLE' } });
  });
});

describe('stdAlignJudgeNames', () => {
  it('[PN-33] 이름 묶음을 POST …/std-align/judge 로 보낸다', async () => {
    const { api, sent } = client(() => ({ status: 200, body: { basis: BASIS, items: [{ name: '고객번호', st: 'okapply', code: 'T-HAVE', reason: 'term_unset', cand: null, proposal: null }] } }));
    const r = await judgeNames(api, 'a1', 4, [{ entityId: 'E1', name: '고객번호' }]);
    expect(r.ok && r.data.items[0]!.st).toBe('okapply');
    expect(sent[0]!.init.method).toBe('POST');
    expect(sent[0]!.url.pathname).toBe('/api/v1/areas/a1/versions/4/std-align/judge');
    expect(JSON.parse(String(sent[0]!.init.body))).toEqual({ items: [{ entityId: 'E1', name: '고객번호' }] });
  });
});
