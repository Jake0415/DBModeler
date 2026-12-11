// @vitest-environment jsdom
// 표준 사전(SC-10 · PN-11) — 공표 창 · 연관 탭(재진단) · 삭제 보관 · 영구 삭제(T-P3-204). 응답만 정하는 가짜 서버.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { DictItemDetail, DictRelated, PublicationState, PurgeCheck } from '@neodb/api-client';
import { renderApp } from './render';
import { fakeAuth } from './authServer';
import { meOf } from './fixtures';
import { detailOf, fakeDict, searchItem } from './dictServer';
import { delStateOf } from '../src/pages/dictionary/request/delState';
import { pickWhy, pickable } from '../src/pages/dictionary/rowView';

configure({ asyncUtilTimeout: 4000 });

type R = { status: number; body?: unknown } | Promise<{ status: number; body?: unknown }> | Response;
interface Over {
  state?: () => R;
  publish?: (body: unknown) => R;
  related?: () => R;
  rediag?: () => R;
  check?: () => R;
  purge?: (body: unknown) => R;
}
const pstate = (o: Partial<PublicationState> = {}, pend: Partial<PublicationState['pending']> = {}): PublicationState => ({
  round: 3,
  at: '2026-12-02T01:00:00.000Z',
  by: { id: 'tda', name: '<이데이터>' },
  why: '정기',
  pending: { targetHash: 'a'.repeat(64), changes: 5, items: 4, adds: 2, chgs: 1, rets: 1, ...pend },
  ...o,
});
const ok = (body: unknown) => ({ status: 200, body });
const err = (status: number, code: string, detail?: unknown, message = '처리하지 않았습니다. 원인. 다음') => ({ status, body: { code, message, detail } });
const check = (o: Partial<PurgeCheck> = {}): PurgeCheck => ({ name: '결과물품', ver: 4, block: null, impact: null, doc: null, ...o });
const related = (o: Partial<DictRelated> = {}): DictRelated => ({
  items: [
    { relation: '이 단어를 쓰는 용어', id: 'T-1', kind: 'term', name: '고객번호', abbr: 'CUST_NO', why: '단어가 사용 중지 — 용어 재검토' },
    { relation: '구성 단어', id: null, kind: 'word', name: '<모름>', abbr: '', why: null },
  ],
  total: 2,
  bad: 1,
  domainCandidates: [],
  at: '2026-12-02T01:00:00.000Z',
  ...o,
});

const ARCH = detailOf('word', { id: 'W-9', name: '결과물품', abbr: 'RSLT', status: 'retired', life: 'archived', ver: 4 });
const LIVE = detailOf('word', { id: 'W-1', name: '고객', abbr: 'CUST' });
const TERM = detailOf('term', { id: 'T-1', life: 'archived', status: 'retired', name: '고객번호' });

