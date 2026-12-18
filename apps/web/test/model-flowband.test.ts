// @vitest-environment jsdom
// 모델 화면 ‘처음 표준화’ 진행 띠(BH-model-472 · 474 · 492 — T-P2-705f). 목업 app.js flowBand(here = 'model') 1875 ~ 1897줄 · model.html 485 · 1490 · 1491줄.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { StdJudgeCounts } from '@neodb/domain';
import { renderApp } from './render';
import { area, fakeCatalog, sys } from './catalogServer';
import { meOf } from './fixtures';
import { installFlowFakes, resetFlowSize, sampleSnapshot, useMemoryPort } from './modelFixtures';
import { modelBandSteps, type ModelBandInput } from '../src/pages/model/flowBand';

beforeAll(() => installFlowFakes());
let restores: Array<() => void> = [];
afterEach(() => {
  cleanup();
  resetFlowSize();
  restores.forEach((r) => r());
  restores = [];
  localStorage.clear();
  vi.useRealTimers();
});

const C0 = { ok: 0, okapply: 0, comb: 0, req: 0, unreg: 0, rule: 0, ex: 0, na: 0 };
function counts(o: Partial<typeof C0> & { done?: number } = {}): StdJudgeCounts {
  const c = { ...C0, ...o };
  const total = Object.values(c).reduce((k, n) => k + n, 0);
  return { ...c, total, done: o.done ?? 0, todo: c.okapply + c.comb + c.unreg + c.rule, left: c.comb + c.unreg + c.rule };
}
const base = (o: Partial<ModelBandInput> = {}): ModelBandInput => ({ area: 'a1', state: 'edit', counts: counts(), ents: 3, attrs: 5, block: 0, warn: 0, noRole: false, noSubmit: false, ...o });

