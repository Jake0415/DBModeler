// @vitest-environment jsdom
// 공통표준 코드값 보완 담기(T-P3-903 · BH-std-common-014 · F-350) — 검사 · 창 · 담은 뒤 새 판 반영 탭(보내기 · 신청은 std-common-new.test.ts)
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { DictItemDetail } from '@neodb/api-client';
import { renderApp } from './render';
import { fakeAuth } from './authServer';
import { meOf } from './fixtures';
import { detailOf, fakeDict, searchItem } from './dictServer';
import { suppCheck } from '../src/pages/std-common/supplement';

configure({ asyncUtilTimeout: 4000 });
afterEach(() => cleanup());
beforeEach(() => localStorage.clear());

const rel0 = { items: [], total: 0 };
const v = (value: string, meaning: string, sort: number) => ({ value, meaning, sort, parentValue: null, status: 'active' as const, validFrom: '2026-01-01', validTo: null });
const CODE = detailOf('code', {
  id: 'C-S001', src: 'common', name: '가족관계', abbr: 'FAM_REL', ver: 1,
  code: { codeType: '행정표준', values: [v('01', '본인', 1), v('02', '배우자', 2)], scope: 'common', targetSystem: null, structure: 'flat', orgName: '행정안전부', partial: true },
  relations: { words: rel0, terms: rel0, domain: { id: 'D-1', kind: 'domain', name: '코드C2', abbr: '' }, codes: rel0 },
} as unknown as Partial<DictItemDetail>);

describe('검사 — rules codeSupplementProblems', () => {
  const problems = (t: string) => suppCheck(CODE, t, null).problems;
  it('지금과 같으면 · 길이 · 중복 · 꼴이 아니면 막는다', () => {
    expect(problems('01 : 본인\n02 : 배우자')).toEqual(['지금 코드값과 같습니다 — 소관기관 원본의 값을 더하세요']);
    expect(problems('')).toEqual(['코드값이 없습니다']); // 목업 std-common.html 272 (BH-std-common-019)
    expect(problems('01 : 본인\n01 : 둘')).toContain('코드값 중복: 01');
    expect(problems('1 : 본인')[0]).toContain('길이 2자와 다른 값: 1');
    expect(problems('01 본인')).toContain('‘01 본인’ — ‘값 : 이름’ 꼴이 아닙니다');
  });
  it('새 값을 더하면 통과 — 기존 값의 유효기간을 지킨다', () => {
    const r = suppCheck(CODE, '01 : 본인\n02 : 배우자\n03 : 자녀', null);
    expect(r.problems).toEqual([]);
    expect(r.preview).toBe('지금 2개 → 3개 (새 값 1개)');
    expect(r.values[0]).toMatchObject({ value: '01', validFrom: '2026-01-01' });
  });
});

const DOM = detailOf('domain', { id: 'D-1', src: 'common', name: '코드C2' } as Partial<DictItemDetail>);
Object.assign(DOM.domain!, { dataType: 'CHAR', length: 2, scale: null, allowed: '' });
const open = async (id: string, o: { code?: DictItemDetail; doms?: DictItemDetail[] } = {}) => {
  const s = fakeDict(fakeAuth(meOf(id)), [searchItem({ id: 'C-S001', kind: 'code', src: 'common', name: '가족관계', abbr: 'FAM_REL' })], [o.code ?? CODE, ...(o.doms ?? [DOM])]);
  renderApp('/std-common?sel=C-S001', s.responder);
  return within(await screen.findByRole('complementary', { name: '행정표준코드 상세' }));
};

