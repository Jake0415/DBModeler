// @vitest-environment jsdom
// T-P5-406 W2 창(UK 묶기 · 보안 직접 지정 · 반영 미리보기) — 목업 model.html openUk(1285) · openSec(1301) · openSyncPrev(1363) · assets/w2.js w2Dlg · w2Dim, 33-w2-mockup §2 · §3-3 · §3-5.
// 창만 그려 본다(가짜 ctx — 공동 편집 문서는 실제 model-doc). 화면 전체 흐름은 e2e/behaviors/p5-406-model-w2.spec.ts.
import { createElement as el } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DEFAULT_NAMING_TEMPLATE, NO_SECURITY, type DomainSecurity } from '@neodb/domain';
import { addEntity, createDoc, liveItems, type EntitySnap } from '@neodb/model-doc';
import type { SyncDiffItem } from '@neodb/rules';
import { SecDialog, SyncPreviewDialog, UkDialog } from '../src/pages/model/panel/W2Dialogs';
import { SyncBanner } from '../src/pages/model/phys/SyncBanner';
import type { ModelCtx } from '../src/pages/model/registry';
import type { PhysCtx } from '../src/pages/model/phys/physView';

afterEach(() => cleanup());

const A = (id: string, name: string, phys: string, o: Record<string, unknown> = {}) => ({ id, name, phys, type: 'V', len: 10, scale: null, pk: false, nn: false, dom: null, desc: '', ...o });
function mkCtx(o: { access?: ModelCtx['access']; sync?: Partial<NonNullable<ModelCtx['sync']>> } = {}) {
  const doc = createDoc({ systemCode: 'ERP', area: 'a1', ver: 1 });
  addEntity(doc, { id: 'e1', name: '주문', phys: 'ORD_M', desc: '', attrs: [A('a1', '주문번호', 'ORD_NO', { pk: true, nn: true }), A('a2', '주문일자', 'ORD_DT'), A('a3', '전화번호', 'TELNO')], uks: [['a2']] });
  const actions = { guard: vi.fn(() => true), edited: vi.fn(), toast: vi.fn() };
  const ctx = {
    doc,
    access: o.access ?? { state: 'show', ver: 1, sysName: '통합ERP' },
    sync: o.sync ? { base: null, list: [], why: null, taking: false, seq: 0, apply: vi.fn(), ...o.sync } : undefined,
    actions,
  } as unknown as ModelCtx;
  const ent = (): EntitySnap => liveItems(doc).entities.find((e) => e.id === 'e1')!;
  return { ctx, actions, ent, doc };
}
const PC: PhysCtx = { dbms: 'Oracle', naming: DEFAULT_NAMING_TEMPLATE, map: null } as unknown as PhysCtx;

