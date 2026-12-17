// @vitest-environment jsdom
// T-P5-405 — 모델 화면: 엔터티 탭 분류 · 단계 · 유형(LG-R09) · 서브타입 표시 · [분할 미리보기] 창(LG-R08) · 캔버스 서브타입 표시.
// 기대 근거(목업 = 사양): docs/ux/mockups/model.html entClsRows · w2Wire · openSubPrev(1226 ~ 1286) · 1414(엔터티 탭) · nodeHTML subL/subP(620 ~ 622),
// assets/w2.js w2Dlg(Esc · 포커스 가둠 · 돌아가기), 동작 목록 BH-model-179 · 297 · 298 · 539 ~ 547 · 562, 33-w2-mockup §2 권한 표.
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { deleteEntity, entitiesMap, liveItems, restoreGroup, type Snapshot } from '@neodb/model-doc';
import { renderApp } from './render';
import { area, fakeCatalog, sys } from './catalogServer';
import { meOf } from './fixtures';
import { installFlowFakes, resetFlowSize, sampleSnapshot, useMemoryPort } from './modelFixtures';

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
const toasts = () => [...document.querySelectorAll('#toasts .toast .tx')].map((t) => t.textContent);
const ERP = sys({ code: 'ERP', name: '통합ERP' });
const A1 = area({ id: 'a1', name: '인사관리', systemCode: 'ERP', version: { ver: 3, state: 'edit', baseVer: 2, rev: 1, work: null } });
const A2 = area({ id: 'a2', name: '확정영역', systemCode: 'ERP', version: { ver: 2, state: 'confirmed', baseVer: 1, rev: 1, work: null } });

const base = sampleSnapshot();
const at = (id: string, name: string, phys: string, o: Record<string, unknown> = {}) => ({ id, name, phys, type: 'V', len: 10, scale: null, pk: false, nn: false, dom: null, desc: '', imp: null, ...o });
/** 산출물기본(슈퍼 — 배타 · 구분 산출물유형코드 · 하위 문서산출물 · 코드산출물) + 고객(분류 M) */
const SNAP: Snapshot = sampleSnapshot({
  entities: [
    { ...base.entities[0]!, cls: 'M' },
    ...base.entities.slice(1),
    {
      id: 'e-sup', name: '산출물기본', phys: 'DLVRBL_M', desc: '', ref: null, imp: null,
      attrs: [at('s1', '산출물번호', 'DLVRBL_NO', { pk: true, nn: true }), at('s2', '산출물유형코드', 'DLVRBL_TYPE_CD'), at('s3', '산출물명', 'DLVRBL_NM')],
      sub: { kind: 'excl', disc: 's2', kids: ['e-doc', 'e-code'] },
    },
    { id: 'e-doc', name: '문서산출물', phys: 'DOC_DLVRBL_M', desc: '', ref: null, imp: null, attrs: [at('d1', '산출물번호', 'DLVRBL_NO', { pk: true }), at('d2', '쪽수', 'PAGE_CNT', { type: 'N', len: 5 })] },
    { id: 'e-code', name: '코드산출물', phys: 'CODE_DLVRBL_M', desc: '', ref: null, imp: null, attrs: [at('c1', '산출물번호', 'DLVRBL_NO', { pk: true }), at('c2', '저장소주소', 'REPO_URL')] },
  ] as Snapshot['entities'],
  views: [{ id: 'all', name: '전체', imp: null, pos: [{ entity: 'e-cust', x: 40, y: 40 }, { entity: 'e-ord', x: 400, y: 40 }, { entity: 'e-sup', x: 40, y: 400 }, { entity: 'e-doc', x: 400, y: 400 }, { entity: 'e-code', x: 760, y: 400 }] }],
});

async function open(path: string, who = 'tmod', excl: string[] = [], seed: Snapshot = SNAP) {
  const mp = useMemoryPort({ seed });
  restores.push(mp.restore);
  const f = fakeCatalog(meOf(who), [ERP], [A1, A2]);
  (f.cols as { excl?: string[] }).excl = excl;
  const view = renderApp(path, f.responder);
  await waitFor(() => expect($('#world .react-flow__node')).toBeTruthy());
  return { f, view, control: mp.control };
}
const doc = (c: { session: { doc: import('yjs').Doc } | null }) => c.session!.doc;
const entOf = (c: Parameters<typeof doc>[0], id: string) => liveItems(doc(c)).entities.find((e) => e.id === id)!;
async function entityTab(name: string) {
  await waitFor(() => expect($('#rp-title')!.textContent).toBe(name));
  fireEvent.click(screen.getByRole('tab', { name: '엔터티' }));
}
const sel = (id: string) => $<HTMLSelectElement>(`#${id}`)!;
const optTexts = (id: string) => [...sel(id).options].map((o) => o.textContent);