describe('띠 단계(modelBandSteps — 목업 here = model)', () => {
  it('[BH-model-472] 숫자 이름은 표준 맞추기 칩과 같고 끝난 단계는 done · 지금 단계만 cur', () => {
    const b = modelBandSteps(base({ counts: counts({ okapply: 2, comb: 1, unreg: 1, rule: 1, req: 3 }) }));
    expect(b.cur).toBe(2);
    expect(b.steps.map((s) => s.state)).toEqual(['done', 'cur', 'todo', 'todo']);
    expect(b.steps.map((s) => s.text)).toEqual(['엔터티 3 · 속성 5', '사전에 있음 2', '조합 가능 1 · 미등록 단어 · 기준 위반 2 · 신청 중 3', '막음 0']);
    expect(b.steps[1]!.acts).toEqual([{ t: 'btn', href: '/standardize?area=a1&f=todo', label: '표준 맞추기', primary: true }]);
  });
  it('[BH-model-472] 엔터티 0 = ① — 캔버스 가운데 [모델 엑셀로 시작] 안내(모델 화면은 버튼 아님)', () => {
    const b = modelBandSteps(base({ ents: 0, attrs: 0 }));
    expect(b.cur).toBe(1);
    expect(b.steps[0]!.text).toBe('아직 엔터티가 없습니다');
    expect(b.steps[0]!.acts).toEqual([{ t: 'note', text: '캔버스 가운데 [모델 엑셀로 시작]에서 시작합니다' }]);
  });
  it('[BH-model-474] ③ [용어 자동분석] = term-wizard?from=model · 기준 위반뿐이면 [검수 기준 위반 보기] · 승인 n건 링크', () => {
    const b = modelBandSteps(base({ counts: counts({ comb: 2, done: 1 }) }));
    expect(b.cur).toBe(3);
    expect(b.steps[2]!.acts).toEqual([
      { t: 'note', text: '승인 1건 반영 가능 — ', link: { href: '/standardize?area=a1&f=todo', label: '표준 맞추기에서 반영' } },
      { t: 'btn', href: '/term-wizard?area=a1&from=model', label: '용어 자동분석', primary: true },
    ]);
    const r = modelBandSteps(base({ counts: counts({ rule: 2 }) }));
    expect(r.steps[2]!.acts).toEqual([{ t: 'btn', href: '/standardize?area=a1&f=rule', label: '검수 기준 위반 보기', primary: true }]);
  });
  it('[BH-model-474] ④ 막음 0 = [모델 검증 · 확정 신청](check=1) · 막음이 있으면 [모델 검증] + ‘모델 검증 막음 n’ · 경고 수', () => {
    const ok = modelBandSteps(base({ warn: 2 }));
    expect(ok.cur).toBe(4);
    expect(ok.steps[3]!.text).toBe('막음 0 · 경고 2');
    expect(ok.steps[3]!.acts).toEqual([{ t: 'btn', href: '/model?area=a1&check=1', label: '모델 검증 · 확정 신청', primary: true }]);
    const bl = modelBandSteps(base({ block: 3 }));
    expect(bl.steps[3]!.text).toBe('모델 검증 막음 3');
    expect(bl.steps[3]!.acts).toEqual([{ t: 'btn', href: '/model?area=a1&check=1', label: '모델 검증', primary: true }]);
    expect(modelBandSteps(base({ noSubmit: true })).steps[3]!.acts[0]).toMatchObject({ label: '모델 검증' });
  });
  it('[BH-model-492] 편집 권한 없음 = 버튼 없이 ‘모델러가 처리할 단계’ · ④는 [모델 검증 보기] 링크만', () => {
    for (const [c, ents, k] of [
      [counts(), 0, 0],
      [counts({ okapply: 1 }), 3, 1],
      [counts({ comb: 1 }), 3, 2],
    ] as const) {
      const b = modelBandSteps(base({ counts: c, ents, noRole: true, noSubmit: true }));
      expect(b.steps[k]!.acts).toEqual([{ t: 'note', text: '모델러가 처리할 단계' }]);
    }
    const b4 = modelBandSteps(base({ noRole: true, noSubmit: true }));
    expect(b4.steps[3]!.acts).toEqual([{ t: 'note', text: '', link: { href: '/model?area=a1&check=1', label: '모델 검증 보기' } }]);
  });
  it('[BH-model-492] 모델러인데 결재 중 = 흐린 버튼 + 이유 · ④ [모델 검증 보기] 옆 흐린 [확정 신청](신청 권한 있을 때만)', () => {
    const b = modelBandSteps(base({ state: 'review' }));
    expect(b.why).toBe('확정 결재 중이라 지금은 바꿀 수 없습니다');
    expect(b.steps[3]!.text).toBe('확정 결재 중');
    expect(b.steps[3]!.acts).toEqual([{ t: 'note', text: '', link: { href: '/model?area=a1&check=1', label: '모델 검증 보기' } }, { t: 'dim', label: '확정 신청' }]);
    expect(modelBandSteps(base({ state: 'review', noSubmit: true })).steps[3]!.acts).toHaveLength(1);
    const c2 = modelBandSteps(base({ state: 'confirmed', counts: counts({ okapply: 1 }) }));
    expect(c2.why).toBe('확정본입니다 — 다음 작업 버전에서 이어갑니다');
    expect(c2.steps[1]!.acts).toEqual([{ t: 'dim', label: '표준 맞추기' }]);
  });
});

/* ---------- 화면 ---------- */
const ERP = sys({ code: 'ERP', name: '통합ERP' });
/** 한 번도 확정되지 않은 영역(baseVer 없음 · 작업 중) */
const NEW = area({ id: 'a1', name: '인사관리', systemCode: 'ERP', version: { ver: 3, state: 'edit', baseVer: null, rev: 1, work: null } });
const OLD = area({ id: 'a1', name: '인사관리', systemCode: 'ERP', version: { ver: 3, state: 'edit', baseVer: 2, rev: 1, work: null } });

type VerRow = { ver: number; state: 'edit' | 'review' | 'confirmed'; baseVer: number | null; rev: number; freeze: null; snapshot: null; docId: null };
const vrow = (o: Partial<VerRow> = {}): VerRow => ({ ver: 3, state: 'edit', baseVer: null, rev: 1, freeze: null, snapshot: null, docId: null, ...o });

