// @vitest-environment jsdom
// T-P3-015b 모델 화면 — 트리 관계 명령(408 ~ 410) · 보기 삭제 안내 · 최근 연 엔터티 · 모델 검증 일괄 처리(481 ~ 489) · 시점 비교 열기. 가짜 catalog + 메모리 포트.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { liveItems, type Snapshot } from '@neodb/model-doc';
import { renderApp } from './render';
import { area, fakeCatalog, sys } from './catalogServer';
import { meOf } from './fixtures';
import { installFlowFakes, sampleSnapshot, useMemoryPort } from './modelFixtures';
import { memoryCheckpointPort } from '../src/pages/model/history/checkpointPort';
import { publishTree } from '../src/shell/treeCmdBus';
import { WorkPanel, type WorkPanelProps } from '../src/pages/model/panel/WorkPanel';
import { render } from '@testing-library/react';
import { createElement } from 'react';
import { fromSnapshot } from '@neodb/model-doc';

beforeAll(() => {
  installFlowFakes();
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
});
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
const A1 = area({ id: 'a1', name: '인사관리', systemCode: 'ERP', version: { ver: 3, state: 'edit', baseVer: 2, rev: 1, work: null } });

async function open(path: string, seed: Snapshot = sampleSnapshot(), who = 'tmod') {
  const mp = useMemoryPort({ seed });
  restores.push(mp.restore);
  renderApp(path, fakeCatalog(meOf(who), [ERP], [A1]).responder);
  await waitFor(() => expect($('#world .react-flow__node')).toBeTruthy());
  return { items: () => liveItems(mp.control.session!.doc) };
}
/** 접힌 묶음(다이어그램 · 관계 · 용어 — T-P3-706)을 펼치고 행을 찾는다 */
const row = (k: string) => {
  const find = () => $(`#tr-obj [data-k="${k}"]`);
  for (let i = 0; i < 3 && !find(); i++) document.querySelectorAll<HTMLElement>('#tr-obj .k-folder[aria-expanded="false"]').forEach((x) => fireEvent.click(x));
  return find()!;
};
async function cmd(k: string, id: string) {
  await waitFor(() => expect(row(k)).toBeTruthy());
  fireEvent.contextMenu(row(k));
  fireEvent.click(await waitFor(() => $(`#tr-ctx [data-cmd="${id}"]`)!));
}
const edges = () => document.querySelectorAll('#cv .react-flow__edge').length;
type Rel = Snapshot['relations'][number];
/** 고객 → 주문 관계의 FK를 뗀 자료 — keep = 주문의 고객번호 속성을 남김 */
const noFkSnap = (o: Partial<Rel> = {}, keep = false): Snapshot => {
  const s = sampleSnapshot();
  s.relations[0] = { ...s.relations[0]!, fk: [], ...o };
  if (!keep) s.entities[1]!.attrs = s.entities[1]!.attrs.filter((a) => a.id !== 'a-ocno');
  return s;
};

