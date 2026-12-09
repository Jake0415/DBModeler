// D-085 · T-P2-G6F24 — 모델 화면 사전 검색이 일치 방식(match)을 서버에 넘기는지(목업 model.html 217 사전 탭 · 1659 자동완성 = 포함 일치)
import { describe, expect, it } from 'vitest';
import type { ApiClient } from '@neodb/api-client';
import { searchDict } from '../src/pages/model/dictPort';

function fakeApi() {
  const calls: { op: string; init: { query: Record<string, unknown> } }[] = [];
  const api = {
    call: async (op: string, init: { query: Record<string, unknown> }) => {
      calls.push({ op, init });
      return { ok: true, data: { items: [{ id: 'T-1', name: '고객번호' }], total: 1, totalCapped: false, nextCursor: null, mode: 'contains' } };
    },
  } as unknown as ApiClient;
  return { api, calls };
}

describe('searchDict — match 매개변수(D-085)', () => {
  it('contains를 주면 dictionarySearchItems 질의에 match=contains', async () => {
    const { api, calls } = fakeApi();
    const items = await searchDict(api, '번호', 'term', 30, 'contains');
    expect(items.map((i) => i.id)).toEqual(['T-1']);
    expect(calls).toEqual([{ op: 'dictionarySearchItems', init: { query: { q: '번호', kind: 'term', limit: 30, match: 'contains' } } }]);
  });
  it('주지 않으면 auto(사전 화면과 같은 규칙 — 엔터티 용어 찾기 등)', async () => {
    const { api, calls } = fakeApi();
    await searchDict(api, '고객', 'entity-term', 20);
    expect(calls[0]!.init.query).toMatchObject({ kind: 'entity-term', match: 'auto' });
  });
  it('서버 오류면 빈 목록', async () => {
    const api = { call: async () => { throw new Error('net'); } } as unknown as ApiClient;
    expect(await searchDict(api, '번호', 'term', 30, 'contains')).toEqual([]);
  });
});