function open(
  path: string,
  who = 'tmod',
  o: {
    areas?: ReturnType<typeof area>[]; std?: StdJudgeCounts; stdState?: string; stale?: boolean; versions?: { items: VerRow[]; latestConfirmed: number | null }; versionsHold?: Promise<void>; seed?: ReturnType<typeof sampleSnapshot>;
    /** 띠 판정 머리 조회(limit=1)의 앞 응답들 — 상태 코드면 그 오류, 'net'이면 네트워크 실패(fetch 던짐). 다 쓰면 정상 응답 */
    headFails?: Array<number | 'net'>;
    /** 띠 판정 머리 응답을 잡아 둘 문 — 버전마다(값은 응답을 만든 뒤 · 보내기 전에 기다린다) */
    headGate?: (ver: number) => Promise<void> | undefined;
  } = {},
) {
  const mp = useMemoryPort({ seed: o.seed ?? sampleSnapshot() });
  restores.push(mp.restore);
  const f = fakeCatalog(meOf(who), [ERP], o.areas ?? [NEW]);
  const stdCalls: string[] = [];
  /** 판정 머리 — 시험이 바꾸면 다음 조회부터 */
  const std = { state: o.stdState ?? 'fresh', counts: o.std ?? counts({ okapply: 2 }), stale: o.stale ?? false };
  const responder: typeof f.responder = async (url, init) => {
    const u = new URL(url, 'http://x');
    if (/^\/api\/v1\/areas\/[^/]+\/versions\/\d+\/std-align$/.test(u.pathname)) {
      stdCalls.push(u.pathname + u.search);
      const fail = u.search === '?limit=1' ? o.headFails?.shift() : undefined;
      if (fail === 'net') throw new TypeError('Failed to fetch');
      if (fail !== undefined) return { status: fail, body: { code: fail === 403 ? 'FORBIDDEN' : 'SERVER_UNAVAILABLE', message: 'x' } };
      const head ={ state: std.state, basis: null, counts: std.counts, builtAt: '2026-12-08T00:00:00Z', stale: std.stale };
      const gate = u.search === '?limit=1' ? o.headGate?.(Number(u.pathname.split('/')[6])) : undefined;
      if (gate) await gate;
      return { status: 200, body: { head, items: [], nextCursor: null, import: null } };
    }
    // 버전 목록(열람 판정 — useSnapView) — 기본: 확정한 적 없는 v3 작업 중
    if (/^\/api\/v1\/areas\/[^/]+\/versions$/.test(u.pathname)) {
      if (o.versionsHold) await o.versionsHold;
      return { status: 200, body: o.versions ?? { items: [vrow()], latestConfirmed: null } };
    }
    if (/^\/api\/v1\/areas\/[^/]+\/versions\/\d+\/snapshot$/.test(u.pathname)) return { status: 404, body: { code: 'NOT_FOUND', message: 'x' } };
    return f.responder(url, init);
  };
  const view = renderApp(path, responder);
  return { stdCalls, std, control: mp.control, f, view };
}
const band = () => waitFor(() => {
  const el = document.querySelector<HTMLElement>('.flowband');
  if (!el) throw new Error('띠 없음');
  return el;
});
const loc = () => screen.getByTestId('location').textContent;

