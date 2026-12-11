// @vitest-environment jsdom
// 사전 신청 › 도메인 폼의 논리 타입(T-P3-403) — 데이터 타입 · 축약명(SC-19)에 등록된 타입과 시스템 매핑으로 보인다. 목업 dictionary.html 786 ~ 811줄.
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { defaultCheckPolicy } from '@neodb/domain';
import { readBasket, type BasketRow } from '../src/pages/dictionary/request/basket';
import { BASE_CTX } from '../src/pages/dictionary/request/ctx';
import { writeDrafts } from '../src/pages/dictionary/request/drafts';
import { domainName, domainRow, typeLabel, typeSpec } from '../src/pages/dictionary/request/forms';
import { fakeTypes } from './datatypesServer';
import { fakeDict } from './dictServer';
import { fakeRequest } from './dictRequestServer';
import { renderApp, type Responder } from './render';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const set = (id: string, v: string) => fireEvent.change($(`#${id}`)!, { target: { value: v } });
const options = () => [...document.querySelectorAll('#dm-type option')].map((o) => o.textContent);

async function open(prep: (s: ReturnType<typeof fakeTypes>) => void = () => {}) {
  const types = fakeTypes('tmod');
  prep(types);
  const rest = fakeRequest(fakeDict({ responder: types.responder }, [], []).responder);
  // 신청 검사 문맥 — 서버가 아는 타입에 시스템 전용 타입(GE)이 들어 있다
  const ctx = { ...BASE_CTX, types: [...BASE_CTX.types!, { ab: 'GE', n: '공간 정보', arg: '', active: true, scope: 'ERP' }, { ab: 'OLD', n: '옛 타입', arg: '', active: false, scope: '공통' }, { ab: 'OLN', n: '옛 문자', arg: 'n', active: false, scope: '공통' }], dict: [], open: [], policy: defaultCheckPolicy(), sysName: { ERP: '통합ERP' } };
  const responder: Responder = (url, init) => url.includes('/dictionary/check-context') ? { status: 200, body: ctx } : (/^\/api\/v1\/(types|systems)/.test(new URL(url, 'http://x').pathname) ? types.responder(url, init) : rest.responder(url, init));
  renderApp('/dictionary?all=1&req=domain', responder);
  await screen.findByRole('complementary', { name: '바구니 · 신청하기' });
  return types;
}
/** 그 타입의 도메인이 든 초안을 불러와 [고치기]로 폼에 올린다. fail = 타입 목록을 못 읽음 · pg = 지금 시스템이 PostgreSQL */
async function reopen(dataType: string, o: { fail?: boolean; pg?: boolean }) {
  localStorage.clear();
  const items: BasketRow[] = [{ key: 'b1', kind: 'domain', op: 'add', name: `코드${dataType}`, abbr: '', vals: { group: '코드', cls: '코드', dataType } }];
  writeDrafts(localStorage, 'tmod', [{ id: 'd1', name: '옛 초안', at: '2026-12-01T00:00:00.000Z', items, reason: '' }]);
  await open((s) => {
    if (o.fail) s.queue['GET /api/v1/types'] = Array(5).fill({ status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } });
    if (o.pg) s.cat.systems[0]!.dbms = 'PostgreSQL';
  });
  await waitFor(() => expect($('#dm-sysn')?.textContent).toBe(o.pg ? '통합ERP(PostgreSQL)' : '통합ERP(Oracle)'));
  fireEvent.click($('#dr-open')!);
  fireEvent.click(screen.getByRole('button', { name: '불러오기' }));
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(`코드${dataType}.*고치기`) }));
}
beforeEach(() => localStorage.clear());
afterEach(() => cleanup());

