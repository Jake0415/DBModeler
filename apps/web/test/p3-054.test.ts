// @vitest-environment jsdom
// T-P3-054 — P3 관문 전 화면 남은 것: 공통표준 새 판(F-1224 06 · 07 · 08 · BH-std-common-049) · 시스템 전체 미니맵 끌기(F-517) · 사전 사용처 탭(BH-dictionary-215) · 도메인 전용 타입 판정(BH-dictionary-155).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { DictItemDetail, DictUsage } from '@neodb/api-client';
import { defaultCheckPolicy } from '@neodb/domain';
import { renderApp, type Responder } from './render';
import { fakeAuth } from './authServer';
import { meOf } from './fixtures';
import { detailOf, fakeDict } from './dictServer';
import { batch, fakeCommon, row, type FakeCommon } from './commonServer';
import type { CommonBatch } from '../src/pages/std-common/port';
import { rulesCheckPort } from '../src/pages/dictionary/request/check';
import type { BasketRow } from '../src/pages/dictionary/request/basket';
import { BASE_CTX } from '../src/pages/dictionary/request/ctx';
import { cardBox, fitView, inFrame, miniOf, miniPoint, panTo, viewCenter } from '../src/pages/model/system/sysLayout';

configure({ asyncUtilTimeout: 4000 });
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
beforeEach(() => localStorage.clear());

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const NEW = '/std-common?tab=new';

