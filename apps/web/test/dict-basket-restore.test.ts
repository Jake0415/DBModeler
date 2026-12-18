// @vitest-environment jsdom
// T-P3-006 F-782 — 반려된 내 신청 항목을 사전 화면에서 바구니로 한 번 돌려받기(BH-approvals-123 · 127 신청자 쪽, D-072).
// 가짜 결재 서버(apprServer — 계약 approvals 조각 모양)로 목록(box=mine) · 상세를 준다.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, screen, waitFor } from '@testing-library/react';
import { createApiClient } from '@neodb/api-client';
import { renderApp } from './render';
import { doc, fakeAppr, hist, item, sentOf, type FakeDoc } from './apprServer';
import { meOf } from './fixtures';
import { basketSnapshot, saveBasketNow, updateBasketNow } from '../src/pages/dictionary/request/basketStore';
import { basketStorageKey } from '../src/pages/dictionary/request/basket';
import { redoRows } from '../src/pages/dictionary/request/redo';
import { requestBody } from '../src/pages/dictionary/request/submit';
import { readRestored, rejectedToReturn, restoreCandidates, restoreKey, restoreOnce, restoredText } from '../src/pages/dictionary/request/basketRestore';

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
});

const NOW = new Date('2026-12-07T03:00:00.000Z');
// 문서 반려(전부 돌려받음)
const REJ = doc({ id: 'REQ-2026-0050', req: 'tmod', step: 'rejected', rev: 3, doneAt: '2026-12-06T01:00:00.000Z', history: [hist({ act: 'reject', step: 'da', why: '약어 확인 필요' })] });
// 진행 중 · 항목 반려 1건
const PART = doc({ id: 'REQ-2026-0051', req: 'tmod', step: 'final', rev: 4, items: [item({ key: 'k1', name: '고객', abbr: 'CUST' }), item({ key: 'k2', name: '계좌번호', kind: 'term', status: 'rejected', rejectWhy: '도메인 확인', seq: 2 })] });
// 볼 필요 없는 문서: 회수 · 오래된 반려 · 남의 문서 · 모델 문서
const WD = doc({ id: 'REQ-2026-0052', req: 'tmod', step: 'withdrawn' });
const OLD = doc({ id: 'REQ-2026-0053', req: 'tmod', step: 'rejected', doneAt: '2026-10-01T00:00:00.000Z' });
const OTHER = doc({ id: 'REQ-2026-0054', req: 'tda', step: 'rejected', doneAt: '2026-12-06T00:00:00.000Z' });
const docs = (): FakeDoc[] => [REJ, PART, WD, OLD, OTHER].map((d) => ({ doc: d, boxes: ['mine'] }));
const client = (f: ReturnType<typeof fakeAppr>) =>
  createApiClient({
    fetch: async (u, init = {}) => {
      const r = await f.responder(String(u), init);
      return r instanceof Response ? r : new Response(r.body === undefined ? null : JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json' } });
    },
  });

describe('순수 함수', () => {
  it('[BH-approvals-127] 대상 — 내 사전 문서 · rev가 바뀐 것 · 진행 중 또는 끝난 지 30일 안(회수 · 남의 것 · 오래된 것 제외)', () => {
    expect(restoreCandidates([REJ, PART, WD, OLD, OTHER], 'tmod', {}, NOW).map((d) => d.id)).toEqual(['REQ-2026-0050', 'REQ-2026-0051']);
    expect(restoreCandidates([REJ, PART], 'tmod', { 'REQ-2026-0050': { rev: 3, keys: ['k1', 'k2'] } }, NOW).map((d) => d.id)).toEqual(['REQ-2026-0051']);
    expect(restoreCandidates([{ ...REJ, type: 'model' }], 'tmod', {}, NOW)).toEqual([]);
  });
  it('공통표준 신청 문서는 반려돼도 바구니(기관 신청)로 돌려받지 않는다(T-P3-604)', () => {
    const common = { ...REJ, common: { batchId: 'b1', no: 'CE-2026-0001', ver: '2026.05', round: 9, apply: { state: 'none' as const, done: 0, error: null, at: null } } };
    expect(restoreCandidates([common, PART], 'tmod', {}, NOW).map((d) => d.id)).toEqual(['REQ-2026-0051']);
    // 항목만 반려된(진행 중) 공통표준 문서도
    expect(restoreCandidates([{ ...common, step: 'final' as const }], 'tmod', {}, NOW)).toEqual([]);
  });
  it('[BH-approvals-123][BH-approvals-127] 돌려받을 항목 — 문서 반려는 전부(‘문서 반려 — 의견’), 진행 중은 반려된 항목만 · 이미 담은 key 제외', () => {
    expect(rejectedToReturn(REJ, []).items.map((x) => x.key)).toEqual(['k1', 'k2']);
    expect(rejectedToReturn(REJ, []).why).toBe('문서 반려 — 약어 확인 필요');
    expect(rejectedToReturn(REJ, ['k1']).items.map((x) => x.key)).toEqual(['k2']);
    expect(rejectedToReturn(PART, []).items.map((x) => x.key)).toEqual(['k2']);
    expect(rejectedToReturn(PART, []).why).toBe('');
  });
  it('보관 표지가 깨졌으면 빈 표지로 읽는다', () => {
    localStorage.setItem(restoreKey('tmod'), '{broken');
    expect(readRestored(localStorage, 'tmod')).toEqual({});
    localStorage.setItem(restoreKey('tmod'), JSON.stringify({ a: { rev: 'x' }, b: { rev: 1, keys: ['k', 3] } }));
    expect(readRestored(localStorage, 'tmod')).toEqual({ b: { rev: 1, keys: ['k'] } });
  });
});

describe('한 번만 담기 · 사용자별', () => {
  it('[BH-approvals-123][BH-approvals-127] 처음 — 반려 항목이 ‘반려되어 돌아옴 · 사유’와 원래 문서 번호로 담긴다, 두 번째 열 때는 담지 않고 상세도 다시 읽지 않는다', async () => {
    const f = fakeAppr(meOf('tmod'), docs());
    const api = client(f);
    const r1 = await restoreOnce(api, 'tmod', localStorage, NOW, () => true);
    expect(r1).toEqual({ n: 3, ids: ['REQ-2026-0050', 'REQ-2026-0051'] });
    const b = basketSnapshot('tmod').items;
    expect(b.map((x) => [x.name, x.back, x.backDoc])).toEqual([
      ['고객', '문서 반려 — 약어 확인 필요', 'REQ-2026-0050'],
      ['고객번호', '문서 반려 — 약어 확인 필요', 'REQ-2026-0050'],
      ['계좌번호', '도메인 확인', 'REQ-2026-0051'],
    ]);
    expect(sentOf(f, 'GET', '/api/v1/approvals/REQ-2026-0052').length + sentOf(f, 'GET', '/api/v1/approvals/REQ-2026-0053').length).toBe(0);
    const gets = f.sent.filter((s) => s.method === 'GET' && /\/approvals\/REQ/.test(s.url)).length;
    const r2 = await restoreOnce(api, 'tmod', localStorage, NOW, () => true);
    expect(r2).toEqual({ n: 0, ids: [] });
    expect(f.sent.filter((s) => s.method === 'GET' && /\/approvals\/REQ/.test(s.url)).length).toBe(gets);
    expect(basketSnapshot('tmod').items.length).toBe(b.length);
  });
  it('문서가 다시 바뀌면(rev) 새로 반려된 항목만 더 담는다', async () => {
    const f = fakeAppr(meOf('tmod'), [{ doc: PART, boxes: ['mine'] }]);
    const api = client(f);
    expect((await restoreOnce(api, 'tmod', localStorage, NOW, () => true)).n).toBe(1);
    const d = f.docs[0]!.doc;
    d.items = d.items.map((it) => (it.key === 'k1' ? { ...it, status: 'rejected', rejectWhy: '약어' } : it));
    d.rev = 5;
    expect(await restoreOnce(api, 'tmod', localStorage, NOW, () => true)).toEqual({ n: 1, ids: ['REQ-2026-0051'] });
    expect(readRestored(localStorage, 'tmod')['REQ-2026-0051']).toEqual({ rev: 5, keys: ['k2', 'k1'] });
  });
  it('사용자가 바뀌면 따로 — 다른 계정의 표지 · 바구니를 쓰지 않는다', async () => {
    const f = fakeAppr(meOf('tmod'), [{ doc: PART, boxes: ['mine'] }]);
    await restoreOnce(client(f), 'tmod', localStorage, NOW, () => true);
    const g = fakeAppr(meOf('tmodin'), [{ doc: { ...PART, req: 'tmodin' }, boxes: ['mine'] }]);
    expect((await restoreOnce(client(g), 'tmodin', localStorage, NOW, () => true)).n).toBe(1);
    expect(basketSnapshot('tmodin').items.length).toBe(1);
    expect(basketSnapshot('tmod').items.length).toBe(1);
    expect(Object.keys(readRestored(localStorage, 'tmodin'))).toEqual(['REQ-2026-0051']);
  });
  it('바구니 저장이 실패하면 표지를 남기지 않는다(다음에 다시 담는다) · 계정이 바뀌면(alive false) 멈춘다', async () => {
    const f = fakeAppr(meOf('tmod'), [{ doc: PART, boxes: ['mine'] }]);
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k: string, v: string) {
      if (k.includes('basket') && !k.includes('restored')) throw new DOMException('full', 'QuotaExceededError');
      return set.call(this, k, v);
    };
    try {
      expect((await restoreOnce(client(f), 'tmod', localStorage, NOW, () => true)).n).toBe(0);
    } finally {
      Storage.prototype.setItem = set;
    }
    expect(readRestored(localStorage, 'tmod')).toEqual({});
    expect((await restoreOnce(client(f), 'tmod', localStorage, NOW, () => false)).n).toBe(0);
    expect(basketSnapshot('tmod').items.length).toBe(0);
  });
});

