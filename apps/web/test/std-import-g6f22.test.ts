// @vitest-environment jsdom
// T-P2-G6F22 — 표준 맞추기 진단 칸이 [모델에서 이름 고치기] 링크를 덮지 않음(BH-standardize-009, 목업 standardize.html 12 · 21 · 288줄) ·
// 가져오기 관계 탭 — 쓸 수 없는 다른 영역 부모(확정본 없음)는 체크 칸 대신 이유 문구(BH-import-excel-056 · Z-06, 목업 import-excel.html 372 · 475줄).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import type { Area, PlanRelation } from '@neodb/api-client';
import { renderApp } from './render';
import { meOf } from './fixtures';
import { area, fakeCatalog, sys } from './catalogServer';
import { fakeImports, issue, planOf, ptable, sentOp, uploadFetch, xlsx, type FakeImports } from './modelImportServer';
import { fakeStd, row, A1, A2 } from './standardize/stdServer';
import { optimistic, otherUnusable, type Pre } from '../src/pages/import-excel/Preview';

const $ = <E extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<E>(sel);
const SRC = resolve(__dirname, '../src');
const read = (p: string) => readFileSync(resolve(SRC, p), 'utf8');

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.head.querySelectorAll('style[data-t]').forEach((s) => s.remove());
});

describe('표준 맞추기 — 진단 칸이 처리 칸 링크를 덮지 않음(BH-standardize-009)', () => {
  it('화면 CSS를 읽는다 — StdTable이 standardize.css를 가져온다', () => {
    expect(read('pages/standardize/StdTable.tsx')).toMatch(/import '\.\/standardize\.css';/);
  });

  it('[BH-standardize-009] 처리 선택 상자는 고정 폭 170px(목업 21) · 진단 칸은 줄바꿈 · 최소 200px(목업 12) — 링크가 진단 칸으로 밀려나지 않고 보이며 눌린다', async () => {
    // 실제 주입 순서 — 화면 CSS(App과 함께 읽힘)가 main.tsx의 neodb.css보다 먼저. 같은 특이도면 neodb.css가 이긴다
    for (const f of ['pages/standardize/standardize.css', 'styles/neodb.css']) {
      const s = document.createElement('style');
      s.dataset.t = '1';
      s.textContent = read(f);
      document.head.appendChild(s);
    }
    const fake = fakeStd(meOf('tmodin'), { areas: [A1, A2] });
    fake.rows = [row({ itemId: 'r1', st: 'rule', code: 'P-RULE', s: 'ok', actions: ['keep_ex', 'mark_na'] })];
    renderApp('/standardize?area=a1', fake.responder);
    await waitFor(() => expect(document.querySelectorAll('#rows tr[data-id]').length).toBe(1));
    const tr = $('#rows tr[data-id="r1"]')!;
    const sel = tr.querySelector<HTMLSelectElement>('select.sd-proc')!;
    // .input 의 width:100% 가 이기면 선택 상자가 처리 칸을 채워 링크가 진단 칸 위로 넘친다(Playwright ‘intercepts pointer events’)
    expect(getComputedStyle(sel).width).toBe('170px');
    const dx = tr.querySelector<HTMLElement>('td.dx')!;
    expect(dx.querySelector('b')!.textContent).toBe('P-RULE');
    expect(getComputedStyle(dx).whiteSpace).toBe('normal');
    expect(getComputedStyle(dx).minWidth).toBe('200px');
    // 링크는 처리 칸(진단 칸 앞)에 있고, 진단 칸 안에는 없다
    const link = screen.getByRole('link', { name: '모델에서 이름 고치기' });
    expect(dx.contains(link)).toBe(false);
    expect(link.closest('td')!.nextElementSibling).toBe(dx);
    expect(link.getAttribute('href')).toMatch(/^\/model\?area=a1/);
    // 링크가 든 처리 칸 내용은 줄바꿈 없는 한 줄(진단 칸이 아닌 처리 칸이 늘어난다)
    expect(getComputedStyle(link.closest('td')!).whiteSpace).toBe('nowrap');
  });
});

const AREAS: Area[] = [area({ id: 'e_hr', name: '인사관리' }), area({ id: 'r_req', name: '요구사항', systemCode: 'RQMS' })];
const WHY = '인사관리에 확정본이 없어 참조할 수 없습니다';
const relOf = (o: Partial<PlanRelation> = {}): PlanRelation => ({
  child: 'EMP_M', columns: [{ col: 'EMP_M_ID', parentCol: 'CODE_ID' }], parentAreaId: 'e_hr', parentEntityId: 'x', parentKind: 'other', parentPhys: 'CODE_M', status: 'new', take: false, ...o,
});
function setup(prep: (f: FakeImports) => void) {
  const cat = fakeCatalog(meOf('tmod'), [sys({ code: 'ERP', name: '통합ERP' }), sys({ code: 'RQMS', name: '요구사항관리' })], AREAS);
  const imp = fakeImports(cat.responder);
  prep(imp);
  vi.stubGlobal('fetch', uploadFetch(imp.responder));
  renderApp('/import-excel?system=ERP', imp.responder);
  return imp;
}
const findEl = <E extends HTMLElement = HTMLElement>(sel: string) =>
  waitFor(() => {
    const el = document.querySelector<E>(sel);
    if (!el) throw new Error(`없음: ${sel}`);
    return el;
  });
