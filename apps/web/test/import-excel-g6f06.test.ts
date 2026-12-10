// @vitest-environment jsdom
// 엑셀 정의서 가져오기 보강(T-P2-G6F06) — 담당 시스템 기본(R-18) · 사용자 바뀜 [새로고침] · ①로 돌아가도 읽는 중 · 다른 영역 참조 기본 체크 ·
// 다시 검사 뒤 초점 · 가져오기 취소 고친 항목 목록(함께 지우기).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createElement } from 'react';
import type { Area } from '@neodb/api-client';
import { renderApp } from './render';
import { meOf } from './fixtures';
import { area, fakeCatalog, sys } from './catalogServer';
import { fakeImports, histEntry, planOf, ptable, sentOp, uploadFetch, xlsx, type FakeImports } from './modelImportServer';
import type { ModelImportUndoResult } from '@neodb/api-client';
import { T } from '../src/pages/import-excel/importRules';

const AREAS: Area[] = [area({ id: 'e_hr', name: '인사관리' }), area({ id: 'r_req', name: '요구사항', systemCode: 'RQMS' })];

type Resp = FakeImports['responder'];
function setup(meId = 'tmod', o: { path?: string; prep?: (f: FakeImports) => void; systems?: Array<{ code: string; name: string }>; wrap?: (r: Resp) => Resp } = {}) {
  const cat = fakeCatalog(meOf(meId), (o.systems ?? [{ code: 'ERP', name: '통합ERP' }, { code: 'RQMS', name: '요구사항관리' }]).map((s) => sys(s)), AREAS);
  const imp = fakeImports(cat.responder);
  o.prep?.(imp);
  vi.stubGlobal('fetch', uploadFetch(imp.responder));
  renderApp(o.path ?? '/import-excel?system=ERP', o.wrap ? o.wrap(imp.responder) : imp.responder);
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
  it('[BH-import-excel-090] ③ 요약 아래 ‘사전 기준 표준 예상’ 띠 — 계획 summary.stdEst 그대로, 50% 미만 경고 + [사전 엑셀 일괄](G6F37)', async () => {
    setup('tmod', { prep: (f) => (f.plan = planOf({ tables: [ptable({ phys: 'EMP_M' })], summary: { stdEst: { cols: 3, term: 1, comb: 1, unreg: 1, unregWords: ['빙글'], pend: 1 } } })) });
    await pick(xlsx());
    await waitFor(() => expect(stepNow()).toContain('가져올 위치'));
    next();
    await waitFor(() => expect(stepNow()).toContain('검사 · 미리보기'));
    const b = await waitFor(() => $('#xi-std')!);
    expect(b.className).toContain('warning');
    expect(b.textContent).toContain('사전 기준 표준 예상 33%(가져올 컬럼 3개 중 1개가 사전 용어) · 사전에 없는 용어(단어는 있음) 1개 · 미등록 단어 1개(빙글) — 가져온 뒤 표준 맞추기 → 용어 자동분석');
    expect(b.textContent).toContain('결재 중인 단어 · 용어 추가 신청 1건 — 승인 뒤 표준이 늘어납니다');
    expect(b.textContent).toContain('예상 표준률이 50% 미만입니다');
    expect(within(b).getByRole('link', { name: '사전 엑셀 일괄' })).toBeTruthy();
  });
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

  it('[BH-import-excel-011][BH-import-excel-056] 읽는 중 ①로 돌아갔다 같은 파일로 다시 ③ — 기본 ‘참조로 가져오기’ 저장 한 번, ②로 갔다 다시 와도 더 저장하지 않는다(TPG6F06-07)', async () => {
    const rel = { child: 'EMP_M', columns: [{ col: 'EMP_M_ID', parentCol: 'CODE_ID' }], parentAreaId: 'e_hr', parentEntityId: 'x', parentKind: 'other' as const, parentPhys: 'CODE_M', status: 'new' as const, take: false };
    const off = planOf({ tables: [ptable({ phys: 'EMP_M' })], relations: [rel] });
    const { imp } = setup('tmod', {
      prep: (f) => {
        f.readsLeft = 2;
        f.plan = off;
      },
    });
    await pick(xlsx('앞.xlsx'));
    await waitFor(() => expect(stepNow()).toContain('가져올 위치'));
    next();
    await waitFor(() => expect($('#xi-foot')!.textContent).toContain('‘앞.xlsx’ 읽는 중…'));
    fireEvent.click($('#xi-back')!);
    await waitFor(() => expect(stepNow()).toContain('파일'));
    await waitFor(() => expect($('#xi-reading')!.textContent).toBe(''), { timeout: 4000 });
    expect(sentOp(imp, 'choices')).toHaveLength(0);
    // ①에서 다시 나아가는 길은 파일 고르기뿐(앞 묶음은 버림) — 같은 파일을 다시 골라 ③으로. 처음 ③이므로 기본값을 한 번 맞춘다
    imp.queue.plan = [{ status: 200, body: off }];
    imp.plan = planOf({ tables: [ptable({ phys: 'EMP_M' })], relations: [{ ...rel, take: true }], summary: { relations: 1 } });
    await pick(xlsx('앞.xlsx'));
    await waitFor(() => expect(stepNow()).toContain('가져올 위치'));
    expect(sentOp(imp, 'discard')).toHaveLength(1);
    next();
    await waitFor(() => expect(stepNow()).toContain('검사 · 미리보기'));
    await waitFor(() => expect(sentOp(imp, 'choices')).toHaveLength(1));
    expect(sentOp(imp, 'choices')[0]!.body).toMatchObject({ choices: { asReference: ['CODE_M'] } });
    await waitFor(() => expect($<HTMLInputElement>('[data-take]')!.checked).toBe(true));
    fireEvent.click($('#xi-back')!);
    await waitFor(() => expect(stepNow()).toContain('가져올 위치'));
    next();
    await waitFor(() => expect(stepNow()).toContain('검사 · 미리보기'));
    expect(sentOp(imp, 'choices')).toHaveLength(1);
  }, 15000);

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
    const box = screen.getByRole('checkbox', { name: '새넷.새넷아이디 지우기' }) as HTMLInputElement;
    expect(box.checked).toBe(false);
    expect(box.closest('tr')!.textContent).toContain('가져온 뒤 고침');
    expect(box.closest('tr')!.textContent).toContain('고친 사람 시험 모델러(내부)');
    // 계약에 엔터티 id가 없어 서버 항목 하나 = 행 하나(TPG6F06-01) — 이름은 서버가 준 그대로(‘엔터티.속성’)
    expect(box.closest('tr')!.textContent).toContain('새넷.새넷아이디');
    fireEvent.click(box);
    await waitFor(() => expect(sentOp(imp, 'undo').at(-1)!.body).toEqual({ dryRun: true, alsoRemove: ['a-new4'] }));
    await waitFor(() => expect((screen.getByRole('checkbox', { name: '새넷.새넷아이디 지우기' }) as HTMLInputElement).checked).toBe(true));
    expect($('#xi-undo-t')!.textContent).toContain('지울 것 2 · 가져온 뒤 고친 항목 0(기본 남김)');
    fireEvent.click($('#xi-undo')!);
    await waitFor(() => expect(sentOp(imp, 'undo').at(-1)!.body).toEqual({ dryRun: false, seq: 9, alsoRemove: ['a-new4'] }));
  });
  it('[F-773][BH-import-excel-078] 엔터티 묶음 한 행을 고르면 계획 · 실행 요청의 alsoRemove에 그 묶음 itemId 전부(엔터티 행 + 속성 행)', async () => {
    const ALL = ['e-n', 'a-n1', 'a-n2'];
    const edited = (also: readonly string[]) => [
      { at: '2026-12-09T01:02:00Z', by: 'tmodin', byName: '시험 모델러(내부)', itemId: 'e-n', entityId: 'e-n', name: '새넷', removed: also.includes('e-n') },
      { at: '2026-12-09T01:03:00Z', by: 'tmodin', byName: '시험 모델러(내부)', itemId: 'a-n1', entityId: 'e-n', entityName: '새넷', name: '새넷.아이디', removed: also.includes('a-n1') },
      { at: '2026-12-09T01:04:00Z', by: 'tmodin', byName: '시험 모델러(내부)', itemId: 'a-n2', entityId: 'e-n', entityName: '새넷', name: '새넷.설명', removed: also.includes('a-n2') },
    ];
    const { imp } = setup('tmod', {
      prep: (f) => {
        f.undoPlanFor = (also) => ({ areaDeleted: false, changeBatchId: null, dryRun: true, edited: edited(also), relations: 0, remove: 1 + also.length, seq: also.length ? 9 : 8 });
      },
    });
    await toPreview();
    next();
    await waitFor(() => expect(stepNow()).toContain('완료'));
    fireEvent.click($('#xi-undo')!);
    await waitFor(() => expect($('#xi-undo-t')!.textContent).toContain('가져온 뒤 고친 항목 1(기본 남김)'));
    const boxes = screen.getAllByRole('checkbox', { name: /지우기$/ });
    expect(boxes).toHaveLength(1);
    fireEvent.click(boxes[0]!);
    await waitFor(() => expect((sentOp(imp, 'undo').at(-1)!.body as { dryRun: boolean }).dryRun).toBe(true));
    await waitFor(() => expect([...((sentOp(imp, 'undo').at(-1)!.body as { alsoRemove: string[] }).alsoRemove ?? [])].sort()).toEqual([...ALL].sort()));
    await waitFor(() => expect($('#xi-undo-t')!.textContent).toContain('가져온 뒤 고친 항목 0(기본 남김)'));
    fireEvent.click($('#xi-undo')!);
    await waitFor(() => expect((sentOp(imp, 'undo').at(-1)!.body as { dryRun: boolean }).dryRun).toBe(false));
    const run = sentOp(imp, 'undo').at(-1)!.body as { seq: number; alsoRemove: string[] };
    expect(run.seq).toBe(9);
    expect([...run.alsoRemove].sort()).toEqual([...ALL].sort());
  });
});

