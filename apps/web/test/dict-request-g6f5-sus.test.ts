// @vitest-environment jsdom
// T-P3-G6F5 수정 1 — 1음절 분해 의심 확인(F-798 · MD-06 · 목업 dictionary.html 648 ~ 662줄):
// G6F5-04 분석이 새로 시작되면(이름 바꿈 · 되돌림 · 바구니 행 다시 편집) 확인값을 초기화한다.
// G6F5-05 사전 문맥 없이 서버 미리 검사가 의심 분해를 돌려줘도 자동으로 채우지 않고, 확인 전 담기를 막는다.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, configure, fireEvent, waitFor } from '@testing-library/react';
import type { CheckDictEntry } from '@neodb/domain';
import type { DictCheckRequest } from '@neodb/api-client';
import { renderPanel } from './panelHarness';
import { SUS_ADD, SUS_HELP, rulesCheckPort, type DictCheckPort } from '../src/pages/dictionary/request/check';
import { meOf } from './fixtures';
import { fakeRequest } from './dictRequestServer';

configure({ asyncUtilTimeout: 4000 });
afterEach(() => cleanup());
beforeEach(() => localStorage.clear());

const DICT: CheckDictEntry[] = [
  { id: 'W-1', kind: 'word', name: '고객', abbr: 'CUST', ver: 1, status: 'active' },
  { id: 'W-2', kind: 'word', name: '층', abbr: 'FLR', ver: 1, status: 'active' },
  { id: 'D-1', kind: 'domain', name: '연월일C8', abbr: '', ver: 1, status: 'active' },
];
const DECOMP = { abbr: 'CUST_FLR', parts: [{ w: '고객', abbr: 'CUST', ok: true }, { w: '층', abbr: 'FLR', ok: true }], sus: true, unknown: [] };
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const abbr = () => $<HTMLInputElement>('#tm-abbr')!.value;
const cand = () => $('#tm-cands .cand');
const qRows = () => [...document.querySelectorAll('#q-body tr[data-key]')];
const toastText = () => [...document.querySelectorAll('.toast')].map((t) => t.textContent ?? '').join(' | ');
const name = (v: string) => fireEvent.change($('#tm-name')!, { target: { value: v } });

function mount(check: DictCheckPort) {
  const f = fakeRequest((url) => (new URL(url, 'http://x').pathname === '/api/v1/auth/me' ? { status: 200, body: meOf('tmod') } : { status: 404, body: { code: 'NOT_FOUND', message: 'x. y. z' } }));
  // 미리 검사 — 용어 이름 분해(_tm)에는 1음절 의심 분해를 싣는다(서버 rules decompSummary와 같은 꼴)
  f.check = (body: DictCheckRequest) => ({ status: 200, body: { policyVer: 1, blocking: false, results: body.items.map((x) => ({ key: x.key, problems: [], ...(x.key === '_tm' ? { decomp: DECOMP } : {}) })) } });
  renderPanel('tmod', f.responder, check, { toasts: true });
  fireEvent.click($('button.chip[data-rq="term"]')!);
  const dom = $<HTMLSelectElement>('#tm-dom')!;
  return { f, pickDom: () => fireEvent.change(dom, { target: { value: dom.options[1]!.value } }) };
}

