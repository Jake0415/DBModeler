// D-085 · T-P2-G6F24 — 모델 화면 사전 검색이 일치 방식(match)을 서버에 넘기는지(목업 model.html 217 사전 탭 · 1659 자동완성 = 포함 일치)
import { describe, expect, it } from 'vitest';
import type { ApiClient } from '@neodb/api-client';
import { searchDict, searchTermsForAttr } from '../src/pages/model/dictPort';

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
  it('[TPG6F24-02] 속성 이름 자동완성은 match=name(이름 포함만, 30건 자르기 전에 서버가 거른다)', async () => {
    const { api, calls } = fakeApi();
    await searchTermsForAttr(api, 'cust', false);
    expect(calls).toEqual([{ op: 'dictionarySearchItems', init: { query: { q: 'cust', kind: 'term', limit: 30, match: 'name' } } }]);
  });
  it('[TPG6F24-03] 비슷한 용어 — 모든 인접 두 글자 조각(중복 제거) 중 하나라도 이름에 포함 · 정확 일치 목록 제외 · 최대 20(목업 1660 ~ 1663)', async () => {
    // 사전: 제출자명(앞 조각 '제출') · 성명관리(뒤 조각 '성명'만) · 제출자성명(입력을 포함 = 정확 일치 목록) · 고객번호(조각 없음)
    const terms = [
      { id: 'T-1', name: '제출자성명' }, { id: 'T-2', name: '제출자명' }, { id: 'T-3', name: '성명관리' }, { id: 'T-4', name: '고객번호' },
    ];
    const calls: Record<string, unknown>[] = [];
    const api = {
      call: async (_op: string, init: { query: { q: string; match: string; limit: number } }) => {
        calls.push(init.query);
        const items = terms.filter((t) => t.name.includes(init.query.q)).slice(0, init.query.limit);
        return { ok: true, data: { items, total: items.length, totalCapped: false, nextCursor: null, mode: 'contains' } };
      },
    } as unknown as ApiClient;
    const list = await searchTermsForAttr(api, '제출자성명', true);
    expect(list.map((t) => t.name).sort()).toEqual(['성명관리', '제출자명']); // 뒤쪽 조각('성명')만 맞는 성명관리도 나온다 · 정확 일치 목록(제출자성명) 제외
    const qs = calls.map((c) => c.q);
    expect(qs).toEqual(expect.arrayContaining(['제출자성명', '제출', '출자', '자성', '성명']));
    expect(calls.every((c) => c.match === 'name')).toBe(true);
    // 조각 중복 제거 · 한 글자는 조각 없음
    calls.length = 0;
    await searchTermsForAttr(api, '가가가', true);
    expect(calls.map((c) => c.q)).toEqual(['가가가', '가가']);
    calls.length = 0;
    expect(await searchTermsForAttr(api, '가', true)).toEqual([]);
    // 최대 20
    const many = Array.from({ length: 30 }, (_, i) => ({ id: `M-${i}`, name: `성명${i}` }));
    terms.push(...many);
    expect((await searchTermsForAttr(api, '제출자성명', true)).length).toBe(20);
  });
  it('[TPG6F24-R1-04] 공백 낀 입력 — 공백이 든 조각은 조회하지 않고, 원래 두 글자 조각을 이름에 그대로 포함하는 후보만(목업 1662)', async () => {
    // 서버는 검색어 양끝 공백을 지운다(dict-search) — '객 '을 보내면 '객'으로 찾아 한 글자만 겹치는 객체유형이 섞인다
    const terms = [{ id: 'T-1', name: '객체유형' }, { id: 'T-2', name: '고객명' }, { id: 'T-3', name: '번호체계' }, { id: 'T-4', name: '고객 번호' }];
    const calls: string[] = [];
    const api = {
      call: async (_op: string, init: { query: { q: string; limit: number } }) => {
        const q = init.query.q.trim();
        calls.push(init.query.q);
        const items = terms.filter((t) => t.name.includes(q)).slice(0, init.query.limit);
        return { ok: true, data: { items, total: items.length, totalCapped: false, nextCursor: null, mode: 'contains' } };
      },
    } as unknown as ApiClient;
    const list = await searchTermsForAttr(api, '고객 번호', true);
    expect(list.map((t) => t.name).sort()).toEqual(['고객명', '번호체계']); // 객체유형(한 글자 '객'만 겹침) 제외 · 고객 번호(정확 일치 목록) 제외
    expect(calls).not.toContain('객 ');
    expect(calls).not.toContain(' 번');
    expect(calls).toEqual(expect.arrayContaining(['고객 번호', '고객', '번호']));
  });
  it('[TPG6F24-R2-01 · F-771] 공백 허용 — 조각이 모두 공백을 포함해도 양끝 공백을 뗀 글자로 조회하고, 원래 조각(공백째)으로 다시 거른다(목업 1662 · D-087)', async () => {
    const terms = [{ id: 'T-1', name: '객체유형' }, { id: 'T-2', name: '고객 관리' }, { id: 'T-3', name: '번호체계' }, { id: 'T-4', name: '대상 번호' }];
    const calls: string[] = [];
    const api = {
      call: async (_op: string, init: { query: { q: string; limit: number } }) => {
        const q = init.query.q.trim();
        calls.push(init.query.q);
        const items = terms.filter((t) => t.name.includes(q)).slice(0, init.query.limit);
        return { ok: true, data: { items, total: items.length, totalCapped: false, nextCursor: null, mode: 'contains' } };
      },
    } as unknown as ApiClient;
    // '객 번' → 조각 '객 ' · ' 번' — 고객 관리('객 ' 포함) · 대상 번호(' 번' 포함)는 나오고, 한 글자만 겹치는 객체유형 · 번호체계는 빠진다
    expect((await searchTermsForAttr(api, '객 번', true)).map((t) => t.name).sort()).toEqual(['고객 관리', '대상 번호']);
    expect(calls).toEqual(expect.arrayContaining(['객 번', '객', '번']));
    expect(calls.some((q) => q !== q.trim() && q !== '객 번')).toBe(false); // 조각은 양끝 공백 없이 보낸다
    // 공백만인 조각은 건너뛴다(빈 검색어를 보내지 않음)
    calls.length = 0;
    await searchTermsForAttr(api, '가  나', true);
    expect(calls).not.toContain('');
    expect(calls).toEqual(expect.arrayContaining(['가', '나']));
  });
  it('서버 오류면 빈 목록', async () => {
    const api = { call: async () => { throw new Error('net'); } } as unknown as ApiClient;
    expect(await searchDict(api, '번호', 'term', 30, 'contains')).toEqual([]);
  });
});
