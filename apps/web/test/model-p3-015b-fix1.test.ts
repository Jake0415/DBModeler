// @vitest-environment jsdom
// T-P3-015b 수정 1 — 일괄 처리 창이 열린 동안 동료가 고친 값을 덮지 않음(02 · 03) · FK 후보 적용 직전 다시 판정(04) · 권한 없으면 숨김(05) · 실행 취소가 이유 목록도 비움(06).
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { attrsOf, entitiesMap, liveItems, type Snapshot } from '@neodb/model-doc';
import type * as Y from 'yjs';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { publishTree } from '../src/shell/treeCmdBus';
import { area, fakeCatalog, sys } from './catalogServer';
import { meOf } from './fixtures';
import { installFlowFakes, sampleSnapshot, useMemoryPort } from './modelFixtures';
import { renderApp } from './render';

beforeAll(() => installFlowFakes());
let restores: Array<() => void> = [];
afterEach(() => {
  cleanup();
  restores.forEach((r) => r());
  restores = [];
  localStorage.clear();
  sessionStorage.clear();
  publishTree(null);
});

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const toasts = () => [...document.querySelectorAll('#toasts .toast .tx')].map((t) => t.textContent);
const lastToast = () => [...document.querySelectorAll<HTMLElement>('#toasts .toast')].at(-1)!;
const ERP = sys({ code: 'ERP', name: '통합ERP' });
type AreaOpt = Parameters<typeof area>[0];
async function open(seed: Snapshot, me = meOf('tmod'), o: Partial<AreaOpt> = {}) {
  const mp = useMemoryPort({ seed });
  restores.push(mp.restore);
  const A1 = area({ id: 'a1', name: '인사관리', systemCode: 'ERP', version: { ver: 3, state: 'edit', baseVer: 2, rev: 1, work: null }, ...o });
  renderApp('/model?area=a1&check=1', fakeCatalog(me, [ERP, sys({ code: 'RQMS', name: '요구사항관리' })], [A1]).responder);
  await waitFor(() => expect($('#world .react-flow__node')).toBeTruthy());
  await waitFor(() => expect($('#pn-check')).toBeTruthy());
  const doc = () => mp.control.session!.doc;
  return {
    items: () => liveItems(doc()),
    ent: (id: string) => liveItems(doc()).entities.find((e) => e.id === id)!,
    /** 동료의 편집 — 이 탭의 되돌리기 대상이 아닌 출처 */
    peer: (fn: (d: Y.Doc) => void) => act(() => doc().transact(() => fn(doc()), 'peer')),
  };
}
const bulk = (k: string) => waitFor(() => $<HTMLButtonElement>(`#pn-check [data-mcb="${k}"]`)!);
const setEnt = (id: string, k: string, v: unknown) => (d: Y.Doc) => void entitiesMap(d).get(id)!.set(k, v);
const setAt = (e: string, a: string, k: string, v: unknown) => (d: Y.Doc) => void attrsOf(d, e)!.get(a)!.set(k, v);

/** 상품 · 주문에 엑셀 불일치 표시 */
const xSnap = (): Snapshot => {
  const s = sampleSnapshot();
  s.entities[1]!.xDiff = { n: ['주문기본'], d: ['주문을 관리'] };
  s.entities[2]!.xDiff = { n: ['상품기본'], d: ['파는 물건'] };
  return s;
};