function server(id: string, over: Over = {}, details: DictItemDetail[] = [ARCH, LIVE, TERM]) {
  const base = fakeDict(fakeAuth(meOf(id)), [searchItem({ id: 'W-9', kind: 'word', name: '결과물품', status: 'retired', life: 'archived' }), searchItem({ id: 'W-1', kind: 'word', name: '고객' })], details);
  const sent: Array<{ url: string; method: string; body: unknown; headers: Headers }> = [];
  const responder: typeof base.responder = (url, init) => {
    const path = new URL(url, 'http://x').pathname;
    const method = init.method ?? 'GET';
    const body = typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
    if (method !== 'GET') sent.push({ url: path, method, body, headers: new Headers(init.headers) });
    if (path === '/api/v1/publication-state') return over.state?.() ?? ok(pstate());
    if (path === '/api/v1/publications' && method === 'POST') return over.publish!(body);
    if (path.endsWith('/related')) return over.related?.() ?? ok(related());
    if (path.endsWith('/rediagnose')) return over.rediag!();
    if (path.endsWith('/purge')) return method === 'GET' ? (over.check?.() ?? ok(check())) : over.purge!(body);
    return base.responder(url, init);
  };
  return { responder, sent, base };
}
const panel = () => document.querySelector('#pn-detail') as HTMLElement;
const pubDlg = () => screen.findByRole('dialog', { name: /^제정 \d+차 공표$/ });
const go = (d: HTMLElement) => within(d).getByRole('button', { name: '공표' });
const hash = () => screen.getByTestId('location-hash').textContent;
const loc = () => screen.getByTestId('location').textContent;
const why = (d: HTMLElement, v: string) => fireEvent.change(within(d).getByLabelText('공표 사유 *'), { target: { value: v } });
const openPub = async () => {
  fireEvent.click(await screen.findByRole('button', { name: '공표' }));
  return pubDlg();
};

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('IntersectionObserver', undefined);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('공표 창', () => {
  it('[BH-dictionary-002][BH-dictionary-003] [공표]는 dict.publish만 · 차수 배지에 기관 사전 제정', async () => {
    renderApp('/dictionary?all=1', server('tda').responder);
    expect(await screen.findByRole('button', { name: '공표' })).toBeTruthy();
    await waitFor(() => expect(document.querySelector('#dictver')?.textContent).toBe('공통표준 8차(2025.11) · 기관 사전 제정 3차 (12/02 공표)'));
    cleanup();
    for (const id of ['tmod', 'town', 'taud', 'tview', 'tadm']) {
      renderApp('/dictionary?all=1', server(id).responder);
      await screen.findByRole('heading', { name: '표준 사전' });
      expect(screen.queryByRole('button', { name: '공표' }), id).toBeNull();
      cleanup();
    }
  });
  it('[BH-dictionary-004] 요약 — 추가 · 변경 · 사용 중지, 직전 공표, 대상 항목 · 변경 기록 수, 대상 목록 링크, 사유 칸 포커스', async () => {
    renderApp('/dictionary?all=1', server('tda').responder);
    const d = await openPub();
    expect(within(d).getByRole('heading').textContent).toBe('제정 4차 공표');
    expect([...d.querySelectorAll('.mline span')].map((s) => s.textContent)).toEqual(['2추가', '1변경', '1사용 중지']);
    expect(d.textContent).toContain('직전 공표: 제정 3차 · 2026-12-02 10:00 · <이데이터> — 그 뒤 승인된 항목 4개(변경 기록 5건)가 대상입니다. 진행 중 신청은 포함하지 않습니다.');
    expect(within(d).getByRole('link', { name: '대상 목록 보기' }).getAttribute('href')).toBe('/dict-history?unpub=1');
    expect(document.activeElement).toBe(within(d).getByLabelText('공표 사유 *'));
  });
  it('[BH-dictionary-005][BH-dictionary-006] 대상이 없거나 사유가 비면(공백 포함) 흐리게 + 이유, 눌러도 보내지 않음', async () => {
    const s = server('tda', { publish: () => ok({}) });
    renderApp('/dictionary?all=1', s.responder);
    const d = await openPub();
    for (const v of ['', '   ']) {
      why(d, v);
      expect(go(d).getAttribute('aria-disabled')).toBe('true');
      expect(d.textContent).toContain('사유를 입력해야 합니다');
      fireEvent.click(go(d));
    }
    expect(s.sent).toEqual([]);
    cleanup();
    renderApp('/dictionary?all=1', server('tda', { state: () => ok(pstate({}, { changes: 0, items: 0 })) }).responder);
    const e = await openPub();
    why(e, '사유');
    expect(go(e).getAttribute('aria-disabled')).toBe('true');
    expect(e.textContent).toContain('직전 공표 이후 승인된 변경이 없어 공표할 수 없습니다');
  });
  it('[BH-dictionary-007] 공표 — 본 차수(If-Match) · targetHash · 사유(공백 뗌) · 멱등 키를 보내고 알림, 차수를 다시 읽는다', async () => {
    let round = 3;
    const s = server('tda', {
      state: () => ok(pstate({ round })),
      publish: () => {
        round = 4;
        return { status: 201, body: { round: 4, at: '2026-12-03T00:30:00.000Z', by: { id: 'tda', name: 'x' }, why: '정기', changes: 5, items: 4, adds: 2, chgs: 1, rets: 1 } };
      },
    });
    renderApp('/dictionary?all=1', s.responder);
    const d = await openPub();
    why(d, '  정기 공표 ');
    fireEvent.click(go(d));
    expect(await screen.findByText('제정 4차를 공표했습니다 — 기준 시각 2026-12-03 09:30 · 감사 로그와 변경 내역에 기록')).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: /차 공표$/ })).toBeNull();
    expect(s.sent).toHaveLength(1);
    expect(s.sent[0]!.body).toEqual({ why: '정기 공표', targetHash: 'a'.repeat(64) });
    expect(s.sent[0]!.headers.get('if-match')).toBe('3');
    expect(s.sent[0]!.headers.get('idempotency-key')).toBeTruthy();
    await waitFor(() => expect(document.querySelector('#dictver')?.textContent).toContain('기관 사전 제정 4차'));
  });
  it('[BH-dictionary-008] 409 round — 공표하지 않고 안내, 창은 그대로', async () => {
    const s = server('tda', { publish: () => err(409, 'CONFLICT_STALE_REVISION', { reason: 'round', state: pstate({ round: 4 }) }) });
    renderApp('/dictionary?all=1', s.responder);
    const d = await openPub();
    why(d, '정기');
    fireEvent.click(go(d));
    expect(await screen.findByText('그사이 다른 DA가 공표했습니다 — 새로고침 후 다시 확인하세요')).toBeTruthy();
    expect(s.sent).toHaveLength(1);
  });
  it('[BH-dictionary-009] 409 targets — 안내하고 받은 상태로 요약을 다시 보여 주며, 다음 공표는 새 targetHash로', async () => {
    const s = server('tda', { publish: () => err(409, 'CONFLICT_STALE_REVISION', { reason: 'targets', state: pstate({}, { items: 9, targetHash: 'b'.repeat(64) }) }) });
    renderApp('/dictionary?all=1', s.responder);
    const d = await openPub();
    why(d, '정기');
    fireEvent.click(go(d));
    expect(await screen.findByText('확인한 뒤에 공표 대상이 바뀌었습니다(새 승인 반영) — 요약을 다시 보여 드립니다')).toBeTruthy();
    expect(d.textContent).toContain('항목 9개');
    why(d, '다시');
    fireEvent.click(go(d));
    await waitFor(() => expect(s.sent).toHaveLength(2));
    expect((s.sent[1]!.body as { targetHash: string }).targetHash).toBe('b'.repeat(64));
  });
  it('409 empty면 다시 읽어 막고, 403은 공통 가드 문구 그대로, 일시 오류는 실패 안내', async () => {
    const replies = [err(409, 'CONFLICT_STATE', { reason: 'empty' }), err(403, 'FORBIDDEN', undefined, '공표하지 않았습니다. 공통 가드 문구입니다. 요청하세요'), err(500, 'SERVER_INTERNAL')];
    let i = 0;
    let empty = false;
    const s = server('tda', {
      state: () => ok(empty ? pstate({}, { changes: 0, items: 0 }) : pstate()),
      publish: () => {
        empty = i === 0;
        return replies[i++]!;
      },
    });
    for (const want of ['직전 공표 이후 승인된 변경이 없어 공표할 수 없습니다', '공표하지 않았습니다. 공통 가드 문구입니다. 요청하세요', /^공표하지 않았습니다\. /]) {
      empty = false;
      renderApp('/dictionary?all=1', s.responder);
      const d = await openPub();
      why(d, '정기');
      fireEvent.click(go(d));
      expect((await screen.findAllByText(want)).length).toBeGreaterThan(0);
      cleanup();
    }
  });
  it('[BH-dictionary-010] [취소] · Esc — 닫히고 보낸 것 없음, 포커스는 [공표]로', async () => {
    const s = server('tda');
    renderApp('/dictionary?all=1', s.responder);
    let d = await openPub();
    fireEvent.click(within(d).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /차 공표$/ })).toBeNull());
    expect(document.activeElement?.id).toBe('b-pub');
    d = await openPub();
    fireEvent.keyDown(d, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /차 공표$/ })).toBeNull());
    expect(document.activeElement?.id).toBe('b-pub');
    expect(s.sent).toEqual([]);
  });
  it('[BH-dictionary-011] #publish로 열면 창이 열리고 해시는 지워진다 — 권한이 없으면 해시만 지워진다', async () => {
    renderApp('/dictionary?all=1#publish', server('tda').responder);
    await pubDlg();
    await waitFor(() => expect(hash()).toBe(''));
    cleanup();
    renderApp('/dictionary?all=1#publish', server('tmod').responder);
    await screen.findByRole('heading', { name: '표준 사전' });
    await waitFor(() => expect(hash()).toBe(''));
    expect(screen.queryByRole('dialog', { name: /차 공표$/ })).toBeNull();
  });
  it('상태를 못 읽으면 창을 열지 않고 알린다', async () => {
    renderApp('/dictionary?all=1', server('tda', { state: () => err(500, 'SERVER_INTERNAL') }).responder);
    fireEvent.click(await screen.findByRole('button', { name: '공표' }));
    expect((await screen.findByRole('alert')).textContent).toContain('불러오지 못했습니다');
    expect(screen.queryByRole('dialog', { name: /차 공표$/ })).toBeNull();
  });
});

