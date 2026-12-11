// @vitest-environment jsdom
// 모델 컬럼의 코드 그룹 연결(T-P3-903 · MD-32) — 후보 조회 · 연결/끊기(문서 칸) · 도메인 다름 경고 · 화면 검증(opts.codes)이 서버와 같은 판정
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, configure, fireEvent, waitFor } from '@testing-library/react';
import { fromSnapshot, liveItems, setAttr } from '@neodb/model-doc';
import type { ApiClient } from '@neodb/api-client';
import { renderApp, type Responder } from './render';
import { area, fakeCatalog, sys } from './catalogServer';
import { meOf } from './fixtures';
import { installFlowFakes, resetFlowSize, sampleSnapshot, useMemoryPort } from './modelFixtures';
import { codeRefsOf, loadCodeLookup } from '../src/pages/model/code/codeLookup';
import { modelCheck } from '../src/pages/model-confirm/modelCheckPort';

configure({ asyncUtilTimeout: 4000 });
beforeAll(() => installFlowFakes());
let restore: (() => void) | null = null;
beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  resetFlowSize();
  restore?.();
  restore = null;
});

/* ---------- 사전 가짜 응답 ---------- */
const CODES: Record<string, { name: string; status: string; domain: { id: string; name: string } | null }> = {
  'C-1': { name: '산출물유형', status: 'active', domain: { id: 'D-2', name: '코드C2' } },
  'C-2': { name: '여부코드', status: 'active', domain: { id: 'D-1', name: '여부C1' } },
  'C-X': { name: '옛코드', status: 'retired', domain: { id: 'D-2', name: '코드C2' } },
  'C-OWN': { name: '자체코드', status: 'active', domain: null },
};
const TERMS: Record<string, { id: string; name: string } | null> = { 'T-1': { id: 'D-1', name: '여부C1' }, 'T-0': null };
/** 사전 상세 · 도메인 찾기 · 코드 그룹 후보 — fail에 든 id는 500 */
function dict(url: string, fail: ReadonlySet<string> = new Set()): { status: number; body: unknown } | null {
  const u = new URL(url, 'http://x');
  const seg = u.pathname.split('/').slice(3);
  if (seg[0] !== 'dictionary') return null;
  const id = decodeURIComponent(seg[2] ?? '');
  if (fail.has(id)) return { status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } };
  const no = { status: 404, body: { code: 'NOT_FOUND', message: 'x' } };
  if (seg[1] === 'code') return CODES[id] ? { status: 200, body: { id, kind: 'code', name: CODES[id].name, status: CODES[id].status, relations: { domain: CODES[id].domain } } } : no;
  if (seg[1] === 'term') return id in TERMS ? { status: 200, body: { id, kind: 'term', relations: { domain: TERMS[id] } } } : no;
  if (seg[1] === 'search') {
    const L = [{ id: 'D-2', name: '코드C2' }, { id: 'D-1', name: '여부C1' }].map((x) => ({ ...x, kind: 'domain', src: 'org', status: 'active', ver: 1, abbr: '', description: '', domainName: null }));
    return { status: 200, body: { items: u.searchParams.get('kind') === 'domain' ? L : [], mode: 'all', nextCursor: null, total: L.length } };
  }
  return null;
}
const apiOf = (fail?: ReadonlySet<string>): ApiClient =>
  ({
    call: async (op: string, x: { path?: { kind: string; id: string }; query?: { kind?: string } }) => {
      const url = op === 'dictionaryGetItem' ? `/api/v1/dictionary/${x.path!.kind}/${x.path!.id}` : `/api/v1/dictionary/search?kind=${x.query?.kind ?? ''}`;
      const r = dict(url, fail)!;
      return r.status === 200 ? { ok: true, status: 200, data: r.body } : { ok: false, status: r.status, error: r.body };
    },
  }) as unknown as ApiClient;

/* ---------- 문서 ---------- */
const docWith = (attr: object) => {
  const doc = fromSnapshot(sampleSnapshot());
  setAttr(doc, 'e-cust', 'a-cno', attr as never);
  return liveItems(doc);
};
const codeItems = async (attr: object, fail?: ReadonlySet<string>) => {
  const items = docWith(attr);
  const codes = await loadCodeLookup(apiOf(fail), codeRefsOf(items));
  return modelCheck({ areaId: 'a1', ver: 1, items, codes })!.filter((x) => x.code === 'codeDom' || x.code === 'codeGone');
};

describe('화면 검증 — opts.codes(서버 판정과 같게)', () => {
  it('속성의 도메인과 코드 그룹의 도메인이 다르면 경고, 같으면 없음', async () => {
    const [x, ...rest] = await codeItems({ codeId: 'C-1', dom: '여부C1' });
    expect(rest).toEqual([]);
    expect(x).toMatchObject({ code: 'codeDom', lvl: 'warn', ai: 'a-cno' });
    expect(x!.msg).toContain('속성 여부C1 · 코드 그룹 산출물유형(코드C2)');
    expect(await codeItems({ codeId: 'C-1', dom: '코드C2' })).toEqual([]);
  });
  it('용어가 연결돼 있으면 속성의 도메인이 아니라 그 용어의 지금 도메인을 견준다', async () => {
    const [x] = await codeItems({ codeId: 'C-1', dom: '코드C2', term: 'T-1' });
    expect(x!.msg).toContain('용어 여부C1');
    expect(await codeItems({ codeId: 'C-2', dom: '코드C2', term: 'T-1' })).toEqual([]);
    expect(await codeItems({ codeId: 'C-1', dom: '여부C1', term: 'T-0' })).toEqual([]);
  });
  it('사전에 없음 · 사용 중지 = codeGone, 자체 규격 코드는 견주지 않는다', async () => {
    expect((await codeItems({ codeId: 'C-NONE', dom: '코드C2' }))[0]).toMatchObject({ code: 'codeGone' });
    expect((await codeItems({ codeId: 'C-X', dom: '코드C2' }))[0]!.msg).toContain('사용 중지');
    expect(await codeItems({ codeId: 'C-OWN', dom: '코드C2' })).toEqual([]);
  });
  it('조회가 실패한 것(500)을 사라졌다고 하지 않는다', async () => {
    expect(await codeItems({ codeId: 'C-1', dom: '여부C1' }, new Set(['C-1']))).toEqual([]);
    expect(await codeItems({ codeId: 'C-1', dom: '여부C1', term: 'T-1' }, new Set(['T-1']))).toEqual([]);
  });
  it('연결한 코드 그룹이 없으면 사전을 묻지 않는다 — 검사하지 않음', async () => {
    const items = docWith({ dom: '여부C1' });
    expect(codeRefsOf(items)).toBeNull();
    expect(await loadCodeLookup(apiOf(), null)).toBeNull();
  });
});

