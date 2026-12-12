// @vitest-environment jsdom
// T-P2-G6F03 수정 1 — 리뷰 지적 TPG6F03-01 ~ 09(초안 저장 실패 · 문맥 캐시 · 검사 실패 때 담기 · 담기 한 번만 · 연쇄 용어 변경 · 자동 행 버전 · 머리 체크 · 조회 전용 바구니 · 바구니 먼저 보기에서 고치기).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, configure, fireEvent, screen, waitFor } from '@testing-library/react';
import { applyIdentity } from '../src/session/sessionIdentity';
import type { DictCheckRequest, DictItemDetail, DictSearchItem, DictSearchPage } from '@neodb/api-client';
import { renderApp, type Responder } from './render';
import { fakeAuth } from './authServer';
import { denyTextOf, meOf } from './fixtures';
import { detailOf, fakeDict, searchItem } from './dictServer';
import { fakeRequest } from './dictRequestServer';
import { readBasket, writeBasket, EMPTY_BASKET } from '../src/pages/dictionary/request/basket';
import { cascadeOf, chgNote, wordCascade, type TermRef } from '../src/pages/dictionary/request/cascade';
import { requestDenyText, submitFailure } from '../src/pages/dictionary/request/submit';
import { QueryClient } from '@tanstack/react-query';
import { dictCtxKey, ensureDictCtx, invalidateDictCtx, loadDictCtx } from '../src/pages/dictionary/request/ctx';
import { identityEpochNow } from '../src/session/sessionIdentity';
import { draftStorageKey, readDrafts, writeDrafts } from '../src/pages/dictionary/request/drafts';
import type { Analysis } from '../src/pages/dictionary/request/check';

configure({ asyncUtilTimeout: 4000 });
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
beforeEach(() => localStorage.clear());

const rel0 = { items: [], total: 0 };
const ITEMS: DictSearchItem[] = [
  searchItem({ id: 'T-1', kind: 'term', name: '고객번호', abbr: 'CUST_NO', domainName: '번호V20', ver: 3 }),
  searchItem({ id: 'W-1', kind: 'word', name: '고객', abbr: 'CUST', ver: 2 }),
  searchItem({ id: 'W-2', kind: 'word', name: '번호', abbr: 'NO', ver: 1 }),
];
const wordDetail = (terms: { items: Array<{ id: string; kind: 'term'; name: string; abbr: string }>; total: number }): DictItemDetail =>
  detailOf('word', { id: 'W-1', name: '고객', abbr: 'CUST', ver: 2, relations: { words: rel0, terms, domain: null, codes: rel0 } });

function server(id = 'tmod', opts: { details?: DictItemDetail[]; items?: DictSearchItem[]; ctxFail?: boolean } = {}) {
  const auth = fakeAuth(meOf(id));
  const d = fakeDict({ responder: auth.responder }, opts.items ?? ITEMS, opts.details ?? [detailOf('term', { id: 'T-1', ver: 3 }), wordDetail(rel0)]);
  const r = fakeRequest(d.responder);
  // 문맥 읽기(종류별 · 한 쪽 200건) 실패
  const responder: Responder = (url, init) => {
    const u = new URL(url, 'http://x');
    if (opts.ctxFail && u.pathname === '/api/v1/dictionary/search' && u.searchParams.get('limit') === '200' && ['word', 'domain'].includes(u.searchParams.get('kind') ?? '')) return { status: 500, body: { code: 'SERVER_INTERNAL', message: 'x. y. z' } };
    return r.responder(url, init);
  };
  return { d, r, responder };
}
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s);
const qRows = () => [...document.querySelectorAll('#q-body tr[data-key]')];
const toastText = () => [...document.querySelectorAll('.toast')].map((t) => t.textContent ?? '').join(' | ');
const type = (id: string, v: string) => fireEvent.change($(`#${id}`)!, { target: { value: v } });
const ok = (body: DictCheckRequest) => ({ status: 200, body: { policyVer: 3, blocking: false, results: body.items.map((x) => ({ key: x.key, problems: [] })) } });
const ctxAsks = (s: ReturnType<typeof server>) => s.d.searches.filter((q) => q.get('kind') === 'word' && q.get('limit') === '200').length;

async function openPanel(s = server(), path = '/dictionary?all=1') {
  renderApp(path, s.responder);
  await waitFor(() => expect(document.querySelectorAll('#rows tr[data-id]').length).toBeGreaterThan(0));
  if (!$('#pn-request')) fireEvent.click($('#b-req')!);
  await screen.findByRole('complementary', { name: '바구니 · 신청하기' });
  return s;
}
function fillWord(name: string, abbr: string) {
  fireEvent.click($('[data-rq="word"].chip')!);
  type('wd-name', name);
  type('wd-abbr', abbr);
}
async function addWord(name = '제출', abbr = 'SBMT') {
  fillWord(name, abbr);
  fireEvent.click($('#add-word')!);
  await waitFor(() => expect(qRows().some((r) => r.textContent?.includes(name))).toBe(true));
}
/** 초안 저장만 실패하게(저장 공간 부족) */
function failDraftWrites() {
  const real = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) {
    if (k === draftStorageKey('tmod')) throw new DOMException('quota', 'QuotaExceededError');
    real.call(this, k, v);
  });
}