describe('고친 항목 묶기', () => {
  it('[BH-import-excel-078] editedGroups — 이름으로 묶지 않고 서버 항목(itemId) 하나 = 행 하나 · 서버 차례(TPG6F06-01)', async () => {
    const { editedGroups } = await import('../src/pages/import-excel/importRules');
    const g = editedGroups([{ itemId: 'a1', name: '새넷.아이디' }, { itemId: 'e1', name: '기존' }, { itemId: 'e2', name: '새넷' }, { itemId: 'e3', name: '새넷' }, { itemId: 'a1', name: '새넷.아이디' }]);
    expect(g.map((x) => [x.key, x.entity, x.items.length])).toEqual([['a1', '새넷.아이디', 1], ['e1', '기존', 1], ['e2', '새넷', 1], ['e3', '새넷', 1]]);
    expect(editedGroups([])).toEqual([]);
  });
  it('[BH-import-excel-078][F-742] edited[].entityId(G6F23)가 오면 엔터티 하나 = 행 하나 — 속성 행은 그 엔터티 이름으로(목업 import-excel.html 734 ‘${r.name} 지우기’), 같은 이름 다른 엔터티는 따로', async () => {
    const { editedGroups } = await import('../src/pages/import-excel/importRules');
    const g = editedGroups([
      { itemId: 'a1', entityId: 'e2', entityName: '새넷', name: '새넷.아이디' },
      { itemId: 'e1', entityId: 'e1', name: '기존' },
      { itemId: 'a2', entityId: 'e2', name: '새넷.설명' },
      { itemId: 'a3', entityId: 'e3', entityName: '새넷', name: '새넷.코드' },
      { itemId: 'a1', entityId: 'e2', name: '새넷.아이디' },
    ]);
    expect(g.map((x) => [x.key, x.entity, x.items.map((i) => i.itemId)])).toEqual([
      ['e2', '새넷', ['a1', 'a2']],
      ['e1', '기존', ['e1']],
      ['e3', '새넷', ['a3']],
    ]);
    // 엔터티 행이 묶음에 있으면 그 이름(엔터티 이름에 ‘.’이 있어도)
    expect(editedGroups([{ itemId: 'a9', entityId: 'e9', name: 'A.B.속성' }, { itemId: 'e9', entityId: 'e9', name: 'A.B' }])[0]!.entity).toBe('A.B');
  });
  it('[TPG6F25-02] 엔터티명에 마침표가 있고 속성만 응답에 있으면 첫 마침표에서 자르지 않는다 — 원래 이름 그대로(실제 ‘고객’ 엔터티와 구분)', async () => {
    const { editedGroups } = await import('../src/pages/import-excel/importRules');
    const g = editedGroups([
      { itemId: 'a1', entityId: 'e-h', name: '고객.이력.주소' },
      { itemId: 'e-c', entityId: 'e-c', name: '고객' },
    ]);
    expect(g.map((x) => [x.key, x.entity])).toEqual([['e-h', '고객.이력.주소'], ['e-c', '고객']]);
    // 서버가 준 엔터티 이름(entityName — D-088)이 있으면 그 이름 — 이름 문자열 접두로 추측하지 않는다(TPG6F25-R1-02)
    expect(editedGroups([{ itemId: 'a1', entityId: 'e-h', entityName: '고객.이력', name: '고객.이력.주소' }]).map((x) => x.entity)).toEqual(['고객.이력']);
    // 같은 엔터티의 엔터티 행이 뒤에 오면 그 이름으로 바꾼다
    expect(editedGroups([{ itemId: 'a1', entityId: 'e-h', name: '고객.이력.주소' }, { itemId: 'e-h', entityId: 'e-h', name: '고객.이력' }])[0]!.entity).toBe('고객.이력');
  });
  it('[TPG6F25-R1-02] 고객 · 고객.이력 둘 다 가져온 뒤 고객의 ‘이력.주소’만 고침 — 체크박스 이름과 보내는 id가 같은 엔터티(고객)', async () => {
    const { editedGroups } = await import('../src/pages/import-excel/importRules');
    const g = editedGroups([{ itemId: 'a-c-hist', entityId: 'e-c', entityName: '고객', name: '고객.이력.주소' }]);
    expect(g.map((x) => [x.key, x.entity, x.items.map((i) => i.itemId)])).toEqual([['e-c', '고객', ['a-c-hist']]]);
    // entityName이 없으면(옛 응답) 자르지 않은 원래 이름 그대로 — ‘고객.이력’으로 추측하지 않는다
    expect(editedGroups([{ itemId: 'a-c-hist', entityId: 'e-c', name: '고객.이력.주소' }]).map((x) => [x.key, x.entity])).toEqual([['e-c', '고객.이력.주소']]);
  });
  it('[TPG6F25-R1-02] 완료 화면 취소 창 — 고객의 ‘이력.주소’만 고쳤으면 entityName이 오면 ‘고객 지우기’ · 없으면 원래 이름(‘고객.이력 지우기’ 아님) · 누르면 고객 속성 id', async () => {
    const { EditedList } = await import('../src/pages/import-excel/Done');
    const plan: ModelImportUndoResult = { areaDeleted: false, changeBatchId: null, dryRun: true, relations: 0, remove: 2, seq: 1, edited: [{ at: '2026-12-09T01:02:00Z', by: 'u', byName: 'u', itemId: 'a-c-hist', entityId: 'e-c', name: '고객.이력.주소', removed: false }] };
    const onPick = vi.fn();
    render(createElement(EditedList, { plan, also: [], busy: false, onPick }));
    expect(screen.queryByRole('checkbox', { name: '고객.이력 지우기' })).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: '고객.이력.주소 지우기' }));
    expect(onPick).toHaveBeenCalledWith(['a-c-hist'], true);
    cleanup();
    const named: ModelImportUndoResult = { ...plan, edited: plan.edited.map((x) => ({ ...x, entityName: '고객' })) };
    const pick2 = vi.fn();
    render(createElement(EditedList, { plan: named, also: [], busy: false, onPick: pick2 }));
    expect(screen.queryByRole('checkbox', { name: '고객.이력 지우기' })).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: '고객 지우기' }));
    expect(pick2).toHaveBeenCalledWith(['a-c-hist'], true);
  });
  it('[TPG6F25-04] 요약의 ‘가져온 뒤 고친 항목’ 수 = 표의 엔터티 행 수(같은 엔터티 속성 둘 = 1, 목업 import-excel.html 726 ~ 735)', async () => {
    const { undoSummary } = await import('../src/pages/import-excel/Done');
    const e = (itemId: string, entityId: string | undefined, removed = false) => ({ at: '2026-12-09T01:02:00Z', by: 'u', byName: 'u', itemId, entityId, name: `고객.${itemId}`, removed });
    const p = (edited: ReturnType<typeof e>[]): ModelImportUndoResult => ({ areaDeleted: false, changeBatchId: null, dryRun: true, edited, relations: 1, remove: 2, seq: 1 });
    expect(undoSummary(p([e('a1', 'e1'), e('a2', 'e1'), e('a3', 'e2')]))).toBe('지울 것 2 · 가져온 뒤 고친 항목 2(기본 남김) · 함께 지워지는 관계 1');
    // 묶음 안 항목이 모두 지워짐(함께 지움)이면 세지 않는다 · 옛 응답(entityId 없음)은 항목 하나 = 행 하나
    expect(undoSummary(p([e('a1', 'e1', true), e('a2', 'e1', true), e('a3', 'e2')]))).toBe('지울 것 2 · 가져온 뒤 고친 항목 1(기본 남김) · 함께 지워지는 관계 1');
    expect(undoSummary(p([e('a1', undefined), e('a2', undefined)]))).toBe('지울 것 2 · 가져온 뒤 고친 항목 2(기본 남김) · 함께 지워지는 관계 1');
  });
});

