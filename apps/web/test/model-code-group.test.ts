// @vitest-environment jsdom
// 모델 컬럼의 코드 그룹 연결(T-P3-903 · MD-32) — 후보 조회 · 연결/끊기(문서 칸) · 도메인 다름 경고 · 화면 검증(opts.codes)이 서버와 같은 판정
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { act, cleanup, configure, fireEvent, screen, waitFor } from '@testing-library/react';
import { addEntity, fromSnapshot, liveItems, setAttr, transactAtomic } from '@neodb/model-doc';
import { renderConfirm } from './modelConfirmHarness';
import { AREA, fakeVersions, modelDoc, sentOf, type FakeVersions } from './modelVersionsServer';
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
  it('조회가 실패하면(500) 사라졌다고도 통과라고도 하지 않는다 — 실패로 알린다(수정 1 · 04)', async () => {
    await expect(codeItems({ codeId: 'C-1', dom: '여부C1' }, new Set(['C-1']))).rejects.toThrow();
    await expect(codeItems({ codeId: 'C-1', dom: '여부C1', term: 'T-1' }, new Set(['T-1']))).rejects.toThrow();
  });
  it('사전 검색에 넣을 수 없는 도메인 글(100자 초과 · 제어 문자)은 묻지 않고 사전에 없는 도메인으로 본다(재리뷰 1)', async () => {
    const asked: string[] = [];
    const base = apiOf();
    const api = { call: (op: string, x: { query?: { q?: string } }) => (asked.push(`${op}:${x.query?.q ?? ''}`), (base.call as (...a: unknown[]) => unknown)(op, x)) } as unknown as ApiClient;
    for (const dom of ['가'.repeat(101), '코드\u0001C2']) {
      const look = await loadCodeLookup(api, codeRefsOf(docWith({ codeId: 'C-1', dom })));
      expect(look!.domain(dom)).toBeNull();
      expect(look!.code('C-1')!.name).toBe('산출물유형');
    }
    expect(asked.filter((x) => x.startsWith('dictionarySearchItems'))).toEqual([]);
    await loadCodeLookup(api, codeRefsOf(docWith({ codeId: 'C-1', dom: '가'.repeat(100) })));
    expect(asked.filter((x) => x.startsWith('dictionarySearchItems'))).toHaveLength(1);
  });
  it('다른 시스템 전용 코드 · 용어 · 도메인은 볼 수 있어도 이 모델에서는 없는 것이다 — 서버 검증과 같게(T-P3-902)', async () => {
    const sysOf = (o: object) => ({ scope: 'system', targetSystem: 'HRM', ...o });
    const api = {
      call: async (op: string, x: { path?: { id: string } }) =>
        op === 'dictionarySearchItems'
          ? { ok: true, status: 200, data: { items: [sysOf({ id: 'D-9', kind: 'domain', name: '코드C9' })] } }
          : { ok: true, status: 200, data: sysOf({ id: x.path!.id, name: '전용', status: 'active', relations: { domain: { id: 'D-9', name: '코드C9' } } }) },
    } as unknown as ApiClient;
    const at = async (sys: string) => (await loadCodeLookup(api, { codes: ['C-9'], terms: ['T-9'], doms: ['코드C9'], sys }))!;
    const other = await at('ERP');
    expect([other.code('C-9'), other.term('T-9'), other.domain('코드C9')]).toEqual([null, null, null]);
    const own = await at('HRM');
    expect([own.code('C-9')?.name, own.term('T-9')?.id, own.domain('코드C9')?.id]).toEqual(['전용', 'D-9', 'D-9']);
    expect(codeRefsOf(docWith({ codeId: 'C-9' }), 'ERP')!.sys).toBe('ERP');
  });
  it('서버가 형식 오류(400)로 답하면 다시 시도할 실패가 아니다 — 없는 것으로 본다', async () => {
    const at = (op400: string) =>
      ({ call: async (op: string, x: { path?: { kind: string } }) => ((op === 'dictionarySearchItems' ? 'search' : x.path!.kind) === op400 ? { ok: false, status: 400, error: { code: 'VALIDATION_FORMAT', message: 'x' } } : (apiOf().call as (...a: unknown[]) => unknown)(op, x)) }) as unknown as ApiClient;
    const refs = { codes: ['C-1'], terms: ['T-1'], doms: ['여부C1'] };
    expect((await loadCodeLookup(at('search'), refs))!.domain('여부C1')).toBeNull();
    expect((await loadCodeLookup(at('term'), refs))!.term('T-1')).toBeNull();
    expect((await loadCodeLookup(at('code'), refs))!.code('C-1')).toBeNull();
  });
  it('연결한 코드 그룹이 없으면 사전을 묻지 않는다 — 검사하지 않음', async () => {
    const items = docWith({ dom: '여부C1' });
    expect(codeRefsOf(items)).toBeNull();
    expect(await loadCodeLookup(apiOf(), null)).toBeNull();
  });
});