describe('트리 관계 명령', () => {
  it('[BH-model-408][BH-model-190] 관계선만 숨기기 → 선 없음 · 안내 토스트 + [실행 취소] → 다시 보이기', async () => {
    const o = await open('/model?area=a1');
    await waitFor(() => expect(edges()).toBe(1));
    await cmd('r:r-co', 'hideline');
    await waitFor(() => expect(edges()).toBe(0));
    expect(toasts().at(-1)).toBe('고객 → 주문 관계선을 ‘전체’ 보기에서 숨겼습니다 · 관계와 FK는 그대로입니다');
    expect(o.items().relations[0]!.fk).toHaveLength(1);
    fireEvent.click(within(lastToast()).getByRole('button', { name: '실행 취소' }));
    await waitFor(() => expect(edges()).toBe(1));
    await cmd('r:r-co', 'hideline');
    await waitFor(() => expect(edges()).toBe(0));
    fireEvent.contextMenu(row('r:r-co'));
    const it0 = $('#tr-ctx [data-cmd="hideline"]')!;
    expect(it0.textContent).toContain('관계선 다시 보이기');
    fireEvent.click(it0);
    await waitFor(() => expect(edges()).toBe(1));
    expect(toasts().at(-1)).toBe('고객 → 주문 관계선을 ‘전체’ 보기에서 다시 보입니다');
  });
  it('[BH-model-409] FK 만들기 — 같은 이름이 없으면 묻지 않고 추가 · 토스트에 FK 이름 · 컬럼 → 부모 물리명 + [실행 취소]', async () => {
    const o = await open('/model?area=a1', noFkSnap());
    await cmd('r:r-co', 'mkfk');
    await waitFor(() => expect(o.items().relations[0]!.fk).toHaveLength(1));
    expect(toasts().at(-1)).toMatch(/^FK \S+를 만들었습니다 · CUST_NO → CUST$/);
    fireEvent.click(within(lastToast()).getByRole('button', { name: '실행 취소' }));
    await waitFor(() => expect(o.items().relations[0]!.fk).toHaveLength(0));
  });
  it('[BH-model-409] 같은 이름의 속성이 있으면 해소 창 — 취소는 그대로, 확정하면 기존 속성을 FK로', async () => {
    const o = await open('/model?area=a1', noFkSnap({}, true));
    await cmd('r:r-co', 'mkfk');
    const dw = await waitFor(() => $('#dw')!);
    fireEvent.click(within(dw).getByRole('button', { name: /^FK 만들기 취소/ }));
    expect(toasts()).toContain('FK 만들기를 취소했습니다 — 모델은 그대로입니다');
    expect(o.items().relations[0]!.fk).toHaveLength(0);
    await cmd('r:r-co', 'mkfk');
    fireEvent.click(within(await waitFor(() => $('#dw')!)).getByRole('button', { name: '확정 (Enter)' }));
    await waitFor(() => expect(o.items().relations[0]!.fk).toEqual([{ child: 'a-ocno', parent: 'a-cno' }]));
    expect(toasts().at(-1)).toMatch(/ · 기존 속성 사용 1개$/);
  });
  it.each([
    ['부모 PK 없음', (s: Snapshot) => s.entities[0]!.attrs.forEach((a) => (a.pk = false)), '게이트 A: 고객에 PK가 없습니다 — 부모의 식별자를 먼저 정하세요'],
    ['테이블 물리명 없음', (s: Snapshot) => (s.entities[1]!.phys = ''), '게이트 A: 주문 테이블 물리명이 없습니다 — 표준 맞추기에서 먼저 정하세요'],
  ])('[BH-model-410] 만들 수 없음 — %s', async (_n, mutate, text) => {
    const s = noFkSnap();
    mutate(s);
    const o = await open('/model?area=a1', s);
    await cmd('r:r-co', 'mkfk');
    expect(toasts().at(-1)).toBe(text);
    expect(o.items().relations[0]!.fk).toHaveLength(0);
  });
  it('[BH-model-409] FK가 있는 관계 · FK 제외 관계에는 FK 만들기가 없다', async () => {
    await open('/model?area=a1', noFkSnap({ noFk: '이력' }));
    await waitFor(() => expect(row('r:r-co')).toBeTruthy());
    fireEvent.contextMenu(row('r:r-co'));
    expect($('#tr-ctx [data-cmd="mkfk"]')).toBeNull();
  });
  it('[BH-_shell-095] 메뉴를 열기 전의 스크롤이 늦게 알려 와도 메뉴는 열린 채 — 연 뒤 스크롤하면 닫힌다', async () => {
    await open('/model?area=a1');
    await waitFor(() => expect(row('r:r-co')).toBeTruthy());
    const full = $('#tr-full')!;
    full.scrollTop = 40;
    fireEvent.contextMenu(row('r:r-co'));
    fireEvent.scroll(full);
    expect($('#tr-ctx')).toBeTruthy();
    full.scrollTop = 80;
    fireEvent.scroll(full);
    expect($('#tr-ctx')).toBeNull();
  });
});