describe('새 용어 폼 — 1음절 분해 의심 확인', () => {
  it('[G6F5-04][BH-dictionary-220] 확인한 뒤 이름을 바꿨다 되돌리면 · 담은 행을 다시 편집하면 다시 확인해야 한다', async () => {
    const m = mount(rulesCheckPort({ dict: DICT }));
    name('고객층');
    await waitFor(() => expect(cand()).not.toBeNull());
    expect(cand()!.className).toBe('cand');
    expect(abbr()).toBe('');
    expect($('#tm-abbr-h')!.textContent).toBe(SUS_HELP);
    fireEvent.click(cand()!);
    expect(abbr()).toBe('CUST_FLR');
    // 이름 바꿈 → 되돌림: 분석이 새로 시작되니 확인값이 풀린다
    name('고객층층');
    await waitFor(() => expect(cand()?.textContent).toContain('층 + 층'));
    name('고객층');
    await waitFor(() => expect(cand()?.textContent).not.toContain('층 + 층'));
    expect(cand()!.className).toBe('cand');
    expect(abbr()).toBe('');
    fireEvent.click($('#add-term')!);
    await waitFor(() => expect(toastText()).toContain(SUS_ADD));
    expect(qRows()).toHaveLength(0);
    // 확인 → 담기 → 그 행 [고치기]: 같은 이름이어도 다시 확인
    fireEvent.click(cand()!);
    m.pickDom();
    fireEvent.click($('#add-term')!);
    await waitFor(() => expect(qRows()).toHaveLength(1));
    fireEvent.click($('#q-body [data-edit]')!);
    await waitFor(() => expect($<HTMLInputElement>('#tm-name')!.value).toBe('고객층'));
    await waitFor(() => expect(cand()).not.toBeNull());
    expect(cand()!.className).toBe('cand');
    expect(abbr()).toBe('');
    expect($('#tm-abbr-h')!.textContent).toBe(SUS_HELP);
  });

  it('[G6F5-05][BH-dictionary-220][BH-dictionary-221] 사전 문맥 없이 서버 미리 검사가 의심 분해를 주면 — 자동으로 채우지 않고 확인 전 담기를 막는다, 확인하면 채워 담는다', async () => {
    const m = mount(rulesCheckPort(null));
    name('고객층');
    await waitFor(() => expect(m.f.checks.some((c) => c.items.some((x) => x.key === '_tm' && x.name === '고객층'))).toBe(true));
    await waitFor(() => expect(cand()).not.toBeNull());
    expect(cand()!.className).toBe('cand');
    expect(cand()!.textContent).toContain('? 의심 · 1음절');
    expect(abbr()).toBe('');
    expect($('#tm-abbr-h')!.textContent).toBe(SUS_HELP);
    m.pickDom();
    fireEvent.click($('#add-term')!);
    await waitFor(() => expect(toastText()).toContain(SUS_ADD));
    expect(qRows()).toHaveLength(0);
    // 분해 결과를 눌러 확인 → 그 약어로 채우고 담을 수 있다
    fireEvent.click(cand()!);
    await waitFor(() => expect(abbr()).toBe('CUST_FLR'));
    expect(cand()!.className).toBe('cand on');
    fireEvent.click($('#add-term')!);
    await waitFor(() => expect(qRows()).toHaveLength(1));
    expect(qRows()[0]!.textContent).toContain('CUST_FLR');
  });

  it('[G6F5-R1-04][BH-dictionary-220] 폼에 같은 이름을 확인해 둔 채 바구니 행을 [고치기]로 불러오면 — 이름이 같아도 확인값을 초기화한다', async () => {
    const m = mount(rulesCheckPort({ dict: DICT }));
    name('고객층');
    await waitFor(() => expect(cand()).not.toBeNull());
    fireEvent.click(cand()!);
    m.pickDom();
    fireEvent.click($('#add-term')!);
    await waitFor(() => expect(qRows()).toHaveLength(1));
    // 같은 이름을 다시 입력해 확인해 둔다 → 그 상태에서 담긴 행을 [고치기]
    name('고객층');
    await waitFor(() => expect(cand()).not.toBeNull());
    fireEvent.click(cand()!);
    expect(cand()!.className).toBe('cand on');
    expect(abbr()).toBe('CUST_FLR');
    fireEvent.click($('#q-body [data-edit]')!);
    await waitFor(() => expect(qRows()).toHaveLength(0));
    expect($<HTMLInputElement>('#tm-name')!.value).toBe('고객층');
    // 이름이 같아도 분석을 새로 시작한다(G6F5-R3-02) — 그 사이는 ‘분석 중…’이고 담지 않는다
    expect($('#tm-n')!.textContent).toBe('분석 중…');
    await waitFor(() => expect(cand()).not.toBeNull());
    expect(cand()!.className).toBe('cand');
    expect($('#tm-abbr-h')!.textContent).toBe(SUS_HELP);
    fireEvent.click($('#add-term')!);
    await waitFor(() => expect(toastText()).toContain(SUS_ADD));
    expect(qRows()).toHaveLength(0);
  });

  it('[G6F5-R1-05][BH-dictionary-221] 사전 문맥 없이 지금 이름의 서버 분해가 아직 오지 않았으면 — 담기를 막고, 의심 분해가 오면 확인 전까지 계속 막는다', async () => {
    const m = mount(rulesCheckPort(null));
    // 이름 분해(_tm) 응답을 늦춘다 — 풀기 전에는 오지 않는다
    let release: () => void = () => undefined;
    const held = new Promise<void>((r) => (release = r));
    const base = m.f.check!;
    m.f.check = async (body) => {
      if (body.items.some((x) => x.key === '_tm')) await held;
      return base(body);
    };
    name('고객층');
    fireEvent.change($('#tm-abbr')!, { target: { value: 'CUST_FLR' } });
    m.pickDom();
    await waitFor(() => expect(m.f.checks.some((c) => c.items.some((x) => x.key === '_tm' && x.name === '고객층'))).toBe(true));
    fireEvent.click($('#add-term')!);
    await waitFor(() => expect(toastText()).toContain('분석이 끝나지 않았'));
    expect(qRows()).toHaveLength(0);
    // 의심 분해가 도착 — 확인 전에는 여전히 막는다
    release();
    await waitFor(() => expect(cand()).not.toBeNull());
    expect(cand()!.className).toBe('cand');
    fireEvent.click($('#add-term')!);
    await waitFor(() => expect(toastText()).toContain(SUS_ADD));
    expect(qRows()).toHaveLength(0);
  });

  it('[G6F5-R2-02][BH-dictionary-221] A 분석이 끝난 뒤 B를 요청하다 A로 돌아오면 — 새 A 응답 전에는 옛 A 결과로 담기를 풀지 않는다(요청 회차로 판정)', async () => {
    const m = mount(rulesCheckPort(null));
    // A(고객층) 첫 응답은 의심 아님 · 다시 요청한 A는 늦게 오고 의심 분해 · B는 오지 않는다
    let aCount = 0;
    let release: () => void = () => undefined;
    const held = new Promise<void>((r) => (release = r));
    const base = m.f.check!;
    m.f.check = async (body) => {
      const t = body.items.find((x) => x.key === '_tm');
      if (t?.name === '고객층') {
        aCount += 1;
        if (aCount === 1) return { status: 200, body: { policyVer: 1, blocking: false, results: [{ key: '_tm', problems: [], decomp: { ...DECOMP, sus: false } }] } };
        await held;
        return base(body);
      }
      if (t) await new Promise<void>(() => undefined);
      return base(body);
    };
    name('고객층');
    await waitFor(() => expect(abbr()).toBe('CUST_FLR'));
    name('고객');
    await waitFor(() => expect(m.f.checks.some((c) => c.items.some((x) => x.key === '_tm' && x.name === '고객'))).toBe(true));
    name('고객층');
    await waitFor(() => expect(aCount).toBe(2));
    fireEvent.change($('#tm-abbr')!, { target: { value: 'CUST_FLR' } });
    m.pickDom();
    fireEvent.click($('#add-term')!);
    await waitFor(() => expect(toastText()).toContain('분석이 끝나지 않았'));
    expect(qRows()).toHaveLength(0);
    // 새 A 응답(의심 분해)이 도착 — 확인 전에는 여전히 막는다
    release();
    await waitFor(() => expect(cand()).not.toBeNull());
    fireEvent.click($('#add-term')!);
    await waitFor(() => expect(toastText()).toContain(SUS_ADD));
    expect(qRows()).toHaveLength(0);
  });

  it('[G6F5-R3-02][BH-dictionary-221] 폼에 A를 분석해 둔 채 바구니 [고치기]로 B → A를 빠르게 불러오면 — 새 A 응답 전에는 옛 A 결과로 담기를 풀지 않는다', async () => {
    const m = mount(rulesCheckPort(null));
    // A(고객층)는 세 번째 요청부터 늦게 오고 의심 분해 · 그 전은 의심 아님. B(고객번호)는 의심 아님
    let aCount = 0;
    let release: () => void = () => undefined;
    const held = new Promise<void>((r) => (release = r));
    const base = m.f.check!;
    const plain = (decomp: typeof DECOMP) => ({ status: 200, body: { policyVer: 1, blocking: false, results: [{ key: '_tm', problems: [], decomp }] } });
    m.f.check = async (body) => {
      const t = body.items.find((x) => x.key === '_tm');
      if (t?.name === '고객번호') return plain({ ...DECOMP, sus: false, abbr: 'CUST_NO' });
      if (t?.name === '고객층') {
        aCount += 1;
        if (aCount < 3) return plain({ ...DECOMP, sus: false });
        await held;
      }
      return base(body);
    };
    const put = async (n: string, a: string) => {
      name(n);
      await waitFor(() => expect(abbr()).toBe(a));
      m.pickDom();
      fireEvent.click($('#add-term')!);
      await waitFor(() => expect(qRows().some((tr) => tr.textContent?.includes(n))).toBe(true));
    };
    await put('고객층', 'CUST_FLR');
    await put('고객번호', 'CUST_NO');
    expect(qRows()).toHaveLength(2);
    // 폼에 A를 다시 써서 분석(응답 받음)해 둔다
    name('고객층');
    await waitFor(() => expect(aCount).toBe(2));
    await waitFor(() => expect(abbr()).toBe('CUST_FLR'));
    const editOf = (n: string) => qRows().find((tr) => tr.textContent?.includes(n))!.querySelector<HTMLElement>('[data-edit]')!;
    // [고치기] B → 곧바로 [고치기] A
    fireEvent.click(editOf('고객번호'));
    await waitFor(() => expect($<HTMLInputElement>('#tm-name')!.value).toBe('고객번호'));
    fireEvent.click(editOf('고객층'));
    await waitFor(() => expect($<HTMLInputElement>('#tm-name')!.value).toBe('고객층'));
    fireEvent.click($('#add-term')!);
    await waitFor(() => expect(toastText()).toContain('분석이 끝나지 않았'));
    expect(qRows()).toHaveLength(0);
    // 새 A 요청이 나갔지만 아직 응답 전 — 여전히 막는다
    await waitFor(() => expect(aCount).toBe(3));
    fireEvent.click($('#add-term')!);
    expect(qRows()).toHaveLength(0);
    // 새 A 응답(의심 분해)이 도착 — 확인 전에는 막고, 확인하면 담긴다
    release();
    await waitFor(() => expect(cand()).not.toBeNull());
    expect(cand()!.className).toBe('cand');
    fireEvent.click($('#add-term')!);
    await waitFor(() => expect(toastText()).toContain(SUS_ADD));
    expect(qRows()).toHaveLength(0);
    fireEvent.click(cand()!);
    fireEvent.click($('#add-term')!);
    await waitFor(() => expect(qRows()).toHaveLength(1));
  });
});