describe('공통표준 새 판(F-1224)', () => {
  const XLSX = '공공데이터 공통표준(2026.05월).xlsx';
  const pickFile = (name = XLSX) => {
    const input = $<HTMLInputElement>('#nv-file')!;
    Object.defineProperty(input, 'files', { configurable: true, value: [new File(['x'], name, { lastModified: 1 })] });
    fireEvent.change(input);
  };
  const tableRows = () => [...document.querySelectorAll<HTMLElement>('.diff-tbl tbody tr[data-key]')];
  const ready = () => waitFor(() => expect(tableRows().length).toBeGreaterThan(0));
  const all = () => $<HTMLInputElement>('#ck-all')!;
  const posts = (c: FakeCommon, end: string) => c.sent.filter((s) => s.method === 'POST' && s.path.endsWith(end));
  const open = (batches: Array<Partial<CommonBatch>>, set: (c: FakeCommon) => void = () => {}) => {
    const auth = fakeAuth(meOf('tda'));
    const c = fakeCommon(fakeDict(auth, [], []).responder, batches.map((b) => batch(b)));
    set(c);
    return { ...renderApp(NEW, (u, i) => c.responder(u, i)), c, auth };
  };
  const many = (off: readonly number[]) => Array.from({ length: 250 }, (_, i) => row({ n: i + 1, name: `단어${i + 1}`, key: `k${i + 1}`, picked: !off.includes(i + 1) }));
  const chip = () => within($('#f-g')!).getByRole('button', { name: /신규/ });

  it('[F-1224-06] 거른 목록이 여러 쪽이면 — 다른 쪽에 고르지 않은 항목이 있으면 머리 체크는 일부 선택', async () => {
    open([{ picked: 249, counts: { ...batch().counts!, add: 250, change: 0, retire: 0, block: 0, warn: 0 } }], (c) => { c.rows = many([230]); });
    await ready();
    fireEvent.click(chip());
    await waitFor(() => expect(chip().getAttribute('aria-pressed')).toBe('true'));
    await waitFor(() => expect($('.diff-tbl')!.getAttribute('aria-busy')).toBeNull());
    expect(tableRows()).toHaveLength(200);
    expect(all().checked).toBe(false);
    expect(all().indeterminate).toBe(true);
    // 눌러서 모두 고르면 다른 쪽까지 골라 전체 선택
    fireEvent.click(all());
    await waitFor(() => expect(all().checked).toBe(true));
    expect(all().indeterminate).toBe(false);
  });
  it('[F-1224-06] 다른 쪽까지 모두 골랐으면 전체 선택 — 막힌 항목은 세지 않는다', async () => {
    open([{ picked: 249, counts: { ...batch().counts!, add: 250, change: 0, retire: 0, block: 1, warn: 0 } }], (c) => {
      c.rows = many([230]);
      c.rows[229]!.issues = [{ code: 'same_name', level: 'block', n: 1, items: [] }];
    });
    await ready();
    fireEvent.click(chip());
    await waitFor(() => expect(all().checked).toBe(true));
  });
  it('[F-1244] 고를 수 없는(막힌) 항목이 200건을 넘어도 — 나머지를 모두 골랐으면 머리 체크는 전체 선택(T-P4-003)', async () => {
    // 450건 중 막힌 220건(201 ~ 420번째)만 고르지 않음 — 보이는 첫 쪽은 모두 골랐고, 고르지 않은 항목 첫 쪽(200건)이 모두 막혀 있고 다음 쪽이 남는다
    const rows = Array.from({ length: 450 }, (_, i) => row({ n: i + 1, name: `단어${i + 1}`, key: `k${i + 1}`, picked: i < 200 || i >= 420 }));
    for (const r of rows.slice(200, 420)) r.issues = [{ code: 'same_name', level: 'block', n: 1, items: [] }];
    open([{ picked: 230, counts: { ...batch().counts!, add: 450, change: 0, retire: 0, block: 220, warn: 0 } }], (c) => { c.rows = rows; });
    await ready();
    fireEvent.click(chip());
    await waitFor(() => expect(chip().getAttribute('aria-pressed')).toBe('true'));
    await waitFor(() => expect(all().checked).toBe(true));
    expect(all().indeterminate).toBe(false);
  });
  it('[F-1244] 막힌 항목이 1만 건을 넘어도 — 허용 범위(10만 행) 안에서는 끝까지 보고 머리 체크를 전체 선택으로(TP4003-07)', async () => {
    // 10,300건 중 막힌 10,050건(201번째부터)만 고르지 않음 — 200건씩 50쪽(1만 건)으로는 끝을 보지 못한다
    const N = 10_300;
    const rows = Array.from({ length: N }, (_, i) => row({ n: i + 1, name: `단어${i + 1}`, key: `k${i + 1}`, picked: i < 200 || i >= 10_250 }));
    for (const r of rows.slice(200, 10_250)) r.issues = [{ code: 'same_name', level: 'block', n: 1, items: [] }];
    open([{ picked: 250, counts: { ...batch().counts!, add: N, change: 0, retire: 0, block: 10_050, warn: 0 } }], (c) => { c.rows = rows; });
    await ready();
    fireEvent.click(chip());
    await waitFor(() => expect(chip().getAttribute('aria-pressed')).toBe('true'));
    await waitFor(() => expect(all().checked).toBe(true), { timeout: 8000 });
    expect(all().indeterminate).toBe(false);
  }, 20_000);

  it('[F-1224-07] 올리기 응답이 유실된 뒤 같은 파일을 다시 고르면 — 닿아 있던 새 묶음을 취소하지 않고 같은 키로 다시 보낸다', async () => {
    const keys: Array<string | null> = [];
    const { c } = open([], (x) => {
      const inner = x.responder;
      x.responder = async (url, init) => {
        const isUp = (init.method ?? 'GET') === 'POST' && new URL(url, 'http://x').pathname === '/api/v1/common-batches';
        if (!isUp) return inner(url, init);
        keys.push(new Headers(init.headers).get('idempotency-key'));
        if (keys.length > 1 && keys[0] === keys.at(-1)) return { status: 202, body: { ...x.batches[0]! } }; // 멱등 — 앞 응답을 다시
        const r = await inner(url, init);
        return keys.length === 1 ? { status: 503, body: { code: 'SERVER_INTERNAL', message: '하지 않았습니다. 일시적인 문제입니다. 다시 하세요' } } : r; // 만들었지만 응답을 잃음
      };
    });
    await screen.findByRole('button', { name: '원본 파일 고르기' });
    pickFile();
    await ready(); // 유실됐지만 목록에 새 묶음이 나온다
    pickFile();
    await waitFor(() => expect(keys).toHaveLength(2));
    expect(keys[1]).toBe(keys[0]);
    await waitFor(() => expect($('#b-pick')!.getAttribute('aria-disabled')).not.toBe('true'));
    expect(posts(c, '/discard')).toHaveLength(0);
    expect(c.batches.map((b) => b.status)).toEqual(['ready']);
    // 그다음 같은 파일은 보통의 [다시 고르기] — 앞 묶음을 취소하고 새 키로
    pickFile();
    await waitFor(() => expect(keys).toHaveLength(3));
    expect(posts(c, '/discard')).toHaveLength(1);
    expect(keys[2]).not.toBe(keys[0]);
  });

  const submit = async () => {
    await ready();
    fireEvent.change($('#nv-reason')!, { target: { value: '개정 반영' } });
    fireEvent.click(screen.getByRole('button', { name: '신청하기' }));
  };
  it('[F-1224-08] 신청 409 blocked — 막힌 항목이 들어 있다고 알리고 비교를 다시 읽는다', async () => {
    const { c } = open([{}], (x) => { x.submit = { status: 409, body: { code: 'CONFLICT_STATE', message: '신청하지 않았습니다. 지금은 할 수 없는 상태입니다. 다시 확인하세요', detail: { reason: 'blocked' } } }; });
    await ready();
    const n = c.sent.filter((s) => s.path.endsWith('/b1/rows')).length;
    await submit();
    expect(await screen.findByText(/기관 항목과 충돌해 막힌 항목이 들어 있습니다/)).toBeTruthy();
    expect(c.sent.filter((s) => s.path.endsWith('/b1/rows')).length).toBeGreaterThan(n);
  });

  it('[BH-std-common-049] 다른 탭에서 사용자가 바뀌었으면 신청하지 않고 알림 + [새로고침]', async () => {
    const { c, auth } = open([{}]);
    await ready();
    auth.state.me = meOf('tda2');
    c.batches[0]!.mine = false; // 서버는 새 계정에게 앞 계정의 묶음을 자기 것으로 주지 않는다
    await submit();
    const t = await screen.findByText(`다른 탭에서 사용자가 바뀌었습니다(지금 ${meOf('tda2').name}) — 새로고침한 뒤 다시 처리하세요`);
    expect(t).toBeTruthy();
    expect(screen.getByRole('button', { name: '새로고침' })).toBeTruthy();
    expect(posts(c, '/submit')).toHaveLength(0);
    // [TP3054-01] 새로고침 전에도 이전 계정의 원본 · 비교 · 사유를 가리고(D-056) 공용 세션 재확인을 시작한다
    await waitFor(() => expect($('#fname')).toBeNull());
    expect(tableRows()).toHaveLength(0);
    expect($('#nv-reason')).toBeNull();
    expect(screen.getByRole('button', { name: '새로고침' })).toBeTruthy();
    expect(auth.sent.filter((s) => s.url.endsWith('/api/v1/auth/me')).length).toBeGreaterThanOrEqual(3);
  });
  it('[BH-std-common-049] 지금 계정을 확인하지 못하면 신청하지 않는다', async () => {
    const { c, auth } = open([{}]);
    await ready();
    auth.state.meError = { status: 503, body: { code: 'SERVER_INTERNAL', message: '하지 않았습니다. 일시적인 문제입니다. 다시 하세요' } };
    await submit();
    expect(await screen.findByText(/^신청하지 않았습니다\. 일시적인 문제/)).toBeTruthy();
    expect(posts(c, '/submit')).toHaveLength(0);
  });
});