async function toRel() {
  const input = await findEl<HTMLInputElement>('#xi-file');
  Object.defineProperty(input, 'files', { value: [xlsx()], configurable: true });
  fireEvent.change(input);
  await waitFor(() => expect($('#steps [aria-current="step"]')?.textContent).toContain('가져올 위치'));
  fireEvent.click($('#xi-next')!);
  await findEl('#xi-sum .k');
  fireEvent.click(await findEl('#xt-rel'));
  return findEl('#xi-rel tr');
}

describe('가져오기 관계 탭 — 쓸 수 없는 다른 영역 부모(BH-import-excel-056 · Z-06)', () => {
  beforeEach(() => localStorage.clear());

  it('[BH-import-excel-056] 부모 영역에 확정본이 없으면(parentEntityId null) — 체크 칸 없이 경고의 이유 문구 · 기본 참조 선택을 저장하지 않는다', async () => {
    const imp = setup((f) => {
      f.plan = planOf({ tables: [ptable({ phys: 'EMP_M' })], relations: [relOf({ parentEntityId: null })] });
      f.issues = [issue({ code: 'REF_OTHER_UNAVAILABLE', sheet: '테이블 설계', row: 2, col: '참조 테이블', params: { why: WHY }, msg: `${WHY} — 관계 없이 컬럼만 가져옵니다` })];
    });
    const tr = await toRel();
    await waitFor(() => expect(tr.textContent).toContain(WHY));
    expect(tr.querySelector('[data-take]')).toBeNull();
    expect(screen.queryByRole('checkbox', { name: /참조로 가져오기/ })).toBeNull();
    expect(tr.querySelector('.u-danger')!.textContent).toBe(WHY);
    expect(sentOp(imp, 'choices')).toHaveLength(0);
  });

  it('[BH-import-excel-056] 쓸 수 있는 부모(parentEntityId 있음)는 그대로 ‘참조로 가져오기’ 체크 칸', async () => {
    setup((f) => (f.plan = planOf({ tables: [ptable({ phys: 'EMP_M' })], relations: [relOf({ take: true })] })));
    const tr = await toRel();
    await waitFor(() => expect(tr.querySelector<HTMLInputElement>('[data-take]')).not.toBeNull());
    expect(tr.textContent).toContain('참조로 가져오기');
    expect(tr.querySelector('.u-danger')).toBeNull();
  });

  it('otherUnusable — other 아님 · 부모 id 있음이면 null, 경고가 없거나 다른 행이면 기본 문구', () => {
    const plan = planOf({ tables: [ptable({ phys: 'EMP_M' })] });
    const drafts = new Map(plan.draft.tables.map((t) => [t.phys.toLowerCase(), t]));
    const draftOf = (p: string) => drafts.get(p.toLowerCase());
    const w = issue({ code: 'REF_OTHER_UNAVAILABLE', sheet: '테이블 설계', row: 2, params: { why: WHY }, msg: WHY });
    expect(otherUnusable(relOf(), draftOf, [w])).toBeNull();
    expect(otherUnusable(relOf({ parentKind: 'file', parentEntityId: null }), draftOf, [w])).toBeNull();
    expect(otherUnusable(relOf({ parentEntityId: null }), draftOf, [w])).toBe(WHY);
    expect(otherUnusable(relOf({ parentEntityId: null }), draftOf, [{ ...w, row: 9 }])).toBe('참조할 수 있는 확정본이 없어 참조로 가져올 수 없습니다');
    expect(otherUnusable(relOf({ parentEntityId: null }), draftOf, [])).toBe('참조할 수 있는 확정본이 없어 참조로 가져올 수 없습니다');
    // F-760: 초안에 자식 컬럼이 없으면 위치를 모르므로 다른 행의 경고(엉뚱한 부모 영역 · 사유)를 가져오지 않고 기본 문구
    expect(otherUnusable(relOf({ parentEntityId: null, child: 'NONE' }), draftOf, [{ ...w, row: 9 }])).toBe('참조할 수 있는 확정본이 없어 참조로 가져올 수 없습니다');
  });

  it('optimistic — 쓸 수 없는 부모는 asReference에 있어도 take 하지 않는다(목업 393 par.ok ? … : false)', () => {
    const plan = planOf({ tables: [ptable({ phys: 'EMP_M' })], relations: [relOf({ parentEntityId: null }), relOf({ parentPhys: 'DEPT_M' })] });
    const pre = { batch: { choices: { asReference: [], revive: {}, skipBlocked: false } }, plan, issues: [] } as unknown as Pre;
    const out = optimistic(pre, { asReference: ['code_m', 'DEPT_M'], revive: {}, skipBlocked: false } as never);
    expect(out.plan.plan.relations.map((r) => r.take)).toEqual([false, true]);
  });
});
