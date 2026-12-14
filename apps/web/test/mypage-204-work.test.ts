// @vitest-environment jsdom
// T-P4-204 수정 1 — 내 작업(리뷰 1 TP4204-02 · 03, BH-mypage-035).
// - 02: 엑셀 묶음 · 후보 · 감사 기록의 nextCursor를 버리지 않는다 — 다음 쪽에 있는 내 기록도 보인다. 상한에 닿으면 빈 목록으로 오도하지 않고 안내한다.
// - 03: 목업 mypage.html 161줄 — 후보의 사용처(loc) 중 내가 등록한 것마다 한 행 ‘종류 '이름' · 엔터티.속성’(남이 만든 후보에 내가 더한 사용처도).
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, screen, waitFor } from '@testing-library/react';
import { renderApp, type Responder } from './render';
import { meOf } from './fixtures';
import { fakeIam } from './iamServer';
import { fakeMy } from './myServer';
import { collectPages } from '../src/pages/mypage/workSource';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const $ = (sel: string) => document.querySelector<HTMLElement>(sel);
const $$ = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)];
const cells = () => $$('#work-body tr').map((r) => [...r.querySelectorAll('td')].map((td) => td.textContent));

const person = (id: string) => ({ id, name: id });
const batch = (id: string, at: string) => ({ id, no: `UP-${id}`, kind: 'term', state: '신청됨', by: 'tda', byName: '시험 DA', createdAt: at, rowsTotal: 3, holdLeft: 0, fileName: `${id}.xlsx` });
const cand = (id: string, by: string, at: string, placeCount = 1) => ({ id, rev: 1, kind: 'word', name: `후보${id}`, abbr: 'X', state: 'open', placeCount, createdAt: at, createdBy: person(by), doc: null, similar: null });
const place = (by: string, ent: string, attr: string | null, at: string) => ({ areaId: 'a1', areaName: '인사', at, attrId: attr ? `${attr}-id` : null, attrName: attr, by: person(by), entId: `${ent}-id`, entName: ent, systemName: 'ERP', ver: 1 });
const ev = (id: string, by: string, at: string) => ({ id, act: '분류어 추가', actor: person(by), at, category: 'admin', changed: [], for: null, ip: null, kind: 'set', result: 'ok', sysCode: null, target: `대상${id}`, why: '' });

const doc = (id: string, at: string) => ({ id, type: 'dict', step: 'da', title: `신청${id}`, req: 'tda', reqName: '시험 DA', line: { steps: ['da', 'final'], kind: 'dict' }, area: null, createdAt: at, doneAt: null, rev: 1, myTurn: false, n: 1 });

type Pages = Record<string, { items: unknown[]; nextCursor: string | null }>;
function server(o: { docs?: unknown[]; batches?: Pages; cands?: Pages; audit?: Pages; detail?: Record<string, unknown[]>; fail?: string[]; calls?: string[] }): Responder {
  const page = (pages: Pages | undefined, cursor: string | null) => pages?.[cursor ?? ''] ?? { items: [], nextCursor: null };
  return (u) => {
    const url = new URL(u, 'http://x');
    const p = url.pathname;
    const cur = url.searchParams.get('cursor');
    if (p === '/api/v1/approvals') return { status: 200, body: { items: url.searchParams.get('box') === 'mine' ? (o.docs ?? []) : [], nextCursor: null } };
    if (p === '/api/v1/dict-batches') {
      o.calls?.push(`batches?${url.searchParams.toString()}`);
      return { status: 200, body: page(o.batches, cur) };
    }
    if (p === '/api/v1/candidates') {
      o.calls?.push(`cands?${url.searchParams.toString()}`);
      return { status: 200, body: { ...page(o.cands, cur), total: 0, counts: {} } };
    }
    const m = /^\/api\/v1\/candidates\/([^/]+)$/.exec(p);
    if (m) {
      o.calls?.push(`cand:${m[1]}`);
      if (o.fail?.includes(m[1]!)) return { status: 500, body: { error: { code: 'INTERNAL', message: '서버 오류' } } };
      const places = o.detail?.[m[1]!];
      if (!places) return { status: 404, body: { error: { code: 'NOT_FOUND', message: '없음' } } };
      return { status: 200, body: { ...cand(m[1]!, 'x', '2026-01-01T00:00:00Z'), places, requesters: [], why: '', closed: null, openRequest: null } };
    }
    if (p === '/api/v1/audit/events') {
      o.calls?.push(`audit?${url.searchParams.toString()}`);
      return { status: 200, body: { ...page(o.audit, cur), counts: { inPeriod: 0, matched: 0, older: 0 } } };
    }
    return undefined as never;
  };
}