describe('다른 탭에서 사용자가 바뀜', () => {
  it('[BH-dictionary-012] 공표 · 영구 삭제 — 보내지 않고 알림 + [새로고침]', async () => {
    const text = /^다른 탭에서 사용자가 바뀌었습니다\(지금 .+\) — 새로고침한 뒤 다시 처리하세요$/;
    for (const which of ['공표', '영구 삭제']) {
      let other = false;
      const s = server('tda', { publish: () => ok({}), purge: () => ok({}) });
      renderApp('/dictionary?all=1&sel=word%2FW-9', (url, init) => (other && url.endsWith('/api/v1/auth/me') ? ok(meOf('tmulti')) : s.responder(url, init)));
      if (which === '공표') {
        const d = await openPub();
        why(d, '정기');
        other = true;
        fireEvent.click(go(d));
      } else {
        fireEvent.click(await screen.findByRole('button', { name: '영구 삭제' }));
        fireEvent.change(await screen.findByLabelText(/^확인하려면 이름/), { target: { value: '결과물품' } });
        fireEvent.change(screen.getByLabelText('사유 *'), { target: { value: '정리' } });
        other = true;
        fireEvent.click(document.querySelector('#pg-go')!);
      }
      expect(await screen.findByText(text), which).toBeTruthy();
      expect(screen.getByRole('button', { name: '새로고침' })).toBeTruthy();
      expect(s.sent, which).toEqual([]);
      cleanup();
    }
  });
});