describe('이미 다시 신청한 항목(T-P3-049 — 표지가 없는 다른 브라우저)', () => {
  const again = (o: Partial<FakeDoc['doc']>) => doc({ id: 'REQ-2026-0060', req: 'tmod', step: 'da', createdAt: '2026-12-06T05:00:00.000Z', items: [item({ key: 'z1', name: '고객', abbr: 'CST' })], ...o });
  const run = async (ds: FakeDoc['doc'][]) => {
    const f = fakeAppr(meOf('tmod'), ds.map((d) => ({ doc: d, boxes: ['mine'] })));
    const r = await restoreOnce(client(f), 'tmod', localStorage, NOW, () => true);
    const gets = f.sent.filter((s) => s.method === 'GET' && /\/approvals\/REQ/.test(s.url)).map((s) => s.url.replace(/^.*\//, ''));
    return { r, gets, names: basketSnapshot('tmod').items.map((x) => x.name) };
  };
  it('[BH-approvals-127] 더 나중에 올린 내 문서에 같은 신규(종류 + 이름)가 있으면 그 항목은 돌려받지 않는다 — 상세는 문서마다 한 번만', async () => {
    const { r, gets, names } = await run([REJ, again({})]);
    expect(r).toEqual({ n: 1, ids: ['REQ-2026-0050'] });
    expect(names).toEqual(['고객번호']);
    expect([...gets].sort()).toEqual(['REQ-2026-0050', 'REQ-2026-0060']);
    // 돌려받지 않은 항목도 표지에 남는다(다시 읽지 않음)
    expect(readRestored(localStorage, 'tmod')['REQ-2026-0050']).toEqual({ rev: 3, keys: ['k1', 'k2'] });
  });
  it('끝난 지 오래된(완료) 나중 문서도 본다 · 이름이 같아도 종류가 다르면 다른 항목', async () => {
    const { names } = await run([REJ, again({ step: 'done', doneAt: '2026-10-01T00:00:00.000Z', items: [item({ key: 'z1', name: '고객' }), item({ key: 'z2', name: '고객번호', kind: 'domain' })] })]);
    expect(names).toEqual(['고객번호']);
  });
  it('변경 · 중지는 종류 + 항목 ID로 본다(이름이 바뀌어도 같은 항목)', async () => {
    const old = doc({ id: 'REQ-2026-0055', req: 'tmod', step: 'rejected', doneAt: '2026-12-06T01:00:00.000Z', items: [item({ key: 'c1', name: '부서', op: 'retire', itemId: 'w1', itemVer: 1 }), item({ key: 'c2', name: '직원', op: 'retire', itemId: 'w2', itemVer: 1 })] });
    const { names } = await run([old, again({ items: [item({ key: 'z1', name: '새부서', op: 'change', itemId: 'w1', itemVer: 2 }), item({ key: 'z2', name: '직원', op: 'change', itemId: 'w9', itemVer: 1 })] })]);
    expect(names).toEqual(['직원']);
  });
  it('회수한 나중 문서 · 먼저 올린 문서 · 모델 문서는 보지 않는다(읽지도 않음)', async () => {
    const { r, gets } = await run([REJ, again({ step: 'withdrawn' }), again({ id: 'REQ-2026-0040', step: 'done', createdAt: '2026-12-01T00:00:00.000Z', doneAt: '2026-10-01T00:00:00.000Z' })]);
    expect(r.n).toBe(2);
    expect(gets).toEqual(['REQ-2026-0050']);
  });
  it('나중 문서도 반려됐으면 나중 문서에서만 돌려받는다', async () => {
    const { r, names } = await run([REJ, again({ step: 'rejected', doneAt: '2026-12-06T06:00:00.000Z' })]);
    expect(r.n).toBe(2);
    expect(names).toEqual(['고객번호', '고객']);
    expect(basketSnapshot('tmod').items.find((x) => x.name === '고객')?.backDoc).toBe('REQ-2026-0060');
  });
  it('반려가 없으면 나중 문서를 더 읽지 않는다', async () => {
    const { gets } = await run([doc({ id: 'REQ-2026-0056', req: 'tmod', step: 'da' }), again({ step: 'done', doneAt: '2026-10-01T00:00:00.000Z' })]);
    expect(gets).toEqual(['REQ-2026-0056']);
  });
  it('나중 문서를 읽지 못하면 이번에는 담지도 표지를 남기지도 않는다(다음에 다시)', async () => {
    const f = fakeAppr(meOf('tmod'), [{ doc: REJ, boxes: ['mine'] }, { doc: again({ step: 'done', doneAt: '2026-10-01T00:00:00.000Z' }), boxes: ['mine'] }]);
    const api = createApiClient({
      fetch: async (u, init = {}) => {
        if (String(u).endsWith('REQ-2026-0060')) return new Response('{"code":"INTERNAL","message":"x"}', { status: 500, headers: { 'content-type': 'application/json' } });
        const r = await f.responder(String(u), init);
        return r instanceof Response ? r : new Response(JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json' } });
      },
    });
    expect((await restoreOnce(api, 'tmod', localStorage, NOW, () => true)).n).toBe(0);
    expect(basketSnapshot('tmod').items).toEqual([]);
    expect(readRestored(localStorage, 'tmod')).toEqual({});
  });
});

/**
 * TP6G7C2-02 — 반려 복원은 비동기라 상세 응답을 기다리는 사이 사용자가 바구니를 고칠 수 있다. 복원이 늦게 끝나도
 * 사용자가 새로 담은 같은 항목의 값을 과거 반려 값으로 덮지 않고, 비운(신청한) 바구니에 반려 항목을 다시 넣지 않는다.
 */
describe('늦게 끝난 복원 — 복원 시작 뒤 사용자가 바꾼 바구니(TP6G7C2-02)', () => {
  // 진행 중 문서의 항목별 반려 — 단어 고객(W-1) 영문명 변경
  const CHG = item({ key: 'c1', name: '고객', kind: 'word', op: 'change', itemId: 'W-1', itemVer: 2, status: 'rejected', rejectWhy: '영문명 확인', before: { eng: 'customer' }, after: { eng: 'old-cust' } });
  const LATE = doc({ id: 'REQ-2026-0060', req: 'tmod', step: 'final', rev: 2, items: [CHG] });
  /** 상세(approvalsGet) 응답을 열 때까지 붙잡는 가짜 서버 */
  function gated(docsIn: FakeDoc[]) {
    const f = fakeAppr(meOf('tmod'), docsIn);
    let open!: () => void;
    const gate = new Promise<void>((r) => (open = r));
    let asked!: () => void;
    const waiting = new Promise<void>((r) => (asked = r));
    const api = createApiClient({
      fetch: async (u, init = {}) => {
        if (/\/approvals\/REQ-/.test(String(u))) {
          asked();
          await gate;
        }
        const r = await f.responder(String(u), init);
        return r instanceof Response ? r : new Response(r.body === undefined ? null : JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json' } });
      },
    });
    return { f, api, open: () => open(), waiting };
  }
  const label = Object.keys(redoRows([CHG])[0]!.chg!)[0]!;

  it('[TP6G7C2-02][BH-approvals-127] 상세를 기다리는 사이 같은 항목을 새 값으로 담으면 — 복원이 끝나도 새 값이 남고 신청 본문도 새 값', async () => {
    const g = gated([{ doc: LATE, boxes: ['mine'] }]);
    const run = restoreOnce(g.api, 'tmod', localStorage, NOW, () => true);
    await g.waiting;
    // 사용자가 [고치기]로 같은 단어의 영문명을 새 값으로 담는다(화면의 바구니 고침과 같은 저장)
    updateBasketNow('tmod', (cur) => ({ ...cur, items: [...cur.items, { key: 'u1', kind: 'word', op: 'change', id: 'W-1', ver: 2, name: '고객', chg: { [label]: ['customer', 'new-cust'] } }] }));
    g.open();
    await run;
    const rows = basketSnapshot('tmod').items;
    expect(rows.map((x) => [x.key, x.chg?.[label]?.[1]])).toEqual([['u1', 'new-cust']]);
    const body = requestBody(rows, '신청', '', 'bk-late');
    expect(JSON.stringify(body)).toContain('new-cust');
    expect(JSON.stringify(body)).not.toContain('old-cust');
  });

  it('[TP6G7C2-02] 상세를 기다리는 사이 바구니를 비우면(비우기 · 신청) — 반려 항목이 다시 들어오지 않고, 표지가 없어 다음에 화면을 열 때 돌려받는다', async () => {
    saveBasketNow('tmod', { ...basketSnapshot('tmod'), items: [{ key: 'x1', kind: 'word', op: 'add', name: '이전', abbr: 'PREV' }] });
    const g = gated([{ doc: LATE, boxes: ['mine'] }]);
    const run = restoreOnce(g.api, 'tmod', localStorage, NOW, () => true);
    await g.waiting;
    updateBasketNow('tmod', (cur) => ({ ...cur, items: [] }));
    g.open();
    expect(await run).toEqual({ n: 0, ids: [] });
    expect(basketSnapshot('tmod').items).toEqual([]);
    expect(readRestored(localStorage, 'tmod')).toEqual({});
    // 다음에 화면을 열 때(사용자가 바꾸지 않음) — 그때 돌려받는다
    const f = fakeAppr(meOf('tmod'), [{ doc: LATE, boxes: ['mine'] }]);
    expect(await restoreOnce(client(f), 'tmod', localStorage, NOW, () => true)).toEqual({ n: 1, ids: ['REQ-2026-0060'] });
    expect(basketSnapshot('tmod').items.map((x) => [x.name, x.chg?.[label]?.[1], x.back])).toEqual([['고객', 'old-cust', '영문명 확인']]);
  });

  it('[TP6G7C2-02] 다른 항목을 새로 담은 것은 그대로 두고 반려 항목을 더한다 · 복원 전부터 있던 줄도 그대로', async () => {
    saveBasketNow('tmod', { ...basketSnapshot('tmod'), items: [{ key: 'x1', kind: 'word', op: 'add', name: '이전', abbr: 'PREV' }] });
    const g = gated([{ doc: LATE, boxes: ['mine'] }]);
    const run = restoreOnce(g.api, 'tmod', localStorage, NOW, () => true);
    await g.waiting;
    updateBasketNow('tmod', (cur) => ({ ...cur, items: [...cur.items, { key: 'u2', kind: 'word', op: 'add', name: '새단어', abbr: 'NEW' }] }));
    g.open();
    expect(await run).toEqual({ n: 1, ids: ['REQ-2026-0060'] });
    expect(basketSnapshot('tmod').items.map((x) => x.name)).toEqual(['이전', '새단어', '고객']);
  });

  it('[TP6G7C2-RR1-01] 빈 바구니에서 시작해 상세를 기다리는 사이 담았다가 마지막 줄을 빼면 — 반려 항목이 다시 들어오지 않고, 다음에 화면을 열 때 한 번 돌려받는다', async () => {
    expect(basketSnapshot('tmod').items).toEqual([]);
    const g = gated([{ doc: LATE, boxes: ['mine'] }]);
    const run = restoreOnce(g.api, 'tmod', localStorage, NOW, () => true);
    await g.waiting;
    updateBasketNow('tmod', (cur) => ({ ...cur, items: [...cur.items, { key: 'u3', kind: 'word', op: 'add', name: '잠깐', abbr: 'TMP' }] }));
    updateBasketNow('tmod', (cur) => ({ ...cur, items: cur.items.filter((x) => x.key !== 'u3') }));
    g.open();
    expect(await run).toEqual({ n: 0, ids: [] });
    expect(basketSnapshot('tmod').items).toEqual([]);
    expect(readRestored(localStorage, 'tmod')).toEqual({});
    // 다음 진입 — 한 번 돌려받고, 그다음 진입에서는 다시 담지 않는다
    const f = fakeAppr(meOf('tmod'), [{ doc: LATE, boxes: ['mine'] }]);
    expect(await restoreOnce(client(f), 'tmod', localStorage, NOW, () => true)).toEqual({ n: 1, ids: ['REQ-2026-0060'] });
    expect(basketSnapshot('tmod').items.map((x) => [x.name, x.chg?.[label]?.[1], x.back])).toEqual([['고객', 'old-cust', '영문명 확인']]);
    expect(await restoreOnce(client(f), 'tmod', localStorage, NOW, () => true)).toEqual({ n: 0, ids: [] });
    expect(basketSnapshot('tmod').items).toHaveLength(1);
  });

  it('[TP6G7C2-RR1-01] 다른 탭에서(storage 이벤트) 담았다가 빼도 — 이번에는 담지 않는다', async () => {
    const g = gated([{ doc: LATE, boxes: ['mine'] }]);
    const run = restoreOnce(g.api, 'tmod', localStorage, NOW, () => true);
    await g.waiting;
    const key = basketStorageKey('tmod');
    for (const items of [[{ key: 'o1', kind: 'word', op: 'add', name: '다른탭', abbr: 'OTH' }], []]) {
      localStorage.setItem(key, JSON.stringify({ items, reason: '', dupWhy: '', at: new Date().toISOString() }));
      window.dispatchEvent(new StorageEvent('storage', { key }));
    }
    g.open();
    expect(await run).toEqual({ n: 0, ids: [] });
    expect(basketSnapshot('tmod').items).toEqual([]);
    expect(readRestored(localStorage, 'tmod')).toEqual({});
  });
});

describe('사전 화면', () => {
  it('[BH-approvals-127] 신청자(tmod)가 사전 화면을 열면 반려 항목이 바구니로 돌아오고 알림 한 번', async () => {
    const f = fakeAppr(meOf('tmod'), [{ doc: PART, boxes: ['mine'] }]);
    renderApp('/dictionary', f.responder, '2026-12-07');
    await screen.findByText(restoredText(1, ['REQ-2026-0051']));
    expect(basketSnapshot('tmod').items.map((x) => x.name)).toEqual(['계좌번호']);
    expect(sentOf(f, 'GET', '/api/v1/approvals').some((s) => new URL(s.url, 'http://x').searchParams.get('box') === 'mine')).toBe(true);
  });
  it('신청 권한(dict.request)이 없는 계정은 조회하지 않는다', async () => {
    const f = fakeAppr(meOf('tview'), [{ doc: { ...PART, req: 'tview' }, boxes: ['mine'] }]);
    renderApp('/dictionary', f.responder, '2026-12-07');
    await waitFor(() => expect(f.sent.length).toBeGreaterThan(0));
    await new Promise((r) => setTimeout(r, 50));
    expect(sentOf(f, 'GET', '/api/v1/approvals').length).toBe(0);
  });
});
