// @vitest-environment jsdom
// 사전 신청 › 도메인 폼의 논리 타입(T-P3-403) — 데이터 타입 · 축약명(SC-19)에 등록된 타입과 시스템 매핑으로 보인다. 목업 dictionary.html 786 ~ 811줄.
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { defaultCheckPolicy } from '@neodb/domain';
import { rulesCheckPort } from '../src/pages/dictionary/request/check';
import { BASE_CTX } from '../src/pages/dictionary/request/ctx';
import { domainName, typeLabel, typeSpec } from '../src/pages/dictionary/request/forms';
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
  const ctx = { ...BASE_CTX, types: [...BASE_CTX.types!, { ab: 'GE', n: '공간 정보', arg: '', active: true, scope: 'ERP' }], dict: [], open: [], policy: defaultCheckPolicy(), sysName: { ERP: '통합ERP' } };
  const responder: Responder = (url, init) => url.includes('/dictionary/check-context') ? { status: 200, body: ctx } : (/^\/api\/v1\/(types|systems)/.test(new URL(url, 'http://x').pathname) ? types.responder(url, init) : rest.responder(url, init));
  renderApp('/dictionary?all=1&req=domain', responder);
  await screen.findByRole('complementary', { name: '바구니 · 신청하기' });
  return types;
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
    await waitFor(() => expect(`${$('#q-body tr[data-key]')?.textContent} / ${$('#toasts')?.textContent} / ${$('#dm-err')?.textContent}`).toContain('통합ERP 전용'));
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
  it('[BH-dictionary-150] 사용 중지된 타입의 축약명은 막는다', () => {
    const port = rulesCheckPort({ ...BASE_CTX, dict: [], types: [...BASE_CTX.types!, { ab: 'OLD', n: '옛 타입', arg: '', active: false, scope: '공통' }] });
    expect(port.check({ key: 'k', kind: 'domain', op: 'add', name: '코드OLD', abbr: '', vals: {} }, []).filter((p) => p.lvl === 'block').map((p) => p.msg)).toContain('축약명 OLD(옛 타입)는 사용 중지된 타입입니다');
  });
  it('순수 함수 — 넘긴 타입 목록으로', () => {
    const types = [{ ab: 'JS', name: 'JSON', arg: '', kind: 'add', scope: 'ERP', status: '사용' }] as const;
    expect(typeLabel(types[0], () => '통합ERP')).toBe('JSON · JS (추가 · 통합ERP 전용)');
    expect(typeSpec('JS', types, () => '통합ERP')).toMatchObject({ lenOn: false, help: '통합ERP 전용 타입 — 이 도메인도 그 시스템 전용' });
    expect(domainName({ cls: '코드', type: 'JS', len: '', scale: '' }, types)).toBe('코드JS');
  });
});
