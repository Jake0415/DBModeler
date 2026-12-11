// @vitest-environment jsdom
// T-P2-G6F17 — 모델 화면 물리명 미리보기(BH-model-155 · PH-R03): 통합 보기의 이름 입력 칸 옆 ‘물리 → <분해한 약어>’(목업 model.html 577 · 589 · 1902 · 1903, app.js decompose 1641)
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { defaultCheckPolicy } from '@neodb/domain';
import type { DictCheckContext } from '@neodb/api-client';
import { renderApp, type Responder } from './render';
import { area, fakeCatalog, sys } from './catalogServer';
import { meOf } from './fixtures';
import { installFlowFakes, resetFlowSize, sampleSnapshot, useMemoryPort } from './modelFixtures';
import { NO_PHYS, physAbbr, physPreviewText } from '../src/pages/model/dict/physPreview';
import { applyIdentity } from '../src/session/sessionIdentity';

beforeAll(() => installFlowFakes());
let restores: Array<() => void> = [];
afterEach(() => {
  cleanup();
  resetFlowSize();
  restores.forEach((r) => r());
  restores = [];
  localStorage.clear();
});

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const $$ = (s: string) => [...document.querySelectorAll<HTMLElement>(s)];
const ERP = sys({ code: 'ERP', name: '통합ERP' });
const A1 = area({ id: 'a1', name: '인사관리', systemCode: 'ERP', version: { ver: 3, state: 'edit', baseVer: 2, rev: 1, work: null } });
const CTX_PATH = '/api/v1/dictionary/check-context';

const word = (name: string, abbr: string): DictCheckContext['dict'][number] => ({ id: `w-${abbr}`, kind: 'word', name, abbr, ver: 1, status: 'active' });
const ctxOf = (over: Partial<DictCheckContext> = {}): DictCheckContext => ({
  dict: [word('고객', 'CUST'), word('관리', 'MNG'), word('번호', 'NO')],
  open: [],
  policy: defaultCheckPolicy() as DictCheckContext['policy'],
  classes: [],
  groups: [],
  types: [],
  sysName: {},
  ...over,
});

type Ans = { status: number; body?: unknown };
type CtxAnswer = Ans | 'network' | Promise<Ans>;
function open(first: CtxAnswer, who = 'tmod') {
  let answer = first;
  const mp = useMemoryPort({ seed: sampleSnapshot() });
  restores.push(mp.restore);
  const f = fakeCatalog(meOf(who), [ERP], [A1]);
  const n = { ctx: 0 };
  const responder: Responder = (url, init) => {
    const u = new URL(url, 'http://x');
    // ?system= 이 붙은 조회는 도메인 보안 값(T-P3-803)이 읽는 것 — 여기서 세는 이름 미리보기 문맥이 아니다
    if (u.pathname !== CTX_PATH || u.searchParams.has('system')) return f.responder(url, init);
    n.ctx++;
    if (answer === 'network') throw new TypeError('Failed to fetch');
    return answer;
  };
  const view = renderApp('/model?area=a1', responder);
  return { n, control: mp.control, f, view, setAnswer: (a: CtxAnswer) => (answer = a) };
}
const ready = () => waitFor(() => expect($('#world .react-flow__node')).toBeTruthy());
const toMode = async (m: 'L' | 'A' | 'P') => {
  const seg = $<HTMLButtonElement>(`#lp button[data-v="${m}"]`)!;
  await waitFor(() => expect(seg.disabled).toBe(false));
  act(() => {
    fireEvent.click(seg);
  });
  await waitFor(() => expect(seg.getAttribute('aria-pressed')).toBe('true'));
};
const type = (inp: HTMLElement, value: string) =>
  act(() => {
    fireEvent.change(inp, { target: { value } });
  });