describe('바구니 삭제 행', () => {
  it('[BH-dictionary-178] 참조가 남은 단어 · 도메인 · 코드는 block, 모델에서 쓰는 용어는 연결 끊김 경고(작업본 · 결재 중 · 확정본)', () => {
    const rel0 = { items: [], total: 0 };
    expect(delStateOf(detailOf('word', { relations: { words: rel0, terms: { items: [], total: 2 }, domain: null, codes: rel0 } })).block).toContain('용어 2개');
    expect(delStateOf(detailOf('word'))).toEqual({});
    expect(delStateOf(detailOf('code', { usageTotal: 3 })).block).toContain('모델 3곳');
    expect(delStateOf(detailOf('code'))).toEqual({});
    expect(delStateOf(detailOf('term', { usageSplit: { work: 2, review: 1, confirmed: 0 } }))).toEqual({ warn: '연결 끊김 경고 · 작업본 2곳 · 결재 중 1건 · 확정본 0버전' });
    expect(delStateOf(detailOf('term'))).toEqual({});
  });
  it('[BH-dictionary-178][BH-dictionary-189] 담은 뒤 참조가 생긴 단어 — ‘삭제 불가’(빨강 + 이유) · [신청하기] 흐림 + 이유', async () => {
    const rel0 = { items: [], total: 0 };
    const used = detailOf('word', { id: 'W-1', name: '고객', relations: { words: rel0, terms: { items: [], total: 0 }, domain: null, codes: rel0 } });
    const s = server('tmod', {}, [used]);
    renderApp('/dictionary?all=1&sel=word%2FW-1', s.responder);
    fireEvent.click(await screen.findByRole('button', { name: '삭제 담기' }));
    const input = await screen.findByLabelText('고객 삭제 사유');
    expect(document.querySelector('#rq-go')?.getAttribute('title')).toBe('사용 중지 · 삭제 사유를 입력하세요');
    cleanup();
    used.relations.terms.total = 2;
    renderApp('/dictionary?basket=1', s.responder);
    const b = await screen.findByText('삭제 불가');
    expect(b.className).toBe('badge b-danger');
    expect(b.getAttribute('title')).toContain('용어 2개');
    fireEvent.change(await screen.findByLabelText('고객 삭제 사유'), { target: { value: '안 씀' } });
    await waitFor(() => expect(document.querySelector('#rq-go')?.getAttribute('title')).toBe('참조가 남은 단어 · 도메인 · 코드는 삭제할 수 없습니다 — 사용 중지로 바꾸세요'));
    expect((document.querySelector('#rq-go') as HTMLButtonElement).disabled).toBe(true);
    expect(input).toBeTruthy();
  });
});

