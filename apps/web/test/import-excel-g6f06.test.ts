// @vitest-environment jsdom
// 엑셀 정의서 가져오기 보강(T-P2-G6F06) — 담당 시스템 기본(R-18) · 사용자 바뀜 [새로고침] · ①로 돌아가도 읽는 중 · 다른 영역 참조 기본 체크 ·
// 다시 검사 뒤 초점 · 가져오기 취소 고친 항목 목록(함께 지우기).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import type { Area } from '@neodb/api-client';
import { renderApp } from './render';
import { meOf } from './fixtures';
import { area, fakeCatalog, sys } from './catalogServer';
import { fakeImports, planOf, ptable, sentOp, uploadFetch, xlsx, type FakeImports } from './modelImportServer';
import { T } from '../src/pages/import-excel/importRules';

const AREAS: Area[] = [area({ id: 'e_hr', name: '인사관리' }), area({ id: 'r_req', name: '요구사항', systemCode: 'RQMS' })];

function setup(meId = 'tmod', o: { path?: string; prep?: (f: FakeImports) => void; systems?: Array<{ code: string; name: string }> } = {}) {
  const cat = fakeCatalog(meOf(meId), (o.systems ?? [{ code: 'ERP', name: '통합ERP' }, { code: 'RQMS', name: '요구사항관리' }]).map((s) => sys(s)), AREAS);
  const imp = fakeImports(cat.responder);
  o.prep?.(imp);
  vi.stubGlobal('fetch', uploadFetch(imp.responder));
  renderApp(o.path ?? '/import-excel?system=ERP', imp.responder);
  return { cat, imp };
}
const $ = <E extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<E>(sel);
const findEl = <E extends HTMLElement = HTMLElement>(sel: string) =>
  waitFor(() => {
    const el = document.querySelector<E>(sel);
    if (!el) throw new Error(`없음: ${sel}`);
    return el;
  });