describe('보기 삭제 · 최근 연 엔터티', () => {
  it('[BH-model-413] 보기 삭제 토스트 = 안내(info) + [실행 취소] · [지운 항목 보기] → 지운 항목 패널', async () => {
    const s = sampleSnapshot();
    s.views.push({ id: 'v1', name: '주문 보기', imp: null, pos: [] });
    await open('/model?area=a1', s);
    await cmd('v:v1', 'delete');
    fireEvent.click(within(await waitFor(() => screen.getByRole('dialog', { name: '보기 삭제' }))).getByRole('button', { name: '보기 삭제' }));
    const t = await waitFor(() => lastToast());
    // 안내 아이콘 색(성공 = --success)
    expect(t.innerHTML).toContain('var(--fg-3)');
    expect(t.innerHTML).not.toContain('var(--success)');
    expect(within(t).getByRole('button', { name: '실행 취소' })).toBeTruthy();
    fireEvent.click(within(t).getByRole('button', { name: '지운 항목 보기' }));
    await waitFor(() => expect($('#pn-work')).toBeTruthy());
    expect($('#wk-tab-trash')!.getAttribute('aria-selected')).toBe('true');
  });
  it('[BH-model-137] 엔터티를 고르면 트리 ‘최근 연 엔터티’에 남고, 누르면 그 엔터티를 고른다', async () => {
    await open('/model?area=a1');
    expect($('#tr-rec')!.textContent).toBe('모델에서 엔터티를 열면 여기에 남습니다');
    fireEvent.click($('#n-e-cust')!);
    fireEvent.click($('#n-e-ord')!);
    await waitFor(() => expect([...$('#tr-rec')!.querySelectorAll('.tt')].map((x) => x.textContent)).toEqual(['주문', '고객']));
    expect($('#tr-rec')!.textContent).toContain('인사관리');
    fireEvent.click($('#tr-rec')!.querySelectorAll('a')[1]!);
    await waitFor(() => expect($('#rp-title')!.textContent).toContain('고객'));
  });
});