const newEntity = async () => {
  fireEvent.doubleClick($('.react-flow__pane')!);
  return waitFor(() => screen.getByRole('combobox', { name: '엔터티 이름' }));
};
const editAttr = async () => {
  fireEvent.doubleClick($('#n-e-ord [data-a="a-ono"]')!);
  return waitFor(() => screen.getByRole('combobox', { name: '속성 이름' }));
};
/** 입력 칸 옆 미리보기(목업 — 같은 머리 · 같은 행의 .pv) */
const pvOf = (inp: HTMLElement) => inp.closest('.nh, .ar')!.querySelector<HTMLElement>('.pv');
const OK = (): Ans => ({ status: 200, body: ctxOf() });
const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });

describe('분해 문구(순수 함수) — 목업 decompose(v).abbr', () => {
  const ctx = ctxOf();
  it('[BH-model-155] 사전 단어로 나뉘면 약어를 정책 구분자로 잇는다 · 앞뒤 공백은 뺀다', () => {
    expect(physAbbr('고객관리', ctx)).toBe('CUST_MNG');
    expect(physPreviewText('  고객관리번호 ', ctx)).toBe('물리 → CUST_MNG_NO');
    expect(physPreviewText('고객관리', ctxOf({ policy: { ...ctx.policy, naming: { ...ctx.policy.naming, sep: '' } } }))).toBe('물리 → CUSTMNG');
  });
  it('[BH-model-155] 미확인 조각은 한 묶음마다 ‘?’(목업 app.js 1641) — 글자를 그대로 옮기거나 임시 약어를 만들지 않는다', () => {
    expect(physPreviewText('고객가나다관리', ctx)).toBe('물리 → CUST_?_MNG');
    expect(physPreviewText('가나다', ctx)).toBe('물리 → ?');
    expect(physPreviewText('Abc고객', ctx)).toBe('물리 → ?_CUST');
  });
  it('[BH-model-155] 결재 중 신규 단어(승인 전)는 그 약어로 — 목업 decompose의 신청 중 단어', () => {
    const open = [{ doc: null, item: { kind: 'word', name: '배송', abbr: 'DLV', op: 'add' } }] as unknown as DictCheckContext['open'];
    expect(physPreviewText('고객배송', ctxOf({ open }))).toBe('물리 → CUST_DLV');
  });
  it('[BH-model-155] 값이 비었거나 문맥이 없으면 ‘물리명은 이름에서 만듭니다’ — 약어를 지어내지 않는다', () => {
    expect(NO_PHYS).toBe('물리명은 이름에서 만듭니다');
    expect(physPreviewText('', ctx)).toBe(NO_PHYS);
    expect(physPreviewText('   ', ctx)).toBe(NO_PHYS);
    expect(physPreviewText('고객관리', null)).toBe(NO_PHYS);
  });
});

