// @vitest-environment jsdom
// 모델 화면 관계 · 키 · 물리(T-P2-406c) — 가짜 catalog + 메모리 포트로 관계 도구 · 해소 창 · 자식 고르기 · 관계 패널 · PK 끄기/지움 · 논리/물리/통합 · 게이트 A · 제약 탭 · 참조 · 시스템 전체 · 권한.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { createEntity, deleteEntity, liveItems, type Snapshot } from '@neodb/model-doc';
import { renderApp } from './render';
import { area, fakeCatalog, sys } from './catalogServer';
import { meOf } from './fixtures';
import { installFlowFakes, sampleSnapshot, useMemoryPort } from './modelFixtures';

beforeAll(() => installFlowFakes());
let restores: Array<() => void> = [];
afterEach(() => {
  cleanup();
  restores.forEach((r) => r());
  restores = [];
  localStorage.clear();
});

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const loc = () => screen.getByTestId('location').textContent;
const toasts = () => [...document.querySelectorAll('#toasts .toast .tx')].map((t) => t.textContent);
const lastToast = () => toasts().at(-1);
const ERP = sys({ code: 'ERP', name: '통합ERP' });
const A1 = area({ id: 'a1', name: '인사관리', systemCode: 'ERP', version: { ver: 3, state: 'edit', baseVer: 2, rev: 1, work: null } });
const R1 = area({ id: 'r1', name: '공통', systemCode: 'ERP', bad: 7, version: { ver: 2, state: 'confirmed', baseVer: 1, rev: 1, work: null } });

async function open(path: string, who = 'tmod', seed: Snapshot = sampleSnapshot()) {
  const mp = useMemoryPort({ seed });
  restores.push(mp.restore);
  const f = fakeCatalog(meOf(who), [ERP], [A1, R1]);
  renderApp(path, f.responder);
  await waitFor(() => expect($('#world .react-flow__node') ?? $('#cv-start')).toBeTruthy());
  return { control: mp.control, doc: () => mp.control.session!.doc };
}
const items = (o: { doc(): import('yjs').Doc }) => liveItems(o.doc());
const node = (id: string) => $(`#n-${id}`)!;
const key = (k: string, o: Record<string, unknown> = {}) => fireEvent.keyDown($('#cv')!, { key: k, ...o });
const toastBtn = (name: string) => within($('#toasts')!).getAllByRole('button', { name }).at(-1)!;
/** 엔터티를 골라 패널 ‘관계’ 탭에서 그 관계를 연다 */
async function openRel(eid: string, label: string) {
  fireEvent.click(node(eid));
  await waitFor(() => expect($('#rpt-rels')).toBeTruthy());
  fireEvent.click($('#rpt-rels')!);
  fireEvent.click(screen.getByRole('link', { name: label }));
  await waitFor(() => expect($('#rp-title')!.textContent).toMatch(/^관계/));
}
const ent = (id: string, name: string, phys: string, attrs: Snapshot['entities'][number]['attrs'], o: Partial<Snapshot['entities'][number]> = {}) => ({ id, name, phys, desc: '', ref: null, imp: null, attrs, ...o });
const at = (id: string, name: string, phys: string, o: Partial<Snapshot['entities'][number]['attrs'][number]> = {}) => ({ id, name, phys, type: 'V', len: 10, scale: null, pk: false, nn: false, dom: null, desc: '', imp: null, ...o });