describe('값 고르기 — 동료의 편집을 덮지 않음(02)', () => {
  const openX = async () => {
    fireEvent.click(await bulk('xdiff'));
    return waitFor(() => screen.getByRole('dialog', { name: /값 고르기/ }));
  };
  const ok = (dlg: HTMLElement) => fireEvent.click(within(dlg).getByRole('button', { name: '고른 값으로 정리' }));

  it('[BH-model-489] 고른 칸만 쓴다 — 고르지 않은 칸은 그대로, 물리명으로 바꾸지도 않는다', async () => {
    const o = await open(xSnap());
    const dlg = await openX();
    fireEvent.click(within(dlg).getByRole('radio', { name: '상품기본' }));
    ok(dlg);
    await waitFor(() => expect(o.ent('e-prod').name).toBe('상품기본'));
    expect([o.ent('e-prod').desc, o.ent('e-ord').name, o.ent('e-ord').desc]).toEqual(['', '주문', '']);
    expect(toasts().at(-1)).toContain('엑셀 불일치 2건을 고른 값으로 정리했습니다');
  });
  it('[BH-model-489] 창을 연 뒤 동료가 바꾼 항목은 쓰지 않고 남겨 다시 고르게 한다 — 나머지는 정리, 다시 고르면 반영', async () => {
    const o = await open(xSnap());
    let dlg = await openX();
    fireEvent.click(within(dlg).getByRole('radio', { name: '상품기본' }));
    fireEvent.click(within(dlg).getByRole('radio', { name: '주문기본' }));
    o.peer(setEnt('e-prod', 'name', '동료상품'));
    ok(dlg);
    expect([o.ent('e-prod').name, !!o.ent('e-prod').xDiff]).toEqual(['동료상품', true]);
    expect([o.ent('e-ord').name, !!o.ent('e-ord').xDiff]).toEqual(['주문기본', false]);
    expect($('#xd-msg')!.textContent).toBe('그사이 다른 사람이 바꾼 1건은 정리하지 않았습니다 — 지금 값을 보고 다시 고르세요');
    dlg = screen.getByRole('dialog', { name: /값 고르기 \(1건\)$/ });
    expect(dlg.textContent).toContain('동료상품 — 지금 값');
    expect((within(dlg).getByRole('radio', { name: /동료상품/ }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(within(dlg).getByRole('radio', { name: '상품기본' }));
    ok(dlg);
    await waitFor(() => expect(o.ent('e-prod').name).toBe('상품기본'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('[BH-model-489] 창을 연 뒤 엑셀의 다른 값(후보)만 바뀌어도 쓰지 않고 새 후보로 다시 고르게 한다(재리뷰 02)', async () => {
    const s = xSnap();
    delete s.entities[1]!.xDiff;
    const o = await open(s);
    let dlg = await openX();
    fireEvent.click(within(dlg).getByRole('radio', { name: '상품기본' }));
    o.peer(setEnt('e-prod', 'xDiff', { n: ['상품마스터'], d: ['파는 물건'] }));
    ok(dlg);
    expect(o.ent('e-prod').name).toBe('상품');
    expect(o.ent('e-prod').xDiff).toEqual({ n: ['상품마스터'], d: ['파는 물건'] });
    expect($('#xd-msg')!.textContent).toContain('그사이 다른 사람이 바꾼 1건은 정리하지 않았습니다');
    dlg = screen.getByRole('dialog', { name: /값 고르기 \(1건\)$/ });
    expect(within(dlg).queryByRole('radio', { name: '상품기본' })).toBeNull();
    fireEvent.click(within(dlg).getByRole('radio', { name: '상품마스터' }));
    ok(dlg);
    await waitFor(() => expect(o.ent('e-prod').name).toBe('상품마스터'));
  });
  it('[BH-model-489] 동료가 이미 정리한 항목은 지금 값을 되돌려 놓지 않고 창을 닫는다', async () => {
    const s = xSnap();
    delete s.entities[1]!.xDiff;
    const o = await open(s);
    const dlg = await openX();
    o.peer((d) => (setEnt('e-prod', 'desc', '동료 설명')(d), entitiesMap(d).get('e-prod')!.delete('xDiff')));
    ok(dlg);
    expect(o.ent('e-prod').desc).toBe('동료 설명');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(toasts().at(-1)).toBe('고르는 동안 다른 사람이 이미 정리했습니다');
  });
});

describe('정의 한 번에 입력 — 동료의 편집을 덮지 않음(03)', () => {
  const openD = async () => {
    fireEvent.click(await bulk('def'));
    return waitFor(() => screen.getByRole('dialog', { name: /^정의 · 설명 한 번에 입력/ }));
  };
  /** 저장하지 않은 칸 목록 — 칸마다 지금 값 */
  const movedList = () => [...document.querySelectorAll('#dt-moved li')].map((x) => x.textContent);
  const save = (dlg: HTMLElement) => fireEvent.click(within(dlg).getByRole('button', { name: '저장' }));

  it('[BH-model-485] 적는 동안 동료가 바꾼 칸은 저장하지 않고 알린다 — 나머지는 저장, 확인하고 다시 저장하면 내 값', async () => {
    const o = await open(sampleSnapshot());
    const dlg = await openD();
    fireEvent.change(within(dlg).getByRole('textbox', { name: '주문 정의' }), { target: { value: '내 주문 정의' } });
    fireEvent.change(within(dlg).getByRole('textbox', { name: '상품 정의' }), { target: { value: '내 상품 정의' } });
    o.peer(setEnt('e-ord', 'desc', '동료 주문 정의'));
    save(dlg);
    expect([o.ent('e-ord').desc, o.ent('e-prod').desc]).toEqual(['동료 주문 정의', '내 상품 정의']);
    expect($('#dt-msg')!.textContent).toBe('그사이 다른 사람이 바꾼 1칸은 저장하지 않았습니다 — 지금 값을 확인하고 다시 저장하면 입력한 값으로 바뀝니다');
    expect(movedList()).toEqual(['주문 — 지금 ‘동료 주문 정의’']);
    expect(toasts().at(-1)).toContain('정의 · 설명 1건을 저장했습니다');
    save(dlg);
    expect(o.ent('e-ord').desc).toBe('내 주문 정의');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('[BH-model-485] 바뀐 칸이 4건 이상이어도 모두 지금 값을 보여 준다 — 보지 못한 값을 다시 저장으로 덮지 않는다(재리뷰 03)', async () => {
    const s = sampleSnapshot();
    s.entities[2]!.attrs = [1, 2, 3, 4, 5].map((n) => ({ id: `p${n}`, name: `속성${n}`, phys: `C${n}`, type: 'V', len: 10, scale: null, pk: n === 1, nn: n === 1, dom: null, desc: '', imp: null }));
    const o = await open(s);
    const dlg = await openD();
    for (const n of [1, 2, 3, 4, 5]) fireEvent.change(within(dlg).getByRole('textbox', { name: `상품.속성${n} 설명` }), { target: { value: `내 설명 ${n}` } });
    o.peer((d) => [1, 2, 3, 4, 5].forEach((n) => setAt('e-prod', `p${n}`, 'desc', `동료 설명 ${n}`)(d)));
    save(dlg);
    expect(movedList()).toEqual([1, 2, 3, 4, 5].map((n) => `상품.속성${n} — 지금 ‘동료 설명 ${n}’`));
    // 알린 뒤 또 바뀐 칸은 다시 막는다
    o.peer(setAt('e-prod', 'p5', 'desc', '동료 설명 5-2'));
    save(dlg);
    expect(o.ent('e-prod').attrs.map((a) => a.desc)).toEqual(['내 설명 1', '내 설명 2', '내 설명 3', '내 설명 4', '동료 설명 5-2']);
    expect(movedList()).toEqual(['상품.속성5 — 지금 ‘동료 설명 5-2’']);
    save(dlg);
    expect(o.ent('e-prod').attrs[4]!.desc).toBe('내 설명 5');
  });
  it('[BH-model-488] 올린 파일의 목록 밖 칸도 올린 때의 값과 다르면 덮지 않는다 · 없어진 칸은 뺀다', async () => {
    const o = await open(sampleSnapshot());
    const dlg = await openD();
    fireEvent.change($('#dt-file')!, { target: { files: [new File(['엔터티명,속성명,정의\n고객,,올린 고객 정의\n주문,고객번호,올린 번호 설명'], 'a.csv')] } });
    await waitFor(() => expect($('#dt-msg')!.textContent).toContain('정의 2건을 읽었습니다'));
    o.peer((d) => (setEnt('e-cust', 'desc', '동료 고객 정의')(d), setAt('e-ord', 'a-ocno', 'del', { at: 'x', by: 'y', grp: 'g' })(d)));
    save(dlg);
    expect(o.ent('e-cust').desc).toBe('동료 고객 정의');
    expect($('#dt-msg')!.textContent).toContain('그사이 다른 사람이 바꾼 2칸은 저장하지 않았습니다 — ');
    expect(movedList()).toEqual(['주문.고객번호 — 지워짐', '고객 — 지금 ‘동료 고객 정의’']);
    save(dlg);
    expect(o.ent('e-cust').desc).toBe('올린 고객 정의');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('관계 한 번에 만들기', () => {
  const at = (id: string, name: string, phys: string, o = {}) => ({ id, name, phys, type: 'V', len: 10, scale: null, pk: false, nn: false, dom: null, desc: '', imp: null, ...o });
  /** 주문.주문고객 → 고객(바로 됨) · 상품.고객번호(PK) → 고객(창에서 물음) */
  const snap = (): Snapshot => {
    const s = sampleSnapshot();
    s.relations = [];
    s.entities[1]!.attrs[1]! = { ...s.entities[1]!.attrs[1]!, name: '주문고객', phys: 'ORD_CUST', fkCand: { table: 'CUST', column: 'CUST_NO' } };
    s.entities[2]!.attrs = [at('p1', '고객번호', 'CUST_NO', { pk: true, nn: true, fkCand: { table: 'CUST', column: 'CUST_NO' } })];
    return s;
  };
  const start = async () => {
    fireEvent.click(await bulk('fk'));
    const dw = await waitFor(() => $('#dw')!);
    const inp = dw.querySelector<HTMLInputElement>('[data-newn]')!;
    fireEvent.change(inp, { target: { value: '상품고객번호' } });
    return dw;
  };
  const confirm = () => fireEvent.click(within($('#dw')!).getByRole('button', { name: '확정 (Enter)' }));
  const list = () => [...document.querySelectorAll('.mc-miss li')].map((x) => x.textContent);

  it('[BH-model-482] 창이 열린 동안 바뀐 것이 없으면 그대로 만든다', async () => {
    const o = await open(snap());
    await start();
    confirm();
    await waitFor(() => expect(o.items().relations).toHaveLength(2));
    expect(list()).toEqual([]);
  });
  it('[BH-model-482][BH-model-483] 후보의 부모가 바뀌면 그 후보는 빼고 이유를 보인다 — 나머지는 만든다', async () => {
    const o = await open(snap());
    await start();
    o.peer(setAt('e-ord', 'a-ocno', 'fkCand', { table: 'PROD', column: 'CUST_NO' }));
    confirm();
    await waitFor(() => expect(o.items().relations).toHaveLength(1));
    expect(o.items().relations[0]).toMatchObject({ from: 'e-cust', to: 'e-prod' });
    expect(o.ent('e-ord').attrs[1]!.fkCand).toEqual({ table: 'PROD', column: 'CUST_NO' });
    expect(list()).toEqual(['주문.주문고객 — 창을 연 사이에 후보의 부모 테이블 · 컬럼이 바뀌어 연결하지 않았습니다 — 다시 확인하세요']);
    expect(toasts().at(-1)).toContain('관계 1개 새로');
    expect(toasts().at(-1)).toContain('1건은 처리하지 못했습니다');
  });
  it('[BH-model-483] 부모 테이블의 물리명이 바뀌면 아무것도 만들지 않고 후보마다 이유를 보인다', async () => {
    const o = await open(snap());
    await start();
    o.peer(setEnt('e-cust', 'phys', 'CUST2'));
    confirm();
    await waitFor(() => expect($('#dw')).toBeNull());
    expect(o.items().relations).toHaveLength(0);
    expect(list()).toEqual(['주문.주문고객 — 부모 테이블 ‘CUST’(물리명)을 이 영역에서 찾지 못했습니다', '상품.고객번호 — 부모 테이블 ‘CUST’(물리명)을 이 영역에서 찾지 못했습니다']);
    expect(toasts().at(-1)).toContain('관계를 만들 수 있는 FK 후보가 없습니다 — 2건을 처리하지 못했습니다');
  });
  it('[BH-model-483] [실행 취소]하면 처리하지 못한 이유 목록도 비운다', async () => {
    const s = snap();
    s.entities[2]!.attrs = [at('p1', '분류', 'CLS', { fkCand: { table: 'NONE', column: 'X' } })];
    const o = await open(s);
    fireEvent.click(await bulk('fk'));
    await waitFor(() => expect(list()).toHaveLength(1));
    expect(o.items().relations).toHaveLength(1);
    fireEvent.click(within(lastToast()).getByRole('button', { name: '실행 취소' }));
    await waitFor(() => expect(o.items().relations).toHaveLength(0));
    expect(list()).toEqual([]);
  });
});

describe('일괄 처리 단추 — 권한(05)', () => {
  it('[BH-model-481][R-17] 이 영역에 model.edit이 없으면(담당 시스템 밖) 숨긴다', async () => {
    await open(xSnap(), meOf('tmodin'), { systemCode: 'RQMS' });
    await waitFor(() => expect($('#pn-check .mc-c')).toBeTruthy());
    expect($('#pn-check [data-mcb]')).toBeNull();
  });
  it('[BH-model-481][R-17] 사용 중지한 영역이면 숨긴다', async () => {
    await open(xSnap(), meOf('tmod'), { off: true });
    await waitFor(() => expect($('#pn-check .mc-c')).toBeTruthy());
    expect($('#pn-check [data-mcb]')).toBeNull();
  });
  it('[BH-model-481][R-17] 편집 권한은 있는데 확정 신청 검토 중이면 흐리게 + 이유', async () => {
    await open(xSnap(), meOf('tmod'), { version: { ver: 3, state: 'review', baseVer: 2, rev: 1, work: null } });
    const b = await bulk('xdiff');
    expect(b.getAttribute('aria-disabled')).toBe('true');
    expect(document.getElementById(b.getAttribute('aria-describedby')!)!.textContent).toBeTruthy();
    fireEvent.click(b);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