describe('모델 검증 일괄 처리', () => {
  const at = (id: string, name: string, phys: string, o = {}) => ({ id, name, phys, type: 'V', len: 10, scale: null, pk: false, nn: false, dom: null, desc: '', imp: null, ...o });
  const snap = (): Snapshot => {
    const s = sampleSnapshot();
    s.relations = [];
    s.entities[1]!.attrs[1]! = { ...s.entities[1]!.attrs[1]!, name: '주문고객', phys: 'ORD_CUST', fkCand: { table: 'CUST', column: 'CUST_NO' } };
    s.entities[2]!.attrs = [at('p1', '상품번호', 'PROD_NO', { pk: true, nn: true }), at('p2', '분류', 'CLS', { fkCand: { table: 'NONE', column: 'X' } })];
    s.entities[2]!.xDiff = { n: ['상품기본'], d: [] };
    return s;
  };
  const panel = () => waitFor(() => $('#pn-check')!);
  const bulk = (k: string) => waitFor(() => $<HTMLButtonElement>(`#pn-check [data-mcb="${k}"]`)!);

  it('[BH-model-481][BH-model-482][BH-model-483] FK 후보 n건 [관계 한 번에 만들기] → 관계 · FK, 처리 못 한 이유 목록, 초점 = 패널 제목', async () => {
    const o = await open('/model?area=a1&check=1', snap());
    await panel();
    const b = await bulk('fk');
    expect(b.closest('.mc-b1')!.textContent).toBe('FK 후보 2건관계 한 번에 만들기');
    fireEvent.click(b);
    await waitFor(() => expect(o.items().relations).toHaveLength(1));
    expect(o.items().relations[0]).toMatchObject({ from: 'e-cust', to: 'e-ord', kind: 'nonid', fk: [{ child: 'a-ocno', parent: 'a-cno' }] });
    expect(toasts().at(-1)).toBe('FK 후보 1건을 FK로 지정했습니다 — 관계 1개 새로 · 1건은 처리하지 못했습니다 — 이유 목록');
    expect([...document.querySelectorAll('.mc-miss li')].map((x) => x.textContent)).toEqual(['상품.분류 — 부모 테이블 ‘NONE’(물리명)을 이 영역에서 찾지 못했습니다']);
    expect(document.activeElement?.id).toBe('ck-t');
    fireEvent.click(within(lastToast()).getByRole('button', { name: '실행 취소' }));
    await waitFor(() => expect(o.items().relations).toHaveLength(0));
    expect(o.items().entities.find((e) => e.id === 'e-ord')!.attrs[1]!.fkCand).toBeTruthy();
  });
  it('[BH-model-485] 정의 표 — 바뀐 칸만 저장 · 토스트 + [실행 취소] 한 번 · 비운 칸과 취소는 그대로', async () => {
    const o = await open('/model?area=a1&check=1', snap());
    await panel();
    fireEvent.click(await bulk('def'));
    let dlg = await waitFor(() => screen.getByRole('dialog', { name: /^정의 · 설명 한 번에 입력/ }));
    const input = (name: string) => within(dlg).getByRole('textbox', { name });
    fireEvent.change(input('주문 정의'), { target: { value: '버릴 값' } });
    fireEvent.keyDown(input('주문 정의'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(o.items().entities[1]!.desc).toBe('');
    fireEvent.click(await bulk('def'));
    dlg = await waitFor(() => screen.getByRole('dialog', { name: /^정의 · 설명 한 번에 입력/ }));
    fireEvent.click(within(dlg).getByRole('button', { name: '저장' }));
    expect($('#dt-msg')!.textContent).toBe('바뀐 칸이 없습니다');
    fireEvent.paste(input('주문 정의'), { clipboardData: { getData: () => '주문 기본 정보를 관리\n고객이 낸 주문 번호' } });
    expect($('#dt-msg')!.textContent).toContain('붙여 넣은 2줄 중 2칸을 채웠습니다');
    fireEvent.paste(input('주문 정의'), { clipboardData: { getData: () => '고객\t고객번호\t고객을 구별하는 번호' } });
    expect($('#dt-msg')!.textContent).toContain('붙여 넣은 표에서 정의 1건을 읽었습니다');
    fireEvent.click($('#dt-down')!);
    expect($('#dt-msg')!.textContent).toContain('통합ERP_인사관리_정의입력_v3.csv — ');
    fireEvent.change($('#dt-file')!, { target: { files: [new File(['엔터티명,속성명,정의\n상품,,파는 물건의 기본 정보'], 'a.csv')] } });
    await waitFor(() => expect($('#dt-msg')!.textContent).toContain('올린 파일에서 정의 1건을 읽었습니다'));
    fireEvent.change($('#dt-file')!, { target: { files: [new File(['x'], 'a.xlsx')] } });
    await waitFor(() => expect($('#dt-msg')!.textContent).toContain('CSV로 저장해 올리세요'));
    fireEvent.click(within(dlg).getByRole('button', { name: '저장' }));
    await waitFor(() => expect(toasts().at(-1)).toMatch(/^정의 · 설명 4건을 저장했습니다 — 모델 검증 막음 \d+건 남음$/));
    expect(o.items().entities.find((e) => e.id === 'e-ord')!.desc).toBe('주문 기본 정보를 관리');
    expect(o.items().entities.find((e) => e.id === 'e-prod')!.desc).toBe('파는 물건의 기본 정보');
    fireEvent.click(within(lastToast()).getByRole('button', { name: '실행 취소' }));
    await waitFor(() => expect(o.items().entities.map((e) => e.desc)).toEqual(['고객 기본', '', '']));
  });
  it('[BH-model-481] 값 고르기 — 새 위반이면 막고, 고르면 이름을 바꾸고 표시를 지운다', async () => {
    const s = snap();
    s.entities[2]!.xDiff = { n: ['상품기본', '고객'], d: ['파는 물건'] };
    const o = await open('/model?area=a1&check=1', s);
    await panel();
    fireEvent.click(await bulk('xdiff'));
    const dlg = await waitFor(() => screen.getByRole('dialog', { name: /값 고르기 \(1건\)$/ }));
    fireEvent.click(within(dlg).getByRole('radio', { name: '고객' }));
    fireEvent.click(within(dlg).getByRole('button', { name: '고른 값으로 정리' }));
    expect($('#xd-msg')!.textContent).toContain('이 값으로는 정리할 수 없습니다');
    fireEvent.click(within(dlg).getByRole('radio', { name: '상품기본' }));
    fireEvent.click(within(dlg).getByRole('button', { name: '고른 값으로 정리' }));
    await waitFor(() => expect(o.items().entities.find((e) => e.id === 'e-prod')!.name).toBe('상품기본'));
    expect(toasts().at(-1)).toContain('엑셀 불일치 1건을 고른 값으로 정리했습니다');
  });
  it('[BH-model-484] 부모 키 타입으로 맞추기', async () => {
    const s = sampleSnapshot();
    s.entities[1]!.attrs[1]! = { ...s.entities[1]!.attrs[1]!, len: 5 };
    const o = await open('/model?area=a1&check=1', s);
    await panel();
    fireEvent.click(await bulk('type'));
    await waitFor(() => expect(o.items().entities.find((e) => e.id === 'e-ord')!.attrs[1]!.len).toBe(10));
    expect(toasts().at(-1)).toBe('FK 1개의 타입 · 길이 · 도메인을 부모 키에 맞췄습니다');
  });
  it('[BH-model-481][R-17] 편집 역할이 없으면 처리 단추가 없다', async () => {
    await open('/model?area=a1&check=1', snap(), 'tda');
    await panel();
    expect($('#pn-check .mc-c')).toBeTruthy();
    expect($('#pn-check [data-mcb]')).toBeNull();
  });
});

describe('시점 비교 열기(F-817)', () => {
  it('[BH-model-043] 기준 확정본 비교를 바로 연다 — 확정본이 없으면 안내', async () => {
    const snap0 = sampleSnapshot({ memos: [] });
    const opened = vi.fn(), toast = vi.fn();
    const props = (cps: WorkPanelProps['cps']): WorkPanelProps => ({
      tab: 'cps', setTab: () => {}, onClose: () => {}, doc: fromSnapshot(sampleSnapshot()), rev: 0, me: 'u1', area: 'a1', ver: 3, appliedSeq: 1, act: true, why: null,
      canRun: () => true, names: () => undefined, imports: [], onUndoImport: () => {}, canUndo: () => false, cps, toast, openBase: true, onBaseOpened: opened,
    });
    render(createElement(WorkPanel, props(memoryCheckpointPort([{ id: 'c9', kind: 'confirmed', at: '2026-12-01T00:00:00Z', label: 'v2 확정본', doc: snap0 } as never]))));
    await waitFor(() => expect(screen.getByRole('dialog').textContent).toContain('시점 비교 — ‘v2 확정본'));
    expect(opened).toHaveBeenCalledTimes(1);
    cleanup();
    render(createElement(WorkPanel, props(memoryCheckpointPort([]))));
    await waitFor(() => expect(toast).toHaveBeenCalledWith('그 시점을 찾지 못했습니다 — 보관 기간이 지났거나 지워졌습니다', 'info'));
  });
});