describe('연관 탭', () => {
  const openRel = async (o: Over, sel = 'word/W-1') => {
    const s = server('tview', o);
    renderApp(`/dictionary?all=1&sel=${encodeURIComponent(sel)}`, s.responder);
    fireEvent.click(await screen.findByRole('tab', { name: /^연관/ }));
    return s;
  };
  it('[BH-dictionary-087][BH-dictionary-088] 관계 · 항목 · 재검토 사유, ‘재검토 n건’, 사전에 없는 항목은 링크 없이, 이름을 누르면 그 항목으로', async () => {
    await openRel({});
    await waitFor(() => expect(panel().textContent).toContain('재검토 1건'));
    expect([...panel().querySelectorAll('[role=tabpanel] thead th')].map((t) => t.textContent)).toEqual(['관계', '항목', '재검토 사유']);
    expect([...panel().querySelectorAll('[role=tabpanel] tbody tr')].map((t) => t.textContent)).toEqual(['이 단어를 쓰는 용어고객번호 용어재검토 단어가 사용 중지 — 용어 재검토', '구성 단어<모름> 단어정상']);
    expect(screen.queryByRole('link', { name: '<모름>' })).toBeNull();
    expect(screen.getByRole('tab', { name: '연관 2' })).toBeTruthy();
    fireEvent.click(within(panel()).getByRole('link', { name: '고객번호' }));
    await waitFor(() => expect(loc()).toContain('sel=term%2FT-1'));
  });
  it('[BH-dictionary-089] 용어의 도메인이 사전에 없으면 후보 링크 또는 ‘없음 — 도메인부터 신청하세요’', async () => {
    const noDom = { relation: '도메인', id: null, kind: 'domain' as const, name: '번호V99', abbr: '', why: '도메인이 사전에 없음' };
    await openRel({ related: () => ok(related({ items: [noDom], total: 1 })) }, 'term/T-1');
    await waitFor(() => expect(panel().textContent).toContain('같은 이름의 도메인 후보: 없음 — 도메인부터 신청하세요'));
    cleanup();
    await openRel({ related: () => ok(related({ items: [noDom], total: 1, domainCandidates: [{ id: 'D-5', name: '번호V20' }] })) }, 'term/T-1');
    fireEvent.click(await screen.findByRole('link', { name: '번호V20' }));
    await waitFor(() => expect(loc()).toContain('sel=domain%2FD-5'));
  });
  it('[BH-dictionary-087] 없으면 ‘연관 항목이 없습니다.’ · 200건 넘으면 나머지 수 · 실패면 다시 시도', async () => {
    await openRel({ related: () => ok(related({ items: [], total: 0, bad: 0 })) });
    expect(await screen.findByText('연관 항목이 없습니다.')).toBeTruthy();
    cleanup();
    await openRel({ related: () => ok(related({ total: 230 })) });
    await waitFor(() => expect(panel().textContent).toContain('… 228건 더'));
    cleanup();
    let n = 0;
    await openRel({ related: () => (n++ ? ok(related()) : err(500, 'SERVER_INTERNAL')) });
    fireEvent.click(await within(panel()).findByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(panel().textContent).toContain('재검토 1건'));
  });
  it('[BH-dictionary-090] [재진단] — 다시 판정한 결과로 바꾸고 알림, 실패면 그대로 두고 알림', async () => {
    let fail = false;
    const s = await openRel({ rediag: () => (fail ? err(500, 'SERVER_INTERNAL') : ok(related({ items: [], total: 7, bad: 0 }))) });
    const b = await within(panel()).findByRole('button', { name: '재진단' });
    fireEvent.click(b);
    expect(await screen.findByText('재진단했습니다 — 연관 7건 중 재검토 0건')).toBeTruthy();
    expect(s.sent[0]).toMatchObject({ url: '/api/v1/dictionary/word/W-1/rediagnose', method: 'POST' });
    expect(screen.getByRole('tab', { name: '연관 7' }).getAttribute('aria-selected')).toBe('true');
    expect(panel().textContent).toContain('재검토 0건');
    fail = true;
    fireEvent.click(within(panel()).getByRole('button', { name: '재진단' }));
    expect((await screen.findByRole('alert')).textContent).toContain('재진단하지 않았습니다');
  });
});