describe('[TPG6F03-01] 초안 저장이 실패하면 바구니를 바꾸지 않는다(목업 723 · 733줄)', () => {
  it('[TPG6F03-01][MD-18][BH-dictionary-205] [보관] 저장 실패 — 바구니 · 사유 · 이름 상자 그대로, 실패 알림', async () => {
    const s = await openPanel(server('tmod', {}));
    s.r.check = ok;
    await addWord();
    type('rq-why', '보관 실패 시험');
    failDraftWrites();
    fireEvent.click($('#dr-save')!);
    fireEvent.click($('#dr-ok')!);
    await waitFor(() => expect(toastText()).toContain('초안으로 보관하지 못했습니다'));
    expect(toastText()).not.toContain('초안으로 보관했습니다');
    expect(qRows()).toHaveLength(1);
    expect(readBasket(localStorage, 'tmod').items).toHaveLength(1);
    expect($<HTMLTextAreaElement>('#rq-why')!.value).toBe('보관 실패 시험');
    expect($('#dr-box')).not.toBeNull();
    expect(readDrafts(localStorage, 'tmod')).toHaveLength(0);
  });
  it('[TPG6F03-01][MD-18][BH-dictionary-207] [불러오기] 자동 보관 실패 — 지금 바구니를 덮어쓰지 않고 초안도 그대로', async () => {
    writeDrafts(localStorage, 'tmod', [{ id: 'd1', name: '초안 1', at: '2026-12-01T00:00:00.000Z', items: [{ key: 'o', kind: 'word', op: 'add', name: '옛말', abbr: 'OLD' }], reason: '옛 사유' }]);
    const s = await openPanel();
    s.r.check = ok;
    await addWord();
    failDraftWrites();
    fireEvent.click($('#dr-open')!);
    fireEvent.click(screen.getByRole('button', { name: '불러오기' }));
    await waitFor(() => expect(toastText()).toContain('불러오지 않았습니다'));
    expect(readBasket(localStorage, 'tmod').items.map((x) => x.name)).toEqual(['제출']);
    expect(readDrafts(localStorage, 'tmod').map((x) => x.id)).toEqual(['d1']);
  });
});

describe('[TPG6F03-02] 문맥 캐시 — 신청 충돌(409) 뒤 열린 패널도 새로 읽는다', () => {
  it('[TPG6F03-02][BH-dictionary-121] 409면 문맥을 다시 읽는다(같은 패널, 다시 열지 않아도)', async () => {
    const s = await openPanel();
    s.r.check = ok;
    await waitFor(() => expect(ctxAsks(s)).toBe(1));
    await addWord();
    type('rq-why', '충돌 시험');
    s.r.queue.push({ status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: 'a. b. c' } });
    await waitFor(() => expect($<HTMLButtonElement>('#rq-go')!.disabled).toBe(false));
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect(s.r.sent).toHaveLength(1));
    await waitFor(() => expect(ctxAsks(s)).toBe(2));
  });
});

describe('[TPG6F03-02] 문맥 캐시 — 계정 세대(D-056) · 비우기', () => {
  const pageOf = (items: DictSearchItem[]): DictSearchPage => ({ items, nextCursor: null }) as DictSearchPage;
  const fakeApi = (name: string, log: string[]) =>
    ({
      call: async (op: string, arg: { query: { kind: string } }) => {
        // 검사 문맥 API(G6F14)가 답하지 못하면 쪽 넘김 문맥으로 — 이 시험은 그 길의 캐시를 본다(T-P2-G6F34)
        if (op === 'dictionaryGetCheckContext') return { ok: false, status: 404, error: { code: 'NOT_FOUND', message: 'x' } };
        log.push(arg.query.kind);
        return { ok: true, data: pageOf(arg.query.kind === 'word' ? [searchItem({ id: 'W-9', kind: 'word', name, abbr: 'X' })] : []) };
      },
    }) as never;
  it('[TPG6F03-02][BH-dictionary-121] 한 번 읽으면 다시 묻지 않고, 비우면 다시 읽는다 — 계정 세대가 다르면 키가 다르다', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const log: string[] = [];
    const a = await ensureDictCtx(qc, fakeApi('가', log));
    expect(a!.dict.map((x) => x.name)).toEqual(['가']);
    await ensureDictCtx(qc, fakeApi('나', log));
    expect(log.sort()).toEqual(['domain', 'word']);
    // 캐시는 계정 세대 키 아래에만 있다
    expect(qc.getQueryData(dictCtxKey(identityEpochNow()))).toBeTruthy();
    expect(qc.getQueryData(dictCtxKey(identityEpochNow() + 1))).toBeUndefined();
    expect(dictCtxKey(1)).not.toEqual(dictCtxKey(2));
    invalidateDictCtx(qc);
    const c = await ensureDictCtx(qc, fakeApi('다', log));
    expect(c!.dict.map((x) => x.name)).toEqual(['다']);
    expect(log.length).toBe(4);
  });
  it('[TPG6F03-02][TPG6F03-03] 읽기 실패는 null — 기억하지 않고 다음에 다시 읽는다', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const bad = { call: async () => ({ ok: false, status: 500, error: { code: 'X', message: 'x' } }) } as never;
    expect(await ensureDictCtx(qc, bad)).toBeNull();
    const log: string[] = [];
    expect((await ensureDictCtx(qc, fakeApi('가', log)))!.dict).toHaveLength(1);
  });
});