function open(who: string, extra: Responder) {
  const me = meOf(who);
  const f = fakeIam(me, []);
  const my = fakeMy(me, f.responder);
  return renderApp('/mypage#work', (u, i) => extra(u, i) ?? my.responder(u, i));
}

describe('collectPages — 다음 쪽 이어 읽기', () => {
  it('nextCursor가 없을 때까지 읽고, 상한에 닿으면 more', async () => {
    const seen: Array<string | undefined> = [];
    const pages: Record<string, { items: number[]; nextCursor: string | null }> = { '': { items: [1, 2], nextCursor: 'b' }, b: { items: [3], nextCursor: null } };
    expect(await collectPages((c) => (seen.push(c), Promise.resolve(pages[c ?? '']!)), 10)).toEqual({ items: [1, 2, 3], more: false });
    expect(seen).toEqual([undefined, 'b']);
    const endless = (c?: string) => Promise.resolve({ items: [Number(c ?? 0)], nextCursor: String(Number(c ?? 0) + 1) });
    expect(await collectPages(endless, 3)).toEqual({ items: [0, 1, 2], more: true });
  });
});

describe('내 작업 — 다음 쪽 · 사용처 행(TP4204-02 · 03)', () => {
  it('[TP4204-02][BH-mypage-035] 엑셀 묶음 · 후보 · 감사 기록 — 첫 쪽에 내 기록이 없어도 다음 쪽의 내 기록이 보인다', async () => {
    const calls: string[] = [];
    open(
      'tda',
      server({
        calls,
        batches: { '': { items: [], nextCursor: 'b2' }, b2: { items: [batch('b9', '2026-12-03T02:00:00Z')], nextCursor: null } },
        cands: { '': { items: [cand('c0', 'tmod', '2026-12-01T00:00:00Z')], nextCursor: 'c2' }, c2: { items: [cand('c1', 'tda', '2026-12-01T03:00:00Z')], nextCursor: null } },
        detail: { c1: [place('tda', '사원', '사번', '2026-12-01T03:00:00Z')] },
        audit: { '': { items: [ev('e0', 'tmod', '2026-12-05T05:00:00Z')], nextCursor: 'a2' }, a2: { items: [ev('e1', 'tda', '2026-12-04T05:00:00Z')], nextCursor: null } },
      }),
    );
    await waitFor(() => expect($$('#work-body tr')).toHaveLength(3));
    expect(cells().map((r) => r[1])).toEqual(['설정·관리', '엑셀 묶음', '후보 등록']);
    expect(cells()[0]![2]).toBe('분류어 추가 · 대상e1');
    expect(cells()[2]![2]).toBe("단어 '후보c1' · 사원.사번");
    expect(calls).toContain('batches?who=me&limit=100&cursor=b2');
    expect(calls.some((c) => c.startsWith('cands?') && c.includes('cursor=c2'))).toBe(true);
    expect(calls.some((c) => c.startsWith('audit?') && c.includes('cursor=a2') && c.includes('period=all'))).toBe(true);
    expect($('#work-more')).toBeNull();
  });

  it('[TP4204-03][BH-mypage-035] 남이 만든 후보에 내가 등록한 사용처도 내 작업 — 등록자별 사용처마다 한 행(엔터티 · 속성)', async () => {
    const calls: string[] = [];
    open(
      'tda',
      server({
        calls,
        cands: {
          '': {
            items: [cand('c3', 'tmod', '2026-12-01T00:00:00Z', 3), cand('c4', 'tmod', '2026-12-02T00:00:00Z', 1), cand('c5', 'tda', '2026-12-02T00:00:00Z', 2)],
            nextCursor: null,
          },
        },
        detail: {
          c3: [place('tmod', '부서', '부서코드', '2026-12-01T00:00:00Z'), place('tda', '사원', '사번', '2026-12-06T01:00:00Z'), place('tda', '급여', null, '2026-12-07T01:00:00Z')],
          c5: [place('tda', '직급', '직급명', '2026-12-02T00:00:00Z'), place('tda', '직위', '직위명', '2026-12-03T00:00:00Z')],
          // 재리뷰 2 R202: c4의 사용처 하나는 남(tmod)의 것 — 상세는 200이지만 내 작업 행이 되지 않는다
          c4: [place('tmod', '부서', '부서명', '2026-12-09T00:00:00Z')],
        },
      }),
    );
    await waitFor(() => expect($$('#work-body tr')).toHaveLength(4));
    expect(cells().map((r) => r[2])).toEqual(["단어 '후보c3' · 급여", "단어 '후보c3' · 사원.사번", "단어 '후보c5' · 직위.직위명", "단어 '후보c5' · 직급.직급명"]);
    expect(cells().every((r) => r[1] === '후보 등록')).toBe(true);
    expect($$('#work-body a').map((a) => a.getAttribute('href'))).toEqual(['/candidates?c=c3', '/candidates?c=c3', '/candidates?c=c5', '/candidates?c=c5']);
    // 재리뷰 1 TP4204-R01: 사용처가 하나뿐인 남의 후보(c4)도 상세를 읽는다 — 그 하나가 내 것일 수 있다(c4는 남의 것이라 행 없음)
    expect(calls).toContain('cand:c4');
    expect($('#work-body')!.textContent).not.toContain('후보c4');
  });

  it('[TP4204-02] 목록이 상한보다 길면 빈 목록으로 보이지 않게 안내(#work-more)', async () => {
    const endless: Pages = {};
    for (let i = 0; i < 20; i++) endless[i ? `p${i}` : ''] = { items: [], nextCursor: `p${i + 1}` };
    open('tmodin', server({ batches: endless, cands: endless }));
    await waitFor(() => expect($('#work-more')).not.toBeNull());
    expect($('#work-more')!.textContent).toContain('엑셀 묶음');
    expect($('#work-more')!.textContent).toContain('후보 등록');
    expect($('#work-body')!.textContent).toBe('아직 작업이 없습니다');
  });
});