describe('시스템 전체 미니맵 끌기(F-517 — 목업 model.html 2093 ~ 2097)', () => {
  const boxes = [0, 1, 2, 3].map(cardBox);
  const W = 800, H = 600;
  it('테두리 안을 누른 점은 그대로 잡히고, 끈 만큼 테두리가 옮겨 간다 · 지도 밖으로는 나가지 않는다', () => {
    const v = { ...fitView(boxes, W, H, 112), z: 1.2 };
    const m = miniOf(boxes, v, W, H)!;
    const px = m.frame.x + m.frame.w / 2, py = m.frame.y + m.frame.h / 2;
    expect(inFrame(m, px, py)).toBe(true);
    expect(inFrame(m, m.frame.x - 5, py)).toBe(false);
    const c = viewCenter(v, W, H), at = miniPoint(m, px, py);
    const grab = { dx: at.x - c.x, dy: at.y - c.y };
    const to = miniPoint(m, px + 10, py - 5);
    const f = miniOf(boxes, panTo(v, m, to.x - grab.dx, to.y - grab.dy, W, H), W, H)!.frame;
    expect(f.x).toBeCloseTo(m.frame.x + 10);
    expect(f.y).toBeCloseTo(m.frame.y - 5);
    // 화면 가운데는 지도 테두리 안까지만
    const far = viewCenter(panTo(v, m, 1e6, -1e6, W, H), W, H);
    expect(far.x).toBeCloseTo(m.ox + m.mw);
    expect(far.y).toBeCloseTo(m.oy);
  });
});