describe('[TPG6F03-03] 판정할 수 없으면 담지 않는다', () => {
  it('[TPG6F03-03][BH-dictionary-121] 끝 쪽에 다음 커서가 남았는데 쪽 한도에서 끝나면 문맥은 실패(null)', async () => {
    const page = (n: number): DictSearchPage => ({ items: [searchItem({ id: `W-${n}`, kind: 'word', name: `말${n}`, abbr: `M${n}` })], nextCursor: String(n + 1) }) as DictSearchPage;
    let n = 0;
    expect(await loadDictCtx(async (q) => (q.kind === 'word' ? page(n++) : ({ items: [], nextCursor: null } as unknown as DictSearchPage)), 3)).toBeNull();
    expect(n).toBe(3);
  });
  it('[TPG6F03-03][BH-dictionary-132] 문맥도 서버 검사도 실패(5xx)면 담지 않고 다시 시도 안내', async () => {
    const s = await openPanel(server('tmod', { ctxFail: true }));
    s.r.check = () => ({ status: 501, body: { code: 'SERVER_INTERNAL', message: 'x. y. z' } }); // 일시 장애
    fillWord('제출', 'SBMT');
    fireEvent.click($('#add-word')!);
    await waitFor(() => expect(toastText()).toContain('검사하지 못해 담지 않았습니다 — 잠시 뒤 다시 시도하세요'));
    expect(qRows()).toHaveLength(0);
    expect($<HTMLInputElement>('#wd-name')!.value).toBe('제출');
  });
  it('[TPG6F03-03][BH-dictionary-132] 문맥은 실패해도 서버 검사가 답하면 담는다', async () => {
    const s = await openPanel(server('tmod', { ctxFail: true }));
    s.r.check = ok;
    await addWord();
    expect(qRows()).toHaveLength(1);
  });
});

describe('[TPG6F03-04] 담기는 한 번만 · 기다리는 사이 고친 입력은 지우지 않는다', () => {
  it('[TPG6F03-04][BH-dictionary-132] 서버 검사를 기다리는 동안 다시 눌러도 요청은 한 번, 그사이 폼을 고치면 결과를 버린다', async () => {
    const s = await openPanel();
    let release: (v: { status: number; body?: unknown }) => void = () => {};
    let body: DictCheckRequest | null = null;
    s.r.check = (b) => {
      body = b;
      return new Promise((res) => {
        release = res;
      });
    };
    fillWord('제출', 'SBMT');
    fireEvent.click($('#add-word')!);
    await waitFor(() => expect(s.r.checks.length).toBe(1));
    fireEvent.click($('#add-word')!);
    fireEvent.click($('#add-word')!);
    // 기다리는 사이 이름을 고친다
    type('wd-name', '제출물');
    release(ok(body!));
    await new Promise((r) => setTimeout(r, 50));
    expect(s.r.checks.filter((c) => c.items.some((x) => x.name === '제출')).length).toBe(1);
    expect(qRows()).toHaveLength(0);
    expect($<HTMLInputElement>('#wd-name')!.value).toBe('제출물');
    expect(toastText()).not.toContain('바구니에 담았습니다');
    // 다시 누르면 새 값으로 담긴다(잠금이 풀림)
    s.r.check = ok;
    fireEvent.click($('#add-word')!);
    await waitFor(() => expect(qRows()).toHaveLength(1));
    expect(qRows()[0]!.textContent).toContain('제출물');
  });
});

describe('[TPG6F03-05] 연쇄 용어 변경 — 구성 단어 기준(목업 app.js 1104 ~ 1117줄)', () => {
  const word = { name: '고객', abbr: 'CUST' };
  const A = (parts: Array<[string, string]>, sfx?: { w: string; a: string }): Analysis => ({
    parts: parts.map(([w, abbr]) => ({ w, abbr, ok: true })),
    abbr: parts.map((p) => p[1]).join('_') + (sfx ? `_${sfx.a}` : ''),
    ok: true,
    unknown: [],
    pending: [],
    sus: false,
    ...(sfx ? { sfx } : {}),
  });
  const table: Record<string, Analysis> = {
    고객고객번호: A([['고객', 'CUST'], ['고객', 'CUST'], ['번호', 'NO']]),
    고객사번호: A([['고객사', 'CUSTCO'], ['번호', 'NO']]),
    고객기본: A([['고객', 'CUST']], { w: '기본', a: 'M' }),
    고객명: A([['고객', 'CUST'], ['명', 'NM']]),
  };
  const analyze = (name: string) => table[name] ?? null;
  const T = (id: string, name: string, abbr: string, kind: TermRef['kind'] = 'term'): TermRef => ({ id, kind, name, abbr });
  it('[TPG6F03-05][BH-dictionary-114] 같은 단어가 여러 번 나오면 모두 바꾼다 — 이름 · 약어', () => {
    const c = wordCascade(word, [T('T-1', '고객고객번호', 'CUST_CUST_NO')], '손님', 'GST', { analyze });
    expect(c[0]!.chg).toEqual({ 용어명: ['고객고객번호', '손님손님번호'], 영문약어명: ['CUST_CUST_NO', 'GST_GST_NO'] });
  });
  it('[TPG6F03-05][BH-dictionary-114] 글자만 겹치는 다른 단어(고객사)의 용어는 바꾸지 않는다', () => {
    expect(wordCascade(word, [T('T-2', '고객사번호', 'CUSTCO_NO')], '손님', 'GST', { analyze })).toEqual([]);
  });
  it('[TPG6F03-05][BH-dictionary-114] 엔터티 용어는 분류어 접미를 지키고, 손으로 만든 약어는 글자 바꾸기', () => {
    const c = wordCascade(word, [T('E-1', '고객기본', 'CUST_M', 'entity-term'), T('T-3', '고객명', 'XCUSTNM')], '손님', 'GST', { analyze });
    expect(c[0]!.chg).toEqual({ 엔터티명: ['고객기본', '손님기본'], 영문약어명: ['CUST_M', 'GST_M'] });
    expect(c[1]!.chg).toEqual({ 용어명: ['고객명', '손님명'], 영문약어명: ['XCUSTNM', 'XGSTNM'] });
  });
  it('[TPG6F03-05][TPG6F03-R1-05][BH-dictionary-114] 분해할 수 없을 때(문맥 없음)는 글자 바꾸기를 하지 않는다', () => {
    expect(wordCascade(word, [T('T-9', '고객의고객', 'CUST_CUST')], '손님', 'CUST')).toEqual([]);
  });
});