describe('모델 화면 진행 띠', () => {
  it('[BH-model-472] 한 번도 확정되지 않은 영역 = 머리 아래 띠 — ① 엔터티 · 속성 수(모델 기준) · ② 사전에 있음(표준 맞추기 판정 수)', async () => {
    const { stdCalls } = open('/model?area=a1');
    const b = await band();
    await waitFor(() => expect(b.textContent).toContain('사전에 있음 2'));
    const lis = [...b.querySelectorAll('ol > li')];
    expect(lis.map((li) => li.className)).toEqual(['done', 'cur', 'todo', 'todo']);
    expect(lis[0]!.textContent).toContain('엔터티 3 · 속성 5');
    expect(within(b).getByRole('link', { name: '표준 맞추기' }).getAttribute('href')).toBe('/standardize?area=a1&f=todo');
    // G6F02: 모델 검증의 표준 판정 입력(limit=500)도 같은 주소를 읽는다 — 띠의 머리 읽기(limit=1)가 있는지만 본다(순서 무관)
    expect(stdCalls).toContain('/api/v1/areas/a1/versions/3/std-align?limit=1');
    // 머리(compbar) 다음 · 캔버스 앞
    expect(document.querySelector('.compbar')!.nextElementSibling!.contains(b)).toBe(true);
  });
  it('[BH-model-472] 확정본 기준 영역(baseVer 있음)에는 띠가 없다', async () => {
    open('/model?area=a1', 'tmod', { areas: [OLD] });
    await waitFor(() => expect(document.querySelector('#cv')).toBeTruthy());
    await new Promise((r) => setTimeout(r, 50));
    expect(document.querySelector('.flowband')).toBeNull();
  });
  it('[BH-model-474] ② [표준 맞추기] = standardize?area&f=todo로 이동', async () => {
    open('/model?area=a1');
    const b = await band();
    fireEvent.click(await within(b).findByRole('link', { name: '표준 맞추기' }));
    await waitFor(() => expect(loc()).toBe('/standardize?area=a1&f=todo'));
  });
  it('[BH-model-474] ④ [모델 검증 · 확정 신청] = 이 화면에서 모델 검증 패널이 열림', async () => {
    open('/model?area=a1', 'tmod', { std: counts({ ok: 5 }) });
    const b = await band();
    const go = await within(b).findByRole('link', { name: /^모델 검증/ });
    expect(go.getAttribute('href')).toBe('/model?area=a1&check=1');
    fireEvent.click(go);
    await waitFor(() => expect(document.querySelector('#pn-check')).toBeTruthy());
    expect(loc()).toBe('/model?area=a1');
  });
  it('[BH-model-492] 조회 전용(tview) = 단계 버튼 없이 ‘모델러가 처리할 단계’', async () => {
    open('/model?area=a1', 'tview');
    const b = await band();
    await waitFor(() => expect(b.textContent).toContain('모델러가 처리할 단계'));
    expect(within(b).queryByRole('link', { name: '표준 맞추기' })).toBeNull();
  });
  it('[BH-model-472] [닫기] = 이 영역에서 띠가 사라지고 다시 열어도 없다', async () => {
    open('/model?area=a1');
    const b = await band();
    fireEvent.click(within(b).getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(document.querySelector('.flowband')).toBeNull());
    expect(JSON.parse(localStorage.getItem('neodb-flow-off-tmod') ?? '{}')).toEqual({ a1: 1 });
  });
  it('[BH-model-472] 판정을 만드는 중(building)이면 띠를 그리지 않는다(숫자를 모름)', async () => {
    open('/model?area=a1', 'tmod', { stdState: 'building' });
    await waitFor(() => expect(document.querySelector('#cv')).toBeTruthy());
    await new Promise((r) => setTimeout(r, 50));
    expect(document.querySelector('.flowband')).toBeNull();
  });
});