describe('삭제 보관', () => {
  it('[BH-dictionary-058] 목록 · 상세 배지 ‘V0 삭제 보관’(빨강), 체크는 ‘고를 수 없는 상태’', async () => {
    renderApp('/dictionary?all=1&sel=word%2FW-9', server('tda').responder);
    await waitFor(() => expect(document.querySelector('#rows .badge.b-danger')?.textContent).toBe('V0 삭제 보관'));
    await waitFor(() => expect(panel().querySelector('.rp-head')?.textContent).toContain('V0 삭제 보관'));
    const arch = searchItem({ id: 'x', life: 'archived' });
    expect([pickable(arch), pickWhy(arch)]).toEqual([false, '고를 수 없는 상태']);
  });
  it('[BH-dictionary-100][BH-dictionary-101] 하단 — dict.purge면 ‘복원 없음’ + [영구 삭제], 없으면 안내만', async () => {
    renderApp('/dictionary?all=1&sel=word%2FW-9', server('tda').responder);
    await screen.findByRole('button', { name: '영구 삭제' });
    expect(panel().querySelector('.rp-foot')?.textContent).toBe('V0 삭제 보관 — 복원 없음영구 삭제');
    cleanup();
    for (const id of ['tmod', 'tview', 'tadm', 'town']) {
      renderApp('/dictionary?all=1&sel=word%2FW-9', server(id).responder);
      await waitFor(() => expect(panel()?.querySelector('.rp-foot')?.textContent, id).toBe('V0 삭제 보관 — 영구 삭제는 DA만'));
      expect(panel().querySelectorAll('.rp-foot button'), id).toHaveLength(0);
      cleanup();
    }
  });
});