describe('[TPG6F03-05 · 06] 변경 반영 — 참조가 잘렸으면 완료로 알리지 않고, 자동 행은 버전을 확인한 뒤에만', () => {
  const termRef = { id: 'T-1', kind: 'term' as const, name: '고객번호', abbr: 'CUST_NO' };
  async function openChg(s: ReturnType<typeof server>) {
    renderApp('/dictionary?all=1&sel=word%2FW-1', s.responder);
    fireEvent.click(await screen.findByRole('button', { name: '변경 담기' }));
    await screen.findByText('바구니에 반영');
    fireEvent.change(screen.getByLabelText('영문약어명', { selector: '#chg-body *' }), { target: { value: 'CSTM' } });
  }
  it('[TPG6F03-06][BH-dictionary-114][BH-dictionary-177] 자동 행은 읽은 버전(itemVer)과 함께 담긴다', async () => {
    const s = server('tmod', { details: [detailOf('term', { id: 'T-1', ver: 7 }), wordDetail({ items: [termRef], total: 1 })] });
    await openChg(s);
    fireEvent.click($('#cf-ok')!);
    await waitFor(() => expect(readBasket(localStorage, 'tmod').items).toHaveLength(2));
    const auto = readBasket(localStorage, 'tmod').items.find((x) => x.id === 'T-1')!;
    // G6F37(MD-51): 자동 행도 용어의 지금 도메인을 싣는다 — 없으면 검사가 ‘도메인이 비어 있음’으로 신청을 막는다(손으로 담는 변경 행 opRow와 같게)
    expect(auto).toMatchObject({ op: 'change', auto: 'W-1', ver: 7, dom: '번호V20', chg: { 영문약어명: ['CUST_NO', 'CSTM_NO'] } });
    expect(toastText()).toContain('이 단어를 쓰는 용어 1건도 함께 담김');
  });
  it('[TPG6F03-06][BH-dictionary-114] 용어 버전을 읽지 못하면 아무것도 담지 않고 다시 시도 안내 — 변경 폼은 그대로', async () => {
    const s = server('tmod', { details: [wordDetail({ items: [termRef], total: 1 })] }); // T-1 상세 없음(404)
    await openChg(s);
    fireEvent.click($('#cf-ok')!);
    await waitFor(() => expect(toastText()).toContain('용어 1건의 지금 버전을 확인하지 못해 담지 않았습니다 — 다시 [바구니에 반영]을 누르세요'));
    expect(readBasket(localStorage, 'tmod').items).toHaveLength(0);
    expect($('#chg-body')).not.toBeNull();
  });
  it('[TPG6F03-05][BH-dictionary-114] 참조 목록이 잘렸으면(총 60건 중 1건) ‘함께 담김’ 대신 나머지를 확인하라고 알린다', async () => {
    const s = server('tmod', { details: [detailOf('term', { id: 'T-1', ver: 3 }), wordDetail({ items: [termRef], total: 60 })] });
    await openChg(s);
    expect($('#chg-body')!.textContent).toContain('쓰는 용어 60건 중 1건만 읽었습니다');
    fireEvent.click($('#cf-ok')!);
    await waitFor(() => expect(readBasket(localStorage, 'tmod').items).toHaveLength(2));
    expect(toastText()).toContain('이 단어를 쓰는 용어 60건 중 읽은 1건만 확인했습니다 — 나머지 용어는 직접 변경을 담으세요');
    expect(toastText()).not.toContain('건도 함께 담김');
  });
});