/** 고친 항목 세 개 — 이름이 겹치는 엔터티(고객 · 고객.이력 · 같은 이름 주문 둘) */
const EDITED = [
  { at: '2026-12-09T01:02:00Z', by: 'tmodin', byName: '시험 모델러(내부)', itemId: 'e-cust', name: '고객', removed: false },
  { at: '2026-12-09T01:03:00Z', by: 'tmodin', byName: '시험 모델러(내부)', itemId: 'e-cust-h', name: '고객.이력', removed: false },
  { at: '2026-12-09T01:04:00Z', by: 'tmodin', byName: '시험 모델러(내부)', itemId: 'e-ord1', name: '주문', removed: false },
  { at: '2026-12-09T01:05:00Z', by: 'tmodin', byName: '시험 모델러(내부)', itemId: 'e-ord2', name: '주문', removed: false },
];
const planFor = (also: string[]): ModelImportUndoResult => ({ areaDeleted: false, changeBatchId: null, dryRun: true, edited: EDITED.map((x) => ({ ...x, removed: also.includes(x.itemId) })), relations: 0, remove: 1 + also.length, seq: 10 + also.length * 10 + also.reduce((a, k) => a + k.length, 0) });
const isDry = (url: string, init: RequestInit) => url.includes('/undo') && typeof init.body === 'string' && init.body.includes('"dryRun":true');
async function toUndoArmed() {
  await toPreview();
  next();
  await waitFor(() => expect(stepNow()).toContain('완료'));
  fireEvent.click($('#xi-undo')!);
  await waitFor(() => expect($('#xi-undo-t')!.textContent).toContain('가져온 뒤 고친 항목 4(기본 남김)'));
}
const box = (name: string, i = 0) => screen.getAllByRole('checkbox', { name: `${name} 지우기` })[i] as HTMLInputElement;
const runs = (imp: FakeImports) => sentOp(imp, 'undo').filter((x) => (x.body as { dryRun: boolean }).dryRun === false);