describe('사전 사용처 탭(BH-dictionary-215 — 목업 dictionary.html 345 ~ 351)', () => {
  const use = (i: number, o: Partial<DictUsage> = {}): DictUsage => ({ areaId: 'a/1', areaName: '회계', entityId: `E${i}`, entityName: `전표${i}`, itemId: `I${i}`, kind: 'attr', name: '고객번호', phys: `CUST_NO${i}`, state: 'edit', systemCode: 'ERP', ver: 1, ...o });
  const show = async (o: Partial<DictItemDetail>) => {
    renderApp('/dictionary?all=1&sel=term%2FT-1', fakeDict(fakeAuth(meOf('tmod')), [], [detailOf('term', { id: 'T-1', name: '고객번호', ...o })]).responder as Responder);
    const tab = await screen.findByRole('tab', { name: /^사용처/ });
    fireEvent.click(tab);
    return { tab, panel: () => screen.getByRole('tabpanel') };
  };
  it('[BH-dictionary-215] 위치(영역 › 엔터티 — 모델로 가는 링크) · 컬럼, 8곳까지 + 나머지 수', async () => {
    const { tab, panel } = await show({ usages: Array.from({ length: 10 }, (_, i) => use(i)), usageTotal: 60 });
    expect(tab.textContent).toBe('사용처 60');
    const t = within(panel()).getByRole('table');
    expect([...t.querySelectorAll('th')].map((x) => x.textContent)).toEqual(['위치', '컬럼']);
    const trs = [...t.querySelectorAll('tbody tr')];
    expect(trs).toHaveLength(8);
    expect([...trs[0]!.children].map((x) => x.textContent)).toEqual(['회계 › 전표0', 'CUST_NO0']);
    expect(within(t).getAllByRole('link', { name: '회계' })[0]!.getAttribute('href')).toBe('/model?area=a%2F1&focus=E0');
    expect(panel().textContent).toContain('… 52곳 더');
  });
  it('[BH-dictionary-215] 이름 없는 엔터티 · 컬럼명 없음 · 쓰는 곳 없음', async () => {
    const { panel } = await show({ usages: [use(1, { entityName: '', phys: '' })] });
    expect([...within(panel()).getByRole('table').querySelectorAll('tbody td')].map((x) => x.textContent)).toEqual(['회계 › 이름 없음', '—']);
    cleanup();
    const none = await show({ usages: [] });
    expect(none.tab.textContent).toBe('사용처 0');
    expect(none.panel().textContent).toBe('저장된 작업 모델에서 쓰지 않습니다(안 씀).');
  });
});

describe('도메인 폼 검사 — 시스템 전용 타입', () => {
  it('[BH-dictionary-155] 시스템 전용 타입인데 적용 범위가 다르면 막는다 — 같은 시스템 전용이면 통과', () => {
    const port = rulesCheckPort({
      ...BASE_CTX, types: [...BASE_CTX.types!, { ab: 'GE', n: '공간 정보', arg: '', active: true, scope: 'ERP' }], dict: [], open: [], policy: defaultCheckPolicy(), sysName: { ERP: '통합ERP' },
    });
    const dom = (scope?: { code: string; name: string }): BasketRow => ({ key: 'd', kind: 'domain', op: 'add', name: '코드GE', abbr: '', vals: { group: '코드', cls: '코드', dataType: 'GE' }, ...(scope ? { scope } : {}) });
    const hit = (r: BasketRow) => port.check(r, []).filter((p) => /전용 타입/.test(p.msg));
    const deny = [{ f: 'name', lvl: 'block', msg: 'GE는 통합ERP 전용 타입 — 도메인도 같은 시스템 전용으로만 만들 수 있음' }];
    expect(hit(dom())).toEqual(deny); // 기관 공통
    expect(hit(dom({ code: 'HRM', name: '인사관리' }))).toEqual(deny); // 다른 시스템
    expect(hit(dom({ code: 'ERP', name: '통합ERP' }))).toEqual([]);
  });
});