describe('수정 2 — 재리뷰 R1-05 · R1-08 · R1-10', () => {
  const word = { name: '고객', abbr: 'CUST' };
  const T = (id: string, name: string, abbr: string): TermRef => ({ id, kind: 'term', name, abbr });
  it('[TPG6F03-R1-05][BH-dictionary-114] 미확인 조각이 섞여 있어도 일치하는 구성 단어 조각만 바꾼다 — 고객사 안의 글자는 그대로', () => {
    const analyze = () => ({ parts: [{ w: '고객', abbr: 'CUST', ok: true }, { w: '고객사', abbr: 'CUSTCO', ok: true }, { w: '뷁', unknown: true }], abbr: 'CUST_CUSTCO_?' });
    const r = cascadeOf(word, [T('T-1', '고객고객사뷁', 'XYZ')], '손님', 'CUST', { analyze });
    expect(r.rows.map((c) => c.chg)).toEqual([{ 용어명: ['고객고객사뷁', '손님고객사뷁'] }]);
    expect(r.manual).toEqual([]);
  });
  it('[TPG6F03-R1-05][BH-dictionary-114] 분해 결과가 없는 용어는 자동으로 바꾸지 않고 ‘직접 확인’ 목록에 — 글자 바꾸기로 넘어가지 않는다', () => {
    const terms = [T('T-1', '고객번호', 'CUST_NO'), T('T-2', '주문번호', 'ORD_NO')];
    const none = cascadeOf(word, terms, '손님', 'GST');
    expect(none.rows).toEqual([]);
    expect(none.manual.map((t) => t.id)).toEqual(['T-1']);
    expect(cascadeOf(word, terms, '손님', 'GST', { analyze: () => null }).manual.map((t) => t.id)).toEqual(['T-1']);
    expect(wordCascade(word, terms, '손님', 'GST')).toEqual([]);
    // 칸 안내에도 직접 확인
    const note = chgNote({ kind: 'word', ...word }, '단어명', '손님', { clash: false, terms, eunNeun: () => '은' });
    expect(note).toContain('분해하지 못한 용어 1건(고객번호)은 자동으로 바꾸지 않습니다 — 직접 확인하세요');
    expect(note).not.toContain('함께 담깁니다');
  });
  it('[TPG6F03-R1-08][BH-dictionary-192][BH-dictionary-198] 권한 안내는 한 함수 — PERMS dict.request의 이름 · 역할에서, 조회 전용과 403이 같은 글', async () => {
    // 기대 문구는 PERMS 행 · ROLE_NAME에서 따로 만든다(F-705) — 허용 역할이 늘거나 줄면 전체 비교가 깨진다
    const text = denyTextOf('dict.request');
    expect(requestDenyText()).toBe(text);
    expect(text).toBe('‘사전 신청 · 사전 엑셀 일괄 · 후보 등록’ 권한이 없습니다 — 모델러 · 업무 담당자 · DA만 할 수 있습니다');
    expect(submitFailure(403, { code: 'FORBIDDEN', message: 'x' } as never, []).text).toBe(text);
    const s = server('tview');
    renderApp('/dictionary?all=1&basket=1', s.responder);
    const pane = await screen.findByRole('complementary', { name: '바구니 · 신청하기' });
    expect(pane.textContent).toContain(`조회 전용 — ${text}`);
  });
  it('[TPG6F03-R1-08][BH-dictionary-198] 서버 검사 403도 같은 글', async () => {
    const s = await openPanel();
    s.r.check = () => ({ status: 403, body: { code: 'FORBIDDEN', message: 'a. b. c' } });
    fillWord('제출', 'SBMT');
    fireEvent.click($('#add-word')!);
    await waitFor(() => expect([...document.querySelectorAll('.toast .tx')].map((t) => t.textContent)).toContain(denyTextOf('dict.request')));
  });

  const termRef = { id: 'T-1', kind: 'term' as const, name: '고객번호', abbr: 'CUST_NO' };
  /** 용어 T-1 상세(버전 조회)를 release()까지 늦춘다 */
  function slowTerm() {
    const s = server('tmod', { details: [detailOf('term', { id: 'T-1', ver: 7 }), wordDetail({ items: [termRef], total: 1 }), detailOf('word', { id: 'W-2', name: '번호', abbr: 'NO', ver: 1 })] });
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    let asks = 0;
    const responder: Responder = async (url, init) => {
      if (new URL(url, 'http://x').pathname === '/api/v1/dictionary/term/T-1') {
        asks++;
        if (asks === 1) await gate;
      }
      return s.responder(url, init);
    };
    return { s, responder, release: () => release(), asks: () => asks };
  }
  const abbrBox = () => screen.getByLabelText('영문약어명', { selector: '#chg-body *' }) as HTMLInputElement;
  let lastView: ReturnType<typeof renderApp>;
  const settle = () => new Promise((r) => setTimeout(r, 80));

  // ── 수정 3 R2-01: 패널이 사라진 뒤 도착한 응답은 버린다(폼을 닫는 길마다) ──
  it('[TPG6F03-R2-01][BH-dictionary-114] 버전 조회를 기다리는 동안 [바구니 닫기]로 패널을 닫으면 — 응답이 와도 바구니 그대로 · 알림 없음', async () => {
    const f = slowTerm();
    await openWordChg(f);
    fireEvent.click(screen.getByRole('button', { name: /^바구니 닫기/ }));
    await waitFor(() => expect($('#pn-request')).toBeNull());
    f.release();
    await settle();
    expect(readBasket(localStorage, 'tmod').items).toHaveLength(0);
    expect(toastText()).not.toContain('반영했습니다');
    expect(toastText()).not.toContain('확인하지 못해');
  });
  it('[TPG6F03-R2-01][BH-dictionary-114] 기다리는 동안 다른 화면으로 이동하면 — 응답이 와도 바구니 그대로 · 알림 없음', async () => {
    const f = slowTerm();
    await openWordChg(f);
    await lastView.go('/dict-history');
    await waitFor(() => expect($('#pn-request')).toBeNull());
    f.release();
    await settle();
    expect(readBasket(localStorage, 'tmod').items).toHaveLength(0);
    expect(toastText()).not.toContain('반영했습니다');
  });
  it('[TPG6F03-R2-01][BH-dictionary-114] 기다리는 동안 계정 정체가 바뀌면(D-056) — 응답이 와도 이전 계정 바구니에 담지 않는다', async () => {
    const f = slowTerm();
    await openWordChg(f);
    act(() => {
      applyIdentity(lastView.queryClient, meOf('tda'));
    });
    f.release();
    await settle();
    expect(readBasket(localStorage, 'tmod').items).toHaveLength(0);
    expect(readBasket(localStorage, 'tda').items).toHaveLength(0);
    expect(toastText()).not.toContain('반영했습니다');
  });
  it('[TPG6F03-R2-01][BH-dictionary-132] 새 항목 담기 — 서버 검사를 기다리는 동안 패널을 닫으면 응답이 와도 담지 않는다', async () => {
    const s = await openPanel();
    let release: (v: { status: number; body?: unknown }) => void = () => {};
    let body: DictCheckRequest | null = null;
    s.r.check = (b) => {
      body = b;
      return new Promise((res) => {
        release = res;
      });
    };
    fillWord('제출', 'SBMT');
    fireEvent.click($('#add-word')!);
    await waitFor(() => expect(s.r.checks.length).toBe(1));
    fireEvent.click(screen.getByRole('button', { name: /^바구니 닫기/ }));
    await waitFor(() => expect($('#pn-request')).toBeNull());
    release(ok(body!));
    await settle();
    expect(readBasket(localStorage, 'tmod').items).toHaveLength(0);
    expect(toastText()).not.toContain('바구니에 담았습니다');
  });

  // ── 수정 3 R2-02: 참조 잘림 안내와 분해 못 함 안내는 다른 사실 — 둘 다 해당하면 둘 다 ──
  const CUT = '이 단어를 쓰는 용어 60건 중 읽은 1건만 확인했습니다 — 나머지 용어는 직접 변경을 담으세요';
  const MAN1 = '분해하지 못한 용어 1건(고객번호)은 자동으로 바꾸지 않았습니다 — 직접 확인하세요';
  async function applyAbbr(s: ReturnType<typeof server>) {
    renderApp('/dictionary?all=1&sel=word%2FW-1', s.responder);
    fireEvent.click(await screen.findByRole('button', { name: '변경 담기' }));
    await screen.findByText('바구니에 반영');
    fireEvent.change(abbrBox(), { target: { value: 'CSTM' } });
    fireEvent.click($('#cf-ok')!);
    await waitFor(() => expect(toastText()).toContain('바구니에 반영했습니다'));
  }
  it('[TPG6F03-R2-02][BH-dictionary-114] 참조 60 · 읽음 1 · 분해 못 함 1 → 반영 알림에 두 안내가 함께', async () => {
    // 문맥을 읽지 못해 분해할 수 없다
    await applyAbbr(server('tmod', { ctxFail: true, details: [detailOf('term', { id: 'T-1', ver: 3 }), wordDetail({ items: [termRef], total: 60 })] }));
    expect(toastText()).toContain(MAN1);
    expect(toastText()).toContain(CUT);
    expect(toastText()).not.toContain('건도 함께 담김');
    expect(readBasket(localStorage, 'tmod').items.map((x) => x.id)).toEqual(['W-1']);
  });
  it('[TPG6F03-R2-02][BH-dictionary-114] 참조 2 · 읽음 2 · 분해 못 함 2 → 분해 안내만', async () => {
    const t2 = { id: 'T-2', kind: 'term' as const, name: '고객명', abbr: 'CUST_NM' };
    await applyAbbr(server('tmod', { ctxFail: true, details: [detailOf('term', { id: 'T-1', ver: 3 }), wordDetail({ items: [termRef, t2], total: 2 })] }));
    expect(toastText()).toContain('분해하지 못한 용어 2건(고객번호, 고객명)은 자동으로 바꾸지 않았습니다 — 직접 확인하세요');
    expect(toastText()).not.toContain('건 중 읽은');
  });
  it('[TPG6F03-R2-02][BH-dictionary-114] 참조 60 · 읽음 1 · 분해됨 → 잘림 안내만', async () => {
    await applyAbbr(server('tmod', { details: [detailOf('term', { id: 'T-1', ver: 3 }), wordDetail({ items: [termRef], total: 60 })] }));
    expect(toastText()).toContain(CUT);
    expect(toastText()).not.toContain('분해하지 못한');
    expect(toastText()).not.toContain('건도 함께 담김');
    expect(readBasket(localStorage, 'tmod').items.map((x) => x.id).sort()).toEqual(['T-1', 'W-1']);
  });
  it('[TPG6F03-R2-02][BH-dictionary-114] 칸 안내(chgNote)도 같다 — 둘 다 · 분해만 · 잘림만, 자동으로 담기는 것이 있으면 그것도', () => {
    const d = { kind: 'word' as const, ...word };
    const eunNeun = () => '은';
    const t1 = T('T-1', '고객번호', 'CUST_NO');
    const t2 = T('T-2', '고객명', 'CUST_NM');
    const CUTN = '쓰는 용어 60건 중 1건만 읽었습니다 — 나머지는 함께 담기지 않으니 직접 확인하세요';
    const MANN = '분해하지 못한 용어 1건(고객번호)은 자동으로 바꾸지 않습니다 — 직접 확인하세요';
    for (const label of ['단어명', '영문약어명']) {
      const v = label === '단어명' ? '손님' : 'CSTM';
      const both = chgNote(d, label, v, { clash: false, terms: [t1], total: 60, eunNeun });
      expect(both, label).toContain(MANN);
      expect(both, label).toContain(CUTN);
      const manOnly = chgNote(d, label, v, { clash: false, terms: [t1], total: 1, eunNeun });
      expect(manOnly, label).toContain(MANN);
      expect(manOnly, label).not.toContain('건만 읽었습니다');
      const an = (n: string) => (n === '고객명' ? { parts: [{ w: '고객', abbr: 'CUST', ok: true }, { w: '명', abbr: 'NM', ok: true }], abbr: 'CUST_NM' } : null);
      const cutOnly = chgNote(d, label, v, { clash: false, terms: [t2], total: 60, eunNeun, cascade: { analyze: an } });
      expect(cutOnly, label).toContain(CUTN);
      expect(cutOnly, label).not.toContain('분해하지 못한');
      expect(cutOnly, label).toContain('함께 담깁니다');
      // 분해된 것 1 + 분해 못 한 것 1 + 잘림 — 셋 다
      const all = chgNote(d, label, v, { clash: false, terms: [t1, t2], total: 60, eunNeun, cascade: { analyze: an } });
      expect(all, label).toContain(MANN);
      expect(all, label).toContain('쓰는 용어 60건 중 2건만 읽었습니다');
      expect(all, label).toContain('함께 담깁니다');
    }
  });
  async function openWordChg(f: ReturnType<typeof slowTerm>) {
    lastView = renderApp('/dictionary?all=1&sel=word%2FW-1', f.responder);
    fireEvent.click(await screen.findByRole('button', { name: '변경 담기' }));
    await screen.findByText('바구니에 반영');
    fireEvent.change(abbrBox(), { target: { value: 'CSTM' } });
    fireEvent.click($('#cf-ok')!);
    await waitFor(() => expect(f.asks()).toBe(1));
  }
  it('[TPG6F03-R1-10][BH-dictionary-114] 버전 조회를 기다리는 동안 값을 다시 고치면 이전 응답을 버린다 — 폼 · 새 값 그대로, 다시 누르면 새 값으로', async () => {
    const f = slowTerm();
    await openWordChg(f);
    // 기다리는 동안 다시 누름은 무시
    fireEvent.click($('#cf-ok')!);
    fireEvent.change(abbrBox(), { target: { value: 'CSTX' } });
    f.release();
    await new Promise((r) => setTimeout(r, 60));
    expect(f.asks()).toBe(1);
    expect(readBasket(localStorage, 'tmod').items).toHaveLength(0);
    expect($('#chg-body')).not.toBeNull();
    expect(abbrBox().value).toBe('CSTX');
    expect(toastText()).not.toContain('반영했습니다');
    fireEvent.click($('#cf-ok')!);
    await waitFor(() => expect(readBasket(localStorage, 'tmod').items).toHaveLength(2));
    expect(readBasket(localStorage, 'tmod').items.find((x) => x.id === 'W-1')!.chg).toEqual({ 영문약어명: ['CUST', 'CSTX'] });
    expect(readBasket(localStorage, 'tmod').items.find((x) => x.id === 'T-1')!.chg).toEqual({ 영문약어명: ['CUST_NO', 'CSTX_NO'] });
  });
  it('[TPG6F03-R1-10][BH-dictionary-115] 기다리는 동안 폼을 닫거나 다른 항목의 변경 폼을 열면 이전 응답을 버린다 — 지금 폼을 닫지 않는다', async () => {
    // 바구니에 다른 단어(번호)의 변경 행이 이미 있다 — 그 행의 [고치기]로 다른 변경 폼을 연다
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [{ key: 'c2', kind: 'word', op: 'change', id: 'W-2', ver: 1, name: '번호', abbr: 'NO', chg: { 설명: ['옛', '앞서 담은 설명'] } }] }, new Date());
    const f = slowTerm();
    await openWordChg(f);
    fireEvent.click($('#cf-cancel')!);
    await waitFor(() => expect($('#chg-body')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: '번호 고치기' }));
    await waitFor(() => expect($('#chg-body')?.textContent ?? '').toContain('번호 단어'));
    fireEvent.change(screen.getByLabelText('설명', { selector: '#chg-body *' }), { target: { value: '새 설명' } });
    f.release();
    await new Promise((r) => setTimeout(r, 60));
    // 고객(W-1) 변경 · 자동 행은 담기지 않았고, 바구니는 처음 그대로
    expect(readBasket(localStorage, 'tmod').items.map((x) => x.id)).toEqual(['W-2']);
    expect($('#chg-body')!.textContent).toContain('번호 단어');
    expect((screen.getByLabelText('설명', { selector: '#chg-body *' }) as HTMLTextAreaElement).value).toBe('새 설명');
    expect(toastText()).not.toContain('반영했습니다');
  });
});