describe('통합 보기 — 이름 입력 칸 옆 미리보기', () => {
  it('[BH-model-155] 새 엔터티: 비었으면 ‘물리명은 이름에서 만듭니다’ → 입력하면 ‘물리 → CUST_MNG’ · 입력마다 갱신 · aria-live="polite" · 문맥은 한 번만 읽는다', async () => {
    const { n } = open(OK());
    await ready();
    await toMode('A');
    const inp = await newEntity();
    const pv = pvOf(inp)!;
    expect(pv).toBeTruthy();
    expect(pv.getAttribute('aria-live')).toBe('polite');
    expect(pv.classList.contains('mono')).toBe(true);
    expect(pv.textContent).toBe('물리명은 이름에서 만듭니다');
    type(inp, '고객관리');
    await waitFor(() => expect(pvOf(inp)!.textContent).toBe('물리 → CUST_MNG'));
    type(inp, '고객관리번호');
    expect(pvOf(inp)!.textContent).toBe('물리 → CUST_MNG_NO');
    type(inp, '고객새말');
    expect(pvOf(inp)!.textContent).toBe('물리 → CUST_?');
    type(inp, '');
    expect(pvOf(inp)!.textContent).toBe('물리명은 이름에서 만듭니다');
    expect(n.ctx).toBe(1);
  });
  it('[BH-model-155] 속성 이름 입력 칸도 같은 미리보기(목업 577 · 1903) — 있는 속성은 지금 이름의 약어부터 · 다른 입력 칸을 열어도 문맥을 다시 읽지 않는다', async () => {
    const { n } = open(OK());
    await ready();
    await toMode('A');
    const inp = await editAttr();
    expect((inp as HTMLInputElement).value).toBe('주문번호');
    await waitFor(() => expect(pvOf(inp)!.textContent).toBe('물리 → ?_NO'));
    expect(pvOf(inp)!.getAttribute('aria-live')).toBe('polite');
    type(inp, '고객번호');
    expect(pvOf(inp)!.textContent).toBe('물리 → CUST_NO');
    type(inp, ' ');
    expect(pvOf(inp)!.textContent).toBe('물리명은 이름에서 만듭니다');
    fireEvent.keyDown(inp, { key: 'Escape' });
    const ent = await newEntity();
    type(ent, '고객');
    expect(pvOf(ent)!.textContent).toBe('물리 → CUST');
    expect(n.ctx).toBe(1);
  });
  it('[BH-model-155] 논리 · 물리 보기에서는 미리보기가 없고 문맥도 읽지 않는다(목업 589 mode === "A"일 때만)', async () => {
    const { n } = open(OK());
    await ready();
    const inp = await editAttr();
    type(inp, '고객번호');
    expect(pvOf(inp)).toBeNull();
    fireEvent.keyDown(inp, { key: 'Escape' });
    const ent = await newEntity();
    type(ent, '고객관리');
    expect(pvOf(ent)).toBeNull();
    fireEvent.keyDown(ent, { key: 'Escape' });
    await toMode('P');
    expect($('.pv')).toBeNull();
    expect(n.ctx).toBe(0);
  });
});

describe('수정 1 — 미리보기는 통합 보기 + 지금 편집할 수 있을 때만(TPG6F17-01)', () => {
  it('[TPG6F17-01][BH-model-155] 엔터티 이름 입력 중 서버 잠금 → 편집할 수 없게 된 그 순간 미리보기가 사라진다', async () => {
    const { control } = open(OK());
    await ready();
    await toMode('A');
    const inp = await newEntity();
    type(inp, '고객관리');
    await waitFor(() => expect(pvOf(inp)!.textContent).toBe('물리 → CUST_MNG'));
    act(() => control.lock('stale-tab'));
    await waitFor(() => expect($('.pv')).toBeNull());
  });
  it('[TPG6F17-01][BH-model-155] 속성 이름 입력 중 서버 잠금 → 미리보기가 사라진다', async () => {
    const { control } = open(OK());
    await ready();
    await toMode('A');
    const inp = await editAttr();
    type(inp, '고객번호');
    await waitFor(() => expect(pvOf(inp)!.textContent).toBe('물리 → CUST_NO'));
    act(() => control.lock('stale-tab'));
    await waitFor(() => expect($('.pv')).toBeNull());
  });
});