describe('가져오기 취소 — 고친 항목 선택(TPG6F06-01 · 02)', () => {
  it('[BH-import-excel-078] 이름이 겹치는 엔터티(고객 · 고객.이력 · 같은 이름 주문 둘) — 하나만 고르면 alsoRemove는 그 항목만', async () => {
    const { imp } = setup('tmod', { prep: (f) => (f.undoPlanFor = planFor) });
    await toUndoArmed();
    expect(screen.getAllByRole('checkbox', { name: /지우기$/ })).toHaveLength(4);
    fireEvent.click(box('고객'));
    await waitFor(() => expect(sentOp(imp, 'undo').at(-1)!.body).toEqual({ dryRun: true, alsoRemove: ['e-cust'] }));
    await waitFor(() => expect(box('고객').checked).toBe(true));
    expect(box('고객.이력').checked).toBe(false);
    fireEvent.click(box('주문', 1));
    await waitFor(() => expect(sentOp(imp, 'undo').at(-1)!.body).toEqual({ dryRun: true, alsoRemove: ['e-cust', 'e-ord2'] }));
    await waitFor(() => expect(box('주문', 1).checked).toBe(true));
    expect(box('주문', 0).checked).toBe(false);
    await waitFor(() => expect($('#xi-undo')!.getAttribute('aria-disabled')).toBeNull());
    fireEvent.click($('#xi-undo')!);
    await waitFor(() => expect(runs(imp)).toHaveLength(1));
    expect(runs(imp)[0]!.body).toEqual({ dryRun: false, seq: planFor(['e-cust', 'e-ord2']).seq, alsoRemove: ['e-cust', 'e-ord2'] });
  });

  it('[BH-import-excel-078] 선택을 해제한 직후(다시 세기 전) [취소 확인] — 실행하지 않고 막음 + 이유, 계획이 오면 그 선택으로 실행', async () => {
    let gate: (() => void) | null = null;
    const { imp } = setup('tmod', {
      prep: (f) => (f.undoPlanFor = planFor),
      wrap: (r) => async (url, init) => {
        if (gate === null && isDry(url, init) && init.body!.toString().includes('alsoRemove') === false && sentOp(imp, 'undo').length > 1) await new Promise<void>((ok) => (gate = ok));
        return r(url, init);
      },
    });
    await toUndoArmed();
    fireEvent.click(box('고객'));
    await waitFor(() => expect(box('고객').checked).toBe(true));
    await waitFor(() => expect($('#xi-undo')!.getAttribute('aria-disabled')).toBeNull());
    // 해제 — 다시 세는 응답을 붙잡아 둔다
    fireEvent.click(box('고객'));
    await waitFor(() => expect(gate).not.toBeNull());
    expect(box('고객').checked).toBe(false);
    expect($('#xi-undo')!.getAttribute('aria-disabled')).toBe('true');
    expect($('#xi-undo-t')!.textContent).toContain('고른 항목으로 다시 세는 중입니다');
    fireEvent.click($('#xi-undo')!);
    await new Promise((ok) => setTimeout(ok, 30));
    expect(runs(imp)).toHaveLength(0);
    gate!();
    await waitFor(() => expect($('#xi-undo')!.getAttribute('aria-disabled')).toBeNull());
    fireEvent.click($('#xi-undo')!);
    await waitFor(() => expect(runs(imp)).toHaveLength(1));
    expect(runs(imp)[0]!.body).toEqual({ dryRun: false, seq: planFor([]).seq });
  });

  it('[BH-import-excel-078] 빠르게 두 항목을 고르면 둘째 요청은 첫 선택에 더하고, 늦게 온 옛 계획은 버려 마지막 계획으로 실행', async () => {
    const holds: Array<() => void> = [];
    let hold = false;
    const { imp } = setup('tmod', {
      prep: (f) => (f.undoPlanFor = planFor),
      wrap: (r) => async (url, init) => {
        if (hold && isDry(url, init) && init.body!.toString().includes('"alsoRemove":["e-cust"]')) await new Promise<void>((ok) => holds.push(ok));
        return r(url, init);
      },
    });
    await toUndoArmed();
    hold = true;
    fireEvent.click(box('고객'));
    await waitFor(() => expect(holds).toHaveLength(1));
    fireEvent.click(box('주문'));
    await waitFor(() => expect(sentOp(imp, 'undo').at(-1)!.body).toEqual({ dryRun: true, alsoRemove: ['e-cust', 'e-ord1'] }));
    await waitFor(() => expect($('#xi-undo')!.getAttribute('aria-disabled')).toBeNull());
    // 옛 계획(고객만)이 늦게 와도 버린다
    holds[0]!();
    await new Promise((ok) => setTimeout(ok, 30));
    expect(box('주문').checked).toBe(true);
    fireEvent.click($('#xi-undo')!);
    await waitFor(() => expect(runs(imp)).toHaveLength(1));
    expect(runs(imp)[0]!.body).toEqual({ dryRun: false, seq: planFor(['e-cust', 'e-ord1']).seq, alsoRemove: ['e-cust', 'e-ord1'] });
  });
});