describe('영구 삭제', () => {
  const start = async (o: Over, sel = 'word/W-9') => {
    const s = server('tda', o);
    renderApp(`/dictionary?all=1&sel=${encodeURIComponent(sel)}`, s.responder);
    fireEvent.click(await screen.findByRole('button', { name: '영구 삭제' }));
    return s;
  };
  const box = () => document.querySelector('#pg-box') as HTMLElement;
  const fill = async (name: string, reason: string) => {
    fireEvent.change(await screen.findByLabelText(/^확인하려면 이름/), { target: { value: name } });
    fireEvent.change(screen.getByLabelText('사유 *'), { target: { value: reason } });
  };
  const run = () => document.querySelector('#pg-go') as HTMLButtonElement;

  it('[BH-dictionary-102] 막히면 상자 없이 서버의 참조 글로 알린다', async () => {
    const refs = { models: 2, terms: 3, domains: 0, codes: 0, archived: 0 };
    await start({ check: () => ok(check({ block: { reason: 'referenced', refs, text: '모델 2곳 · 용어 3개' } })) });
    expect(await screen.findByText('‘결과물품’은 아직 모델 2곳 · 용어 3개에서 참조 중이라 영구 삭제할 수 없습니다 — 참조를 먼저 정리하세요')).toBeTruthy();
    expect(box()).toBeNull();
  });
  it('[BH-dictionary-102] 진행 중 신청 · 상태가 바뀐 항목도 막고, 403 · 404 · 일시 오류는 그 이유로', async () => {
    for (const [o, want] of [
      [ok(check({ block: { reason: 'pending', refs: null, text: '' } })), /진행 중 신청이 있어 영구 삭제할 수 없습니다/],
      [ok(check({ block: { reason: 'not_archived', refs: null, text: '' } })), '그사이 항목 상태가 바뀌어 영구 삭제하지 않았습니다 — 새로고침하세요'],
      [err(403, 'FORBIDDEN'), '영구 삭제 권한이 없거나 바뀌었습니다 — 새로고침하세요'],
      [err(404, 'NOT_FOUND'), '그사이 항목 상태가 바뀌어 영구 삭제하지 않았습니다 — 새로고침하세요'],
      [err(500, 'SERVER_INTERNAL'), /^영구 삭제하지 않았습니다\. /],
    ] as const) {
      await start({ check: () => o });
      expect(await screen.findByText(want)).toBeTruthy();
      expect(box()).toBeNull();
      cleanup();
    }
  });
  it('[BH-dictionary-103] 상자 — 문구 · 이름이 정확히 같고 사유가 있어야 켜짐', async () => {
    await start({});
    await waitFor(() => expect(box()).toBeTruthy());
    expect(box().textContent).toContain('영구 삭제 — 되돌릴 수 없습니다. 항목과 개별 이력이 지워지고, 결재 기록과 삭제 로그만 남습니다.');
    expect(screen.getByLabelText('확인하려면 이름 ‘결과물품’을 그대로 입력하세요')).toBeTruthy();
    expect(panel().querySelector('.rp-body')?.firstElementChild).toBe(box());
    for (const [n, w, on] of [['', '', false], ['결과물품', '', false], ['결과물품', '  ', false], ['결과물', '정리', false], ['결과물품 ', '정리', false], ['결과물품', '정리', true]] as const) {
      await fill(n, w);
      expect(!run().disabled, `${n}/${w}`).toBe(on);
    }
  });
  it('[BH-dictionary-217] 모델에서 쓰는 용어 — 막지 않고 경고 문구', async () => {
    await start({ check: () => ok(check({ name: '고객번호', impact: { work: 2, review: 1, confirmed: 3 } })) }, 'term/T-1');
    await waitFor(() => expect(box()?.textContent).toContain('이 용어는 아직 작업본 2곳 · 결재 중 1건 · 확정본 3버전에서 씁니다 — 작업본은 표준 연결 끊김(재검토)으로 남고, 확정본은 당시 표준 그대로입니다.'));
    cleanup();
    await start({ check: () => ok(check({ name: '고객번호', impact: { work: 0, review: 0, confirmed: 0 } })) }, 'term/T-1');
    await waitFor(() => expect(box()).toBeTruthy());
    expect(box().textContent).not.toContain('아직');
  });
  it('[BH-dictionary-104] 실행 — 확인 때 받은 ETag를 If-Match로, 상세를 닫고 알림 · 목록 다시 읽기', async () => {
    const s = await start({
      check: () => new Response(JSON.stringify(check({ ver: 7 })), { status: 200, headers: { etag: '"7"', 'content-type': 'application/json' } }),
      purge: () => ok({ id: '1', at: '2026-12-03T00:00:00.000Z', kind: 'word', itemId: 'W-9', name: '결과물품', who: { id: 'tda', name: 'x' }, why: '정리', doc: null }),
    });
    await fill('결과물품', ' 정리 ');
    const before = s.base.searches.length;
    fireEvent.click(run());
    expect(await screen.findByText('‘결과물품’을 영구 삭제했습니다 — 삭제 로그와 감사 로그에 기록')).toBeTruthy();
    expect(s.sent).toHaveLength(1);
    expect(s.sent[0]).toMatchObject({ url: '/api/v1/dictionary/word/W-9/purge', body: { confirmName: '결과물품', why: '정리' } });
    expect(s.sent[0]!.headers.get('if-match')).toBe('"7"');
    await waitFor(() => expect(panel()).toBeNull());
    await waitFor(() => expect(s.base.searches.length).toBeGreaterThan(before));
  });
  it('[BH-dictionary-218] 실행 409 — 그사이 참조가 생김 · 버전이 바뀜이면 지우지 않고 상자를 닫고 다시 읽는다, 403 · 일시 오류', async () => {
    const refs = { models: 1, terms: 0, domains: 0, codes: 0, archived: 0 };
    for (const [o, want, kept] of [
      [err(409, 'CONFLICT_STATE', { reason: 'referenced', refs, text: '모델 1곳' }), '‘결과물품’은 그사이 참조가 생겨 영구 삭제하지 않았습니다 — 참조를 먼저 정리하세요', false],
      [err(409, 'CONFLICT_STATE', { reason: 'not_archived', refs: null, text: '' }), '그사이 항목 상태가 바뀌어 영구 삭제하지 않았습니다 — 새로고침하세요', false],
      [err(409, 'CONFLICT_STALE_REVISION', { ver: 5 }), '그사이 항목 상태가 바뀌어 영구 삭제하지 않았습니다 — 새로고침하세요', false],
      [err(403, 'FORBIDDEN_STALE_PERMISSION'), '영구 삭제 권한이 없거나 바뀌었습니다 — 새로고침하세요', false],
      [err(500, 'SERVER_INTERNAL'), /^영구 삭제하지 않았습니다\. /, true],
    ] as const) {
      const s = await start({ purge: () => o });
      await fill('결과물품', '정리');
      const gets = s.base.gets.length;
      fireEvent.click(run());
      expect(await screen.findByText(want)).toBeTruthy();
      expect(!!box()).toBe(kept);
      if (!kept && o.status === 409) await waitFor(() => expect(s.base.gets.length).toBeGreaterThan(gets));
      cleanup();
    }
  });
  it('확인을 기다리는 사이 다른 항목을 열면 앞 항목의 상자가 뜨지 않는다', async () => {
    let free: (r: { status: number; body?: unknown }) => void = () => {};
    const s = server('tda', { check: () => new Promise((r) => (free = r)) });
    const v = renderApp('/dictionary?all=1&sel=word%2FW-9', s.responder);
    fireEvent.click(await screen.findByRole('button', { name: '영구 삭제' }));
    v.go('/dictionary?all=1&sel=term%2FT-1');
    await waitFor(() => expect(panel().textContent).toContain('고객번호'));
    free(ok(check()));
    await new Promise((r) => setTimeout(r, 50));
    expect(box()).toBeNull();
  });
});