describe('문맥을 못 읽으면 약어를 지어내지 않는다', () => {
  it('[BH-model-155] 403(dict.request 없음): 입력해도 ‘물리명은 이름에서 만듭니다’ 그대로 · 다른 입력 칸을 열어도 또 부르지 않는다', async () => {
    const { n } = open({ status: 403, body: { code: 'FORBIDDEN', message: '권한이 없습니다', detail: { perm: 'dict.request' } } });
    await ready();
    await toMode('A');
    const inp = await newEntity();
    type(inp, '고객관리');
    await waitFor(() => expect(n.ctx).toBe(1));
    await settle();
    expect(pvOf(inp)!.textContent).toBe('물리명은 이름에서 만듭니다');
    fireEvent.keyDown(inp, { key: 'Escape' });
    const attr = await editAttr();
    type(attr, '고객번호');
    await settle();
    expect($$('.pv').map((x) => x.textContent)).toEqual(['물리명은 이름에서 만듭니다']);
    expect(n.ctx).toBe(1);
  });
  it('[BH-model-155] 네트워크 실패 · 500: 그대로 ‘물리명은 이름에서 만듭니다’', async () => {
    for (const answer of ['network', { status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } }] as const) {
      const { n } = open(answer);
      await ready();
      await toMode('A');
      const inp = await newEntity();
      type(inp, '고객관리');
      await waitFor(() => expect(n.ctx).toBeGreaterThan(0));
      await settle();
      expect(pvOf(inp)!.textContent).toBe('물리명은 이름에서 만듭니다');
      cleanup();
    }
  });
  it('[BH-model-155] 아직 읽는 중: ‘물리명은 이름에서 만듭니다’ → 문맥이 오면 지금 입력값의 약어로 바뀐다', async () => {
    let done!: (v: Ans) => void;
    open(new Promise<Ans>((r) => (done = r)));
    await ready();
    await toMode('A');
    const inp = await newEntity();
    type(inp, '고객관리');
    expect(pvOf(inp)!.textContent).toBe('물리명은 이름에서 만듭니다');
    await act(async () => {
      done(OK());
      await Promise.resolve();
    });
    await waitFor(() => expect(pvOf(inp)!.textContent).toBe('물리 → CUST_MNG'));
  });
});

describe('F-727 ① 계정 전환(D-056) — 문맥 캐시는 계정 epoch별', () => {
  it('[F-727][BH-model-155][D-056] 앞 계정의 403 기억을 새 계정이 쓰지 않는다 — 전환 뒤 새 문맥을 다시 조회해 미리보기', async () => {
    const { n, f, view, setAnswer } = open({ status: 403, body: { code: 'FORBIDDEN', message: '권한이 없습니다', detail: { perm: 'dict.request' } } });
    await ready();
    await toMode('A');
    const inp = await newEntity();
    type(inp, '고객관리');
    await waitFor(() => expect(n.ctx).toBe(1));
    await settle();
    expect(pvOf(inp)!.textContent).toBe('물리명은 이름에서 만듭니다');
    fireEvent.keyDown(inp, { key: 'Escape' });
    // 다른 계정으로 바뀜(같은 탭 — /auth/me 정체가 달라짐)
    setAnswer(OK());
    f.me = meOf('tmodin');
    act(() => {
      applyIdentity(view.queryClient, meOf('tmodin'));
    });
    await ready();
    await toMode('A');
    const again = await newEntity();
    type(again, '고객관리');
    await waitFor(() => expect(n.ctx).toBe(2));
    await waitFor(() => expect(pvOf(again)!.textContent).toBe('물리 → CUST_MNG'));
  });
  it('[F-727][D-056] 앞 계정이 읽은 문맥도 새 계정에서 다시 조회한다(같은 epoch 캐시를 쓰지 않음)', async () => {
    const { n, f, view, setAnswer } = open(OK());
    await ready();
    await toMode('A');
    const inp = await newEntity();
    type(inp, '고객관리');
    await waitFor(() => expect(pvOf(inp)!.textContent).toBe('물리 → CUST_MNG'));
    expect(n.ctx).toBe(1);
    fireEvent.keyDown(inp, { key: 'Escape' });
    // 새 계정은 사전 신청 권한 없음(403) — 앞 계정의 문맥으로 약어를 만들면 안 된다
    setAnswer({ status: 403, body: { code: 'FORBIDDEN', message: '권한이 없습니다', detail: { perm: 'dict.request' } } });
    f.me = meOf('tmodin');
    act(() => {
      applyIdentity(view.queryClient, meOf('tmodin'));
    });
    await ready();
    await toMode('A');
    const again = await newEntity();
    type(again, '고객관리');
    await waitFor(() => expect(n.ctx).toBe(2));
    await settle();
    expect(pvOf(again)!.textContent).toBe('물리명은 이름에서 만듭니다');
  });
});