describe('수정 1 E2E 재확인에서 나온 것', () => {
  it('[BH-dictionary-208][BH-dictionary-176] 따라 바뀔 용어가 없는 변경은 기다림 없이 바로 담긴다(문맥 · 버전 조회를 기다리지 않음)', async () => {
    const s = server('tmod');
    renderApp('/dictionary?all=1&sel=word%2FW-1', s.responder);
    fireEvent.click(await screen.findByRole('button', { name: '변경 담기' }));
    await screen.findByText('바구니에 반영');
    fireEvent.change(screen.getByLabelText('설명', { selector: '#chg-body *' }), { target: { value: '바꾼 설명' } });
    fireEvent.click($('#cf-ok')!);
    // 누른 그 자리에서 — 뒤이은 초안 합치기 같은 동작과 순서가 뒤바뀌지 않는다
    expect(readBasket(localStorage, 'tmod').items.map((x) => Object.keys(x.chg ?? {}))).toEqual([['설명']]);
  });
  it('[BH-dictionary-131] 서버 검사가 ‘{신청번호}에서 같은 이름을 신청 중’으로 막으면 목업 문구로 알린다', async () => {
    const s = await openPanel();
    s.r.check = (b) => ({ status: 200, body: { policyVer: 3, blocking: true, results: b.items.map((x) => ({ key: x.key, problems: [{ f: 'name', msg: 'REQ-2026-0002에서 같은 이름을 신청 중', lvl: 'block' }] })) } });
    fillWord('제출', 'SBMT');
    fireEvent.click($('#add-word')!);
    await waitFor(() => expect(toastText()).toContain('‘제출’은 REQ-2026-0002에서 신청 중입니다 — 그 신청 내용을 열어 보세요(조회 전용)'));
    expect(qRows()).toHaveLength(0);
  });
});