describe('수정 1 — 리뷰 TP705f-01 · 02 · 03', () => {
  const renameAttr = (control: ReturnType<typeof open>['control'], name: string) =>
    act(() =>
      control.remote((d) => {
        const attrs = (d.getMap('entities').get('e-cust') as import('yjs').Map<unknown>).get('attrs') as import('yjs').Map<import('yjs').Map<unknown>>;
        attrs.get('a-amt')!.set('name', name);
      }),
    );
  it('[TP705f-01][BH-model-472] 판정이 끝난 뒤 이름을 바꾸면(서버 반영) 판정 머리를 다시 읽어 ② · ③ 건수와 지금 단계를 바꾼다', async () => {
    const { std, control, stdCalls } = open('/model?area=a1');
    const b = await band();
    await waitFor(() => expect(b.textContent).toContain('사전에 있음 2'));
    // 띠의 판정 머리 조회(limit=1)만 센다 — 트리 ‘표준 용어’ 묶음도 같은 std-align 목록을 읽는다(BH-model-389 · 390)
    const heads = () => stdCalls.filter((c) => c.endsWith('std-align?limit=1')).length;
    const n = heads();
    std.counts = counts({ comb: 1 });
    renameAttr(control, '누적합계금액');
    await waitFor(() => expect(document.querySelector('.flowband')!.textContent).toContain('조합 가능 1'), { timeout: 3000 });
    expect([...document.querySelectorAll('.flowband ol > li')].map((li) => li.className)).toEqual(['done', 'done', 'cur', 'todo']);
    expect(heads()).toBe(n + 1);
  });
  it('[TP705f-01][BH-model-472] 첫 응답이 stale이면 다시 읽어 새 수로 바꾼다(표준 맞추기 목록과 같은 규칙)', async () => {
    const { std } = open('/model?area=a1', 'tmod', { stale: true });
    const b = await band();
    await waitFor(() => expect(b.textContent).toContain('사전에 있음 2'));
    std.counts = counts({ ok: 5 });
    std.stale = false;
    await waitFor(() => expect(document.querySelector('.flowband')!.textContent).toContain('사전에 있음 0'), { timeout: 5000 });
  }, 10000);
  it('[TP705f-02][BH-model-498] 띠에 주 버튼이 보이면 머리 [확정 신청]은 보조 — 띠를 닫으면 주 버튼으로 돌아온다', async () => {
    open('/model?area=a1');
    const b = await band();
    await within(b).findByRole('link', { name: '표준 맞추기' });
    await waitFor(() => expect(document.querySelector('#confirm-btn')).toBeTruthy());
    await waitFor(() => expect(document.querySelector('#confirm-btn')!.className).not.toContain('primary'));
    fireEvent.click(within(b).getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(document.querySelector('#confirm-btn')!.className).toContain('primary'));
  });
  it('[TP705f-02][BH-model-498] 조회 전용(띠에 주 버튼 없음)이면 띠가 머리 버튼을 바꾸지 않는다 — 띠 버튼이 주 버튼일 때만', async () => {
    open('/model?area=a1', 'tmod', { std: counts({ ok: 5 }) });
    const b = await band();
    const go = await within(b).findByRole('link', { name: /^모델 검증/ });
    expect(go.className).toContain('primary');
    await waitFor(() => expect(document.querySelector('#confirm-btn')!.className).not.toContain('primary'));
  });
  it('[TP705f-03] 첫 결재 중 제출본을 볼 수 없어 빈 문서로 열리면(reviewHidden · 확정본 없음) 띠를 그리지 않는다', async () => {
    const RV = area({ id: 'a1', name: '인사관리', systemCode: 'ERP', version: { ver: 3, state: 'review', baseVer: null, rev: 1, work: null } });
    open('/model?area=a1', 'tmod', { areas: [RV], versions: { items: [vrow({ state: 'review' })], latestConfirmed: null } });
    await waitFor(() => expect(document.querySelector('#cv-start') ?? document.querySelector('#world')).toBeTruthy());
    await new Promise((r) => setTimeout(r, 150));
    expect(document.querySelector('.flowband')).toBeNull();
  });
  it('[F-669][BH-model-492] 실시간 결재 잠금(세션 lock review)이 오면 버전 목록 재조회 전이라도 띠 단추는 흐리게 + 이유', async () => {
    const { control } = open('/model?area=a1');
    const b = await band();
    const link = await within(b).findByRole('link', { name: '표준 맞추기' });
    expect(link.getAttribute('aria-disabled')).toBeNull();
    // 버전 목록은 여전히 작업 중(edit) — 세션 잠금만 도착
    act(() => control.lock('review', 3));
    await waitFor(() => expect(within(document.querySelector<HTMLElement>('.flowband')!).getByRole('link', { name: '표준 맞추기' }).getAttribute('aria-disabled')).toBe('true'));
    expect(document.querySelector('.flowband')!.textContent).toContain('확정 결재 중');
  });
  it('[F-669][BH-model-492] 실시간 확정 잠금(confirmed)도 띠에 먼저 — 확정본은 띠를 그리지 않으므로(bandShown) 활성 단추가 남지 않는다', async () => {
    const { control } = open('/model?area=a1');
    const b = await band();
    await within(b).findByRole('link', { name: '표준 맞추기' });
    act(() => control.lock('confirmed', 3));
    await waitFor(() => expect(document.querySelector('.flowband')).toBeNull());
  });
  it('[TP705f-03] 열람 판정(버전 목록)을 기다리는 동안은 띠가 없고, 판정이 끝나면(작업본) 나온다', async () => {
    let go!: () => void;
    const hold = new Promise<void>((r) => (go = r));
    open('/model?area=a1', 'tmod', { versionsHold: hold });
    await waitFor(() => expect(document.querySelector('#cv')).toBeTruthy());
    await new Promise((r) => setTimeout(r, 100));
    expect(document.querySelector('.flowband')).toBeNull();
    go();
    await band();
  });
});