describe('엔터티 분류 · 단계 · 유형(LG-R09)', () => {
  it('[BH-model-539] 편집할 수 있으면 고르기 칸 셋 + 도움말 — 분류 없음 · 키(K) · 메인(M) · 행위(A), 단계는 분류가 정한 값이 보임', async () => {
    await open('/model?area=a1&focus=e-cust');
    await entityTab('고객');
    expect(optTexts('ent-cls')).toEqual(['없음', '키(K)', '메인(M)', '행위(A)']);
    expect(sel('ent-cls').value).toBe('M');
    expect(optTexts('ent-lv')).toEqual(['정하지 않음', '본질적', '실용적']);
    expect(sel('ent-lv').value).toBe('essential');
    expect(optTexts('ent-ty')).toEqual(['일반', '가상', '추가', '외부', '폐기']);
    expect(sel('ent-ty').value).toBe('normal');
    expect($('#ent-cls-h')!.textContent).toBe('분류를 바꾸면 단계가 따라 바뀝니다 — 키 · 메인 → 본질적, 행위 → 실용적. 단계는 따로 고칠 수 있습니다');
    expect(sel('ent-cls').getAttribute('aria-describedby')).toBe('ent-cls-h');
  });
  it('[BH-model-540] 분류 바꾸기 — 단계가 따라 바뀌고 연동 규칙 토스트 + 실행 취소, 캔버스 분류 표시도 바뀜', async () => {
    const { control } = await open('/model?area=a1&focus=e-cust');
    await entityTab('고객');
    fireEvent.change(sel('ent-cls'), { target: { value: 'A' } });
    expect(entOf(control, 'e-cust')).toMatchObject({ cls: 'A', lv: 'practical' });
    await waitFor(() => expect(toasts()).toContain('분류를 ‘행위(A)’(으)로 바꿨습니다 — 단계를 ‘실용적’(으)로 맞췄습니다(연동 규칙)'));
    expect([...document.querySelectorAll('#toasts .toast button')].some((b) => b.textContent === '실행 취소')).toBe(true);
    await waitFor(() => expect($('#n-e-cust .nh .cls')!.textContent).toBe('A'));
    expect(sel('ent-lv').value).toBe('practical');
    // 단계가 그대로면 앞부분만
    fireEvent.change(sel('ent-cls'), { target: { value: '' } });
    await waitFor(() => expect(toasts()).toContain('분류를 ‘없음’(으)로 바꿨습니다'));
    expect(entOf(control, 'e-cust').cls).toBeUndefined();
    // TP5405-03: 캔버스도 문서 분류를 따른다 — ‘없음’이면 분류 글자 없음(목업 nodeHTML e.c, 이름 추정 없음)
    await waitFor(() => expect($('#n-e-cust .nh .cls')!.textContent).toBe(''));
  });
  it('[BH-model-541] 단계 바꾸기 — 분류의 기본 단계와 다르면 덧붙인 토스트 + 실행 취소', async () => {
    const { control } = await open('/model?area=a1&focus=e-cust');
    await entityTab('고객');
    fireEvent.change(sel('ent-lv'), { target: { value: 'practical' } });
    expect(entOf(control, 'e-cust').lv).toBe('practical');
    await waitFor(() => expect(toasts()).toContain('단계를 ‘실용적’(으)로 바꿨습니다 — 분류 ‘메인(M)’의 기본 단계(본질적)와 다릅니다'));
    fireEvent.change(sel('ent-lv'), { target: { value: '' } });
    await waitFor(() => expect(toasts()).toContain('단계를 ‘정하지 않음’(으)로 바꿨습니다'));
  });
  it('[BH-model-542] 유형 바꾸기 — 제외할 테이블 유형이면 토스트 덧붙임 + ‘시스템 컬럼 제외’ 배지', async () => {
    const { control } = await open('/model?area=a1&focus=e-cust', 'tmod', ['external']);
    await entityTab('고객');
    fireEvent.change(sel('ent-ty'), { target: { value: 'external' } });
    expect(entOf(control, 'e-cust').ty).toBe('external');
    // 설정(시스템 컬럼)을 읽으면 배지 — 읽은 뒤의 바꾸기로 토스트를 본다
    await waitFor(() => expect($('#ent-ty-x')!.textContent).toBe('시스템 컬럼 제외'));
    expect($('#ent-ty-x')!.getAttribute('title')).toBe('설정 › 시스템 컬럼 › 제외할 테이블 유형');
    fireEvent.change(sel('ent-ty'), { target: { value: 'virtual' } });
    await waitFor(() => expect(toasts()).toContain('유형을 ‘가상’(으)로 바꿨습니다'));
    expect($('#ent-ty-x')).toBeNull();
    fireEvent.change(sel('ent-ty'), { target: { value: 'external' } });
    await waitFor(() => expect(toasts()).toContain('유형을 ‘외부’(으)로 바꿨습니다 — 이 유형은 시스템 컬럼을 붙이지 않습니다(설정 › 시스템 컬럼 › 제외할 테이블 유형)'));
    fireEvent.change(sel('ent-ty'), { target: { value: 'normal' } });
    expect(entOf(control, 'e-cust').ty).toBeUndefined();
  });
  it('[BH-model-543] 조회 역할 · 확정본 — 글자로만(분류 ‘메인(M)’ · 단계 · 유형 ‘일반’), 고르기 칸 없음', async () => {
    await open('/model?area=a1&focus=e-cust', 'tview');
    await entityTab('고객');
    expect($('#ent-cls')).toBeNull();
    const kv = $('#rp-body .kv')!;
    expect(kv.textContent).toContain('분류메인(M)');
    expect(kv.textContent).toContain('단계본질적');
    expect(kv.textContent).toContain('유형일반');
    cleanup();
    await open('/model?area=a2&focus=e-prod');
    await entityTab('상품');
    expect($('#ent-cls')).toBeNull();
    expect($('#rp-body .kv')!.textContent).toContain('분류없음');
    expect($('#rp-body .kv')!.textContent).toContain('단계—');
  });
});