describe('[TPG6F03-07] 머리 체크 — 이미 그린 앞 500행만(목업 326 ~ 335줄 L-10)', () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => searchItem({ id: `W-${1000 + i}`, kind: 'word', src: 'org', name: `대량${String(i).padStart(4, '0')}`, abbr: `BK${i}`, ver: 1 }));
  const loaded = () => Number($('#rows')?.getAttribute('data-loaded') ?? document.querySelectorAll('#rows tr[data-id]').length);
  it('[TPG6F03-07][BH-dictionary-062][BH-dictionary-064] 목록을 그릴 때 앞 500행까지 이어 읽고, 머리 체크는 요청 없이 그 500행만 고른다', async () => {
    const s = server('tmod', { items: many(705) });
    renderApp('/dictionary?all=1', s.responder);
    const all = await screen.findByRole('checkbox', { name: '보이는 기관 항목 모두 선택' });
    // 그리는 단계에서 3쪽(600행)까지 — 누르기 전에 끝난다
    await waitFor(() => expect(s.d.searches.filter((q) => q.get('limit') === '200' && !q.get('kind')).length).toBe(3));
    await waitFor(() => expect(loaded()).toBeGreaterThanOrEqual(500));
    const before = s.d.searches.length;
    fireEvent.click(all);
    // 누른 그 자리에서(기다림 없이) 500건
    expect($('#bulk-n')!.textContent).toBe('500건 선택');
    expect((all as HTMLInputElement).checked).toBe(true);
    await screen.findByRole('button', { name: '필터에 맞는 전체 705건 고르기' });
    // 누른 뒤 목록을 더 읽지 않는다(건수 질의 limit 1만)
    expect(s.d.searches.slice(before).filter((q) => q.get('limit') === '200').length).toBe(0);
  });
});