describe('check=1', () => {
  it('[BH-model-474] 다른 화면에서 model?area&check=1로 오면 모델 검증 패널이 열린다(목업 1491줄 — 주소는 그대로)', async () => {
    open('/model?area=a1&check=1', 'tmod', { areas: [OLD] });
    await waitFor(() => expect(document.querySelector('#pn-check')).toBeTruthy());
    expect(loc()).toBe('/model?area=a1&check=1');
  });
  it('[F-670][BH-model-474] check=1로 연 검증 패널을 닫은 뒤 같은 주소에서 편집기가 다시 열려도(버전 바뀜) 패널이 다시 열리지 않는다', async () => {
    const { f, view } = open('/model?area=a1&check=1', 'tmod', { areas: [OLD], versions: { items: [vrow({ ver: 4 }), vrow({ ver: 3, state: 'confirmed' })], latestConfirmed: 3 } });
    await waitFor(() => expect(document.querySelector('#pn-check')).toBeTruthy());
    const world = document.querySelector('#cv');
    fireEvent.click(within(document.querySelector<HTMLElement>('#pn-check')!).getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(document.querySelector('#pn-check')).toBeNull());
    // 서버 버전이 바뀜(v3 → v4) — 편집기(ModelEditor)를 새로 연다
    f.areas[0]!.version = { ...f.areas[0]!.version, ver: 4 };
    await act(async () => {
      await view.queryClient.invalidateQueries();
    });
    await waitFor(() => expect(document.querySelector('#cv')).toBeTruthy());
    await waitFor(() => expect(document.querySelector('#cv')).not.toBe(world));
    await new Promise((r) => setTimeout(r, 100));
    expect(loc()).toBe('/model?area=a1&check=1');
    expect(document.querySelector('#pn-check')).toBeNull();
  });
  it('[BH-model-474] check 없이 열면 모델 검증 패널은 닫혀 있다', async () => {
    open('/model?area=a1', 'tmod', { areas: [OLD] });
    await waitFor(() => expect(document.querySelector('#cv')).toBeTruthy());
    await new Promise((r) => setTimeout(r, 50));
    expect(document.querySelector('#pn-check')).toBeNull();
  });
});