async function pick(f: File) {
  const input = await findEl<HTMLInputElement>('#xi-file');
  Object.defineProperty(input, 'files', { value: [f], configurable: true });
  fireEvent.change(input);
}
const stepNow = () => $('#steps [aria-current="step"]')?.textContent ?? '';
const next = () => fireEvent.click($('#xi-next')!);
async function toPreview(f = xlsx()) {
  await pick(f);
  await waitFor(() => expect(stepNow()).toContain('가져올 위치'));
  next();
  await waitFor(() => expect(stepNow()).toContain('검사 · 미리보기'));
  await findEl('#xi-sum .k');
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('기본 시스템 · 사용자 바뀜', () => {
  it('[R-18] 주소에 시스템 · 영역이 없으면 담당 시스템으로 연다(tda2 → 요구사항관리, 목록 순서와 무관)', async () => {
    setup('tda2', { path: '/import-excel' });
    const crumb = await findEl('#xi-crumb');
    await waitFor(() => expect(crumb.textContent).toBe('요구사항관리'));
    expect($<HTMLSelectElement>('#xi-area')!.value).toBe('r_req');
  });

  it('[BH-import-excel-071] 다른 탭에서 사용자가 바뀌었으면 토스트에 [새로고침]', async () => {
    const { imp, cat } = setup();
    await toPreview();
    cat.me = meOf('tmodin');
    next();
    await waitFor(() => expect($('#toasts')!.textContent).toContain('다른 탭에서 사용자가 바뀌었습니다'));
    expect(screen.getByRole('button', { name: '새로고침' })).toBeTruthy();
    expect(sentOp(imp, 'commit')).toHaveLength(0);
  });
});

describe('읽기 · 미리보기', () => {
  it('[BH-import-excel-011] 읽는 중 ②→① — 올리기 영역에 ‘‘<파일>’ 읽는 중…’, 다 읽어도 ①에 머문다 · 같은 파일로 다시 [다음]이면 ③', async () => {
    const { imp } = setup('tmod', { prep: (f) => (f.readsLeft = 2) });
    await pick(xlsx('앞.xlsx'));
    await waitFor(() => expect(stepNow()).toContain('가져올 위치'));
    next();
    await waitFor(() => expect($('#xi-foot')!.textContent).toContain('‘앞.xlsx’ 읽는 중…'));
    fireEvent.click($('#xi-back')!);
    await waitFor(() => expect(stepNow()).toContain('파일'));
    expect($('#xi-drop #xi-reading')!.textContent).toBe('‘앞.xlsx’ 읽는 중…');
    // 읽기가 끝나도 ①에 머문다(③으로 넘기지 않음) · 읽는 중 문구는 사라짐
    await waitFor(() => expect($('#xi-reading')!.textContent).toBe(''), { timeout: 4000 });
    expect(stepNow()).toContain('파일');
    expect(sentOp(imp, 'discard')).toHaveLength(0);
  });

  it('[BH-import-excel-056] 부모를 찾은 다른 영역 참조는 처음 ③에서 기본 ‘참조로 가져오기’(choices.asReference 저장 한 번) — 끄면 다시 켜지 않는다', async () => {
    const rel = { child: 'EMP_M', columns: [{ col: 'EMP_M_ID', parentCol: 'CODE_ID' }], parentAreaId: 'e_hr', parentEntityId: 'x', parentKind: 'other' as const, parentPhys: 'CODE_M', status: 'new' as const, take: false };
    const { imp } = setup('tmod', { prep: (f) => (f.plan = planOf({ tables: [ptable({ phys: 'EMP_M' })], relations: [rel] })) });
    await pick(xlsx());
    await waitFor(() => expect(stepNow()).toContain('가져올 위치'));
    imp.plan = planOf({ tables: [ptable({ phys: 'EMP_M' })], relations: [{ ...rel, take: true }], summary: { relations: 1 } });
    const takeOff = planOf({ tables: [ptable({ phys: 'EMP_M' })], relations: [rel] });
    // 첫 계획(take false)을 한 번 준 뒤 선택 저장 뒤에는 take true
    imp.queue.plan = [{ status: 200, body: takeOff }];
    next();
    await waitFor(() => expect(stepNow()).toContain('검사 · 미리보기'));
    await waitFor(() => expect(sentOp(imp, 'choices')).toHaveLength(1));
    expect(sentOp(imp, 'choices')[0]!.body).toMatchObject({ choices: { asReference: ['CODE_M'] } });
    await waitFor(() => expect($<HTMLInputElement>('[data-take]')!.checked).toBe(true));
    // 끄면 asReference [] 저장, 그 뒤 다시 켜지 않는다
    imp.plan = takeOff;
    fireEvent.click(screen.getByRole('checkbox', { name: /참조로 가져오기/ }));
    await waitFor(() => expect(sentOp(imp, 'choices')).toHaveLength(2));
    expect(sentOp(imp, 'choices')[1]!.body).toMatchObject({ choices: { asReference: [] } });
    await waitFor(() => expect($<HTMLInputElement>('[data-take]')!.checked).toBe(false));
    fireEvent.click($('#xi-back')!);
    await waitFor(() => expect(stepNow()).toContain('가져올 위치'));
    next();
    await waitFor(() => expect(stepNow()).toContain('검사 · 미리보기'));
    expect(sentOp(imp, 'choices')).toHaveLength(2);
  });

  it('[BH-import-excel-085] [다시 검사] 뒤 이미 있음 띠가 사라지면 초점은 제목(#xi-h3)', async () => {
    const skip = planOf({ target: 'existing_area', areaId: 'e_hr', tables: [ptable({ phys: 'EMP_M', action: 'skip', matches: [{ areaId: 'e_hr', entityId: 'e1', samePhys: true, source: 'working', ver: 1 }] }), ptable({ phys: 'NEW_M' })], summary: { skipped: 1, ok: 1 } });
    const { imp } = setup('tbiz', { prep: (f) => (f.plan = skip) });
    await pick(xlsx());
    await waitFor(() => expect($<HTMLInputElement>('#xi-dst-cur')!.checked).toBe(true));
    next();
    await findEl('#xi-recheck');
    imp.plan = planOf({ target: 'existing_area', areaId: 'e_hr', tables: [ptable({ phys: 'EMP_M' }), ptable({ phys: 'NEW_M' })], summary: { ok: 2 } });
    fireEvent.click($('#xi-recheck')!);
    expect(await screen.findByText(T.recheckToast)).toBeTruthy();
    await waitFor(() => expect($('#xi-recheck')).toBeNull());
    await waitFor(() => expect(document.activeElement?.id).toBe('xi-h3'));
  });
});

describe('가져오기 취소 — 고친 항목', () => {
  it('[BH-import-excel-078] 취소 확인 — 고친 항목 목록(가져온 뒤 고침 · 기본 남김 체크 해제), 체크하면 alsoRemove로 다시 세고 실행에도 싣는다', async () => {
    const edited = (removed: boolean) => [{ at: '2026-12-09T01:02:00Z', by: 'tmodin', byName: '시험 모델러(내부)', itemId: 'a-new4', name: '새넷.새넷아이디', removed }];
    const { imp } = setup('tmod', {
      prep: (f) => {
        f.undoPlanFor = (also) => ({ areaDeleted: false, changeBatchId: null, dryRun: true, edited: edited(also.includes('a-new4')), relations: 0, remove: also.length ? 2 : 1, seq: also.length ? 9 : 8 });
      },
    });
    await toPreview();
    next();
    await waitFor(() => expect(stepNow()).toContain('완료'));
    fireEvent.click($('#xi-undo')!);
    await waitFor(() => expect($('#xi-undo-t')!.textContent).toContain('가져온 뒤 고친 항목 1(기본 남김)'));
    const box = screen.getByRole('checkbox', { name: '새넷 지우기' }) as HTMLInputElement;
    expect(box.checked).toBe(false);
    expect(box.closest('tr')!.textContent).toContain('가져온 뒤 고침');
    expect(box.closest('tr')!.textContent).toContain('고친 사람 시험 모델러(내부)');
    // 서버는 속성을 ‘엔터티.속성’으로 준다 — 목록은 엔터티 행(목업 734), 근거에 고친 속성
    expect(box.closest('tr')!.textContent).toContain('새넷.새넷아이디');
    fireEvent.click(box);
    await waitFor(() => expect(sentOp(imp, 'undo').at(-1)!.body).toEqual({ dryRun: true, alsoRemove: ['a-new4'] }));
    await waitFor(() => expect((screen.getByRole('checkbox', { name: '새넷 지우기' }) as HTMLInputElement).checked).toBe(true));
    expect($('#xi-undo-t')!.textContent).toContain('지울 것 2 · 가져온 뒤 고친 항목 0(기본 남김)');
    fireEvent.click($('#xi-undo')!);
    await waitFor(() => expect(sentOp(imp, 'undo').at(-1)!.body).toEqual({ dryRun: false, seq: 9, alsoRemove: ['a-new4'] }));
  });
});

describe('고친 항목 묶기', () => {
  it('[BH-import-excel-078] editedGroups — 첫 ‘.’ 앞(엔터티)으로 묶고 처음 나온 차례', async () => {
    const { editedGroups } = await import('../src/pages/import-excel/importRules');
    const g = editedGroups([{ name: '새넷.아이디' }, { name: '기존' }, { name: '새넷' }, { name: '새넷.이름' }]);
    expect(g.map((x) => [x.entity, x.items.length])).toEqual([['새넷', 3], ['기존', 1]]);
    expect(editedGroups([])).toEqual([]);
  });
});