describe('[LG-R05][BH-model-553][BH-model-554] UK 묶기 창', () => {
  it('고른 컬럼 없음 · PK와 같음 · 같은 UK — 흐리게 + 이유(고른 컬럼이 있으면 창 아래에도), 만들면 uks에 고른 순서로 + 토스트', () => {
    const { ctx, actions, ent } = mkCtx();
    const close = vi.fn();
    render(el(UkDialog, { ctx, e: ent(), pc: PC, onClose: close }));
    const go = document.querySelector('#ukd-go')!;
    expect(go.getAttribute('aria-disabled')).toBe('true');
    expect(go.getAttribute('title')).toBe('컬럼을 하나 이상 고르세요');
    expect(document.querySelector('#ukd-msg')!.textContent).toBe('');
    fireEvent.click(go);
    expect(document.querySelector('#ukd-msg')!.textContent).toBe('컬럼을 하나 이상 고르세요');
    fireEvent.click(screen.getByRole('checkbox', { name: 'ORD_NO 고르기' }));
    expect(document.querySelector('#ukd-msg')!.textContent).toBe('PK와 같은 컬럼 묶음입니다 — UK로 따로 만들 필요가 없습니다');
    fireEvent.click(screen.getByRole('checkbox', { name: 'ORD_NO 고르기' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'ORD_DT 고르기' }));
    expect(go.getAttribute('title')).toBe('이미 같은 UK(ORD_M_UK1)가 있습니다');
    fireEvent.click(screen.getByRole('checkbox', { name: 'TELNO 고르기' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'ORD_DT 고르기' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'ORD_DT 고르기' }));
    expect(document.querySelector('#ukd-cols')!.textContent).toBe('TELNO, ORD_DT');
    expect(go.getAttribute('aria-disabled')).toBeNull();
    fireEvent.click(go);
    expect(close).toHaveBeenCalled();
    expect(ent().uks).toEqual([['a2'], ['a3', 'a2']]);
    expect(actions.edited).toHaveBeenCalledWith('UK ORD_M_UK2(TELNO, ORD_DT)를 만들었습니다 · 이름은 명명 템플릿을 따릅니다');
  });
  it('막힌 실행 시점(guard false)이면 쓰지 않는다', () => {
    const { ctx, actions, ent } = mkCtx();
    actions.guard.mockReturnValue(false);
    render(el(UkDialog, { ctx, e: ent(), pc: PC, onClose: () => {} }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'TELNO 고르기' }));
    fireEvent.click(document.querySelector('#ukd-go')!);
    expect(ent().uks).toEqual([['a2']]);
  });
  it('[BH-model-562] Esc · [취소] = 닫기', () => {
    const { ctx, ent } = mkCtx();
    const close = vi.fn();
    render(el(UkDialog, { ctx, e: ent(), pc: PC, onClose: close }));
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: '취소' }));
    expect(close).toHaveBeenCalledTimes(2);
  });
});