describe('관계 도구 · 만들기', () => {
  it('[BH-model-089][BH-model-090][BH-model-091] [관계] — 도구 켜짐 · 종류 메뉴 · 안내, 다시 누르면 메뉴 닫힘, 종류 고르면 글자 바뀜', async () => {
    await open('/model?area=a1');
    fireEvent.click($('#relbtn')!);
    expect($('#relmenu')).toBeTruthy();
    expect($('#hint')!.textContent).toBe('부모 엔터티를 클릭하세요 · Esc 취소');
    expect($('#relbtn')!.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click($('#relbtn')!);
    expect($('#relmenu')).toBeNull();
    fireEvent.click($('#relbtn')!);
    fireEvent.click(screen.getByRole('menuitemradio', { name: /1:N 식별/ }));
    expect($('#reltype')!.textContent).toBe('1:N 식별');
    expect($('#relbtn')!.getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByRole('menuitemradio', { name: /배타/ })).toBeNull();
  });
  it('[BH-model-191][BH-model-192][LG-R04][PH-R01] 부모 → 자식 클릭 — 묻지 않고 관계 + FK, 관계 패널 · 토스트 + [실행 취소]', async () => {
    const o = await open('/model?area=a1');
    fireEvent.click($('#relbtn')!);
    fireEvent.click(node('e-cust'));
    expect($('#hint')!.textContent).toBe('자식 엔터티를 클릭하세요 · 같은 엔터티를 누르면 재귀 관계 · Esc 취소');
    fireEvent.click(node('e-prod'));
    await waitFor(() => expect($('#rp-title')!.textContent).toBe('관계'));
    expect($('#rp-sub')!.textContent).toBe('고객 → 상품');
    expect(lastToast()).toBe('고객 → 상품 관계 · FK 1개 추가');
    expect(toastBtn('실행 취소')).toBeTruthy();
    const r = items(o).relations.find((x) => x.to === 'e-prod')!;
    expect(r.fk).toHaveLength(1);
    expect(items(o).entities.find((e) => e.id === 'e-prod')!.attrs[0]).toMatchObject({ phys: 'CUST_NO', nn: true });
  });
  it('[BH-model-195][BH-model-314][BH-model-315] M:N — FK 없이 관계 · [교차 엔터티로 해소] = 교차 엔터티 + 식별 관계 2개(한 번)', async () => {
    const o = await open('/model?area=a1');
    fireEvent.click($('#relbtn')!);
    fireEvent.click(screen.getByRole('menuitemradio', { name: /M:N/ }));
    fireEvent.click(node('e-cust'));
    fireEvent.click(node('e-ord'));
    await waitFor(() => expect(lastToast()).toBe('고객 ↔ 주문 M:N 관계를 만들었습니다 — 관계 패널의 [M:N 해소]로 교차 엔터티를 만드세요'));
    expect($('#mn-ban')!.textContent).toContain('교차 엔터티 제안: 고객주문관계 CUST_ORD_R · 식별 관계 2개 · PK = 고객번호, 주문번호');
    fireEvent.click($('#mn-go')!);
    await waitFor(() => expect(lastToast()).toBe('M:N을 해소했습니다 — 교차 엔터티 ‘고객주문관계’ · 식별 관계 2개 · PK 2개'));
    const L = items(o);
    const x = L.entities.find((e) => e.name === '고객주문관계')!;
    expect(x.attrs.filter((a) => a.pk).map((a) => a.phys)).toEqual(['CUST_NO', 'ORD_NO']);
    expect(L.relations.filter((r) => r.to === x.id && r.kind === 'id')).toHaveLength(2);
    expect(L.relations.some((r) => r.kind === 'mn')).toBe(false);
  });
  it('[BH-model-196][BH-model-312] 부모 식별자 없음 — 관계만 · [식별자 지정] · 패널 FK 대기', async () => {
    await open('/model?area=a1');
    fireEvent.click($('#relbtn')!);
    fireEvent.click(node('e-prod'));
    fireEvent.click(node('e-cust'));
    await waitFor(() => expect(lastToast()).toBe('‘상품’에 식별자가 없어 FK를 만들지 않았습니다(FK 대기) — 식별자를 정하면 FK가 채워집니다'));
    expect($('#rel-wait')!.textContent).toContain('FK 대기 — 상품에 식별자가 없습니다. 식별자를 정하면 FK가 채워집니다.');
    fireEvent.click(toastBtn('식별자 지정'));
    await waitFor(() => expect($('#rp-title')!.textContent).toBe('상품'));
  });
  // T-P2-G6F35: 참조 안내 띠는 선택에 따라 생긴다 — 누르는 순간(focus 선택) 캔버스 내용이 밀리면 손을 뗀 곳이 바탕이 되어 선택이 풀렸다(E2E g6f08 217).
  // 목업 model.css 104(.cv-banner absolute 덧그림) · 26(#world top:0) — 선택에 딸린 띠는 내용을 밀지 않는다
  it('[BH-model-217] 참조 엔터티를 골라 안내 띠가 생겨도 캔버스 내용 위치(#world top)는 그대로', async () => {
    const seed = sampleSnapshot({ entities: [...sampleSnapshot().entities, ent('e-ref', '부서', 'DEPT', [at('d1', '부서코드', 'DEPT_CD', { pk: true, nn: true })], { ref: { area: 'r1', id: 'x-dept' } })] });
    await open('/model?area=a1', 'tmod', seed);
    await waitFor(() => expect(node('e-ref').querySelector('.rtag')).not.toBeNull());
    const top0 = $('#world')!.style.top;
    fireEvent.click(node('e-ref'));
    await waitFor(() => expect($('#ban-ref')).not.toBeNull());
    expect($('#world')!.style.top).toBe(top0);
  });
  it('[BH-model-197][BH-model-180][BH-model-248][BH-model-217] 참조 엔터티 — 태그 · 안내 띠 + 원본 열기 · 자식 불가 · Delete = 참조 해제', async () => {
    const seed = sampleSnapshot({ entities: [...sampleSnapshot().entities, ent('e-ref', '부서', 'DEPT', [at('d1', '부서코드', 'DEPT_CD', { pk: true, nn: true })], { ref: { area: 'r1', id: 'x-dept' } })] });
    await open('/model?area=a1', 'tmod', seed);
    await waitFor(() => expect(node('e-ref').querySelector('.rtag')!.textContent).toBe('공통 · 참조'));
    fireEvent.click(node('e-ref'));
    await waitFor(() => expect($('#ban-ref')!.textContent).toContain('공통 확정본의 참조입니다. 이 영역에서는 관계만 맺고, 수정은 원본 영역에서 합니다.'));
    expect($('#ref-open')!.getAttribute('href')).toBe('/model?area=r1&focus=x-dept');
    key('Delete');
    await waitFor(() => expect(screen.getByRole('button', { name: '참조 해제' })).toBeTruthy());
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    fireEvent.click($('#relbtn')!);
    fireEvent.click(node('e-cust'));
    fireEvent.click(node('e-ref'));
    expect(lastToast()).toBe('다른 영역에서 참조한 엔터티는 자식이 될 수 없습니다 — 원본 영역에서 수정하세요');
  });
});

describe('중복 속성 해소 창(LG-R07)', () => {
  it('[BH-model-199][BH-model-201][BH-model-036][LG-R07] 두 번째 관계 = 팝오버, 열린 동안 문서 그대로 · Esc = 아무것도 안 만듦 + 부모로 초점', async () => {
    const o = await open('/model?area=a1');
    const before = JSON.stringify(items(o));
    fireEvent.click($('#relbtn')!);
    fireEvent.click(node('e-cust'));
    fireEvent.click(node('e-ord'));
    const dw = await waitFor(() => $('#dw.pop')!);
    expect(within(dw).getByText('같은 두 엔터티의 두 번째 관계 — 역할명을 정하세요')).toBeTruthy();
    expect((within(dw).getByRole('radio', { name: /기존 속성을 FK로 사용/ }) as HTMLInputElement).disabled).toBe(true);
    expect(dw.textContent).toContain('고객 → 주문 관계의 FK입니다 — 한 컬럼은 관계 하나의 FK만 됩니다');
    expect(JSON.stringify(items(o))).toBe(before);
    fireEvent.keyDown(within(dw).getByRole('textbox'), { key: 'Escape' });
    expect($('#dw')).toBeNull();
    expect(lastToast()).toBe('연결을 취소했습니다 — 모델은 그대로입니다');
    expect(JSON.stringify(items(o))).toBe(before);
    await waitFor(() => expect(document.activeElement).toBe(node('e-cust')));
  });
  it('[BH-model-200][BH-model-441][F-011] 새 이름 즉시 검사(aria-invalid · describedby) · Enter 확정 = 관계 + 역할 컬럼 한 번 · 관계 패널 제목으로 초점', async () => {
    const o = await open('/model?area=a1');
    fireEvent.click($('#relbtn')!);
    fireEvent.click(node('e-cust'));
    fireEvent.click(node('e-ord'));
    const dw = await waitFor(() => $('#dw')!);
    const inp = within(dw).getByRole('textbox') as HTMLInputElement;
    expect(inp.value).toBe('원고객번호');
    fireEvent.change(inp, { target: { value: '' } });
    expect(inp.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(inp.getAttribute('aria-describedby')!)!.textContent).toBe('이름을 입력하세요');
    expect((within(dw).getByRole('button', { name: '확정 (Enter)' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(inp, { target: { value: '주문고객번호' } });
    expect(inp.getAttribute('aria-invalid')).toBeNull();
    fireEvent.keyDown(inp, { key: 'Enter' });
    await waitFor(() => expect(lastToast()).toBe('고객 → 주문 관계 · FK 1개 추가 · 새 이름 1개 — 표준 맞추기에서 용어를 확인하세요'));
    const ord = items(o).entities.find((e) => e.id === 'e-ord')!;
    expect(ord.attrs.find((a) => a.name === '주문고객번호')!.phys).toBe('ORG_CUST_NO');
    expect(items(o).relations).toHaveLength(2);
    await waitFor(() => expect(document.activeElement).toBe($('#rp-title')));
  });
  it('[BH-model-201][LG-R07][TP2406c-03] 창이 열린 사이 부모 키 타입이 바뀌면 확정해도 문서 그대로 + 행 오류 · 다시 확정 = 새 타입', async () => {
    const o = await open('/model?area=a1');
    fireEvent.click($('#relbtn')!);
    fireEvent.click(node('e-cust'));
    fireEvent.click(node('e-ord'));
    const dw = await waitFor(() => $('#dw')!);
    const { setAttr } = await import('../src/pages/model/edits');
    setAttr(o.doc(), 'e-cust', 'a-cno', { len: 20 });
    const before = JSON.stringify(items(o));
    fireEvent.keyDown(within(dw).getByRole('textbox'), { key: 'Enter' });
    await waitFor(() => expect($('#dw')!.textContent).toContain('모델이 그사이 바뀌었습니다 — 항목을 다시 확인하고 확정하세요'));
    expect(JSON.stringify(items(o))).toBe(before);
    fireEvent.keyDown(within($('#dw')!).getByRole('textbox'), { key: 'Enter' });
    await waitFor(() => expect($('#dw')).toBeNull());
    expect(items(o).relations).toHaveLength(2);
    expect(items(o).entities.find((e) => e.id === 'e-ord')!.attrs.find((a) => a.phys === 'ORG_CUST_NO')!.len).toBe(20);
  });
  it('[BH-model-202] ‘기존 관계 열기’ — 새 관계 없이 기존 관계 패널', async () => {
    const o = await open('/model?area=a1');
    fireEvent.click($('#relbtn')!);
    fireEvent.click(node('e-cust'));
    fireEvent.click(node('e-ord'));
    fireEvent.click(await waitFor(() => screen.getByText('기존 관계 열기')));
    await waitFor(() => expect($('#rp-title')!.textContent).toBe('관계'));
    expect(($('#rel-name') as HTMLInputElement).value).toBe('주문하다');
    expect(items(o).relations).toHaveLength(1);
  });
  it('[BH-model-199][BH-model-442][BH-model-437][BH-model-443] 2건 이상 = 모달 · 기본 선택(물리명 같으면 기존 속성) · 모두 새 이름', async () => {
    const seed = sampleSnapshot({
      entities: [
        ent('P', '계약', 'CTRT', [at('k1', '계약번호', 'CTRT_NO', { pk: true, nn: true }), at('k2', '차수', 'SEQ', { pk: true, nn: true }), at('k3', '구분', 'SE', { pk: true, nn: true })]),
        ent('C', '청구', 'BILL', [at('x', '계약번호', 'CTRT_NO'), at('y', '차수', 'SEQ')]),
      ],
      relations: [],
      views: [],
      memos: [],
    });
    const o = await open('/model?area=a1', 'tmod', seed);
    fireEvent.click($('#relbtn')!);
    fireEvent.click(node('P'));
    fireEvent.click(node('C'));
    const dw = await waitFor(() => $('#dw.modal')!);
    expect(dw.getAttribute('aria-modal')).toBe('true');
    expect(within(dw).getByText('자식 엔터티에 같은 이름의 속성이 있습니다 (2건)')).toBeTruthy();
    expect(dw.textContent).toContain('겹치지 않는 FK 1개는 부모 키와 같은 이름으로 추가합니다.');
    const use = within(dw).getAllByRole('radio', { name: /기존 속성을 FK로 사용/ }) as HTMLInputElement[];
    expect(use.map((r) => r.checked)).toEqual([true, true]);
    expect(document.activeElement).toBe(use[0]);
    fireEvent.click(within(dw).getByRole('button', { name: '모두 새 이름' }));
    expect((within(dw).getAllByRole('radio', { name: /^새 이름으로 만들기/ }) as HTMLInputElement[]).map((r) => r.checked)).toEqual([true, true]);
    fireEvent.click(within(dw).getByRole('button', { name: '모두 기존 속성 사용' }));
    fireEvent.click(within(dw).getByRole('button', { name: '확정 (Enter)' }));
    await waitFor(() => expect(lastToast()).toBe('계약 → 청구 관계 · FK 3개(기존 속성 사용 2)'));
    expect(items(o).entities.find((e) => e.id === 'C')!.attrs).toHaveLength(3);
  });
  it('[BH-model-198] 재귀 — 역할명 창(기존 속성 사용 흐림) · 확정 = 비식별 재귀 관계 ‘상위’', async () => {
    const o = await open('/model?area=a1');
    fireEvent.click($('#relbtn')!);
    fireEvent.click(node('e-cust'));
    fireEvent.click(node('e-cust'));
    const dw = await waitFor(() => $('#dw')!);
    expect(within(dw).getByText('재귀 관계 — 역할명을 정하세요')).toBeTruthy();
    expect(dw.textContent).toContain('재귀 관계는 자기 식별자를 그대로 쓸 수 없습니다 — 역할명(상위○○)이 필요합니다');
    fireEvent.keyDown(within(dw).getByRole('textbox'), { key: 'Enter' });
    await waitFor(() => expect($('#rp-title')!.textContent).toBe('관계 · 재귀'));
    const r = items(o).relations.find((x) => x.from === 'e-cust' && x.to === 'e-cust')!;
    expect(r).toMatchObject({ kind: 'nonid', name: '상위', opt: 'may' });
    expect(items(o).entities[0]!.attrs.find((a) => a.phys === 'UPR_CUST_NO')!.nn).toBe(false);
  });
});

describe('키보드 관계 · 권한', () => {
  it('[BH-model-203][BH-model-204][BH-model-205] 엔터티 선택 후 R — 자식 고르기 · 2 = 식별 · 거르기 · Enter', async () => {
    const o = await open('/model?area=a1');
    fireEvent.click(node('e-ord'));
    key('r');
    const pk = await waitFor(() => $('#cpick')!);
    expect(within(pk).getByText('주문 → 자식 고르기')).toBeTruthy();
    expect(within(pk).getByText('(재귀)')).toBeTruthy();
    fireEvent.keyDown(pk, { key: '2' });
    expect($('#reltype')!.textContent).toBe('1:N 식별');
    const q = within(pk).getByRole('combobox');
    fireEvent.change(q, { target: { value: '없는이름' } });
    expect(pk.textContent).toContain('맞는 엔터티가 없습니다');
    fireEvent.change(q, { target: { value: '상품' } });
    fireEvent.keyDown(q, { key: 'Enter' });
    await waitFor(() => expect(lastToast()).toBe('주문 → 상품 관계 · FK 1개 추가 (자식 식별자)'));
    expect(items(o).entities.find((e) => e.id === 'e-prod')!.attrs[0]).toMatchObject({ phys: 'ORD_NO', pk: true });
  });
  it('[BH-model-206] Esc — 자식 고르기 닫고 부모로 초점', async () => {
    await open('/model?area=a1');
    fireEvent.click(node('e-ord'));
    key('r');
    fireEvent.keyDown(await waitFor(() => $('#cpick')!), { key: 'Escape' });
    expect($('#cpick')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(node('e-ord')));
  });
  it('[BH-model-207][BH-model-301] 조회 전용(tview) — 관계 도구 숨김 · R = 이유 토스트 · 관계 패널 읽기만 + 이유', async () => {
    await open('/model?area=a1', 'tview');
    expect($('#relbtn')).toBeNull();
    fireEvent.click(node('e-ord'));
    key('r');
    expect($('#cpick')).toBeNull();
    expect(toasts().length).toBeGreaterThan(0);
    await openRel('e-ord', '고객 → 주문');
    expect($('#rel-ro')!.textContent).toBe('조회 전용 — 이 영역을 고칠 권한이 없습니다.');
    expect(($('#rel-name') as HTMLInputElement).disabled).toBe(true);
    expect(($('#rel-del') as HTMLButtonElement).disabled).toBe(true);
    // 조회 전용도 FK 짝 목록은 그리되 비활성(목업 3013줄 — BH-model-301, T-P2-G6F01)
    expect(($('#rel-pairs select') as HTMLSelectElement).disabled).toBe(true);
  });
  it('[BH-model-095][R-17] 담당 밖(tmodin) — 관계 버튼 흐리게 + 이유', async () => {
    await open('/model?area=r1', 'tmodin');
    const b = await waitFor(() => $('#relbtn')!);
    expect(b.getAttribute('aria-disabled')).toBe('true');
    expect(b.title).toMatch(/^관계 \(R\) — /);
  });
});

describe('관계 패널', () => {
  it('[BH-model-299][BH-model-300][BH-model-302][BH-model-307][BH-model-308][BH-model-316][BH-model-319] 관계 탭 · 관계명 · 카디널리티(1:1 UK) · 선택성(FK 필수) · ON DELETE', async () => {
    const o = await open('/model?area=a1');
    fireEvent.click(node('e-prod'));
    await waitFor(() => expect($('#rpt-rels')).toBeTruthy());
    fireEvent.click($('#rpt-rels')!);
    expect($('#rel-none')!.textContent).toBe('관계 없음');
    await openRel('e-ord', '고객 → 주문');
    expect($('.relhd')!.textContent).toBe('고객주문');
    const nm = $('#rel-name') as HTMLInputElement;
    fireEvent.change(nm, { target: { value: '주문함' } });
    fireEvent.blur(nm);
    expect(lastToast()).toBe('관계명을 바꿨습니다');
    expect(items(o).relations[0]!.name).toBe('주문함');
    fireEvent.change($('[data-rcard]')!, { target: { value: '1' } });
    expect(lastToast()).toBe('고객 1개는 주문을 정확히 1개 가집니다 · 1:1 보장 UK를 붙였습니다');
    expect(items(o).relations[0]).toMatchObject({ card: '1', kind: 'one' });
    expect($('.reldb')!.textContent).toContain('UK (CUST_NO)');
    expect(($('#rel-ondel option[value="setnull"]') as HTMLOptionElement).disabled).toBe(true);
    fireEvent.change($('[data-ropt]')!, { target: { value: 'may' } });
    expect(lastToast()).toBe('주문에는 고객이 없어도 된다 — FK 비워 둘 수 있음');
    expect(items(o).entities[1]!.attrs.find((a) => a.id === 'a-ocno')!.nn).toBe(false);
    fireEvent.change($('#rel-ondel')!, { target: { value: 'setnull' } });
    expect(lastToast()).toBe('부모 행을 지울 때: 자식의 FK를 비우기 (SET NULL) — DDL에만 반영됩니다');
    expect($('#rel-fkname')!.textContent).toBe('ORD_CUST_FK1');
    fireEvent.change($('[data-ropt]')!, { target: { value: 'must' } });
    expect(lastToast()).toBe('주문에는 고객이 반드시 있다 — FK 필수 · FK가 필수라 ON DELETE를 ‘막기’로 바꿨습니다');
  });
  it('[BH-model-303][BH-model-304][BH-model-305][BH-model-309] 식별 전환 — 미리보기(취소에 초점 · 0.3초 뒤 적용) → FK가 식별자 · 필수, 선택성 잠김', async () => {
    const o = await open('/model?area=a1');
    await openRel('e-ord', '고객 → 주문');
    fireEvent.click($('[data-rk="id"]')!);
    const band = $('#rel-kind-pend')!;
    expect(band.textContent).toContain('식별 관계로 바꾸면');
    expect(band.textContent).toContain('주문 · FK 1개 (고객번호)가 식별자(PK) · 필수가 됩니다');
    expect(document.activeElement!.textContent).toBe('취소 (Esc)');
    const go = within(band).getByRole('button', { name: '적용' }) as HTMLButtonElement;
    expect(go.disabled).toBe(true);
    fireEvent.keyDown(band, { key: 'Escape' });
    expect($('#rel-kind-pend')).toBeNull();
    fireEvent.click($('[data-rk="id"]')!);
    await waitFor(() => expect((within($('#rel-kind-pend')!).getByRole('button', { name: '적용' }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(within($('#rel-kind-pend')!).getByRole('button', { name: '적용' }));
    await waitFor(() => expect(lastToast()).toBe('식별 관계로 바꿨습니다 — FK 1개가 식별자 · 필수가 됐습니다'));
    expect(items(o).entities[1]!.attrs.find((a) => a.id === 'a-ocno')!.pk).toBe(true);
    expect(($('[data-ropt]') as HTMLSelectElement).disabled).toBe(true);
    expect($('[data-ropt]')!.title).toBe('식별 관계는 부모가 반드시 있습니다');
  });
  it('[BH-model-470] 식별 전환이 고리를 닫으면 — 미리보기 없이 바로 위험 토스트 · 아무것도 바꾸지 않음(목업 model.html 3043 relSetKind)', async () => {
    const s = sampleSnapshot();
    const seed: Snapshot = { ...s, relations: [...s.relations, { id: 'r-oc', from: 'e-ord', to: 'e-cust', kind: 'id', name: '되돌다', card: '0n', opt: 'must', onDelete: 'none', imp: null, fk: [] }] };
    const o = await open('/model?area=a1', 'tmod', seed);
    await openRel('e-ord', '고객 → 주문');
    fireEvent.click($('[data-rk="id"]')!);
    expect($('#rel-kind-pend'), '미리보기 띠 없음').toBeNull();
    expect(lastToast()).toBe('식별 관계가 돌아옵니다(고객 → 주문 → 고객 …) — 키를 끝없이 내려보내게 되어 계획을 만들지 못했습니다. 아무것도 바꾸지 않았습니다 — 순환하는 관계 하나를 비식별로 바꾼 뒤 다시 하세요');
    expect(items(o).relations.find((r) => r.id === 'r-co')!.kind).toBe('nonid');
    expect($('[data-rk="nonid"]')!.getAttribute('aria-pressed')).toBe('true');
  });
  it('[BH-model-310][BH-model-311] FK 짝 —없음으로 바꾸면 FK 누락, 다시 맞추면 맞춤 · 다른 관계 FK는 흐림', async () => {
    const o = await open('/model?area=a1');
    await openRel('e-ord', '고객 → 주문');
    const sel = $('[data-rmap="a-cno"]') as HTMLSelectElement;
    fireEvent.change(sel, { target: { value: '' } });
    expect(lastToast()).toBe('FK 짝을 바꿨습니다 — 아직 고객번호의 짝이 없습니다');
    expect(items(o).relations[0]!.fk).toEqual([]);
    // 자식 PK는 비식별 관계의 FK가 될 수 없다(applyFkPlan key)
    fireEvent.change($('[data-rmap="a-cno"]')!, { target: { value: 'a-ono' } });
    expect(lastToast()).toBe('주문의 식별자(PK)입니다 — 비식별 관계의 FK로 쓸 수 없습니다');
    expect(items(o).relations[0]!.fk).toEqual([]);
    fireEvent.change($('[data-rmap="a-cno"]')!, { target: { value: 'a-ocno' } });
    expect(lastToast()).toBe('FK 짝을 맞췄습니다 · CUST_NO → CUST');
    expect(items(o).relations[0]!.fk).toEqual([{ child: 'a-ocno', parent: 'a-cno' }]);
  });
  it('[BH-model-310][TP2406c-02] 식별 관계 FK 짝 바꾸기 — 손자의 앞 키 FK는 지우고 새 짝을 손자에 전파(한 갱신)', async () => {
    const seed = sampleSnapshot({
      entities: [
        ent('A', '고객', 'CUST', [at('a1', '고객번호', 'CUST_NO', { pk: true, nn: true })]),
        ent('B', '계좌', 'ACCT', [at('b1', '계좌번호', 'ACCT_NO', { pk: true, nn: true }), at('ba', '고객번호', 'CUST_NO', { pk: true, nn: true }), at('b2', '대표고객번호', 'REP_CUST_NO')]),
        ent('C', '거래', 'TRX', [at('c1', '거래번호', 'TRX_NO', { pk: true, nn: true }), at('cb', '계좌번호', 'ACCT_NO', { pk: true, nn: true }), at('ca', '고객번호', 'CUST_NO', { pk: true, nn: true })]),
      ],
      relations: [
        { id: 'rab', from: 'A', to: 'B', kind: 'id', name: '', card: '0n', opt: 'must', onDelete: 'none', imp: null, fk: [{ child: 'ba', parent: 'a1' }] },
        { id: 'rbc', from: 'B', to: 'C', kind: 'id', name: '', card: '0n', opt: 'must', onDelete: 'none', imp: null, fk: [{ child: 'cb', parent: 'b1' }, { child: 'ca', parent: 'ba' }] },
      ],
      views: [{ id: 'all', name: '전체', imp: null, pos: [{ entity: 'A', x: 40, y: 40 }, { entity: 'B', x: 400, y: 40 }, { entity: 'C', x: 760, y: 40 }] }],
      memos: [],
    });
    const o = await open('/model?area=a1', 'tmod', seed);
    await openRel('B', '고객 → 계좌');
    let n = 0;
    o.doc().on('update', () => n++);
    fireEvent.change($('[data-rmap="a1"]')!, { target: { value: 'b2' } });
    await waitFor(() => expect(toasts()).toContain('손자 엔터티의 FK 2개도 함께 맞췄습니다'));
    expect(n).toBe(1);
    const L = items(o);
    const C = L.entities.find((e) => e.id === 'C')!;
    expect(C.attrs.some((a) => a.id === 'ca')).toBe(false);
    const nc = L.relations.find((r) => r.id === 'rbc')!.fk.find((f) => f.parent === 'b2')!;
    expect(C.attrs.find((a) => a.id === nc.child)!.phys).toBe('REP_CUST_NO');
    expect(L.relations.find((r) => r.id === 'rbc')!.fk.some((f) => f.child === 'ca')).toBe(false);
  });
  it('[BH-model-320][BH-model-321][BH-model-322][BH-model-323][BH-model-324] 관계 삭제 — 확인 띠(일반 컬럼으로 남김 · FK 컬럼도 삭제) · [이 컬럼도 지우기] · 취소 = 버튼으로 초점', async () => {
    const o = await open('/model?area=a1');
    await openRel('e-ord', '고객 → 주문');
    fireEvent.click($('#rel-del')!);
    let band = $('#rel-pend')!;
    expect(band.textContent).toContain('모델에서 고객 → 주문 관계를 삭제합니다');
    expect(within(band).getAllByRole('button').map((b) => b.textContent)).toEqual(['일반 컬럼으로 남김', 'FK 컬럼도 삭제', '취소 (Esc)']);
    fireEvent.click(within(band).getByRole('button', { name: '취소 (Esc)' }));
    await waitFor(() => expect(document.activeElement).toBe($('#rel-del')));
    fireEvent.click($('#rel-del')!);
    band = $('#rel-pend')!;
    await waitFor(() => expect((within(band).getByRole('button', { name: '일반 컬럼으로 남김' }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(within(band).getByRole('button', { name: '일반 컬럼으로 남김' }));
    expect(lastToast()).toBe('고객 → 주문 관계를 삭제했습니다 · 컬럼 1개는 일반 컬럼으로 남김');
    expect(items(o).relations).toHaveLength(0);
    expect(items(o).entities[1]!.attrs.some((a) => a.id === 'a-ocno')).toBe(true);
    fireEvent.click(toastBtn('이 컬럼도 지우기'));
    expect(lastToast()).toBe('남긴 컬럼 1개를 지웠습니다');
    expect(items(o).entities[1]!.attrs.some((a) => a.id === 'a-ocno')).toBe(false);
  });
  it('[BH-model-320] FK 컬럼이 없는 관계 · Delete = 바로 삭제', async () => {
    const o = await open('/model?area=a1');
    fireEvent.click($('#relbtn')!);
    fireEvent.click(node('e-prod'));
    fireEvent.click(node('e-cust'));
    await waitFor(() => expect($('#rp-title')!.textContent).toBe('관계'));
    key('Delete');
    await waitFor(() => expect(lastToast()).toBe('상품 → 고객 관계를 삭제했습니다'));
    expect(items(o).relations).toHaveLength(1);
  });
});

describe('키 — PK 끄기 · 지움 = FK만 끊기', () => {
  it('[BH-model-257][BH-model-258][BH-model-447] PK 끄기(자식 FK 있음) — 확인 띠([자식 FK도 삭제] 없음) → 관계 유지 · [이 컬럼도 지우기]', async () => {
    const o = await open('/model?area=a1&focus=e-cust&attr=1');
    await waitFor(() => expect($('tr[data-a="a-cno"]')).toBeTruthy());
    fireEvent.keyDown($('tr[data-a="a-cno"]')!, { key: ' ' });
    const band = $('#key-pend')!;
    expect(band.textContent).toContain('‘고객번호’를 식별자에서 뺄까요?');
    expect(band.textContent).toContain('이 PK를 받은 자식 FK 1개는 FK만 풀리고 속성은 남습니다. 관계는 그대로입니다 · 마지막 식별자라 관계는 FK 대기가 됩니다');
    expect(within(band).queryByRole('button', { name: /자식 FK도 삭제/ })).toBeNull();
    fireEvent.click(within(band).getByRole('button', { name: '확인' }));
    expect(lastToast()).toBe('‘고객번호’를 식별자에서 뺐습니다 · 자식 FK 1개는 일반 속성으로 남김 · 관계 유지');
    expect(items(o).relations).toHaveLength(1);
    expect(items(o).relations[0]!.fk).toEqual([]);
    fireEvent.click(toastBtn('이 컬럼도 지우기'));
    expect(lastToast()).toBe('남긴 컬럼 1개를 지웠습니다');
  });
  it('[BH-model-259][BH-model-271][BH-model-273] FK 속성 — PK 확인란 잠김 · Delete = 속성만 / 관계까지', async () => {
    const o = await open('/model?area=a1&focus=e-ord&attr=2');
    await waitFor(() => expect($('tr[data-a="a-ocno"]')).toBeTruthy());
    const pk = within($('tr[data-a="a-ocno"]')!).getByRole('checkbox', { name: '고객번호 식별자(PK)' }) as HTMLInputElement;
    expect(pk.disabled).toBe(true);
    expect(pk.title).toBe('FK의 PK 여부는 관계 유형이 정합니다 — 관계선을 선택해 식별/비식별로 전환하세요');
    fireEvent.keyDown($('tr[data-a="a-ocno"]')!, { key: 'Delete' });
    const band = $('#key-pend')!;
    expect(band.textContent).toContain('관계 고객 → 주문의 FK입니다. 속성만 지우면 관계는 남고 FK 누락으로 표시됩니다.');
    fireEvent.click(within(band).getByRole('button', { name: '관계까지 삭제' }));
    expect(lastToast()).toBe('‘고객번호’를 삭제했습니다 · 관계 1개 삭제');
    expect(items(o).relations).toHaveLength(0);
  });
  it('[BH-model-256][BH-model-270][BH-model-272][BH-model-273] PK 끄기(자식 없음) = 바로 · PK 지움(자식 있음) = 확인 띠 · Esc 취소 · 확인 = FK만 끊기', async () => {
    const o = await open('/model?area=a1&focus=e-ord&attr=1');
    await waitFor(() => expect($('tr[data-a="a-ono"]')).toBeTruthy());
    fireEvent.keyDown($('tr[data-a="a-ono"]')!, { key: ' ' });
    expect(lastToast()).toBe('‘주문번호’를 식별자에서 뺐습니다');
    expect(items(o).entities[1]!.attrs.find((a) => a.id === 'a-ono')!.pk).toBe(false);
    fireEvent.click(node('e-cust'));
    await waitFor(() => expect($('tr[data-a="a-cno"]')).toBeTruthy());
    fireEvent.keyDown($('tr[data-a="a-cno"]')!, { key: 'Delete' });
    let band = $('#key-pend')!;
    expect(band.textContent).toContain('‘고객번호’를 삭제할까요?');
    expect(band.textContent).toContain('마지막 식별자입니다 — 지우면 이 엔터티는 식별자 없음이 되고, 자식 관계의 FK를 만들 수 없습니다.');
    fireEvent.keyDown(band, { key: 'Escape' });
    expect($('#key-pend')).toBeNull();
    fireEvent.keyDown($('tr[data-a="a-cno"]')!, { key: 'Delete' });
    band = $('#key-pend')!;
    fireEvent.click(within(band).getByRole('button', { name: '확인' }));
    expect(lastToast()).toBe('‘고객번호’를 삭제했습니다 · 자식 FK 1개는 일반 속성으로 남김 · 관계 유지');
    expect(items(o).relations[0]!.fk).toEqual([]);
    expect(toastBtn('이 컬럼도 지우기')).toBeTruthy();
  });
  it('[BH-model-271][BH-model-273] FK 속성 [속성만 삭제 (관계 유지)] — 관계는 FK 누락으로 남음', async () => {
    const o = await open('/model?area=a1&focus=e-ord&attr=2');
    await waitFor(() => expect($('tr[data-a="a-ocno"]')).toBeTruthy());
    fireEvent.keyDown($('tr[data-a="a-ocno"]')!, { key: 'Delete' });
    fireEvent.click(within($('#key-pend')!).getByRole('button', { name: '속성만 삭제 (관계 유지)' }));
    expect(lastToast()).toBe('‘고객번호’를 삭제했습니다 · 관계는 FK 누락으로 남습니다');
    expect(items(o).relations).toHaveLength(1);
  });
  it('[BH-model-444][BH-model-255] PK 켜기 — 자식에 같은 이름 = 해소 창 · [PK 지정 취소] = 그대로 · 겹침 없으면 전파', async () => {
    const seed = sampleSnapshot({
      entities: [ent('P', '상품', 'PROD', [at('p1', '상품번호', 'PROD_NO')]), ent('C', '주문상품', 'ORD_PROD', [at('c1', '상품번호', 'PROD_NO')]), ent('D', '재고', 'STK', [])],
      relations: [
        { id: 'rpc', from: 'P', to: 'C', kind: 'nonid', name: '', card: '0n', opt: 'must', onDelete: 'none', imp: null, fk: [] },
        { id: 'rpd', from: 'P', to: 'D', kind: 'nonid', name: '', card: '0n', opt: 'must', onDelete: 'none', imp: null, fk: [] },
      ],
      views: [],
      memos: [],
    });
    const o = await open('/model?area=a1&focus=P&attr=1', 'tmod', seed);
    await waitFor(() => expect($('tr[data-a="p1"]')).toBeTruthy());
    fireEvent.keyDown($('tr[data-a="p1"]')!, { key: ' ' });
    const dw = await waitFor(() => $('#dw')!);
    expect(dw.textContent).toContain('겹치지 않는 FK 1개는 부모 키와 같은 이름으로 추가합니다.');
    fireEvent.click(within(dw).getByRole('button', { name: 'PK 지정 취소 (Esc)' }));
    expect(lastToast()).toBe('‘상품번호’ PK 지정을 취소했습니다 — 모델은 그대로입니다');
    expect(items(o).entities.find((e) => e.id === 'P')!.attrs[0]!.pk).toBe(false);
    fireEvent.keyDown($('tr[data-a="p1"]')!, { key: ' ' });
    fireEvent.click(await waitFor(() => within($('#dw')!).getByRole('button', { name: '확정 (Enter)' })));
    await waitFor(() => expect(lastToast()).toBe('‘상품번호’를 식별자(PK)로 지정했습니다 — 필수가 켜졌습니다 · 자식 엔터티 FK 2개(기존 속성 사용 1)'));
    const L = items(o);
    expect(L.entities.find((e) => e.id === 'P')!.attrs[0]).toMatchObject({ pk: true, nn: true });
    expect(L.relations.find((r) => r.id === 'rpc')!.fk).toEqual([{ child: 'c1', parent: 'p1' }]);
    expect(L.entities.find((e) => e.id === 'D')!.attrs[0]!.phys).toBe('PROD_NO');
  });
});

describe('논리 · 물리 · 통합 · 게이트 A', () => {
  it('[BH-model-101][BH-model-102][BH-model-099][BH-model-131][PH-R04][BH-model-177][BH-model-178] 경고 없음 = 바로 물리(6칸 · 매핑 타입) · 통합 · 논리, 띠 · 토스트 · 기억', async () => {
    await open('/model?area=a1');
    await waitFor(() => expect((within($('#lp')!).getByRole('button', { name: '물리' }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(within($('#lp')!).getByRole('button', { name: '물리' }));
    await waitFor(() => expect(lastToast()).toBe('물리 캔버스 — 배치는 논리와 따로 저장됩니다'));
    expect($('#ban-gate')!.className).toContain('success');
    expect($('#ban-gate-t')!.textContent).toBe('게이트 A · 통과 — 물리 반영 전 점검에서 남은 경고가 없습니다.');
    await waitFor(() => expect(node('e-cust').className).toContain('tbl'));
    const row = node('e-cust').querySelector('[data-a="a-cno"]')!;
    expect([...row.children].map((c) => c.textContent)).toEqual(['PK', 'CUST_NO', 'VARCHAR2', '10', '', '고객번호']);
    expect(localStorage.getItem('neodb-model-mode-u-tmod-a1') ?? localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith('neodb-model-mode-'))!)).toBe('P');
    fireEvent.click(within($('#lp')!).getByRole('button', { name: '통합' }));
    expect(lastToast()).toBe('논리 · 물리 통합를 함께 봅니다 · 배치는 논리 배치를 펼쳐 보여 줍니다');
    expect($('#b-nextum')).toBeTruthy();
    await waitFor(() => expect(node('e-cust').querySelector('[data-a="a-amt"] .p')!.textContent).toBe('NUMBER(15,2)'));
    fireEvent.click($('#b-nextum')!);
    expect(lastToast()).toBe('미매핑 항목이 없습니다');
    key('1', { altKey: true, code: 'Digit1' });
    expect(lastToast()).toBe('논리 캔버스');
    expect($('#ban-gate')).toBeNull();
  });
  it('[BH-model-100][BH-model-335][BH-model-339][PN-35][F-009] 처음 물리 + 경고 = 게이트 A 패널(경고 확인 후 계속) → 물리 · 다시 묻지 않음', async () => {
    const seed = sampleSnapshot({ entities: [...sampleSnapshot().entities, ent('e-u', '미정', '', [at('u1', '메모', '', { type: 'ZZ' })])] });
    await open('/model?area=a1', 'tmod', seed);
    await waitFor(() => expect((within($('#lp')!).getByRole('button', { name: '물리' }) as HTMLButtonElement).disabled).toBe(false));
    key('2', { altKey: true, code: 'Digit2' });
    await waitFor(() => expect($('#rp-title')!.textContent).toBe('모델 검증'));
    expect($('#gate-head')!.textContent).toBe('물리 반영 전 점검(게이트 A) — 테이블명 · 미매핑 · 타입 미정 경고 2건이 아래 표준 · 구조에 있습니다. 진행은 막지 않습니다.');
    expect($('#gate-live')!.textContent).toBe('물리 반영 전 점검(게이트 A) — 경고 2건. [경고 확인 후 계속]을 누르면 물리 모델이 열립니다');
    expect($('#pn-check')!.textContent).not.toMatch(/막음|끔/);
    expect(node('e-cust').className).not.toContain('tbl');
    await waitFor(() => expect(document.activeElement).toBe($('#gate-go')));
    fireEvent.click($('#gate-go')!);
    expect(lastToast()).toBe('경고 2건을 남긴 채 물리 모델을 열었습니다');
    await waitFor(() => expect(node('e-cust').className).toContain('tbl'));
    expect($('#ban-gate-t')!.textContent).toBe('게이트 A · 경고 2 — 미매핑 2 · 타입 미정 1. 진행은 막지 않습니다.');
    expect(node('e-u').querySelector('[data-a="u1"] .c3')!.textContent).toBe('— 타입 미정');
    fireEvent.click(within($('#lp')!).getByRole('button', { name: '논리' }));
    fireEvent.click(within($('#lp')!).getByRole('button', { name: '물리' }));
    expect(lastToast()).toBe('물리 캔버스 — 배치는 논리와 따로 저장됩니다');
    fireEvent.click($('#b-gate')!);
    await waitFor(() => expect($('#gate-go')!.textContent).toBe('경고 확인 후 계속'));
    fireEvent.click(within($('#lp')!).getByRole('button', { name: '통합' }));
    fireEvent.click($('#b-gate')!);
    await waitFor(() => expect($('#gate-go')!.textContent).toBe('물리 보기로 열기'));
    fireEvent.click($('#b-nextum')!);
    expect(lastToast()).toBe('‘미정’ — 미매핑 2개 · 1/1');
  });
  it('[BH-model-012][BH-model-103] ?mode=P = 토스트 없이 물리 · 입력 칸에서 Alt+1은 무시', async () => {
    await open('/model?area=a1&mode=P');
    await waitFor(() => expect(node('e-cust').className).toContain('tbl'));
    expect(toasts()).not.toContain('물리 캔버스 — 배치는 논리와 따로 저장됩니다');
    fireEvent.click(node('e-cust'));
    const inp = await waitFor(() => $<HTMLInputElement>('#rp-body input, #rp-body select')!);
    fireEvent.keyDown(inp, { key: '1', altKey: true, code: 'Digit1' });
    expect(node('e-cust').className).toContain('tbl');
  });
  it('[BH-model-012][BH-model-177][BH-model-178][TP2406c-06] ?mode=P · 마지막 보기 — 타입 매핑이 오기 전에는 바꾸지 않고, 온 뒤 물리 + 매핑 타입으로 그림', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const mp = useMemoryPort({ seed: sampleSnapshot() });
    restores.push(mp.restore);
    const f = fakeCatalog(meOf('tmod'), [ERP], [A1, R1]);
    renderApp('/model?area=a1&mode=P', async (url, init) => {
      if (url.includes('/type-map')) await gate;
      return f.responder(url, init);
    });
    await waitFor(() => expect($('#world .react-flow__node')).toBeTruthy());
    expect(node('e-cust').className).not.toContain('tbl');
    release();
    await waitFor(() => expect(node('e-cust').className).toContain('tbl'));
    expect(node('e-cust').textContent).not.toContain('— 타입 미정');
    expect(node('e-cust').textContent).toContain('VARCHAR2');
  });
  it('[BH-model-291][BH-model-292][PH-R03][F-282] 제약·인덱스 탭(물리) — namesFor 이름 · 테이블명 없으면 경고', async () => {
    const seed = sampleSnapshot({ entities: [...sampleSnapshot().entities, ent('e-u', '미정', '', [])] });
    await open('/model?area=a1&mode=P', 'tmod', seed);
    fireEvent.click(node('e-ord'));
    await waitFor(() => expect($('#rpt-cons')).toBeTruthy());
    fireEvent.click($('#rpt-cons')!);
    expect([...document.querySelectorAll('#cons tbody tr')].map((r) => [...r.children].map((c) => c.textContent).join('|'))).toEqual(['PK|ORD_PK|ORD_NO|인덱스 자동', 'FK|ORD_CUST_FK1|CUST_NO|→ CUST', 'IX|ORD_IX01|CUST_NO|FK 인덱스']);
    fireEvent.click(node('e-u'));
    await waitFor(() => expect($('#rpt-cons')).toBeTruthy());
    fireEvent.click($('#rpt-cons')!);
    expect($('#cons-warn')!.textContent).toBe('테이블 물리명이 정해지지 않아 제약조건 이름을 만들 수 없습니다 — 게이트 A 경고');
  });
});

describe('시스템 전체 ERD', () => {
  // 캔버스 크기 1600 × 900(jsdom은 0) — 맞춤이 카드 경계로 배율을 정하는지 본다
  beforeEach(() => {
    restores.push(vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1600).mockRestore, vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(900).mockRestore);
  });
  it('[F-643][BH-model-010] area 없이 /model?sys=1(트리 · 시스템 홈 링크) — 기본 영역을 고른 뒤에도 시스템 전체 ERD 영역 상자를 그린다(목업 model.html 243 defArea · 3372 · 2686)', async () => {
    await open('/model?sys=1');
    await waitFor(() => expect(loc()).toBe('/model?sys=1&area=a1'));
    const sv = await waitFor(() => $('#sysview')!);
    await waitFor(() => expect(sv.querySelectorAll('.sys-area')).toHaveLength(2));
    expect(sv.querySelector('[data-area="a1"]')!.textContent).toContain('지금 영역');
  });
  it('[BH-model-010][BH-model-108][BH-model-112][BH-model-113][BH-model-109][DG-R01] ?sys=1 — 영역 카드 · 편집 키 막음 · 확대 · 열기', async () => {
    await open('/model?area=a1&sys=1');
    const sv = await waitFor(() => $('#sysview')!);
    expect($('#sys-ban')!.textContent).toBe('시스템 전체 ERD · 조회 전용 — 통합ERP의 모든 업무 영역. 카드를 두 번 누르면 그 영역의 모델 화면으로 갑니다.');
    await waitFor(() => expect(sv.querySelectorAll('.sys-area')).toHaveLength(2));
    expect(sv.querySelector('[data-area="a1"]')!.textContent).toContain('지금 영역');
    expect($('#b-sys')!.getAttribute('aria-pressed')).toBe('true');
    key('Delete');
    expect(lastToast()).toBe('시스템 전체 ERD는 조회 전용입니다 — 업무 영역으로 돌아가 편집하세요');
    key('2', { altKey: true, code: 'Digit2' });
    expect(node('e-cust').className).not.toContain('tbl');
    expect($('#sys-zl')!.textContent).toBe('120%');
    fireEvent.click($('#sys-zl')!);
    fireEvent.click($('#sys-zi')!);
    expect($('#sys-zl')!.textContent).toBe('120%');
    fireEvent.doubleClick(sv.querySelector('[data-area="r1"]')!);
    await waitFor(() => expect(loc()).toBe('/model?area=r1'));
  });
  it('[BH-model-108] [시스템 전체] — 영역 카드 ‘엔터티 n · 상태’ · 공통 카드 · 범례 ‘영역 묶음 보기’ · 표 보기를 연 채 들어가면 표 보기가 풀림(목업 model.html 2701 ~ 2716)', async () => {
    await open('/model?area=a1');
    fireEvent.click($('#b-grid')!);
    await waitFor(() => expect($('#grid')).toBeTruthy());
    // 표 보기에서는 [시스템 전체]가 숨지만 코드 경로(참조 가져오기 · ?sys=1)는 누른다 — 들어가면 closeGrid(목업 2705)
    fireEvent.click($('#b-sys')!);
    const sv = await waitFor(() => $('#sysview')!);
    expect($('#grid')).toBeNull();
    expect($('#b-grid')!.getAttribute('aria-pressed')).toBe('false');
    await waitFor(() => expect(sv.querySelectorAll('.sys-area')).toHaveLength(2));
    // 지금 영역 = 작업본 라이브 엔터티 수(sampleSnapshot 3 · TP3024-01) · 준수율 막대의 미준수 수, 다른 영역 = 서버 목록 tables · bad
    expect(sv.querySelector('[data-area="a1"] .caption')!.textContent).toBe(`엔터티 3 · 미준수 ${$('#c-bad')!.textContent} · v3 작업 중`);
    await waitFor(() => expect(sv.querySelector('[data-area="r1"] .caption')!.textContent).toBe('엔터티 0 · 미준수 7 · 확정'));
    const common = sv.querySelector('.sys-common')!;
    expect(common.textContent).toContain('공통');
    expect(common.textContent).toContain('여러 업무 영역이 함께 쓰는 엔터티');
    fireEvent.click($('#lg-open')!);
    expect($('#cv-legend')!.textContent).toContain('영역 묶음 보기');
    expect($('#cv-legend')!.textContent).toContain('카드를 두 번 누르면 그 업무 영역을 엽니다');
    fireEvent.click($('#lg-open')!);
    // 나가면 상태 범례로
    fireEvent.click($('#b-sys')!);
    await waitFor(() => expect($('#sysview')).toBeNull());
    fireEvent.click($('#lg-open')!);
    expect($('#cv-legend')!.textContent).not.toContain('영역 묶음 보기');
    expect($('#cv-legend')!.textContent).toContain('미등록 단어');
  });
  it('[TP3024-01][BH-model-108] 지금 영역 카드의 엔터티 수 = 작업본의 라이브 엔터티 수(참조 제외) — 저장 전 추가 · 삭제가 바로 반영(목업 model.html 2713)', async () => {
    const s = sampleSnapshot();
    const seed: Snapshot = { ...s, entities: s.entities.map((e) => (e.id === 'e-prod' ? { ...e, ref: { area: 'common', id: 'x-prod' } } : e)) };
    const live = (o: { doc(): import('yjs').Doc }) => liveItems(o.doc()).entities.filter((e) => !e.ref).length;
    const o = await open('/model?area=a1&sys=1', 'tmod', seed);
    const sv = await waitFor(() => $('#sysview')!);
    await waitFor(() => expect(sv.querySelectorAll('.sys-area')).toHaveLength(2));
    const cap = () => sv.querySelector('[data-area="a1"] .caption')!.textContent;
    const chips = () => sv.querySelectorAll('[data-area="a1"] .sys-chip').length;
    const n0 = live(o);
    expect(n0).toBe(s.entities.length - 1);
    const bad = () => $('#c-bad')!.textContent;
    expect(cap()).toBe(`엔터티 ${n0} · 미준수 ${bad()} · v3 작업 중`);
    expect(chips()).toBe(n0);
    // 다른 영역 카드는 서버 목록 그대로
    await waitFor(() => expect(sv.querySelector('[data-area="r1"] .caption')!.textContent).toBe('엔터티 0 · 미준수 7 · 확정'));
    act(() => {
      createEntity(o.doc(), { name: '배송', x: 10, y: 10 });
    });
    await waitFor(() => expect(cap()).toBe(`엔터티 ${n0 + 1} · 미준수 ${bad()} · v3 작업 중`));
    expect(chips()).toBe(n0 + 1);
    act(() => {
      deleteEntity(o.doc(), 'e-cust', { by: 'tmod' });
      deleteEntity(o.doc(), 'e-ord', { by: 'tmod' });
    });
    await waitFor(() => expect(cap()).toBe(`엔터티 ${n0 - 1} · 미준수 ${bad()} · v3 작업 중`));
    expect(chips()).toBe(n0 - 1);
  });
  it('[F-665][BH-model-113] ?sys=1로 바로 열어도 시스템 미니맵 · 확대 막대는 처음부터 캔버스(#cv) 안에 한 번만 그린다 — 다시 붙이며 바뀌지 않음', async () => {
    const seen = new Set<Element>();
    const mo = new MutationObserver(() => {
      const m = document.getElementById('sys-mini');
      if (m) seen.add(m);
    });
    mo.observe(document.body, { childList: true, subtree: true });
    try {
      await open('/model?area=a1&sys=1');
      await waitFor(() => expect(document.querySelectorAll('#sys-mini rect[data-area]')).toHaveLength(2));
      const first = $('#sys-mini')!;
      await act(async () => {
        await new Promise((r) => setTimeout(r, 50));
      });
      expect(first.isConnected).toBe(true);
      expect($('#sys-mini')).toBe(first);
      expect(first.closest('#cv')).not.toBeNull();
      expect($('#sys-zoom')!.closest('#cv')).not.toBeNull();
      expect(seen.size).toBe(1); // 밖에 그렸다가 #cv로 옮기며 새로 만든 적 없음
    } finally {
      mo.disconnect();
    }
  });
  it('[BH-model-010] 모델 화면에서 트리의 ‘시스템 전체 ERD’를 눌러도 열린다 — 닫은 뒤 다시 눌러도, 그 영역을 누르면 닫힌다', async () => {
    await open('/model?area=a1');
    const link = await waitFor(() => {
      const a = $<HTMLAnchorElement>('nav.mtree a[href*="sys=1"]');
      expect(a).not.toBeNull();
      return a!;
    });
    expect($('#sysview')).toBeNull();
    fireEvent.click(link);
    await waitFor(() => expect($('#sysview')).not.toBeNull());
    expect(loc()).toContain('sys=1');
    fireEvent.click($('#b-sys')!);
    await waitFor(() => expect($('#sysview')).toBeNull());
    fireEvent.click($<HTMLAnchorElement>('nav.mtree a[href*="sys=1"]')!);
    await waitFor(() => expect($('#sysview')).not.toBeNull());
    fireEvent.click(within($<HTMLElement>('#sysview [data-area="a1"]')!).getByRole('link', { name: '열기' }));
    await waitFor(() => expect($('#sysview')).toBeNull());
    expect(loc()).toBe('/model?area=a1');
  });
  it('[TP3054-03][BH-model-108] 표 보기를 연 채 트리의 ‘시스템 전체 ERD’를 누르면 표를 닫고 ERD가 보인다 — 도구 막대 단추와 같은 전환', async () => {
    await open('/model?area=a1');
    fireEvent.click($('#b-grid')!);
    await waitFor(() => expect($('#grid')).toBeTruthy());
    fireEvent.click(await waitFor(() => $<HTMLAnchorElement>('nav.mtree a[href*="sys=1"]')!));
    await waitFor(() => expect($('#sysview')).not.toBeNull());
    expect($('#grid')).toBeNull();
    expect($('#b-grid')!.getAttribute('aria-pressed')).toBe('false');
    expect($('#b-sys')!.getAttribute('aria-pressed')).toBe('true');
  });
  it('[F-665][BH-model-113] 시스템 전체 ERD에서는 미니맵이 하나 — 캔버스(영역) 미니맵 #cv-mini는 숨기고(#cv data-sys = 목업 cv.dataset.sys) 닫으면 되돌린다', async () => {
    const style = document.createElement('style');
    style.textContent = readFileSync(resolve(__dirname, '../src/styles/model.css'), 'utf8');
    document.head.appendChild(style);
    try {
      await open('/model?area=a1');
      await waitFor(() => expect($('#cv-mini')).not.toBeNull());
      expect(getComputedStyle($('#cv-mini')!).display).not.toBe('none');
      fireEvent.click($('#b-sys')!);
      await waitFor(() => expect($('#sys-mini')).not.toBeNull());
      expect($('#cv')!.dataset.sys).toBe('1');
      expect(getComputedStyle($('#cv-mini')!).display).toBe('none');
      expect(getComputedStyle($('#sys-mini-box')!).display).not.toBe('none');
      fireEvent.click($('#b-sys')!);
      await waitFor(() => expect($('#sysview')).toBeNull());
      expect($('#cv')!.dataset.sys).toBeUndefined();
      expect(getComputedStyle($('#cv-mini')!).display).not.toBe('none');
    } finally {
      style.remove();
    }
  });
  it('[BH-model-108][BH-model-109][BH-model-113][TP2406c-05] [시스템 전체] — 카드 격자 · 맞춤 · 휠 · 미니맵 · ‘열기’ 링크, 다시 누르면 캔버스로', async () => {
    await open('/model?area=a1');
    fireEvent.click($('#b-sys')!);
    const sv = await waitFor(() => $('#sysview')!);
    await waitFor(() => expect(sv.querySelectorAll('.sys-area')).toHaveLength(2));
    await waitFor(() => expect(sv.querySelector('[data-area="r1"]')!.textContent).toContain('엔터티 0 · 미준수 7 · 확정')); // 목업 model.html 2717 — 엔터티 수 · 미준수 수 · 상태
    // [TP2406c-05] 카드는 겹치지 않는 격자 · 맞춤 = 모든 카드 경계 기준(2장 → 1.2 상한) · 미니맵 사각형 2 + 보이는 범위
    const [c1, c2] = [...sv.querySelectorAll<HTMLElement>('.sys-area')];
    expect([c1!.style.left, c1!.style.top]).toEqual(['60px', '130px']);
    expect([c2!.style.left, c2!.style.top]).toEqual(['360px', '130px']);
    expect($('#sys-zl')!.textContent).toBe('120%');
    const ty = () => { const t = $('#sysworld')!.style.transform; const h = 'translate(20px, '; return t.startsWith(h) && t.endsWith('scale(1.2)') ? parseFloat(t.slice(h.length)) : NaN; };
    const y0 = ty();
    expect(Number.isFinite(y0)).toBe(true);
    expect(document.querySelectorAll('#sys-mini rect[data-area]')).toHaveLength(2);
    expect(document.querySelectorAll('#sys-mini rect[data-common]'), '공통 카드 도형').toHaveLength(1);
    expect($('#sys-mini rect[data-frame]')).toBeTruthy();
    fireEvent.click($('#sys-zo')!);
    expect($('#sys-zl')!.textContent).toBe('100%');
    fireEvent.click($('#sys-fit')!);
    expect($('#sys-zl')!.textContent).toBe('120%');
    // 휠 = 이동 · Ctrl+휠 = 확대
    fireEvent.wheel(sv, { deltaX: 0, deltaY: 100 });
    expect(ty()).toBe(y0 - 100);
    fireEvent.wheel(sv, { deltaY: 100, ctrlKey: true });
    expect($('#sys-zl')!.textContent).toBe('108%');
    fireEvent.keyDown($('#sys-mini')!, { key: 'Home' });
    expect($('#sys-zl')!.textContent).toBe('120%');
    // [F-517] 테두리를 잡으면 그대로, 끈 만큼 따라오고 놓으면 멈춘다 · 방향키 = 화면의 10%
    const mm = $('#sys-mini')!;
    const fr = () => ['x', 'y'].map((a) => Number($('#sys-mini rect[data-frame]')!.getAttribute(a)));
    const f0 = fr();
    const at = (x: number, y: number) => ({ clientX: f0[0]! + 4 + x, clientY: f0[1]! + 4 + y, button: 0, pointerId: 1, bubbles: true });
    fireEvent.pointerDown(mm, at(0, 0));
    expect(fr()).toEqual(f0);
    expect(document.activeElement).toBe(mm);
    fireEvent.pointerMove(mm, at(6, 4));
    expect(fr()[0]).toBeCloseTo(f0[0]! + 6);
    expect(fr()[1]).toBeCloseTo(f0[1]! + 4);
    fireEvent.pointerUp(mm, at(6, 4));
    const f1 = fr();
    fireEvent.pointerMove(mm, at(20, 20));
    expect(fr()).toEqual(f1);
    // 테두리 밖을 누르면 그 점이 가운데로, 오른쪽 단추는 무시
    fireEvent.pointerDown(mm, { ...at(-20, 0), button: 2 });
    expect(fr()).toEqual(f1);
    fireEvent.pointerDown(mm, at(-20, 0));
    expect(fr()[0]).toBeLessThan(f1[0]!);
    fireEvent.pointerUp(mm, at(-20, 0));
    fireEvent.keyDown(mm, { key: 'Home' });
    expect(fr()).toEqual(f0);
    fireEvent.keyDown(mm, { key: 'ArrowRight' });
    fireEvent.keyDown(mm, { key: 'a' });
    expect(fr()[0]).toBeGreaterThanOrEqual(f0[0]!);
    fireEvent.keyDown(mm, { key: 'Home' });
    fireEvent.keyDown(sv.querySelector('[data-area="a1"]')!, { key: 'Enter' });
    fireEvent.click($('#b-sys')!);
    expect($('#sysview')).toBeNull();
    fireEvent.click($('#b-sys')!);
    fireEvent.click(within(await waitFor(() => $<HTMLElement>('#sysview [data-area="r1"]')!)).getByRole('link', { name: '열기' }));
    await waitFor(() => expect(loc()).toBe('/model?area=r1'));
  });
  it('[BH-model-108] [시스템 전체] 다시 누르면 캔버스로', async () => {
    await open('/model?area=a1');
    fireEvent.click($('#b-sys')!);
    await waitFor(() => expect($('#sysview')).toBeTruthy());
    fireEvent.click($('#b-sys')!);
    expect($('#sysview')).toBeNull();
  });
});

describe('[TP2406c-04][TP2406c-07] 쓰기 멈춤 — 시스템 전체 · 해소 창이 열린 동안 바깥 편집 단추', () => {
  it('[BH-model-112][TP2406c-04] 편집 기록이 있어도 시스템 전체에서 [되돌리기] · [자동 배치]는 흐리게 + 눌러도 문서 그대로', async () => {
    const o = await open('/model?area=a1');
    fireEvent.click(node('e-cust'));
    key('ArrowRight', { shiftKey: true });
    const moved = JSON.stringify(items(o));
    fireEvent.click($('#b-sys')!);
    await waitFor(() => expect($('#sysview')).toBeTruthy());
    const undo = $('#b-undo')!;
    expect(undo.getAttribute('aria-disabled')).toBe('true');
    expect($('#b-layout')!.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(undo);
    expect(lastToast()).toBe('시스템 전체 ERD는 조회 전용입니다 — 업무 영역으로 돌아가 편집하세요');
    fireEvent.click($('#b-layout')!);
    expect(JSON.stringify(items(o))).toBe(moved);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    fireEvent.click($('#b-sys')!);
    await waitFor(() => expect($('#b-undo')!.getAttribute('aria-disabled')).toBeNull());
  });
  it('[BH-model-036][BH-model-201][TP2406c-07][F-1770] 팝오버가 열린 동안 — 머리 ‘저장 대기 · 중복 속성 확인 중’ · 쓰기는 막지 않음([되돌리기] 반영 · 쓰기 막음 토스트 없음) · 저장만 미룸 → 취소하면 미룬 편집을 저장', async () => {
    const o = await open('/model?area=a1');
    fireEvent.click(node('e-cust'));
    const moved0 = JSON.stringify(items(o));
    key('ArrowRight', { shiftKey: true });
    await waitFor(() => expect(JSON.stringify(items(o))).not.toBe(moved0));
    await waitFor(() => expect($('#savest')!.textContent).toMatch(/저장됨/));
    const save0 = $('#savest')!.textContent;
    let n = 0;
    o.doc().on('update', () => n++);
    fireEvent.click($('#relbtn')!);
    fireEvent.click(node('e-cust'));
    fireEvent.click(node('e-ord'));
    await waitFor(() => expect($('#dw')).toBeTruthy());
    expect($('#savest')!.textContent).toBe('저장 대기 · 중복 속성 확인 중');
    const saves1 = o.control.saves;
    const toasts0 = toasts().length;
    // [되돌리기] 단추는 흐리지 않고 눌리면 문서에 반영 — 목업에 없는 ‘쓰기 막음’ 토스트를 띄우지 않는다(F-517 판정 ‘목업 그대로’)
    expect($('#b-undo')!.getAttribute('aria-disabled')).toBeNull();
    fireEvent.click($('#b-undo')!);
    await waitFor(() => expect(n).toBeGreaterThan(0));
    expect(JSON.stringify(items(o))).toBe(moved0);
    expect(toasts().slice(toasts0)).not.toContain('중복 속성 확인 중입니다 — 창에서 확정하거나 취소한 뒤 하세요');
    expect(toasts().join('|')).not.toMatch(/창에서 확정하거나 취소한 뒤/);
    expect($('#dw')).toBeTruthy();
    // 저장은 미룬다 — 창이 열린 동안 서버로 나가지 않고 머리도 그대로(목업 model.html 417 holdSave · savePending)
    await new Promise((r) => setTimeout(r, 50));
    expect(o.control.saves).toBe(saves1);
    expect(o.control.session!.getState().unsaved).toBeGreaterThan(0);
    expect($('#savest')!.textContent).toBe('저장 대기 · 중복 속성 확인 중');
    fireEvent.keyDown(within($('#dw')!).getByRole('textbox'), { key: 'Escape' });
    expect($('#dw')).toBeNull();
    // 창이 닫히면 미룬 편집을 저장(목업 977 close — savePending이면 dirty) · 관계는 만들지 않음
    await waitFor(() => expect(o.control.saves).toBeGreaterThan(saves1));
    expect(JSON.stringify(items(o))).toBe(moved0);
    await waitFor(() => expect($('#savest')!.textContent).toBe(save0));
  });
  it('[BH-model-112][TP2406c-04 수정 2] 해소 팝오버를 연 채 시스템 전체로 바꾸면 [확정]해도 조회 전용 — 문서 그대로', async () => {
    const o = await open('/model?area=a1');
    let n = 0;
    o.doc().on('update', () => n++);
    const before = JSON.stringify(items(o));
    fireEvent.click($('#relbtn')!);
    fireEvent.click(node('e-cust'));
    fireEvent.click(node('e-ord'));
    await waitFor(() => expect($('#dw')).toBeTruthy());
    fireEvent.click($('#b-sys')!);
    await waitFor(() => expect($('#sysview')).toBeTruthy());
    const dw = $('#dw');
    if (dw) fireEvent.keyDown(within(dw).getByRole('textbox'), { key: 'Enter' });
    expect(n).toBe(0);
    expect(JSON.stringify(items(o))).toBe(before);
  });
});

describe('[TP2406c-08] 관계 종류 메뉴 키보드 · 도구 막대 초점에서 Alt+2', () => {
  it('[BH-model-103][TP2406c-08 수정 2] 메뉴 항목에 초점이 있어도 Alt+2 = 물리(메뉴가 다루지 않는 키는 문서로)', async () => {
    await open('/model?area=a1');
    await waitFor(() => expect(($('#lp [data-v="P"]') as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click($('#relbtn')!);
    await waitFor(() => expect(document.activeElement).toBe($('#relmenu [data-rt="nonid"]')));
    fireEvent.keyDown(document.activeElement!, { key: '2', altKey: true, code: 'Digit2' });
    await waitFor(() => expect(node('e-cust').className).toContain('tbl'));
  });
  it('[BH-model-089][BH-model-100][BH-model-103] 메뉴 열기 = 고른 종류로 초점 · ↓ · Enter = 고름 + 버튼으로 초점 · Esc = 닫힘', async () => {
    await open('/model?area=a1');
    fireEvent.click($('#relbtn')!);
    await waitFor(() => expect(document.activeElement).toBe($('#relmenu [data-rt="nonid"]')));
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe($('#relmenu [data-rt="id"]'));
    fireEvent.keyDown(document.activeElement!, { key: 'Enter' });
    expect($('#relmenu')).toBeNull();
    expect($('#reltype')!.textContent).toBe('1:N 식별');
    expect(document.activeElement).toBe($('#relbtn'));
    fireEvent.click($('#relbtn')!);
    await waitFor(() => expect(document.activeElement).toBe($('#relmenu [data-rt="id"]')));
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect($('#relmenu')).toBeNull();
    expect(document.activeElement).toBe($('#relbtn'));
  });
  it('[BH-model-100][BH-model-103] 도구 막대 단추에 초점이 있어도 Alt+2 = 물리', async () => {
    await open('/model?area=a1');
    await waitFor(() => expect(($('#lp [data-v="P"]') as HTMLButtonElement).disabled).toBe(false));
    $('#b-sys')!.focus();
    fireEvent.keyDown($('#b-sys')!, { key: '2', altKey: true, code: 'Digit2' });
    await waitFor(() => expect(node('e-cust').className).toContain('tbl'));
  });
});