describe('[TPG6F03-08] dict.request가 없으면 조회 전용 바구니(목업 779 ~ 783줄)', () => {
  it.each(['tview', 'taud', 'town'])('[TPG6F03-08][BH-dictionary-192] %s — ?basket=1: 조회 전용 안내(PERMS 권한 역할) · 신청 · 초안 · 담기 없음 · [취소] · [닫기], 서버 검사 · 문맥 요청 없음', async (id) => {
    writeBasket(localStorage, id, { ...EMPTY_BASKET, items: [{ key: 'k', kind: 'word', op: 'add', name: '남은말', abbr: 'NM' }] }, new Date());
    const s = server(id);
    renderApp('/dictionary?all=1&basket=1', s.responder);
    const p = await screen.findByRole('complementary', { name: '바구니 · 신청하기' });
    expect(requestDenyText()).toBe(denyTextOf('dict.request'));
    expect(p.textContent).toContain(`조회 전용 — ${denyTextOf('dict.request')}`);
    expect(p.textContent).toContain('남은말');
    expect($('#rq-go')).toBeNull();
    expect($('#dr-save')).toBeNull();
    expect($('#dr-open')).toBeNull();
    expect(p.querySelector('.rq-form')).toBeNull();
    expect(p.querySelector('[data-edit], [data-del]')).toBeNull();
    expect(screen.getByRole('button', { name: '취소' })).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^바구니 닫기/ }));
    await waitFor(() => expect($('#pn-request')).toBeNull());
    expect(s.r.checks).toHaveLength(0);
    expect(ctxAsks(s)).toBe(0);
    expect(readBasket(localStorage, id).items).toHaveLength(1);
  });
});

describe('[TPG6F03-09] 바구니 먼저 보기에서 [고치기] — 접힌 폼을 펼치고 첫 칸으로(목업 665 ~ 676 · 840 ~ 842줄)', () => {
  it('[TPG6F03-09][BH-dictionary-119][BH-dictionary-176] 신규 행 [폼으로 불러와 고치기] → 폼 펼침 · 단어명에 포커스', async () => {
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [{ key: 'k', kind: 'word', op: 'add', name: '제출', abbr: 'SBMT' }] }, new Date());
    await openPanel(server(), '/dictionary?all=1&basket=1');
    expect($('#pn-request')!.className).toContain('bk-first');
    fireEvent.click(screen.getByRole('button', { name: '제출 폼으로 불러와 고치기' }));
    await waitFor(() => expect($('#pn-request')!.className).not.toContain('bk-first'));
    expect($<HTMLInputElement>('#wd-name')!.value).toBe('제출');
    await waitFor(() => expect(document.activeElement?.id).toBe('wd-name'));
  });
  it('[F-1004][BH-dictionary-176] 신규 행(다른 종류 — 도메인) [폼으로 불러와 고치기] → 커밋 뒤 바로 그 종류 폼의 첫 편집 칸(타이머를 기다리지 않음)', async () => {
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [{ key: 'd', kind: 'domain', op: 'add', name: '코드C3', vals: { group: '코드', cls: '코드', dataType: 'C', len: '3' } }] }, new Date());
    await openPanel(server(), '/dictionary?all=1&basket=1');
    fireEvent.click(screen.getByRole('button', { name: '코드C3 폼으로 불러와 고치기' }));
    // fireEvent는 act 안 — 커밋과 효과가 끝난 그 자리에서 포커스가 옮겨져 있어야 한다
    const form = $('[data-rq="domain"].rq-form')!;
    expect(form.hasAttribute('hidden')).toBe(false);
    const first = form.querySelector<HTMLElement>('input:not([readonly]):not([disabled]), select');
    expect(first).not.toBeNull();
    expect(document.activeElement).toBe(first);
  });
  it('[TPG6F03-09][BH-dictionary-180] 변경 행 [고치기] → 변경 폼이 보이고 첫 편집 칸으로', async () => {
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [{ key: 'c', kind: 'word', op: 'change', id: 'W-1', ver: 2, name: '고객', abbr: 'CUST', chg: { 설명: ['사람', '손님'] } }] }, new Date());
    await openPanel(server(), '/dictionary?all=1&basket=1');
    expect($('#pn-request')!.className).toContain('bk-first');
    fireEvent.click(screen.getByRole('button', { name: '고객 고치기' }));
    await waitFor(() => expect($('#chg-body')).not.toBeNull());
    expect($('#pn-request')!.className).not.toContain('bk-first');
    await waitFor(() => expect($('#chg-body')!.contains(document.activeElement)).toBe(true));
  });
});