describe('[LG-R10][BH-model-556][BH-model-557][BH-model-558] 보안 직접 지정 창', () => {
  const GEN: DomainSecurity = { ...NO_SECURITY, kind: 'general' };
  it('[저장] 때 칸별 오류 + aria-invalid(함께) · 첫 오류 칸 포커스 · 고친 칸만 지움 · 경고 글 · 저장', () => {
    const { ctx, actions, ent, doc } = mkCtx();
    const close = vi.fn();
    const a = ent().attrs.find((x) => x.id === 'a3')!;
    render(el(SecDialog, { ctx, e: ent(), a, name: '전화번호', dom: GEN, domName: '번호V62', onClose: close }));
    expect(screen.getByRole('dialog', { name: '전화번호 보안 속성 직접 지정' })).toBeTruthy();
    expect(document.body.textContent).toContain('주문.전화번호 — 도메인 값: 개인정보 구분 일반 개인정보 · 암호화 없음 (도메인 번호V62)');
    const sec = document.querySelector<HTMLSelectElement>('#secd-sec')!;
    fireEvent.change(sec, { target: { value: 'none' } });
    expect(document.querySelector('#secd-basis')!.hasAttribute('readonly')).toBe(true);
    fireEvent.click(document.querySelector('#secd-go')!);
    expect(sec.getAttribute('aria-invalid')).toBe('true');
    expect(sec.getAttribute('aria-describedby')).toBe('secd-sec-e');
    expect(document.querySelector('#secd-sec-e')!.textContent).toBe('도메인보다 약하게 바꿀 수 없습니다 — 도메인 값: 일반 개인정보');
    expect(document.activeElement).toBe(sec);
    expect(close).not.toHaveBeenCalled();
    fireEvent.change(sec, { target: { value: 'sensitive' } });
    expect(sec.getAttribute('aria-invalid')).toBeNull();
    expect(document.querySelector('#secd-sec-e')).toBeNull();
    expect(document.querySelector('#secd-warn')!.textContent).toBe('민감정보인데 암호화가 없음 — 모델 검증에서 경고합니다');
    fireEvent.click(document.querySelector('#secd-go')!);
    expect(document.querySelector('#secd-why-e')!.textContent).toBe('도메인과 다르게 정하는 사유를 적으세요');
    fireEvent.change(document.querySelector('#secd-why')!, { target: { value: '건강 기록과 함께 쓴다' } });
    expect(document.querySelector('#secd-why-e')).toBeNull();
    fireEvent.click(document.querySelector('#secd-go')!);
    expect(close).toHaveBeenCalled();
    expect(liveItems(doc).entities[0]!.attrs.find((x) => x.id === 'a3')!.sec).toEqual({ kind: 'sensitive', enc: null, basis: null, why: '건강 기록과 함께 쓴다' });
    expect(actions.edited).toHaveBeenCalledWith('‘전화번호’ 보안 속성을 직접 지정했습니다 — 확정 결재에서 DA가 확인합니다');
  });
  it('도메인과 같은 값 — 지정이 없으면 안내만, 지정이 있으면 되돌림 · [도메인으로 되돌리기]', () => {
    const { ctx, actions, ent, doc } = mkCtx();
    const a = ent().attrs.find((x) => x.id === 'a3')!;
    const close = vi.fn();
    const v = render(el(SecDialog, { ctx, e: ent(), a, name: '전화번호', dom: GEN, domName: null, onClose: close }));
    expect(document.querySelector('#secd-back')).toBeNull();
    fireEvent.click(document.querySelector('#secd-go')!);
    expect(actions.toast).toHaveBeenCalledWith('도메인 값과 같아 직접 지정하지 않았습니다', 'info');
    v.unmount();
    // 지정이 있는 속성
    const before = liveItems(doc).entities[0]!;
    render(el(SecDialog, { ctx, e: before, a, name: '전화번호', dom: GEN, domName: null, onClose: close }));
    fireEvent.change(document.querySelector('#secd-sec')!, { target: { value: 'unique' } });
    fireEvent.change(document.querySelector('#secd-why')!, { target: { value: '시험' } });
    fireEvent.click(document.querySelector('#secd-go')!);
    cleanup();
    const a2 = liveItems(doc).entities[0]!.attrs.find((x) => x.id === 'a3')!;
    expect(a2.sec?.kind).toBe('unique');
    render(el(SecDialog, { ctx, e: liveItems(doc).entities[0]!, a: a2, name: '전화번호', dom: GEN, domName: null, onClose: close }));
    fireEvent.click(screen.getByRole('button', { name: '전화번호 도메인으로 되돌리기' }));
    expect(liveItems(doc).entities[0]!.attrs.find((x) => x.id === 'a3')!.sec).toBeUndefined();
    expect(actions.edited).toHaveBeenLastCalledWith('‘전화번호’ 보안 속성을 도메인 값으로 되돌렸습니다');
  });
  it('그 사이 속성이 바뀌면 저장하지 않고 안내', () => {
    const { ctx, actions, ent, doc } = mkCtx();
    const a = ent().attrs.find((x) => x.id === 'a3')!;
    render(el(SecDialog, { ctx, e: ent(), a, name: '전화번호', dom: NO_SECURITY, domName: null, onClose: () => {} }));
    doc.getMap('entities');
    // 다른 편집 — 속성 이름을 바꾼다
    const attrs = (doc.getMap('entities').get('e1') as import('yjs').Map<unknown>).get('attrs') as import('yjs').Map<import('yjs').Map<unknown>>;
    attrs.get('a3')!.set('name', '연락처');
    fireEvent.change(document.querySelector('#secd-sec')!, { target: { value: 'unique' } });
    fireEvent.change(document.querySelector('#secd-enc')!, { target: { value: 'two' } });
    fireEvent.change(document.querySelector('#secd-why')!, { target: { value: '시험' } });
    fireEvent.click(document.querySelector('#secd-go')!);
    expect(actions.toast).toHaveBeenCalledWith('그 사이 ‘전화번호’ 속성이 바뀌어 보안 속성을 바꾸지 않았습니다 — 다시 여세요', 'info');
    expect(liveItems(doc).entities[0]!.attrs.find((x) => x.id === 'a3')!.sec).toBeUndefined();
  });
});