describe('화면', () => {
  it('[BH-std-common-014] tda — [코드값 보완 담기]가 켜져 있고, 담으면 새 판 반영 탭에 보인다', async () => {
    const p = await open('tda');
    const b = await p.findByRole('button', { name: /코드값 보완 담기/ });
    expect(b.hasAttribute('disabled')).toBe(false);
    fireEvent.click(b);
    const d = within(await screen.findByRole('dialog', { name: '코드값 보완 — 가족관계' }));
    const area = d.getByRole('textbox') as HTMLTextAreaElement;
    expect(area.value).toBe('01 : 본인\n02 : 배우자');
    const go = d.getByRole('button', { name: '새 판 반영에 담기' });
    expect(go.getAttribute('aria-disabled')).toBe('true');
    fireEvent.change(area, { target: { value: `${area.value}\n03 : 자녀` } });
    expect(await d.findByText('검사 통과 — 새 판 반영에 담을 수 있습니다')).toBeTruthy();
    fireEvent.click(go);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(p.getByText(/보완 코드값 3개를 새 판 반영에 담았습니다/)).toBeTruthy();
    expect(screen.getByRole('tab', { name: '새 판 반영 1' })).toBeTruthy();
    fireEvent.click(p.getByRole('button', { name: '새 판 반영 보기' }));
    const band = await screen.findByText(/행정표준코드 원본 보완/);
    expect(band.textContent).toContain('1건(가족관계)');
    expect(band.textContent).toContain('같은 신청으로 올라갑니다');
    expect(band.textContent).toContain('이 화면을 떠나면 비워집니다');
    // 다시 열면 담은 값으로
    fireEvent.click(screen.getByRole('tab', { name: /행정표준코드/ }));
    fireEvent.click(await screen.findByRole('button', { name: /코드값 보완 담기/ }));
    expect((within(await screen.findByRole('dialog')).getByRole('textbox') as HTMLTextAreaElement).value).toContain('03 : 자녀');
  });
  it('보완 창 — 도메인의 사전 값(허용 목록)으로 검사하고, 읽지 못하면 통과시키지 않는다', async () => {
    const only = { ...DOM, domain: { ...DOM.domain!, allowed: '01, 02' } } as DictItemDetail;
    const p = await open('tda', { doms: [only] });
    fireEvent.click(await p.findByRole('button', { name: /코드값 보완 담기/ }));
    const d = within(await screen.findByRole('dialog'));
    fireEvent.change(d.getByRole('textbox'), { target: { value: '01 : 본인\n02 : 배우자\n03 : 자녀' } });
    expect((await d.findAllByText(/허용값에 없는 값: 03/)).length).toBeGreaterThan(0);
    cleanup();
    const q = await open('tda', { doms: [] });
    fireEvent.click(await q.findByRole('button', { name: /코드값 보완 담기/ }));
    const e = within(await screen.findByRole('dialog'));
    fireEvent.change(e.getByRole('textbox'), { target: { value: '01 : 본인\n02 : 배우자\n03 : 자녀' } });
    expect((await e.findAllByText(/도메인 규격을 읽지 못해 검사하지 못했습니다/)).length).toBeGreaterThan(0);
    expect(e.getByRole('button', { name: '새 판 반영에 담기' }).getAttribute('aria-disabled')).toBe('true');
    expect(e.getByRole('button', { name: '다시 시도' })).toBeTruthy();
  });
  it('[BH-std-common-016] 이 코드의 공통표준 신청이 결재 중이면 흐리게 + 신청번호', async () => {
    const p = await open('tda', { code: { ...CODE, pending: [{ docId: 'REQ-2026-0044' }] } });
    const b = await p.findByRole('button', { name: /코드값 보완 담기/ });
    expect(b.getAttribute('aria-disabled')).toBe('true');
    expect(p.getAllByText('공통표준 신청 REQ-2026-0044가 결재 중이라 새로 담을 수 없습니다').length).toBeGreaterThan(0);
    fireEvent.click(b);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('dict.common이 없으면(tmod) 단추가 없고 조회 전용', async () => {
    const p = await open('tmod');
    expect(await p.findByText(/조회 전용 — 공통표준 보완은/)).toBeTruthy();
    expect(p.queryByRole('button', { name: /코드값 보완 담기/ })).toBeNull();
  });
});