/* ---------- 모델 검증 패널 · 확정 신청(수정 1 · 04) ---------- */
describe('코드 그룹 조회가 늦거나 실패하면 통과로 보이지 않는다', () => {
  const doc = (dom = '여부C1') => {
    const d = new Y.Doc();
    transactAtomic(d, (w) => addEntity(w, { id: 'e1', name: '고객', phys: 'TB_CUST', desc: '서비스를 쓰는 고객 정보', attrs: [{ id: 'a1', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10, pk: true, nn: true, desc: '고객을 구별하는 번호', dom, codeId: 'C-1' } as never] }));
    return liveItems(d);
  };
  const setup = async (text: string, dom?: string) => {
    const st = { fail: true, hold: null as Promise<void> | null };
    const f = fakeVersions(meOf('tmod'), {}, async (url) => {
      const p = new URL(url, 'http://x').pathname;
      if (p.endsWith('/cc-candidates')) return { status: 200, body: { items: [], defaultIds: [] } };
      if (p.endsWith('/std-align')) return { status: 200, body: { head: { state: 'fresh', basis: { srcSeq: 1_000_000_000 }, stale: false }, items: [], nextCursor: null } };
      if (p.startsWith('/api/v1/dictionary/')) await st.hold;
      // 서버와 같이 100자를 넘는 검색어는 형식 오류
      if ((new URL(url, 'http://x').searchParams.get('q') ?? '').length > 100) return { status: 400, body: { code: 'VALIDATION_FORMAT', message: 'x', field: 'q' } };
      return dict(url, st.fail ? new Set(['C-1']) : new Set()) ?? { status: 404, body: { code: 'NOT_FOUND', message: 'x' } };
    });
    f.docs.push({ doc: modelDoc({ id: 'AP-2026-0031' }), visible: true });
    return { st, f, go: async () => {
      renderConfirm(meOf('tmod', '2026-12-08'), f.responder, { host: { items: doc(dom) } });
      await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
      fireEvent.click(screen.getByText(text));
    } };
  };
  const posts = (f: FakeVersions) => sentOf(f, 'POST', `/api/v1/areas/${AREA}/versions/4/submit`).length;
  it('검증 패널 — 확인하는 중 · 실패를 알리고 [다시 시도]하면 경고가 나온다', async () => {
    const x = await setup('모델 검증 열기');
    let free!: () => void;
    x.st.hold = new Promise((r) => (free = r));
    await x.go();
    await waitFor(() => expect(document.querySelector('#ck-codes')?.textContent).toContain('확인하는 중'));
    expect(document.querySelector('#pn-check')!.textContent).not.toContain('막음이 없습니다');
    free();
    await waitFor(() => expect(document.querySelector('#ck-codes')?.textContent).toContain('확인하지 못했습니다'));
    expect(document.querySelector('#pn-check')!.textContent).not.toContain('막음이 없습니다');
    x.st.fail = false;
    fireEvent.click(document.querySelector('#ck-codes button')!);
    await waitFor(() => expect(document.querySelector('#ck-codes')).toBeNull());
    expect(document.querySelector('#pn-check')!.textContent).toContain('도메인이 다름');
  });
  it('확정 신청 — 조회가 실패하면 보내지 않고 [다시 시도], 되면 보낸다', async () => {
    const x = await setup('확정 신청 패널 열기');
    await x.go();
    await waitFor(() => expect(document.querySelector('#cf-why')).toBeTruthy());
    fireEvent.change(document.querySelector('#cf-why')!, { target: { value: '사유' } });
    fireEvent.click(document.querySelector('#cf-go')!);
    const again = await screen.findByRole('button', { name: '다시 시도' });
    expect(document.querySelector('#pn-confirm')!.textContent).toContain('컬럼 코드 그룹을 확인하지 못해 확정 신청하지 않았습니다');
    expect(posts(x.f)).toBe(0);
    x.st.fail = false;
    fireEvent.click(again);
    await waitFor(() => expect(posts(x.f)).toBe(1));
  });
  it('확정 신청 — 도메인 글이 100자를 넘는 컬럼이 있어도 막히지 않는다(재리뷰 1)', async () => {
    const x = await setup('확정 신청 패널 열기', '가'.repeat(101));
    x.st.fail = false;
    await x.go();
    await waitFor(() => expect(document.querySelector('#cf-why')).toBeTruthy());
    fireEvent.change(document.querySelector('#cf-why')!, { target: { value: '사유' } });
    fireEvent.click(document.querySelector('#cf-go')!);
    await waitFor(() => expect(posts(x.f)).toBe(1));
  });
  it('확정 신청 — 조회가 끝날 때까지 기다린다', async () => {
    const x = await setup('확정 신청 패널 열기');
    x.st.fail = false;
    let free!: () => void;
    x.st.hold = new Promise((r) => (free = r));
    await x.go();
    await waitFor(() => expect(document.querySelector('#cf-why')).toBeTruthy());
    fireEvent.change(document.querySelector('#cf-why')!, { target: { value: '사유' } });
    fireEvent.click(document.querySelector('#cf-go')!);
    await act(async () => { await new Promise((r) => setTimeout(r, 300)); });
    expect(posts(x.f)).toBe(0);
    free();
    await waitFor(() => expect(posts(x.f)).toBe(1));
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
  it('긴 · 제어 문자가 든 도메인 글은 잘라 묻지 않고(다른 도메인이 될 수 있다 — F-1216), 찾기 글은 상한에서 자른다(T-P3-902)', async () => {
    const { seen } = await open('tmod', { attr: { dom: `코드\u0000${'가'.repeat(200)}` } });
    await waitFor(() => expect(document.body.textContent).toContain('도메인이 같은 코드가 없습니다'));
    // 처음 한 번은 바꾸기 전 도메인으로 묻는다 — 긴 글로 바꾼 뒤에는 잘라 묻지 않는다
    expect(seen.groups.some((p) => p.get('domain')?.startsWith('코드'))).toBe(false);
    const q = document.querySelector<HTMLInputElement>('#ag-code-q')!;
    expect(q.maxLength).toBe(100);
    fireEvent.change(q, { target: { value: '나'.repeat(150) } });
    await waitFor(() => expect(seen.groups.some((p) => p.get('q') === '나'.repeat(100))).toBe(true));
    expect(seen.groups.every((p) => !p.get('domain')?.startsWith('코드') && [...(p.get('q') ?? '')].length <= 100)).toBe(true);
    expect(document.querySelector('#ag-code-fail')).toBeNull();
  });
  it('후보를 못 읽으면 그렇게 알린다(빈 목록처럼 보이지 않게)', async () => {
    await open('tmod', { groups: 500 });
    await waitFor(() => expect(document.querySelector('#ag-code-fail')?.textContent).toContain('코드 그룹 목록을 불러오지 못했습니다'));
  });
});