describe('[PH-R02][BH-model-559] 논리 변경 대기 띠 [반영 미리보기]', () => {
  const L1: SyncDiffItem[] = [{ key: 'A:e1:a9', op: 'add', kind: 'A', e: 'e1', en: '주문', a: '배송메모', ai: 'a9', msg: '속성 추가' }];
  it('띠에 [변경 보기] · [반영 미리보기] · [물리에 반영] — 미리보기를 누르면 창, Esc면 닫힘 · 대기가 없으면 안내 토스트', () => {
    const { ctx, actions } = mkCtx({ sync: { list: L1 } });
    const v = render(el(SyncBanner, { ctx }));
    expect([...document.querySelectorAll('#ban-sync button')].map((b) => b.textContent)).toEqual(['변경 보기', '반영 미리보기', '물리에 반영']);
    fireEvent.click(screen.getByRole('button', { name: '반영 미리보기' }));
    const d = screen.getByRole('dialog', { name: '물리에 반영 미리보기 — 논리 변경 1건' });
    fireEvent.keyDown(d, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    v.unmount();
    const e = mkCtx({ sync: { list: [] } });
    render(el(SyncBanner, { ctx: e.ctx }));
    fireEvent.click(screen.getByRole('button', { name: '반영 미리보기' }));
    expect(e.actions.toast).toHaveBeenCalledWith('물리에 반영할 논리 변경이 없습니다', 'info');
    expect(actions.toast).not.toHaveBeenCalled();
  });
});

describe('[PH-R02][BH-model-559][BH-model-560] 반영 미리보기 창', () => {
  const L: SyncDiffItem[] = [
    { key: 'A:e1:a9', op: 'add', kind: 'A', e: 'e1', en: '주문', a: '배송메모', ai: 'a9', msg: '속성 추가 — 물리에 반영 대기' },
    { key: 'E:e2', op: 'del', kind: 'E', e: 'e2', en: '고객', a: null, ai: null, msg: '엔터티 삭제' },
  ];
  it('종류별 표 · 작업 배지 · [반영 (n건)] = 닫고 apply', () => {
    const apply = vi.fn();
    const close = vi.fn();
    const { ctx } = mkCtx({ sync: { list: L, apply } });
    render(el(SyncPreviewDialog, { ctx, onClose: close }));
    expect(screen.getByRole('dialog', { name: '물리에 반영 미리보기 — 논리 변경 2건' })).toBeTruthy();
    expect([...document.querySelectorAll('.section-t')].map((x) => x.textContent)).toEqual(['엔터티(테이블) 1', '속성(컬럼) 1']);
    const rows = [...document.querySelectorAll('tbody tr')].map((r) => [...r.querySelectorAll('td')].map((d) => d.textContent));
    expect(rows).toEqual([['삭제', '고객', '엔터티 삭제'], ['추가', '주문.배송메모', '속성 추가']]);
    expect(document.querySelector('[data-g="E"] .badge')!.className).toContain('b-danger');
    expect(document.querySelector('[data-g="A"] .badge')!.className).toContain('b-success');
    fireEvent.click(screen.getByRole('button', { name: '반영 (2건)' }));
    expect(close).toHaveBeenCalled();
    expect(apply).toHaveBeenCalled();
  });
  it('[BH-model-560] 편집 역할 없음 = [반영] 없음 · 역할은 있는데 막힘 = 흐리게 + 이유, 누르면 창 아래 이유(반영하지 않음)', () => {
    const apply = vi.fn();
    const h = mkCtx({ sync: { list: L, apply }, access: { state: 'hidden', ver: 1, sysName: '통합ERP', head: '조회 전용', tip: '' } });
    const v = render(el(SyncPreviewDialog, { ctx: h.ctx, onClose: () => {} }));
    expect(document.querySelector('#syp-go')).toBeNull();
    v.unmount();
    const why = '검토 중이라 편집할 수 없습니다';
    const d = mkCtx({ sync: { list: L, apply }, access: { state: 'dim', ver: 1, sysName: '통합ERP', cause: 'review', reason: why } });
    const close = vi.fn();
    render(el(SyncPreviewDialog, { ctx: d.ctx, onClose: close }));
    const go = document.querySelector('#syp-go')!;
    expect(go.getAttribute('aria-disabled')).toBe('true');
    expect(go.getAttribute('title')).toBe(why);
    fireEvent.click(go);
    expect(document.querySelector('#syp-msg')!.textContent).toBe(why);
    expect(apply).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
  });
});