describe('도메인 폼 — 논리 타입', () => {
  it('[BH-dictionary-145] 공통 타입과 지금 시스템 전용 타입만, 종류 · 시스템을 붙여 보인다', async () => {
    await open();
    await waitFor(() => expect(options()).toContain('공간 정보 · GE (추가 · 통합ERP 전용)'));
    expect(options()).toContain('JSON 문서 · JS (추가)');
    expect(options()).toContain('XML 문서 · XML (DBMS 전용)');
    expect(options().join()).not.toMatch(/RQ|OLD|MV/);
    set('dm-type', 'GE');
    expect($('#dm-type-h')!.textContent).toBe('통합ERP 전용 타입 — 이 도메인도 그 시스템 전용');
    expect($('#dm-name')!.textContent).toBe('코드GE');
    fireEvent.click($('#add-domain')!);
    const row = await waitFor(() => {
      const trs = document.querySelectorAll('#q-body tr[data-key]');
      expect(trs).toHaveLength(1);
      return trs[0]!;
    });
    expect(row.querySelector('b')!.textContent).toBe('코드GE');
    expect(row.querySelector('.caption')!.textContent).toMatch(/ · 통합ERP 전용$/);
    expect(readBasket(localStorage, 'tmod').items.map((x) => [x.name, x.vals?.dataType, x.scope])).toEqual([['코드GE', 'GE', { code: 'ERP', name: '통합ERP' }]]);
  });
  it('[BH-dictionary-150] 사용 중지된 타입이 든 초안을 다시 고치면 사용 중지라고 막는다(타입 목록을 못 읽어도)', async () => {
    for (const fail of [false, true]) {
      await reopen('OLD', { fail });
      const msg = '축약명 OLD(옛 타입)는 사용 중지된 타입입니다';
      await waitFor(() => expect($('#dm-err')!.textContent).toBe(msg));
      expect([$('#dm-name')!.textContent, $<HTMLSelectElement>('#dm-type')!.value, $<HTMLInputElement>('#dm-len')!.disabled]).toEqual(['코드OLD', 'OLD', true]);
      fireEvent.click($('#add-domain')!);
      await waitFor(() => expect($('#toasts')!.textContent).toContain(msg));
      expect(document.querySelectorAll('#q-body tr[data-key]')).toHaveLength(0);
      set('dm-type', 'C');
      expect(options().join()).not.toContain('OLD');
      cleanup();
    }
  });
  it('[BH-dictionary-150] 길이가 필수인 사용 중지 타입은 길이가 비어 있어도 사용 중지를 먼저 알린다', async () => {
    for (const fail of [false, true]) {
      await reopen('OLN', { fail });
      await waitFor(() => expect($<HTMLSelectElement>('#dm-type')!.value).toBe('OLN'));
      expect([$<HTMLInputElement>('#dm-len')!.disabled, $<HTMLInputElement>('#dm-len')!.value]).toEqual([false, '']);
      fireEvent.click($('#add-domain')!);
      const msg = '축약명 OLN(옛 문자)는 사용 중지된 타입입니다';
      await waitFor(() => expect($('#dm-err')!.textContent).toBe(msg));
      expect($('#toasts')!.textContent).toContain(msg);
      expect($('#toasts')!.textContent).not.toContain('길이는');
      expect(readBasket(localStorage, 'tmod').items).toHaveLength(0);
      cleanup();
    }
  });
  it('[BH-dictionary-145] 지금 시스템에서 고를 수 없는 타입(Oracle 전용)이 든 초안은 PostgreSQL 시스템에서 담기지 않는다', async () => {
    for (const fail of [false, true]) {
      await reopen('XML', { fail, pg: true });
      await waitFor(() => expect($<HTMLSelectElement>('#dm-type')!.value).toBe('XML'));
      fireEvent.click($('#add-domain')!);
      const msg = 'XML XML 문서: 지금 시스템에서 쓸 수 없는 타입입니다 — 논리 타입을 다시 고르세요';
      await waitFor(() => expect($('#dm-err')!.textContent).toBe(msg));
      expect(readBasket(localStorage, 'tmod').items).toHaveLength(0);
      set('dm-type', 'C');
      expect(options().join()).not.toContain('XML');
      cleanup();
    }
    // 같은 초안도 Oracle 시스템에서는 담긴다
    await reopen('XML', {});
    fireEvent.click($('#add-domain')!);
    await waitFor(() => expect(readBasket(localStorage, 'tmod').items.map((x) => x.name)).toEqual(['코드XML']));
  });
  it('[BH-dictionary-147] 자동 생성 이름과 이 시스템 · PostgreSQL 기본 물리 타입이 함께 바뀐다', async () => {
    await open();
    await waitFor(() => expect($('#dm-sysn')?.textContent).toBe('통합ERP(Oracle)'));
    await waitFor(() => expect($('#dm-phys')!.textContent).toBe('CHAR(3)'));
    set('dm-type', 'V');
    set('dm-len', '5000');
    expect([$('#dm-name')!.textContent, $('#dm-phys')!.textContent]).toEqual(['코드V5000', 'CLOB']);
    set('dm-type', 'T');
    set('dm-len', '9');
    expect($('#dm-phys')!.textContent).toBe('TIMESTAMP(6) (DBMS 상한 6(으)로 줄임)');
    set('dm-type', 'GE');
    expect([$('#dm-phys')!.textContent, $('#dm-pg')!.textContent]).toEqual(['(매핑 없음)', '—']);
  });
  it('타입 목록을 못 읽으면 기본 타입으로 보인다', async () => {
    await open((s) => (s.queue['GET /api/v1/types'] = Array(5).fill({ status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } })));
    await waitFor(() => expect($('#dm-sysn')).toBeTruthy());
    expect(options()).toContain('문자(고정) · C');
    expect($('#dm-name')!.textContent).toBe('코드C3');
  });
  it('순수 함수 — 넘긴 타입 목록으로', () => {
    const types = [{ ab: 'JS', name: 'JSON', arg: '', kind: 'add', scope: 'ERP', status: '사용' }] as const;
    expect(typeLabel(types[0], () => '통합ERP')).toBe('JSON · JS (추가 · 통합ERP 전용)');
    expect(typeSpec('JS', types, () => '통합ERP')).toMatchObject({ lenOn: false, help: '통합ERP 전용 타입 — 이 도메인도 그 시스템 전용' });
    expect(domainName({ cls: '코드', type: 'JS', len: '', scale: '' }, undefined, types)).toBe('코드JS');
    // 모르는 타입은 길이 탓으로 돌리지 않는다
    expect(domainRow({ group: '코드', cls: '코드', type: 'QQ', len: '', scale: '', allow: '', sec: '', desc: '' }, undefined, types)).toEqual({ error: '논리 타입을 고르세요', field: 'dm-type' });
  });
});