describe('내 작업 — 상세를 못 읽으면', () => {
  it('[TP4204-03] 내가 만든 후보의 상세가 404면 이름만으로 한 행(등록 시각)', async () => {
    open('tda', server({ cands: { '': { items: [cand('c7', 'tda', '2026-12-01T03:00:00Z')], nextCursor: null } } }));
    await waitFor(() => expect($$('#work-body tr')).toHaveLength(1));
    expect(cells()[0]![2]).toBe("단어 '후보c7'");
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('내 작업 — 재리뷰 1(TP4204-R01 · R02)', () => {
  it('[TP4204-R01][BH-mypage-035] 남이 사용처 없이 만든 후보에 내가 첫 사용처를 더하면(사용처 1개) 내 작업에 한 행', async () => {
    const calls: string[] = [];
    open(
      'tda',
      server({
        calls,
        cands: { '': { items: [cand('c8', 'tmod', '2026-12-01T00:00:00Z', 1), cand('c9', 'tmod', '2026-12-01T00:00:00Z', 0)], nextCursor: null } },
        detail: { c8: [place('tda', '고객', '고객번호', '2026-12-08T01:00:00Z')] },
      }),
    );
    await waitFor(() => expect($$('#work-body tr')).toHaveLength(1));
    expect(cells()[0]![1]).toBe('후보 등록');
    expect(cells()[0]![2]).toBe("단어 '후보c8' · 고객.고객번호");
    expect(calls).toContain('cand:c8');
    // 사용처가 없는 남의 후보(c9)는 내 사용처가 있을 수 없다 — 읽지 않는다
    expect(calls).not.toContain('cand:c9');
  });

  it('[TP4204-R02][BH-mypage-035] 후보 상세 하나가 500이어도 엑셀 · 감사 · 다른 후보 행은 그대로, 후보 자리에만 오류 안내', async () => {
    open(
      'tda',
      server({
        docs: [doc('REQ-1', '2026-12-01T01:00:00Z')],
        batches: { '': { items: [batch('b1', '2026-12-03T02:00:00Z')], nextCursor: null } },
        cands: { '': { items: [cand('c1', 'tda', '2026-12-02T00:00:00Z'), cand('c2', 'tmod', '2026-12-02T00:00:00Z', 2)], nextCursor: null } },
        detail: { c1: [place('tda', '사원', '사번', '2026-12-02T00:00:00Z')] },
        fail: ['c2'],
        audit: { '': { items: [ev('e1', 'tda', '2026-12-04T05:00:00Z')], nextCursor: null } },
      }),
    );
    await waitFor(() => expect($('#work-cand-error')).not.toBeNull());
    // 재리뷰 2 R203: 결재 행도 남는다
    await waitFor(() => expect(cells().map((r) => r[1])).toEqual(['설정·관리', '엑셀 묶음', '후보 등록', '사전 신청']));
    expect(cells()[2]![2]).toBe("단어 '후보c1' · 사원.사번");
    expect(cells()[3]![2]).toBe('신청REQ-1 REQ-1');
    expect($('#work-cand-error')!.getAttribute('role')).toBe('alert');
    expect($('#work-cand-error')!.textContent).toContain('후보 등록');
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });

  it('[TP4204-R02] 후보 목록 자체가 500이어도 엑셀 행은 그대로, 후보 자리에만 오류 안내 · 다시 시도하면 채워진다', async () => {
    let fail = true;
    const base = server({
      batches: { '': { items: [batch('b1', '2026-12-03T02:00:00Z')], nextCursor: null } },
      cands: { '': { items: [cand('c1', 'tda', '2026-12-02T00:00:00Z')], nextCursor: null } },
      detail: { c1: [place('tda', '사원', '사번', '2026-12-02T00:00:00Z')] },
    });
    open('tda', (u, i) => (fail && new URL(u, 'http://x').pathname === '/api/v1/candidates' ? { status: 500, body: { error: { code: 'INTERNAL', message: '서버 오류' } } } : base(u, i)));
    await waitFor(() => expect($('#work-cand-error')).not.toBeNull());
    await waitFor(() => expect(cells().map((r) => r[1])).toEqual(['엑셀 묶음']));
    fail = false;
    $('#work-cand-error button')!.click();
    await waitFor(() => expect($('#work-cand-error')).toBeNull());
    await waitFor(() => expect(cells().map((r) => r[1])).toEqual(['엑셀 묶음', '후보 등록']));
  });
});

// 재리뷰 2 TP4204-R201(BH-mypage-035): 후보 쿼리의 상태(처음 로딩 · 실패 · 다시 시도 대기 · 성공 · 상세 일부 실패)와 상관없이
// 결재 · 엑셀 · 감사 행은 자기 응답이 오면 보인다. 다시 시도를 누르면 후보 자리는 오류 안내를 지우고 로딩 표시(#work-cand-loading)로 바뀐다.
describe('내 작업 — 후보 상태와 다른 행 분리(재리뷰 2 TP4204-R201)', () => {
  const BASE = ['설정·관리', '엑셀 묶음', '사전 신청'];
  const ALL = ['설정·관리', '엑셀 묶음', '후보 등록', '사전 신청'];
  const kinds = () => cells().map((r) => r[1]);
  /** 후보 목록(/candidates) 응답만 바꿀 수 있는 서버 — ok · fail(500) · hold(release까지 대기) */
  function gated(base = server({
      docs: [doc('REQ-1', '2026-12-01T01:00:00Z')],
      batches: { '': { items: [batch('b1', '2026-12-03T02:00:00Z')], nextCursor: null } },
      cands: { '': { items: [cand('c1', 'tda', '2026-12-02T00:00:00Z')], nextCursor: null } },
      detail: { c1: [place('tda', '사원', '사번', '2026-12-02T00:00:00Z')] },
      audit: { '': { items: [ev('e1', 'tda', '2026-12-04T05:00:00Z')], nextCursor: null } },
    })) {
    const s = { mode: 'ok' as 'ok' | 'fail' | 'hold', listCalls: 0, release: () => {} };
    const responder: Responder = (u, i) => {
      if (new URL(u, 'http://x').pathname !== '/api/v1/candidates') return base(u, i);
      s.listCalls++;
      if (s.mode === 'fail') return { status: 500, body: { error: { code: 'INTERNAL', message: '서버 오류' } } };
      if (s.mode === 'hold') return new Promise((res) => (s.release = () => res(base(u, i))));
      return base(u, i);
    };
    return { s, responder };
  }

  it('[TP4204-R201][BH-mypage-035] 후보 처음 로딩 중 — 결재 · 엑셀 · 감사 행은 보이고 후보 자리는 로딩 표시', async () => {
    const g = gated();
    g.s.mode = 'hold';
    open('tda', g.responder);
    await waitFor(() => expect(kinds()).toEqual(BASE));
    expect($('#work-cand-loading')).not.toBeNull();
    expect($('#work-cand-loading')!.getAttribute('role')).toBe('status');
    expect($('#work-cand-error')).toBeNull();
    expect($('#work-body')!.closest('table')!.getAttribute('aria-busy')).toBe('true');
    g.s.release();
    await waitFor(() => expect(kinds()).toEqual(ALL));
    expect($('#work-cand-loading')).toBeNull();
    expect($('#work-body')!.closest('table')!.getAttribute('aria-busy')).toBeNull();
  });

  it('[TP4204-R201][BH-mypage-035] 후보 목록 500 — 결재 · 엑셀 · 감사 행은 보이고 후보 자리에 오류 안내 + 다시 시도', async () => {
    const g = gated();
    g.s.mode = 'fail';
    open('tda', g.responder);
    await waitFor(() => expect($('#work-cand-error')).not.toBeNull());
    expect(kinds()).toEqual(BASE);
    expect($('#work-cand-error button')!.textContent).toBe('다시 시도');
    expect($('#work-cand-loading')).toBeNull();
  });

  it('[TP4204-R201][BH-mypage-035] 다시 시도를 누르고 응답을 기다리는 동안 — 결재 · 엑셀 · 감사 행은 그대로, 후보 자리는 로딩 표시(오류 안내 지움)', async () => {
    const g = gated();
    g.s.mode = 'fail';
    open('tda', g.responder);
    await waitFor(() => expect($('#work-cand-error')).not.toBeNull());
    expect(kinds()).toEqual(BASE);
    g.s.mode = 'hold';
    $('#work-cand-error button')!.click();
    await waitFor(() => expect($('#work-cand-loading')).not.toBeNull());
    await waitFor(() => expect(g.s.listCalls).toBe(2));
    expect($('#work-cand-error')).toBeNull();
    expect(kinds()).toEqual(BASE);
    // 응답이 오기 전까지 계속 남는다
    await new Promise((r) => setTimeout(r, 50));
    expect(kinds()).toEqual(BASE);
    expect($('#work-cand-loading')).not.toBeNull();
    g.s.release();
    await waitFor(() => expect(kinds()).toEqual(ALL));
    expect($('#work-cand-loading')).toBeNull();
    expect($('#work-cand-error')).toBeNull();
  });

  it('[TP4204-R201][BH-mypage-035] 다시 시도 성공 — 후보 행이 한 번만(중복 없음) 더해지고 다른 행은 그대로', async () => {
    const g = gated();
    g.s.mode = 'fail';
    open('tda', g.responder);
    await waitFor(() => expect($('#work-cand-error')).not.toBeNull());
    g.s.mode = 'ok';
    $('#work-cand-error button')!.click();
    await waitFor(() => expect(kinds()).toEqual(ALL));
    expect(cells().filter((r) => r[2] === "단어 '후보c1' · 사원.사번")).toHaveLength(1);
    expect($('#work-cand-error')).toBeNull();
    expect($('#work-cand-loading')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each([
    ['재조회', '상한'], ['재조회', '빈 표'],
    ['다시 시도', '상한'], ['다시 시도', '빈 표'],
  ])('[TP4204-R301][TP4204-02] 후보 %s 전·대기 중·성공 후 %s 안내 유지', async (action, notice) => {
    const batches: Pages = {};
    const audit: Pages = {};
    if (notice === '상한') {
      const at = '2026-12-03T02:00:00Z';
      for (let i = 0; i < 5; i++) {
        const cursor = i ? String(i) : '';
        const nextCursor = String(i + 1);
        batches[cursor] = { items: Array.from({ length: 100 }, (_, j) => batch(`b${i}-${j}`, at)), nextCursor };
        audit[cursor] = { items: Array.from({ length: 200 }, (_, j) => ev(`e${i}-${j}`, j === 0 ? 'tda' : 'tmod', at)), nextCursor };
      }
    }
    const g = gated(server({ batches, audit }));
    if (action === '다시 시도') g.s.mode = 'fail';
    const { queryClient } = open('tda', g.responder);
    const checkNotice = () => {
      if (notice === '상한') expect($('#work-more')?.textContent).toContain('엑셀 묶음 · 설정·관리');
      else expect($('#work-body')?.textContent).toBe('아직 작업이 없습니다');
    };
    const candidates = { queryKey: ['my', 'tda', 'work', 'cands'] };
    // F-1474: ‘처음 로딩 끝’ 안내는 후보 쿼리가 끝난(idle · 성공 또는 실패로 정착) 뒤에 본다 — 후보 응답 전 잠깐 보인 안내로 통과하지 않게
    await waitFor(() => {
      const st = queryClient.getQueryState(candidates.queryKey);
      expect(st?.fetchStatus).toBe('idle');
      expect(st?.status).toBe(action === '다시 시도' ? 'error' : 'success');
    });
    await waitFor(checkNotice);
    g.s.mode = 'hold';
    if (action === '재조회') void queryClient.refetchQueries(candidates);
    else screen.getByRole('button', { name: '다시 시도' }).click();
    await waitFor(() => expect($('#work-cand-loading')).not.toBeNull());
    checkNotice();
    g.s.release();
    await waitFor(() => expect($('#work-cand-loading')).toBeNull());
    expect(queryClient.getQueryState(candidates.queryKey)?.status).toBe('success');
    checkNotice();
  });
});