// T-P6-G6R3 항목 2(G6 1회차 s18-first-standardize:822 — 띠가 끝내 숨음 후보): 일시 오류는 같은 화면에서 다시 읽고, 진행 중(building · stale)이면 30초가 넘어도 다시 읽는다
describe('판정 머리 다시 읽기 — 일시 오류 · 오래 걸리는 판정(T-P6-G6R3)', () => {
  const heads = (calls: string[]) => calls.filter((c) => c.endsWith('std-align?limit=1')).length;
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

  it('[BH-model-472] 첫 조회가 503(요청 마감 등)이면 같은 화면에서 다시 읽어 띠를 보인다', async () => {
    const { stdCalls } = open('/model?area=a1', 'tmod', { headFails: [503] });
    await waitFor(() => expect(document.querySelector('.flowband')?.textContent).toContain('사전에 있음 2'), { timeout: 4000 });
    expect(heads(stdCalls)).toBe(2);
  }, 10000);

  it('[BH-model-472] 첫 조회가 네트워크 실패면 같은 화면에서 다시 읽어 띠를 보인다', async () => {
    const { stdCalls } = open('/model?area=a1', 'tmod', { headFails: ['net'] });
    await waitFor(() => expect(document.querySelector('.flowband')?.textContent).toContain('사전에 있음 2'), { timeout: 4000 });
    expect(heads(stdCalls)).toBe(2);
  }, 10000);

  it('[BH-model-472] 권한 오류(403)는 다시 읽지 않는다 — 띠 없음', async () => {
    const { stdCalls } = open('/model?area=a1', 'tmod', { headFails: [403, 403, 403] });
    await waitFor(() => expect(heads(stdCalls)).toBe(1));
    await sleep(2500);
    expect(heads(stdCalls)).toBe(1);
    expect(document.querySelector('.flowband')).toBeNull();
  }, 10000);

  it('[BH-model-472] 다시 읽기를 기다리는 중에 화면을 닫으면 더 읽지 않는다', async () => {
    const { stdCalls, view } = open('/model?area=a1', 'tmod', { headFails: [503, 503, 503, 503] });
    await waitFor(() => expect(heads(stdCalls)).toBe(1));
    view.unmount();
    await sleep(2500);
    expect(heads(stdCalls)).toBe(1);
  }, 10000);

  it('[BH-model-472] 판정을 만드는 중(building)이 30초를 넘어도 계속 다시 읽어, 끝나면 같은 화면에 띠가 나온다', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    const { std, stdCalls } = open('/model?area=a1', 'tmod', { stdState: 'building' });
    await waitFor(() => expect(heads(stdCalls)).toBe(1));
    for (let i = 0; i < 45; i++) await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(document.querySelector('.flowband')).toBeNull();
    const n = heads(stdCalls);
    expect(n, '빠른 다시 읽기(3초 × 10번 = 30초)를 넘어서도 읽었다').toBeGreaterThan(11);
    std.state = 'fresh';
    for (let i = 0; i < 15 && !document.querySelector('.flowband'); i++) await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(heads(stdCalls)).toBeGreaterThan(n);
    expect(document.querySelector('.flowband')?.textContent).toContain('사전에 있음 2');
  }, 20000);

  // TP6G6R3-02: [닫기]가 조회를 끄고(enabled false) 띠를 숨겨도 관찰자는 남는다 — 이미 예약된 다시 읽기(재시도)가 닫은 뒤 요청을 보내면 안 된다
  it('[BH-model-472] stale 다시 읽기가 503을 받아 재시도를 기다리는 중 [닫기]를 누르면 더 읽지 않는다', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    const fails: Array<number | 'net'> = [];
    const { stdCalls } = open('/model?area=a1', 'tmod', { stale: true, headFails: fails });
    const b = await band();
    await waitFor(() => expect(b.textContent).toContain('사전에 있음 2'));
    fails.push(503, 503, 503, 503, 503, 503);
    const n0 = heads(stdCalls);
    // stale 다시 읽기(3초) 한 번이 503 — 재시도(1초 뒤)를 기다리는 중
    for (let i = 0; i < 5 && heads(stdCalls) === n0; i++) await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(heads(stdCalls)).toBe(n0 + 1);
    expect(document.querySelector('.flowband'), '재시도 중에도 앞 수로 띠는 보인다').toBeTruthy();
    fireEvent.click(within(document.querySelector<HTMLElement>('.flowband')!).getByRole('button', { name: '닫기' }));
    expect(document.querySelector('.flowband')).toBeNull();
    const n1 = heads(stdCalls);
    for (let i = 0; i < 40; i++) await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(heads(stdCalls), '닫은 뒤 40초 동안 판정 머리 요청이 늘지 않는다').toBe(n1);
    expect(document.querySelector('.flowband')).toBeNull();
  }, 20000);

  it('[BH-model-472] 대상(버전)이 바뀐 뒤 늦게 온 이전 버전 응답은 새 띠에 반영되지 않는다', async () => {
    let release3: () => void = () => {};
    const hold3 = new Promise<void>((r) => (release3 = r));
    let held = false;
    const versions = { items: [vrow()], latestConfirmed: null as number | null };
    const { f, std, view, stdCalls } = open('/model?area=a1', 'tmod', {
      versions,
      // v3 첫 조회는 응답(사전에 있음 2)을 만든 채 잡아 둔다
      headGate: (ver) => (ver === 3 && !held ? ((held = true), hold3) : undefined),
    });
    await waitFor(() => expect(stdCalls).toContain('/api/v1/areas/a1/versions/3/std-align?limit=1'));
    // 서버 버전이 바뀜(v3 → v4) — v4 판정은 조합 가능 1
    std.counts = counts({ comb: 1 });
    f.areas[0]!.version = { ...f.areas[0]!.version, ver: 4 };
    versions.items = [vrow({ ver: 4 })];
    await act(async () => {
      await view.queryClient.invalidateQueries({ predicate: (qq) => qq.queryKey[0] !== 'model-band-std' });
    });
    await waitFor(() => expect(document.querySelector('.flowband')?.textContent).toContain('조합 가능 1'), { timeout: 4000 });
    release3();
    await new Promise((r) => setTimeout(r, 200));
    expect(document.querySelector('.flowband')!.textContent).toContain('조합 가능 1');
    expect(document.querySelector('.flowband')!.textContent).not.toContain('사전에 있음 2');
  }, 10000);
});