/* ---------- 속성 상세 ---------- */
interface Seen { groups: URLSearchParams[] }
const CAND = (id: string, match: string) => ({ id, name: CODES[id]!.name, abbr: id, src: 'org', scope: 'common', targetSystem: null, domain: CODES[id]!.domain, valueCount: 3, match });
async function open(who = 'tmod', o: { attr?: object; groups?: number } = {}) {
  const mp = useMemoryPort({ seed: sampleSnapshot() });
  restore = mp.restore;
  const seen: Seen = { groups: [] };
  const f = fakeCatalog(meOf(who), [sys({ code: 'ERP', name: '통합ERP' })], [area({ id: 'a1', name: '인사관리', systemCode: 'ERP', version: { ver: 3, state: 'edit', baseVer: 2, rev: 1, work: null } })]);
  const responder: Responder = (url, init) => {
    const u = new URL(url, 'http://x');
    if (u.pathname === '/api/v1/dictionary/code-groups') {
      seen.groups.push(u.searchParams);
      if (o.groups) return { status: o.groups, body: { code: 'SERVER_INTERNAL', message: 'x' } };
      return { status: 200, body: { items: [CAND('C-1', 'domain'), ...(u.searchParams.get('q') ? [CAND('C-2', 'other')] : [])] } };
    }
    return dict(url) ?? f.responder(url, init);
  };
  renderApp('/model?area=a1&focus=e-cust&attr=1', responder);
  const sel = await waitFor(() => {
    const el = document.querySelector<HTMLSelectElement>('#ag-code');
    expect(el).toBeTruthy();
    return el!;
  });
  if (o.attr) setAttr(mp.control.session!.doc, 'e-cust', 'a-cno', o.attr as never);
  const cur = () => liveItems(mp.control.session!.doc).entities.find((e) => e.id === 'e-cust')!.attrs.find((a) => a.id === 'a-cno')!;
  return { sel, seen, cur };
}
const toasts = () => [...document.querySelectorAll('#toasts .toast')].map((t) => t.textContent).join('|');
const opts = (s: HTMLSelectElement) => [...s.options].map((x) => x.textContent);

describe('속성 상세 — 코드 그룹', () => {
  it('후보를 고르면 문서의 codeId에 적고, (없음)으로 끊으면 칸이 사라진다', async () => {
    const { sel, seen, cur } = await open();
    await waitFor(() => expect(opts(sel).join()).toContain('산출물유형'));
    expect(seen.groups[0]!.get('system')).toBe('ERP');
    expect(seen.groups[0]!.get('domain')).toBe(cur().dom);
    fireEvent.change(sel, { target: { value: 'C-1' } });
    await waitFor(() => expect(cur().codeId).toBe('C-1'));
    expect(toasts()).toContain('코드 그룹을 ‘산출물유형’(으)로 연결했습니다');
    await waitFor(() => expect(document.querySelector<HTMLSelectElement>('#ag-code')!.value).toBe('C-1'));
    fireEvent.change(document.querySelector('#ag-code')!, { target: { value: '' } });
    await waitFor(() => expect('codeId' in cur()).toBe(false));
    expect(toasts()).toContain('코드 그룹 연결을 끊었습니다');
  });
  it('이미 연결한 코드의 도메인이 다르면 경고 문구', async () => {
    const { cur } = await open('tmod', { attr: { codeId: 'C-2', dom: '코드C2' } });
    expect(cur().codeId).toBe('C-2');
    await waitFor(() => expect(document.querySelector('#ag-code-warn')?.textContent).toContain('도메인이 다름'));
    expect(document.querySelector<HTMLSelectElement>('#ag-code')!.value).toBe('C-2');
  });
  it('찾기 — 다른 도메인의 코드는 이름으로 찾을 때 나온다', async () => {
    const { seen } = await open();
    fireEvent.change(document.querySelector('#ag-code-q')!, { target: { value: '여부' } });
    await waitFor(() => expect(seen.groups.some((p) => p.get('q') === '여부')).toBe(true));
    await waitFor(() => expect(opts(document.querySelector('#ag-code')!).join()).toContain('여부코드'));
  });
  it('후보를 못 읽으면 그렇게 알린다(빈 목록처럼 보이지 않게)', async () => {
    await open('tmod', { groups: 500 });
    await waitFor(() => expect(document.querySelector('#ag-code-fail')?.textContent).toContain('코드 그룹 목록을 불러오지 못했습니다'));
  });
});