describe('가져오기 취소 — 다시 세기 실패(TPG6F06-R1-02)', () => {
  it('[BH-import-excel-078] 해제 뒤 계획 조회가 500이면 옛 계획을 버리고 실행을 막은 채 이유 + [다시 시도] — 눌러도 실행 0회, 다시 시도가 되면 새 계획으로 실행', async () => {
    let fail = false;
    const { imp } = setup('tmod', {
      prep: (f) => (f.undoPlanFor = planFor),
      wrap: (r) => async (url, init) => {
        if (fail && isDry(url, init)) return { status: 500, body: { code: 'SERVER_INTERNAL', message: '하지 않았습니다. 일시적인 오류입니다. 잠시 뒤 다시 하세요' } };
        return r(url, init);
      },
    });
    await toUndoArmed();
    fireEvent.click(box('고객'));
    await waitFor(() => expect(box('고객').checked).toBe(true));
    await waitFor(() => expect($('#xi-undo')!.getAttribute('aria-disabled')).toBeNull());
    fail = true;
    fireEvent.click(box('고객'));
    await waitFor(() => expect($('#xi-undo-t')!.textContent).toContain('다시 세지 못했습니다'));
    expect($('#xi-undo')!.getAttribute('aria-disabled')).toBe('true');
    expect($('#xi-undo')!.textContent).not.toContain('취소 확인');
    fireEvent.click($('#xi-undo')!);
    await new Promise((ok) => setTimeout(ok, 30));
    expect(runs(imp)).toHaveLength(0);
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect($('#xi-undo')!.getAttribute('aria-disabled')).toBeNull());
    expect(sentOp(imp, 'undo').at(-1)!.body).toEqual({ dryRun: true });
    expect(box('고객').checked).toBe(false);
    fireEvent.click($('#xi-undo')!);
    await waitFor(() => expect(runs(imp)).toHaveLength(1));
    expect(runs(imp)[0]!.body).toEqual({ dryRun: false, seq: planFor([]).seq });
  });
});

describe('가져오기 이력 — 요청 시스템이 다를 때(TPG6F06-03)', () => {
  it('[BH-import-excel-099] ?system=RQMS&area=<ERP 영역> — 이력의 [가져오기 취소]도 막음 + 이유, 눌러도 보내지 않는다', async () => {
    const { imp } = setup('tmod', { path: '/import-excel?system=RQMS&area=e_hr', prep: (f) => (f.history = [histEntry()]) });
    await findEl('#sys-req');
    const btn = await waitFor(() => screen.getByRole('button', { name: '가져오기 취소' }));
    expect(btn.getAttribute('aria-disabled')).toBe('true');
    expect(document.getElementById(btn.getAttribute('aria-describedby')!)!.textContent).toContain('이 주소로는 아무 곳에도 쓰지 않습니다');
    fireEvent.click(btn);
    await new Promise((ok) => setTimeout(ok, 30));
    expect(sentOp(imp, 'undo')).toHaveLength(0);
    expect(sentOp(imp, 'get')).toHaveLength(0);
  });
});