describe('서브타입(LG-R08)', () => {
  it('[BH-model-297] 엔터티 탭 — 서브타입 종류 · 구분 · 하위 목록 + ‘물리 변환: 한 테이블로 합침(기본)’ · [분할 미리보기]', async () => {
    await open('/model?area=a1&focus=e-sup');
    await entityTab('산출물기본');
    expect($('#ent-sub')!.textContent).toContain('배타 · 구분 산출물유형코드 · 문서산출물, 코드산출물');
    expect($('#sub-strat')!.textContent).toContain('물리 변환: 한 테이블로 합침(기본)');
    expect($('#sub-prev')!.textContent).toBe('분할 미리보기');
  });
  it('[BH-model-298][BH-model-544][BH-model-545] 미리보기 창 — 전략 셋 · ‘지금’ 배지 · 표, 전략을 바꾸면 바로 바뀌고 분할은 경고 띠', async () => {
    await open('/model?area=a1&focus=e-sup');
    await entityTab('산출물기본');
    fireEvent.click($('#sub-prev')!);
    const dlg = await screen.findByRole('dialog', { name: '서브타입 물리 변환 — 산출물기본' });
    expect(within(dlg).getByText(/배타 서브타입 · 구분 산출물유형코드 · 문서산출물, 코드산출물/)).toBeTruthy();
    const radios = within(dlg).getAllByRole('radio') as HTMLInputElement[];
    expect(radios.map((r) => r.closest('label')!.querySelector('b')!.textContent)).toEqual(['한 테이블로 합침', '서브타입별 테이블로 분할', '슈퍼 · 서브 각각 테이블']);
    expect(radios[0]!.checked).toBe(true);
    expect(radios[0]!.closest('label')!.textContent).toContain('지금');
    await waitFor(() => expect(document.activeElement).toBe(radios[0]));
    expect($('#subp-sum')!.textContent).toBe('테이블 1개 · 컬럼 5개 (시스템 컬럼 제외)');
    expect([...dlg.querySelectorAll('table tbody tr td:last-child')].map((t) => t.textContent)).toEqual(['', '', '', '문서산출물 · 널 허용', '코드산출물 · 널 허용']);
    fireEvent.click(radios[1]!);
    await waitFor(() => expect($('#subp-sum')!.textContent).toBe('테이블 2개 · 컬럼 8개 (시스템 컬럼 제외)'));
    expect([...dlg.querySelectorAll('.subp-t b.mono')].map((b) => b.textContent)).toEqual(['DOC_DLVRBL_M', 'CODE_DLVRBL_M']);
    fireEvent.click(radios[2]!);
    await waitFor(() => expect($('#subp-sum')!.textContent).toBe('테이블 3개 · 컬럼 7개 (시스템 컬럼 제외)'));
    expect(dlg.querySelector('.banner.warning')).toBeNull();
  });
  it('[BH-model-546] [이 전략으로 정하기] — 지금 전략이면 흐리게 + ‘지금 전략과 같습니다’, 고르면 저장 · 창 닫힘 · 탭 줄 · 토스트 + 실행 취소', async () => {
    const { control } = await open('/model?area=a1&focus=e-sup');
    await entityTab('산출물기본');
    fireEvent.click($('#sub-prev')!);
    const dlg = await screen.findByRole('dialog');
    const go = within(dlg).getByRole('button', { name: '이 전략으로 정하기' });
    expect(go.getAttribute('aria-disabled')).toBe('true');
    expect(go.getAttribute('title')).toBe('지금 전략과 같습니다');
    fireEvent.click(go);
    expect($('#subp-msg')!.textContent).toBe('지금 전략과 같습니다');
    expect(entOf(control, 'e-sup').sub!.phys).toBeUndefined();
    fireEvent.click((within(dlg).getAllByRole('radio') as HTMLInputElement[])[2]!);
    await waitFor(() => expect(go.getAttribute('aria-disabled')).toBeNull());
    fireEvent.click(go);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(entOf(control, 'e-sup').sub).toEqual({ kind: 'excl', disc: 's2', kids: ['e-doc', 'e-code'], phys: 'each' });
    await waitFor(() => expect(toasts()).toContain('‘산출물기본’ 서브타입 물리 변환을 ‘슈퍼 · 서브 각각 테이블’(으)로 정했습니다 — 물리 보기 · DDL은 [물리에 반영] 때 이 전략으로 만듭니다'));
    expect([...document.querySelectorAll('#toasts .toast button')].some((b) => b.textContent === '실행 취소')).toBe(true);
    await waitFor(() => expect($('#sub-strat')!.textContent).toContain('물리 변환: 슈퍼 · 서브 각각 테이블'));
    expect($('#sub-strat')!.textContent).not.toContain('(기본)');
  });
  it('[BH-model-546] TP5405-01 — 하위 하나를 지운 뒤 전략을 바꿔도 문서의 하위 목록은 그대로(전략만), 되살리면 서브타입 연결이 돌아옴', async () => {
    const { control } = await open('/model?area=a1&focus=e-sup');
    await entityTab('산출물기본');
    const del = deleteEntity(doc(control), 'e-code', { by: 'tmod', grp: 'g-del' });
    expect(del.ok).toBe(true);
    // 화면 스냅샷 = liveItems(지운 하위는 빠짐 — 원시 id도 보이지 않음)
    await waitFor(() => expect($('#ent-sub')!.textContent).toMatch(/구분 산출물유형코드 · 문서산출물물리 변환/));
    expect(liveItems(doc(control)).entities.find((e) => e.id === 'e-sup')!.sub!.kids).toEqual(['e-doc']);
    fireEvent.click($('#sub-prev')!);
    const dlg = await screen.findByRole('dialog');
    fireEvent.click((within(dlg).getAllByRole('radio') as HTMLInputElement[])[2]!);
    const go = within(dlg).getByRole('button', { name: '이 전략으로 정하기' });
    await waitFor(() => expect(go.getAttribute('aria-disabled')).toBeNull());
    fireEvent.click(go);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    // 저장된 정의 = 지운 하위도 남고 전략만 바뀜
    expect(entitiesMap(doc(control)).get('e-sup')!.get('sub')).toEqual({ kind: 'excl', disc: 's2', kids: ['e-doc', 'e-code'], phys: 'each' });
    restoreGroup(doc(control), 'g-del');
    expect(entOf(control, 'e-sup').sub).toEqual({ kind: 'excl', disc: 's2', kids: ['e-doc', 'e-code'], phys: 'each' });
  });
  it('[BH-model-546] F-1679(TP5405-06) — 하위 목록에 문서에 없는 id가 있으면 서버(collab)와 같이 missing으로 흐리게 + 이유(지운 하위만 빠진 것으로 본다)', async () => {
    const ghost = { ...SNAP, entities: SNAP.entities.map((e) => (e.id === 'e-sup' ? { ...e, sub: { kind: 'excl', disc: 's2', kids: ['e-doc', 'e-code', 'e-ghost'] } } : e)) } as Snapshot;
    const { control } = await open('/model?area=a1&focus=e-sup', 'tmod', [], ghost);
    await entityTab('산출물기본');
    fireEvent.click($('#sub-prev')!);
    const dlg = await screen.findByRole('dialog');
    fireEvent.click((within(dlg).getAllByRole('radio') as HTMLInputElement[])[1]!);
    const go = within(dlg).getByRole('button', { name: '이 전략으로 정하기' });
    await waitFor(() => expect(go.getAttribute('title')).toBe('이 업무 영역에 없는 엔터티입니다'));
    expect(go.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(go);
    expect(entitiesMap(doc(control)).get('e-sup')!.get('sub')).toEqual({ kind: 'excl', disc: 's2', kids: ['e-doc', 'e-code', 'e-ghost'] });
  });
  it('[BH-model-546] TP5405-02 — 슈퍼타입 PK가 없으면 ‘각각’은 흐리게 + 공용 저장 검증의 이유, 누르면 창 안 이유 · 문서 그대로', async () => {
    const noPk = { ...SNAP, entities: SNAP.entities.map((e) => (e.id === 'e-sup' ? { ...e, attrs: e.attrs.map((a) => ({ ...a, pk: false, nn: false })) } : e)) } as Snapshot;
    const { control } = await open('/model?area=a1&focus=e-sup', 'tmod', [], noPk);
    await entityTab('산출물기본');
    fireEvent.click($('#sub-prev')!);
    const dlg = await screen.findByRole('dialog');
    fireEvent.click((within(dlg).getAllByRole('radio') as HTMLInputElement[])[2]!);
    const go = within(dlg).getByRole('button', { name: '이 전략으로 정하기' });
    const why = '슈퍼 · 서브 각각 테이블로 나누려면 슈퍼타입 PK가 필요합니다 — 슈퍼타입 PK를 정하거나 다른 전략을 고르세요';
    await waitFor(() => expect(go.getAttribute('title')).toBe(why));
    expect(go.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(go);
    expect($('#subp-msg')!.textContent).toBe(why);
    expect(screen.queryByRole('dialog')).not.toBeNull();
    expect(entOf(control, 'e-sup').sub!.phys).toBeUndefined();
    // 전제를 지키는 전략(분할)은 그대로 저장된다
    fireEvent.click((within(dlg).getAllByRole('radio') as HTMLInputElement[])[1]!);
    await waitFor(() => expect(go.getAttribute('aria-disabled')).toBeNull());
  });
  it('[BH-model-547] 권한 — 역할 없음(tview) = 버튼 없음(미리보기만) · 확정본 = 흐리게 + 이유, 누르면 이유', async () => {
    await open('/model?area=a1&focus=e-sup', 'tview');
    await entityTab('산출물기본');
    fireEvent.click($('#sub-prev')!);
    let dlg = await screen.findByRole('dialog');
    expect(within(dlg).queryByRole('button', { name: '이 전략으로 정하기' })).toBeNull();
    expect($('#subp-sum')!.textContent).toBe('테이블 1개 · 컬럼 5개 (시스템 컬럼 제외)');
    cleanup();
    const { control } = await open('/model?area=a2&focus=e-sup');
    await entityTab('산출물기본');
    fireEvent.click($('#sub-prev')!);
    dlg = await screen.findByRole('dialog');
    fireEvent.click((within(dlg).getAllByRole('radio') as HTMLInputElement[])[1]!);
    const go = within(dlg).getByRole('button', { name: '이 전략으로 정하기' });
    await waitFor(() => expect(go.getAttribute('title')).toBe('확정본은 고칠 수 없습니다'));
    expect(go.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(go);
    expect($('#subp-msg')!.textContent).toBe('확정본은 고칠 수 없습니다');
    expect(entOf(control, 'e-sup').sub!.phys).toBeUndefined();
  });
  it('[BH-model-562] 창 공통 — Esc · [닫기]는 창을 닫고 [분할 미리보기]로 포커스, Tab은 창 안에서만 돎', async () => {
    await open('/model?area=a1&focus=e-sup');
    await entityTab('산출물기본');
    const opener = $('#sub-prev')!;
    opener.focus();
    fireEvent.click(opener);
    const dlg = await screen.findByRole('dialog');
    expect(dlg.getAttribute('aria-modal')).toBe('true');
    const go = within(dlg).getByRole('button', { name: '이 전략으로 정하기' });
    go.focus();
    fireEvent.keyDown(go, { key: 'Tab' });
    expect(dlg.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(dlg, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe($('#sub-prev')));
    fireEvent.click($('#sub-prev')!);
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe($('#sub-prev')));
  });
  it('[BH-_shell-089] 셸 모델 트리 — ‘서브타입 1’ 묶음 · 펼치면 ‘산출물기본 · 배타 · 2’(툴팁 = 하위 이름, 읽기 이름 ‘<이름> 서브타입 <종류>’)', async () => {
    await open('/model?area=a1');
    const fold = await waitFor(() => {
      const f = [...document.querySelectorAll('#tr-obj .k-folder')].find((x) => x.querySelector('.tn1')?.textContent === '서브타입') as HTMLElement | undefined;
      expect(f).toBeTruthy();
      return f!;
    });
    expect(fold.querySelector('.tct')!.textContent).toBe('1');
    expect(fold.getAttribute('title')).toBe('하나의 테이블을 종류별로 나눈 구조(예: 정규직 · 계약직)');
    fireEvent.click(fold);
    const row = await waitFor(() => {
      const r = [...document.querySelectorAll('#tr-obj [role="treeitem"]')].find((x) => x.querySelector('.tmeta')?.textContent === '배타 · 2') as HTMLElement | undefined;
      expect(r).toBeTruthy();
      return r!;
    });
    expect(row.querySelector('.tn1')!.textContent).toBe('산출물기본');
    expect(row.getAttribute('title')).toBe('문서산출물, 코드산출물');
    expect(row.getAttribute('aria-label')).toMatch(/^산출물기본 서브타입 배타/);
  });
  it('[BH-model-179] 캔버스 —논리는 ‘X 서브타입 · 배타 · 구분 <속성>’ + 하위 목록, 물리는 ‘서브타입 → 한 테이블로 합침 · 구분 컬럼 <물리명>’, 통합은 둘 다', async () => {
    await open('/model?area=a1');
    const n = () => $('#n-e-sup')!;
    await waitFor(() => expect(n().querySelector('.subt')).toBeTruthy());
    expect(n().querySelector('.subt .cap')!.textContent).toBe('X서브타입 · 배타 · 구분 산출물유형코드');
    expect([...n().querySelectorAll('.subt .kids span')].map((s) => s.textContent)).toEqual(['문서산출물', '코드산출물']);
    expect($('#n-e-doc')!.querySelector('.subt')).toBeNull();
    fireEvent.click($('#lp [data-v="P"]')!);
    const go = $('#gate-go');
    if (go) fireEvent.click(go);
    await waitFor(() => expect(n().querySelector('.subt .cap')!.textContent).toBe('서브타입 → 한 테이블로 합침 · 구분 컬럼 DLVRBL_TYPE_CD'));
    expect(n().querySelectorAll('.subt')).toHaveLength(1);
    fireEvent.click($('#lp [data-v="A"]')!);
    await waitFor(() => expect(n().querySelectorAll('.subt')).toHaveLength(2));
    expect([...n().querySelectorAll('.subt .cap')].map((c) => c.textContent)).toEqual(['X서브타입 · 배타 · 구분 산출물유형코드', '물리: 한 테이블로 합침 · 구분 컬럼 DLVRBL_TYPE_CD']);
  });
});
