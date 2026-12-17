// @vitest-environment jsdom
// 데이터 타입 · 축약명(SC-19, T-P3-403) — 목업 datatypes.html. 응답만 정하는 가짜 서버(datatypesServer)로 실제 앱을 그린다.
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TYPE_CONFLICT_MSG } from '@neodb/domain';
import { ME_QUERY_KEY, applyIdentity, bumpEpoch, identityEpochNow } from '../src/session/sessionIdentity';
import { pinsFor } from '../src/pages/datatypes/send';
import { TYPES, dt, fakeTypes, logRow, reqRow } from './datatypesServer';
import { meOf } from './fixtures';
import { renderApp } from './render';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const text = (s: string) => $(s)?.textContent ?? '';
const toasts = () => text('#toasts');
const rows = () => [...document.querySelectorAll<HTMLElement>('#rows tr[data-ab]')].map((r) => r.dataset.ab);
const ready = () => waitFor(() => expect(rows().length).toBeGreaterThan(0));
const set = (id: string, value: string) => fireEvent.change($(`#${id}`)!, { target: { value } });
const click = (s: string) => fireEvent.click($(s)!);
const loc = () => (screen.getByTestId('location').textContent ?? '') + (screen.getByTestId('location-hash').textContent ?? '');
const fillAdd = () => {
  set('t-ab', 'zz');
  set('t-n', '새 타입');
  set('t-why', '까닭');
};

beforeEach(() => {
  localStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('머리 · 탭 · 목록', () => {
  it('[BH-datatypes-001][BH-datatypes-002][BH-datatypes-009] DA — 요약 배지 · [타입 등록]만 · 목록 열', async () => {
    renderApp('/datatypes', fakeTypes('tda').responder);
    await ready();
    expect(text('#sum')).toBe('타입 규칙 v4 · 표준 7 · 추가 4');
    expect($('#b-add')).toBeTruthy();
    expect($('#b-req')).toBeNull();
    expect(text('#lh')).toBe('11개 (전체 13) · 표준 1자 · 추가 2~3자');
    expect(text('#ex-sys')).toBe('통합ERP');
    await waitFor(() => expect(text('tr[data-ab="V"]')).toContain('VARCHAR2(10)'));
    expect(text('tr[data-ab="RQ"]')).toContain('이 시스템 대상 아님');
    expect(text('tr[data-ab="GE"]')).toContain('매핑 없음');
    expect(text('tr[data-ab="GE"]')).toContain('통합ERP 전용');
    expect([...document.querySelectorAll('tr[data-ab="V"] td.num')].map((x) => x.textContent)).toEqual(['2', '7']);
  });
  it('[BH-datatypes-003][BH-datatypes-004] 모델러는 [타입 추가 요청]만, 둘 다 없는 사람은 단추 · 요청 탭이 없다', async () => {
    renderApp('/datatypes', fakeTypes('tmod').responder);
    await ready();
    expect($('#b-req')).toBeTruthy();
    expect($('#b-add')).toBeNull();
    cleanup();
    const s = fakeTypes('tview');
    renderApp('/datatypes#reqs', s.responder);
    await ready();
    expect([$('#b-req'), $('#b-add'), $('[data-tab="reqs"]')]).toEqual([null, null, null]);
  });
  it('[BH-datatypes-005] 탭을 누르면 해시와 내용이 바뀐다', async () => {
    renderApp('/datatypes?sel=V', fakeTypes('tda', { log: [logRow()] }).responder);
    await ready();
    click('[data-tab="log"]');
    await waitFor(() => expect(text('#log')).toContain('등록 · JS · JSON 문서'));
    expect(loc()).toBe('/datatypes?sel=V#log');
    fireEvent.keyDown($('[data-tab="log"]')!, { key: 'Home' });
    await ready();
  });
  it('[BH-datatypes-006][BH-datatypes-007][BH-datatypes-008][BH-datatypes-010] 검색 · 종류 · 상태로 거른다', async () => {
    renderApp('/datatypes', fakeTypes('tda').responder);
    await ready();
    set('q', 'sdo_geo');
    expect(rows()).toEqual(['GE']);
    set('q', 'ㅈㅂ');
    expect(rows()).toEqual(['GE']);
    set('q', '없는것');
    expect(text('#rows')).toBe('조건에 맞는 타입이 없습니다');
    set('q', '');
    fireEvent.click(within($('#f-kind')!).getByText('DBMS 전용'));
    expect(rows()).toEqual(['XML']);
    fireEvent.click(within($('#f-kind')!).getByText('추가'));
    fireEvent.click(within($('#f-st')!).getByText('사용 중지 포함'));
    expect(rows()).toEqual(['JS', 'GE', 'RQ', 'OLD', 'MV']);
    expect($('tr[data-ab="OLD"]')!.className).toContain('off');
  });
  it('[R-28] partial이면 ‘열람 범위 밖은 세지 않았습니다’', async () => {
    renderApp('/datatypes?sel=V', fakeTypes('tmod', { partial: true }).responder);
    await ready();
    expect(text('#lh')).toContain('열람 범위 밖은 세지 않았습니다');
    await waitFor(() => expect(text('#d-partial')).toBe('열람 범위 밖은 세지 않았습니다'));
  });
  it('목록을 못 읽으면 실패 글과 다시 시도', async () => {
    const s = fakeTypes('tda');
    s.queue['GET /api/v1/types'] = [{ status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } }];
    renderApp('/datatypes', s.responder);
    fireEvent.click(await screen.findByRole('button', { name: '다시 시도' }));
    await ready();
  });
});

describe('상세 패널', () => {
  it('[BH-datatypes-011][BH-datatypes-012][BH-datatypes-014][BH-datatypes-019] 행을 누르면 열리고 ×로 닫힌다', async () => {
    renderApp('/datatypes', fakeTypes('tda').responder);
    await ready();
    fireEvent.keyDown($('tr[data-ab="GE"]')!, { key: 'Enter' });
    await waitFor(() => expect(text('#pn-detail')).toContain('위치GE'));
    const p = text('#pn-detail');
    for (const x of ['GE · 공간 정보', '통합ERP 전용', '매핑 없음', '대상 아님 (통합ERP 전용)', '영업 · 지점.위치', '기록 없음', '코드GE']) expect(p).toContain(x);
    expect($('#d-stop')!.getAttribute('aria-disabled')).toBe('true');
    expect($('#d-stop')!.parentElement!.title).toBe('쓰는 곳(도메인 1 · 속성 3)이 있어 사용 중지할 수 없습니다');
    click('[aria-label="상세 닫기"]');
    expect($('#pn-detail')).toBeNull();
  });
  it('[BH-datatypes-013][BH-datatypes-020] 옮긴 옛 타입 — 배너 · [다시 사용] 흐리게', async () => {
    renderApp('/datatypes?sel=MV', fakeTypes('tda').responder);
    await waitFor(() => expect(text('#pn-detail')).toContain('새 축약명 JS(으)로 옮겼습니다 — 이 축약명은 다시 쓰지 않습니다.'));
    expect($('#d-reuse')!.parentElement!.title).toBe('옮긴 축약명은 다시 쓰지 않습니다');
    expect($('#d-stop')).toBeNull();
  });
  it('[BH-datatypes-015][BH-datatypes-017][BH-datatypes-018][R-27] 단추를 막는 이유', async () => {
    const why = (id: string) => $(id)?.parentElement?.title;
    renderApp('/datatypes?sel=V', fakeTypes('tmod').responder);
    await waitFor(() => expect(why('#d-edit')).toBe('표준 타입은 DA만 고칩니다'));
    expect($('#d-promo')).toBeNull();
    click('#d-edit');
    expect($('#mo-type')).toBeNull();
    click('tr[data-ab="JS"]');
    await waitFor(() => expect(why('#d-edit')).toBe('타입 등록 권한(DA)이 필요합니다'));
    expect(why('#d-promo')).toBe('표준으로 올리기는 DA');
    cleanup();
    renderApp('/datatypes?sel=RQ', fakeTypes('tda').responder);
    await waitFor(() => expect(why('#d-edit')).toBe('담당 시스템 밖이라 할 수 없습니다'));
    click('tr[data-ab="JS"]');
    await waitFor(() => expect(why('#d-move')).toBe('쓰는 곳이 없어 [수정]에서 바로 바꿀 수 있습니다'));
    click('tr[data-ab="XML"]');
    await waitFor(() => expect(why('#d-promo')).toBe('DBMS 전용 타입은 표준으로 올릴 수 없습니다 — 모든 DBMS의 물리 타입이 필요'));
  });
});

describe('타입 등록 · 수정', () => {
  const add = async (s = fakeTypes('tda'), url = '/datatypes?add=1') => {
    renderApp(url, s.responder);
    await waitFor(() => expect($('#mo-type')).toBeTruthy());
    return s;
  };
  it('[BH-datatypes-021] 주소 값으로 미리 채워 열리고 축약명 칸에 초점', async () => {
    await add(fakeTypes('tda'), '/datatypes?add=1&sys=ERP&phys=JSONX&where=영업');
    expect(text('#mo-type-t')).toBe('타입 등록');
    expect(document.activeElement!.id).toBe('t-ab');
    expect([$<HTMLSelectElement>('#t-scope')!.value, $<HTMLInputElement>('#tp-Oracle')!.value, $<HTMLInputElement>('#t-desc')!.value]).toEqual(['ERP', 'JSONX', '영업에서 사용']);
    expect([...$<HTMLSelectElement>('#t-scope')!.options].map((x) => x.value)).toEqual(['공통', 'ERP']); // R-27: 맡은 시스템만
    expect([...$<HTMLSelectElement>('#t-kind')!.options].map((x) => x.value)).toEqual(['add', 'dbms', 'std']);
  });
  it('[BH-datatypes-023][BH-datatypes-024][BH-datatypes-025] 종류 · 인자에 따라 칸이 바뀐다', async () => {
    await add();
    const dbs = () => [...document.querySelectorAll<HTMLElement>('#t-phys input')].map((x) => x.dataset.dbms);
    expect(dbs()).toEqual(['Oracle', 'PostgreSQL']);
    set('t-ab', 'z한z1');
    expect($<HTMLInputElement>('#t-ab')!.value).toBe('ZZ1');
    set('t-arg', 'p,s');
    expect($<HTMLInputElement>('#tp-Oracle')!.placeholder).toBe('예: NUMBER(p,s)');
    set('t-kind', 'std');
    expect(dbs()).toHaveLength(4);
    expect(text('#t-ab-h')).toBe('표준은 영문 대문자 1자');
    expect($<HTMLInputElement>('#t-ab')!.maxLength).toBe(1);
    set('t-kind', 'dbms');
    expect($('#t-dbms')).toBeTruthy();
    set('t-dbms', 'MySQL');
    expect(dbs()).toEqual(['MySQL']);
  });
  it('[BH-datatypes-040][BH-datatypes-041][BH-datatypes-042][BH-datatypes-043] 막는 문제 → 영향 → 확인하고 저장', async () => {
    const s = await add(fakeTypes('tda'), '/datatypes?add=1&back=%2Fmodel%3Farea%3De1');
    click('#t-go');
    await waitFor(() => expect(toasts()).toContain('저장하지 않았습니다 — 축약명을 입력하세요'));
    fillAdd();
    set('tp-Oracle', 'ZTYPE');
    set('tp-PostgreSQL', 'ztype');
    expect(text('#t-probs')).toBe('✓ 저장할 수 있습니다');
    click('#t-go');
    await waitFor(() => expect(text('#t-imp')).toContain('저장하면 바로 반영됩니다 — 타입 규칙 버전 v4 → v5'));
    expect(text('#t-imp')).toContain('시스템 매핑 2개에 행 추가 · 빈 칸 1개(요구관리 — 매핑 없음)');
    expect(text('#t-go')).toBe('확인하고 저장');
    expect(s.of('POST', '/api/v1/types')).toHaveLength(0);
    set('t-n', '새 타입2');
    expect([text('#t-go'), $('#t-imp')]).toEqual(['저장', null]);
    click('#t-go');
    await waitFor(() => expect(text('#t-go')).toBe('확인하고 저장'));
    click('#t-go');
    await waitFor(() => expect($('#mo-type')).toBeNull());
    const [one] = s.of('POST', '/api/v1/types');
    expect(one!.body).toEqual({ kind: 'add', dbms: null, scope: '공통', ab: 'ZZ', name: '새 타입2', arg: '', phys: { Oracle: 'ZTYPE', PostgreSQL: 'ztype' }, description: '', why: '까닭', requestId: null, requestRev: null });
    expect(one!.headers.get('idempotency-key')).toBeTruthy();
    expect(toasts()).toContain('ZZ 새 타입2 등록 (추가 · 기관 공통) — 타입 규칙 v5 · 매핑 없음 1곳은 [시스템별 매핑]에서 채우세요');
    await waitFor(() => expect(text('#pn-detail')).toContain('ZZ · 새 타입2'));
    fireEvent.click(screen.getByRole('button', { name: '모델로 돌아가기' }));
    await waitFor(() => expect(loc()).toContain('/model?area=e1'));
  });
  it('결과를 모르면 본문 · 멱등 키를 고정해 다시 보낸다(창을 닫았다 열어도)', async () => {
    const s = await add();
    fillAdd();
    click('#t-go');
    await waitFor(() => expect(text('#t-go')).toBe('확인하고 저장'));
    s.queue['POST /api/v1/types'] = ['network', { status: 503, body: { code: 'SERVER_INTERNAL', message: 'x' } }];
    click('#t-go');
    await waitFor(() => expect(toasts()).toContain('결과를 확인하지 못했습니다'));
    expect($<HTMLInputElement>('#t-n')!.closest('fieldset')!.disabled).toBe(true);
    fireEvent.click(within($('#mo-type')!).getByText('취소'));
    click('#b-add');
    expect($<HTMLInputElement>('#t-n')!.value).toBe('새 타입');
    click('#t-go');
    await waitFor(() => expect(s.of('POST', '/api/v1/types')).toHaveLength(2));
    await waitFor(() => expect($<HTMLButtonElement>('#t-go')!.disabled).toBe(false));
    click('#t-go');
    await waitFor(() => expect($('#mo-type')).toBeNull());
    const all = s.of('POST', '/api/v1/types');
    expect(new Set(all.map((x) => x.headers.get('idempotency-key'))).size).toBe(1);
    expect(new Set(all.map((x) => JSON.stringify(x.body))).size).toBe(1);
  });
  it('[BH-datatypes-016][BH-datatypes-022] 수정 — 기존 값 · 종류/범위 잠금 · 보이지 않는 DBMS의 값은 남긴다', async () => {
    const s = fakeTypes('tda', { types: [...TYPES, dt({ ab: 'KK', name: '여러', phys: { Oracle: 'A', MySQL: 'B' } })] });
    renderApp('/datatypes?sel=KK', s.responder);
    await waitFor(() => expect($('#d-edit')).toBeTruthy());
    click('#d-edit');
    expect([text('#mo-type-t'), document.activeElement!.id]).toEqual(['타입 수정 — KK', 't-n']);
    expect([$<HTMLSelectElement>('#t-kind')!.disabled, $<HTMLSelectElement>('#t-scope')!.disabled]).toEqual([true, true]);
    set('tp-Oracle', 'C');
    set('t-why', '고침');
    click('#t-go');
    await waitFor(() => expect(text('#t-imp')).toContain('고치면 바로 반영됩니다'));
    click('#t-go');
    await waitFor(() => expect($('#mo-type')).toBeNull());
    const [p] = s.of('PUT', '/api/v1/types/KK');
    expect(p!.body.phys).toEqual({ MySQL: 'B', Oracle: 'C' });
    expect(p!.headers.get('if-match')).toBe('1');
    expect(toasts()).toContain('KK 여러 수정 — 타입 규칙 v5');
  });
  it('rev 충돌이면 입력을 남기고 다시 읽어 알린 뒤, 새 rev로 저장한다', async () => {
    const s = fakeTypes('tda');
    renderApp('/datatypes?sel=JS', s.responder);
    await waitFor(() => expect($('#d-edit')).toBeTruthy());
    click('#d-edit');
    set('t-n', '내 이름');
    set('t-why', '고침');
    click('#t-go');
    await waitFor(() => expect(text('#t-go')).toBe('확인하고 저장'));
    Object.assign(s.st.types.find((t) => t.ab === 'JS')!, { name: '남의 이름', rev: 5 });
    click('#t-go');
    await waitFor(() => expect(text('#t-stale')).toContain('남의 이름'));
    expect(toasts()).toContain('입력한 값은 그대로 두었습니다');
    expect($<HTMLInputElement>('#t-n')!.value).toBe('내 이름');
    click('#t-go');
    await waitFor(() => expect(text('#t-go')).toBe('확인하고 저장'));
    click('#t-go');
    await waitFor(() => expect($('#mo-type')).toBeNull());
    expect(s.of('PUT', '/api/v1/types/JS').map((x) => x.headers.get('if-match'))).toEqual(['1', '5']);
  });
  it('겹침 · 상태 충돌 · 400은 그 글로 알리고 창을 그대로 둔다', async () => {
    const s = await add();
    fillAdd();
    click('#t-go');
    await waitFor(() => expect(text('#t-go')).toBe('확인하고 저장'));
    s.queue['POST /api/v1/types'] = [
      { status: 409, body: { code: 'CONFLICT_DUPLICATE', message: '‘ZZ’는 이미 있습니다 — 다른 시스템 전용', field: 'ab' } },
      { status: 409, body: { code: 'CONFLICT_STATE', message: 'x', detail: { reason: 'request_closed' } } },
      { status: 400, body: { code: 'VALIDATION_FORMAT', message: 'x', detail: { reason: '영문 대문자만 씁니다' } } },
    ];
    for (const [n, msg] of [
      [1, '‘ZZ’는 이미 있습니다 — 다른 시스템 전용'],
      [2, TYPE_CONFLICT_MSG.request_closed],
      [3, '저장하지 않았습니다 — 영문 대문자만 씁니다'],
    ] as const) {
      click('#t-go');
      await waitFor(() => expect(s.of('POST', '/api/v1/types')).toHaveLength(n));
      await waitFor(() => expect(toasts()).toContain(msg));
      await waitFor(() => expect($<HTMLButtonElement>('#t-go')!.disabled).toBe(false));
      expect($<HTMLInputElement>('#t-n')!.value).toBe('새 타입');
    }
    expect(new Set(s.of('POST', '/api/v1/types').map((x) => x.headers.get('idempotency-key'))).size).toBe(3);
  });
  it('보내는 중에 창을 닫았다 열어도 같은 보내기를 잇는다 — 다시 보낼 수 없고, 성공하면 다시 연 창이 닫힌다', async () => {
    const s = await add();
    fillAdd();
    click('#t-go');
    await waitFor(() => expect(text('#t-go')).toBe('확인하고 저장'));
    let answer!: (x: { status: number; body: unknown }) => void;
    s.queue['POST /api/v1/types'] = [new Promise((r) => (answer = r))];
    click('#t-go');
    await waitFor(() => expect(s.of('POST', '/api/v1/types')).toHaveLength(1));
    fireEvent.click(within($('#mo-type')!).getByText('취소'));
    click('#b-add');
    expect([$<HTMLInputElement>('#t-n')!.value, $<HTMLButtonElement>('#t-go')!.disabled, $<HTMLInputElement>('#t-n')!.closest('fieldset')!.disabled]).toEqual(['새 타입', true, true]);
    click('#t-go');
    const z = dt({ ab: 'ZZ', name: '새 타입' });
    s.st.types.push(z);
    await act(async () => answer({ status: 201, body: { type: z, ver: 5, noMap: [], remapped: [], request: null } }));
    await waitFor(() => expect($('#mo-type')).toBeNull());
    await waitFor(() => expect(text('#pn-detail')).toContain('ZZ · 새 타입'));
    click('#b-add');
    expect([$<HTMLInputElement>('#t-n')!.value, $<HTMLButtonElement>('#t-go')!.disabled]).toEqual(['', false]);
    expect(s.of('POST', '/api/v1/types')).toHaveLength(1);
  });
  it('F-1185 — 보내는 중에 다른 화면에 갔다 와도 같은 보내기를 잇는다(다시 보낼 수 없음) · 성공하면 비운다', async () => {
    const s = fakeTypes('tda');
    const { go } = renderApp('/datatypes?add=1', s.responder);
    await waitFor(() => expect($('#mo-type')).toBeTruthy());
    fillAdd();
    click('#t-go');
    await waitFor(() => expect(text('#t-go')).toBe('확인하고 저장'));
    let answer!: (x: { status: number; body: unknown }) => void;
    s.queue['POST /api/v1/types'] = [new Promise((r) => (answer = r))];
    click('#t-go');
    await waitFor(() => expect(s.of('POST', '/api/v1/types')).toHaveLength(1));
    await go('/');
    await waitFor(() => expect($('#rows')).toBeNull());
    await go('/datatypes');
    await ready();
    click('#b-add');
    expect([$<HTMLInputElement>('#t-n')!.value, $<HTMLButtonElement>('#t-go')!.disabled, $<HTMLInputElement>('#t-n')!.closest('fieldset')!.disabled]).toEqual(['새 타입', true, true]);
    click('#t-go');
    expect(s.of('POST', '/api/v1/types')).toHaveLength(1);
    const z = dt({ ab: 'ZZ', name: '새 타입' });
    s.st.types.push(z);
    await act(async () => answer({ status: 201, body: { type: z, ver: 5, noMap: [], remapped: [], request: null } }));
    await waitFor(() => expect($('#mo-type')).toBeNull());
    click('#b-add');
    expect([$<HTMLInputElement>('#t-n')!.value, $<HTMLButtonElement>('#t-go')!.disabled]).toEqual(['', false]);
  });
  it('보내는 중에 닫았다 연 창에도 실패가 반영된다 — rev 충돌이면 새 rev로 다시 낸다', async () => {
    const s = fakeTypes('tda');
    renderApp('/datatypes?sel=JS', s.responder);
    await waitFor(() => expect($('#d-stop')).toBeTruthy());
    click('#d-stop');
    set('s-why', '안 씀');
    let answer!: (x: { status: number; body: unknown }) => void;
    s.queue['POST /api/v1/types/JS/status'] = [new Promise((r) => (answer = r))];
    click('#s-go');
    await waitFor(() => expect(s.of('POST', '/api/v1/types/JS/status')).toHaveLength(1));
    fireEvent.click(within($('#mo-st')!).getByText('취소'));
    click('#d-stop');
    expect($<HTMLButtonElement>('#s-go')!.disabled).toBe(true);
    s.st.types.find((t) => t.ab === 'JS')!.rev = 4;
    await act(async () => answer({ status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: 'x', detail: { rev: 4 } } }));
    await waitFor(() => expect($<HTMLButtonElement>('#s-go')!.disabled).toBe(false));
    expect($<HTMLInputElement>('#s-why')!.value).toBe('안 씀');
    click('#s-go');
    await waitFor(() => expect($('#mo-st')).toBeNull());
    expect(s.of('POST', '/api/v1/types/JS/status').map((x) => x.headers.get('if-match'))).toEqual(['1', '4']);
  });
  it('[D-056] 계정이 바뀌면 앞 계정이 열던 주소(req · sys · where)를 다시 읽지 않고 지운다', async () => {
    const s = fakeTypes('tmod');
    const v = renderApp(`/datatypes?req=1&sys=ERP&where=${encodeURIComponent('비밀영역 · 비밀엔터티.속성')}&sel=V#types`, s.responder);
    await waitFor(() => expect($<HTMLInputElement>('#r-where')?.value).toContain('비밀영역'));
    s.cat.me = meOf('tmodin');
    act(() => {
      applyIdentity(v.queryClient, meOf('tmodin'));
      v.queryClient.setQueryData(ME_QUERY_KEY, meOf('tmodin'));
    });
    await waitFor(() => expect(loc()).toBe('/datatypes#types'));
    await ready();
    expect([$('#mo-req'), $('#pn-detail')]).toEqual([null, null]);
    click('#b-req');
    expect($<HTMLInputElement>('#r-where')!.value).toBe('');
  });
  it('[D-056] 계정이 바뀌면 열린 창을 버리고, 늦게 온 앞 계정의 응답은 알리지 않는다', async () => {
    const s = fakeTypes('tda');
    const v = renderApp('/datatypes?add=1', s.responder);
    await waitFor(() => expect($('#mo-type')).toBeTruthy());
    fillAdd();
    click('#t-go');
    await waitFor(() => expect(text('#t-go')).toBe('확인하고 저장'));
    let answer!: (x: { status: number; body: unknown }) => void;
    s.queue['POST /api/v1/types'] = [new Promise((r) => (answer = r))];
    click('#t-go');
    await waitFor(() => expect(s.of('POST', '/api/v1/types')).toHaveLength(1));
    s.cat.me = meOf('tda2');
    act(() => {
      applyIdentity(v.queryClient, meOf('tda2'));
      v.queryClient.setQueryData(ME_QUERY_KEY, meOf('tda2'));
    });
    await act(async () => answer({ status: 201, body: { type: dt({ ab: 'ZZ' }), ver: 9, noMap: [], remapped: [], request: null } }));
    await ready();
    expect(toasts()).not.toContain('등록');
    expect($<HTMLInputElement>('#t-n')?.value ?? '').toBe('');
  });
  it('TP6403-01 — 같은 브라우저에서 로그아웃 뒤 다른 계정으로 들어오면 앞 계정의 보내는 중 상태 · 늦은 응답이 남지 않는다', async () => {
    const s = fakeTypes('tda');
    const { go } = renderApp('/datatypes?add=1', s.responder);
    await waitFor(() => expect($('#mo-type')).toBeTruthy());
    fillAdd();
    click('#t-go');
    await waitFor(() => expect(text('#t-go')).toBe('확인하고 저장'));
    let answer!: (x: { status: number; body: unknown }) => void;
    s.queue['POST /api/v1/types'] = [new Promise((r) => (answer = r))];
    click('#t-go');
    await waitFor(() => expect(s.of('POST', '/api/v1/types')).toHaveLength(1));
    await go('/');
    await waitFor(() => expect($('#mo-type')).toBeNull());
    // 로그아웃 = 로그인 화면으로(캐시를 비운다) — 그 뒤 다른 계정(tda2, 같은 역할)으로 들어온다
    await go('/login');
    s.cat.me = meOf('tda2');
    await go('/datatypes');
    await ready();
    click('#b-add');
    expect([$<HTMLInputElement>('#t-n')!.value, $<HTMLButtonElement>('#t-go')!.disabled, $<HTMLInputElement>('#t-n')!.closest('fieldset')!.disabled]).toEqual(['', false, false]);
    const z = dt({ ab: 'ZZ', name: '새 타입' });
    await act(async () => answer({ status: 201, body: { type: z, ver: 5, noMap: [], remapped: [], request: null } }));
    expect(toasts()).not.toContain('등록');
    expect([$('#mo-type'), $<HTMLInputElement>('#t-n')!.value]).toEqual([expect.anything(), '']);
  });
  /** 실제 로그아웃(사용자 메뉴 → POST /auth/logout 성공 → 로그아웃 안내)까지 — 앞 계정(tda)이 타입 등록을 보내는 중인 채로 */
  const logoutWhileSending = async () => {
    const s = fakeTypes('tda');
    const auth = { logout: 0, login: 0 };
    const responder = (url: string, init: RequestInit) => {
      const method = init.method ?? 'GET';
      if (url.endsWith('/api/v1/auth/logout') && method === 'POST') {
        auth.logout += 1;
        return { status: 200, body: { ok: true } };
      }
      if (url.endsWith('/api/v1/auth/login') && method === 'POST') {
        auth.login += 1;
        return { status: 200, body: { ok: true, pwChangeRequired: false } };
      }
      return s.responder(url, init);
    };
    const v = renderApp('/datatypes?add=1', responder);
    await waitFor(() => expect($('#mo-type')).toBeTruthy());
    fillAdd();
    click('#t-go');
    await waitFor(() => expect(text('#t-go')).toBe('확인하고 저장'));
    let answer!: (x: { status: number; body: unknown }) => void;
    s.queue['POST /api/v1/types'] = [new Promise((r) => (answer = r))];
    click('#t-go');
    await waitFor(() => expect(s.of('POST', '/api/v1/types')).toHaveLength(1));
    await v.go('/');
    await waitFor(() => expect($('#mo-type')).toBeNull());
    fireEvent.click(await screen.findByRole('button', { name: /^사용자 메뉴/ }));
    fireEvent.click(within(screen.getByRole('menu', { name: '사용자 메뉴' })).getByRole('menuitem', { name: '로그아웃' }));
    await waitFor(() => expect(loc()).toBe('/error?code=logout'));
    expect([auth.logout, v.queryClient.getQueryData(ME_QUERY_KEY)]).toEqual([1, undefined]);
    return { s, v, auth, answer: (x: { status: number; body: unknown }) => answer(x) };
  };
  /** 다음 계정(tda2) 화면에 앞 계정의 보내는 중 상태가 없고, 앞 계정의 늦은 응답이 반영 · 알림되지 않는다 */
  const nothingCarried = async (answer: (x: { status: number; body: unknown }) => void) => {
    await ready();
    click('#b-add');
    expect([$<HTMLInputElement>('#t-n')!.value, $<HTMLButtonElement>('#t-go')!.disabled, $<HTMLInputElement>('#t-n')!.closest('fieldset')!.disabled]).toEqual(['', false, false]);
    await act(async () => answer({ status: 201, body: { type: dt({ ab: 'ZZ', name: '새 타입' }), ver: 5, noMap: [], remapped: [], request: null } }));
    expect(toasts()).not.toContain('등록');
    expect([$('#mo-type'), $<HTMLInputElement>('#t-n')!.value, rows()]).toEqual([expect.anything(), '', expect.not.arrayContaining(['ZZ'])]);
  };
  it('TP6403-RR1-01 — 실제 로그아웃 뒤 로그인 화면을 거치지 않고(다른 탭에서 다른 계정 로그인) 보호 화면으로 돌아와도 앞 계정 상태 · 늦은 응답이 남지 않는다', async () => {
    const { s, v, auth, answer } = await logoutWhileSending();
    s.cat.me = meOf('tda2');
    await v.go('/datatypes');
    await nothingCarried(answer);
    expect(auth.login).toBe(0);
  });
  it('TP6403-RR1-01 — 같은 QueryClient에서 실제 로그아웃 → 로그인 요청(성공)을 거쳐 다른 계정으로 들어와도 앞 계정 상태 · 늦은 응답이 남지 않는다', async () => {
    const { s, v, auth, answer } = await logoutWhileSending();
    await v.go('/login?from=%2Fdatatypes');
    await waitFor(() => expect($('#lg-id')).toBeTruthy());
    s.cat.me = meOf('tda2');
    set('lg-id', 'tda2');
    set('lg-pw', 'pw-1234');
    fireEvent.submit($('#lg-form')!);
    await waitFor(() => expect(auth.login).toBe(1));
    await waitFor(() => expect(loc()).toBe('/datatypes'));
    await nothingCarried(answer);
  });
});

describe('옮기기 · 올리기 · 사용 중지', () => {
  it('[BH-datatypes-047][BH-datatypes-048][BH-datatypes-050][BH-datatypes-051] 옮기기 — 바뀌는 이름 · 겹침 · 실행', async () => {
    const s = fakeTypes('tda', { impact: { conflicts: ['위치QA'] } });
    renderApp('/datatypes?sel=GE', s.responder);
    await waitFor(() => expect(text('#pn-detail')).toContain('위치GE'));
    click('#d-move');
    expect([text('#mo-move-t'), document.activeElement!.id, text('#m-go')]).toEqual(['새 축약명으로 옮기기 — GE', 'm-ab', '옮기기']);
    await waitFor(() => expect(text('#m-ren')).toBe('위치GE→위치?'));
    click('#m-go');
    expect(toasts()).toContain('진행하지 않았습니다 — 축약명을 입력하세요');
    set('m-ab', 'qa');
    set('m-why', '정리');
    await waitFor(() => expect(text('#m-probs')).toContain('⛔ 도메인 위치QA이 이미 있습니다 — 다른 축약명을 고르세요'));
    expect(text('#m-probs')).toContain('⚠ 속성 3개가 따라 바뀝니다(직접 고른 속성 1개 포함)');
    set('m-ab', 'qb');
    expect([text('#m-dn'), text('#m-ren')]).toEqual(['1', '위치GE→위치QB']);
    click('#m-go');
    await waitFor(() => expect($('#mo-move')).toBeNull());
    expect(s.of('POST', '/api/v1/types/GE/move')[0]!.body).toEqual({ to: 'QB', why: '정리' });
    expect(toasts()).toContain('GE → QB 옮겼습니다 — 도메인 1개 · 용어 2개 · 속성 3개를 함께 바꿨고, GE는 사용 중지했습니다');
    await waitFor(() => expect(text('#pn-detail')).toContain('QB · '));
  });
  it('[BH-datatypes-047] 표준으로 올리기 — 1자 · promote', async () => {
    const s = fakeTypes('tda');
    renderApp('/datatypes?sel=JS', s.responder);
    await waitFor(() => expect($('#d-promo')).toBeTruthy());
    click('#d-promo');
    expect([text('#mo-move-t'), $<HTMLInputElement>('#m-ab')!.maxLength, text('#m-go')]).toEqual(['표준으로 올리기 — JS', 1, '표준으로 올리기']);
    await waitFor(() => expect(text('#m-ren')).toBe('바뀌는 도메인이 없습니다'));
    set('m-ab', 'j');
    set('m-why', '표준화');
    click('#m-go');
    await waitFor(() => expect($('#mo-move')).toBeNull());
    expect(s.of('POST', '/api/v1/types/JS/promote')).toHaveLength(1);
    expect(toasts()).toContain('JS → J 표준으로 올렸습니다');
  });
  it('[BH-datatypes-052][BH-datatypes-053][BH-datatypes-055] 사용 중지 → 다시 사용', async () => {
    const s = fakeTypes('tda');
    renderApp('/datatypes?sel=JS', s.responder);
    await waitFor(() => expect($('#d-stop')).toBeTruthy());
    click('#d-stop');
    expect([text('#mo-st-t'), document.activeElement!.id]).toEqual(['사용 중지 — JS', 's-why']);
    expect(text('#ms-sum')).toContain('JSON 문서 — 쓰는 곳이 없습니다.');
    click('#s-go');
    expect($('#s-why')!.getAttribute('aria-invalid')).toBe('true');
    expect(toasts()).toContain('변경 사유를 입력하세요');
    set('s-why', '안 씀');
    click('#s-go');
    await waitFor(() => expect($('#mo-st')).toBeNull());
    expect(s.of('POST', '/api/v1/types/JS/status')[0]!.body).toEqual({ status: '중지', why: '안 씀' });
    await waitFor(() => expect($('#d-reuse')).toBeTruthy());
    click('#d-reuse');
    set('s-why', '다시');
    click('#s-go');
    await waitFor(() => expect(toasts()).toContain('JS 다시 사용합니다'));
  });
  it('[BH-datatypes-054] 그사이 쓰는 곳이 생기면 중지하지 않고 닫는다 — 열람 범위 밖이면 규칙의 글', async () => {
    const no = { status: 409, body: { code: 'CONFLICT_STATE', message: 'x', detail: { reason: 'in_use' } } };
    for (const seen of [true, false]) {
      const s = fakeTypes('tda');
      renderApp('/datatypes?sel=JS', s.responder);
      await waitFor(() => expect($('#d-stop')).toBeTruthy());
      click('#d-stop');
      set('s-why', '안 씀');
      if (seen) s.st.types.find((t) => t.ab === 'JS')!.usage = { domains: 1, attrs: 0 };
      s.queue['POST /api/v1/types/JS/status'] = [no];
      click('#s-go');
      await waitFor(() => expect($('#mo-st')).toBeNull());
      expect(toasts()).toContain(seen ? '그사이 쓰는 곳이 생겨 사용 중지하지 않았습니다' : TYPE_CONFLICT_MSG.in_use);
      cleanup();
    }
  });
  it('[BH-datatypes-046] Esc · 취소는 저장하지 않고 닫고 연 단추로 초점', async () => {
    const s = fakeTypes('tda');
    renderApp('/datatypes?sel=JS', s.responder);
    await waitFor(() => expect($('#d-stop')).toBeTruthy());
    $('#d-stop')!.focus();
    click('#d-stop');
    fireEvent.keyDown($('#s-why')!, { key: 'Escape' });
    expect([$('#mo-st'), document.activeElement!.id]).toEqual([null, 'd-stop']);
    expect(s.sent).toHaveLength(0);
  });
});

describe('시스템별 매핑', () => {
  const open = async (id = 'tda', url = '/datatypes#map') => {
    const s = fakeTypes(id);
    renderApp(url, s.responder);
    await waitFor(() => expect($<HTMLInputElement>('#tm-V-0-t')?.value ?? $('#tm-ro .banner')).toBeTruthy());
    return s;
  };
  it('[BH-datatypes-056][BH-datatypes-058][BH-datatypes-059] ?sys= 시스템 · 담당 밖이면 보기만', async () => {
    await open('tda', '/datatypes?sys=RQMS#map');
    expect($<HTMLSelectElement>('#sys-pick')!.value).toBe('RQMS');
    expect(text('#sys-db')).toBe('PostgreSQL 16 · PostgreSQL 기본 규칙에서 시작');
    expect(text('#tm-ro')).toBe('보기만 할 수 있습니다 — 매핑 수정은 요구관리을(를) 담당 시스템으로 맡은 DA만 할 수 있습니다');
    expect($<HTMLButtonElement>('#tm-def')!.disabled).toBe(true);
    expect([...document.querySelectorAll<HTMLElement>('#tm-rows tr')].map((x) => x.dataset.ab)).toEqual(['C', 'V', 'N', 'D', 'T', 'L', 'B', 'JS', 'RQ']);
    cleanup();
    await open('tmod');
    expect(text('#tm-ro')).toContain(' · 필요한 타입이 없으면 [타입 추가 요청]');
  });
  it('[BH-datatypes-060][BH-datatypes-061][BH-datatypes-067][BH-datatypes-068][BH-datatypes-071] 고치고 저장한다', async () => {
    const s = await open();
    expect(text('tr[data-ab="GE"]')).toContain('⚠ 매핑 없음 — DDL 전 점검에서 막음');
    expect(text('tr[data-ab="T"]')).toContain('⚠ 6자리 넘으면 상한으로 줄임');
    expect(text('tr[data-ab="C"] td:last-child')).toBe('✓');
    expect($('tr[data-ab="C"] [aria-label="1번째 범위 빼기"]')).toBeNull();
    click('[data-add="C"]');
    await waitFor(() => expect(document.activeElement!.id).toBe('tm-C-1-t'));
    expect([$<HTMLInputElement>('#tm-C-1-lo')!.value, $<HTMLInputElement>('#tm-C-1-hi')!.placeholder]).toEqual(['2001', '끝없음']);
    expect(text('#tm-err')).toBe('C 문자(고정): 물리 타입을 입력하세요 — 고쳐야 저장됩니다');
    expect($<HTMLButtonElement>('#tm-save')!.disabled).toBe(true);
    set('tm-C-1-t', 'CLOB');
    expect(text('tr[data-ab="C"]')).toContain('· 저장 안 함');
    expect($('tr[data-ab="C"]')!.className).toBe('chg');
    set('tm-C-1-lo', '');
    expect(text('#tm-err')).toContain('시작 값을 0 이상 정수로');
    set('tm-C-1-lo', '2001');
    click('[data-add="GE"]');
    set('tm-GE-0-t', 'SDO_GEOMETRY ');
    expect(text('#tm-save')).toBe('저장 (2)');
    click('#tm-save');
    await waitFor(() => expect(toasts()).toContain('통합ERP 매핑 2건을 저장했습니다 — 다음 DDL 만들기 · 옮기기부터 적용됩니다'));
    const [p] = s.of('PUT', '/api/v1/systems/ERP/type-map');
    expect(p!.body).toEqual({ rules: { C: [{ lo: 1, hi: 2000, t: 'CHAR(n)' }, { lo: 2001, hi: null, t: 'CLOB' }], GE: [{ lo: null, hi: null, t: 'SDO_GEOMETRY' }] }, reason: 'C 1~2000 CHAR(n) → 1~2000 CHAR(n) / 2001~ CLOB · GE 없음 → SDO_GEOMETRY' });
    expect(p!.headers.get('if-match')).toBe('2');
    await waitFor(() => expect(text('#tm-save')).toBe('저장'));
    click('tr[data-ab="C"] [aria-label="2번째 범위 빼기"]');
    expect(text('#tm-save')).toBe('저장 (1)');
  });
  it('[BH-datatypes-069][BH-datatypes-070] 기본값 · 되돌리기 — 탭을 바꿔도 남는다', async () => {
    await open();
    click('#tm-def');
    expect(toasts()).toContain('Oracle 기본 규칙을 불러왔습니다 — 저장해야 반영됩니다');
    expect($<HTMLInputElement>('#tm-GE-0-t')!.value).toBe('SDO_GEOMETRY');
    click('[data-tab="types"]');
    await ready();
    click('[data-tab="map"]');
    await waitFor(() => expect(text('#tm-save')).toMatch(/저장 \(\d\)/));
    click('#tm-undo');
    expect(toasts()).toContain('저장하기 전 매핑으로 되돌렸습니다');
    expect($('#tm-GE-0-t')).toBeNull();
  });
  it('[BH-datatypes-057][BH-datatypes-072] 저장하지 않은 채 시스템 바꾸기 · 떠나기는 묻는다', async () => {
    await open();
    set('tm-D-0-t', 'DATE2');
    set('sys-pick', 'RQMS');
    let dlg = screen.getByRole('dialog', { name: '저장하지 않은 매핑' });
    expect(dlg.textContent).toContain('이 시스템에 저장하지 않은 매핑 변경이 있습니다. 버리면 되돌릴 수 없습니다.');
    fireEvent.click(within(dlg).getByText('취소'));
    expect($<HTMLSelectElement>('#sys-pick')!.value).toBe('ERP');
    const e = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
    fireEvent.click(screen.getByRole('link', { name: '검수 기준' }));
    dlg = await screen.findByRole('dialog', { name: '저장하지 않은 매핑' });
    fireEvent.click(within(dlg).getByText('취소'));
    set('sys-pick', 'RQMS');
    fireEvent.click(within(screen.getByRole('dialog', { name: '저장하지 않은 매핑' })).getByText('버리고 이동'));
    await waitFor(() => expect($<HTMLSelectElement>('#sys-pick')!.value).toBe('RQMS'));
  });
  it('rev 충돌이면 고친 칸만 남기고 나머지는 새 값으로, 다시 저장하면 새 rev', async () => {
    const s = await open();
    set('tm-D-0-t', 'DATE2');
    const m = s.cat.maps.ERP!;
    s.cat.maps.ERP = { ...m, rev: 7, rules: { ...m.rules, L: [{ lo: null, hi: null, t: 'NCLOB' }] } };
    click('#tm-save');
    await waitFor(() => expect(toasts()).toContain('입력한 값은 그대로 두었습니다'));
    await waitFor(() => expect($<HTMLInputElement>('#tm-L-0-t')!.value).toBe('NCLOB'));
    expect([$<HTMLInputElement>('#tm-D-0-t')!.value, text('#tm-save')]).toEqual(['DATE2', '저장 (1)']);
    click('#tm-save');
    await waitFor(() => expect(s.cat.maps.ERP!.rev).toBe(8));
    const sent = s.of('PUT', '/api/v1/systems/ERP/type-map');
    expect([sent[1]!.headers.get('if-match'), sent[1]!.body.rules]).toEqual(['7', { D: [{ lo: null, hi: null, t: 'DATE2' }] }]);
  });
  it('rev 충돌에서 양쪽이 바꾼 행은 두 값을 함께 보이고, 고르기 전에는 저장하지 못한다', async () => {
    const s = await open();
    set('tm-D-0-t', 'DATE2');
    set('tm-L-0-t', 'LONG');
    set('tm-B-0-t', 'RAW');
    const m = s.cat.maps.ERP!;
    const one = (t: string) => [{ lo: null, hi: null, t }];
    s.cat.maps.ERP = { ...m, rev: 7, rules: { ...m.rules, D: one('TIMESTAMP'), L: one('NCLOB'), B: one('RAW') } };
    click('#tm-save');
    await waitFor(() => expect(text('#tm-D-both')).toContain('그사이 저장된 값 TIMESTAMP · 내 값 DATE2'));
    expect(text('#tm-L-both')).toContain('그사이 저장된 값 NCLOB · 내 값 LONG');
    expect($('#tm-B-both')).toBeNull(); // 둘이 같은 값으로 바꿈
    expect([$<HTMLButtonElement>('#tm-save')!.disabled, text('#tm-err')]).toEqual([true, '그사이 다른 사람도 바꾼 행이 2개 있습니다 — 값을 골라야 저장됩니다']);
    fireEvent.click(within($('#tm-D-both')!).getByText('저장된 값 쓰기'));
    expect($<HTMLInputElement>('#tm-D-0-t')!.value).toBe('TIMESTAMP');
    fireEvent.click(within($('#tm-L-both')!).getByText('내 값 쓰기'));
    expect([$('#tm-D-both'), $('#tm-L-both'), text('#tm-err'), text('#tm-save')]).toEqual([null, null, '', '저장 (1)']);
    click('#tm-save');
    await waitFor(() => expect(s.cat.maps.ERP!.rev).toBe(8));
    expect(s.of('PUT', '/api/v1/systems/ERP/type-map')[1]!.body.rules).toEqual({ L: one('LONG') });
  });
  it('결과를 모르는 저장은 고정한 본문으로 다시 보낸다', async () => {
    const s = await open();
    set('tm-D-0-t', 'DATE2');
    s.queue['PUT /api/v1/systems/ERP/type-map'] = ['network'];
    click('#tm-save');
    await waitFor(() => expect(toasts()).toContain('결과를 확인하지 못했습니다'));
    expect($<HTMLInputElement>('#tm-D-0-t')!.disabled).toBe(true);
    click('#tm-save');
    await waitFor(() => expect(toasts()).toContain('통합ERP 매핑 1건을 저장했습니다'));
    const [a, b] = s.of('PUT', '/api/v1/systems/ERP/type-map');
    expect(b!.body).toEqual(a!.body);
  });
  it('[TP6403-RR2-01] 첫 저장 직전 행위자가 화면의 계정과 달라지면 PUT을 보내지 않는다', async () => {
    const s = fakeTypes('tda');
    const { queryClient } = renderApp('/datatypes#map', s.responder, undefined, undefined, { appApi: true });
    await waitFor(() => expect($<HTMLInputElement>('#tm-D-0-t')?.value).toBe('DATE'));
    set('tm-D-0-t', 'DATE2');
    act(() => {
      queryClient.setQueryData(ME_QUERY_KEY, meOf('tda2'));
      click('#tm-save');
    });
    expect(s.of('PUT', '/api/v1/systems/ERP/type-map')).toHaveLength(0);
  });
  it.each(['계정', '행위자만', '세션만'])('[TP6403-RR2-01] 매핑 재시도 GET 대기 중 %s 변경 시 PUT 없이 고정 본문을 버린다', async (change) => {
    const s = fakeTypes('tda');
    const { queryClient } = renderApp('/datatypes#map', s.responder, undefined, undefined, { appApi: true });
    await waitFor(() => expect($<HTMLInputElement>('#tm-D-0-t')?.value).toBe('DATE'));
    const pins = pinsFor(queryClient, identityEpochNow());
    const path = '/api/v1/systems/ERP/type-map';
    set('tm-D-0-t', 'DATE2');
    s.queue[`PUT ${path}`] = ['network'];
    click('#tm-save');
    await waitFor(() => expect(toasts()).toContain('결과를 확인하지 못했습니다'));
    expect(s.of('PUT', path)[0]!.headers.get('X-NeoDB-Actor')).toBe('tda');
    let answer!: (x: { status: number; body: unknown }) => void;
    s.queue[`GET ${path}`] = [new Promise((r) => (answer = r))];
    click('#tm-save');
    await waitFor(() => expect(s.queue[`GET ${path}`]).toHaveLength(0));
    expect(pins.get('map/ERP').busy).toBe(true);
    act(() => {
      if (change === '세션만') bumpEpoch();
      else {
        s.cat.me = meOf('tda2');
        if (change === '계정') applyIdentity(queryClient, s.cat.me);
        queryClient.setQueryData(ME_QUERY_KEY, s.cat.me);
      }
    });
    await act(async () => answer({ status: 200, body: s.cat.maps.ERP }));
    await waitFor(() => expect(pins.get('map/ERP').busy).toBe(false));
    expect(s.of('PUT', path).slice(1)).toHaveLength(0);
    expect(pins.get('map/ERP').sent).toBeNull();
  });
  it('[TP6403-RR2-03] 응답의 규칙 속성 순서가 달라도 이미 반영된 매핑은 다시 보내지 않는다', async () => {
    const s = await open();
    const path = '/api/v1/systems/ERP/type-map';
    set('tm-V-1-t', 'NCLOB');
    s.queue[`PUT ${path}`] = ['network'];
    click('#tm-save');
    await waitFor(() => expect(toasts()).toContain('결과를 확인하지 못했습니다'));
    const m = s.cat.maps.ERP!;
    s.cat.maps.ERP = { ...m, rev: m.rev + 1, rules: { ...m.rules, V: [{ t: 'VARCHAR2(n)', hi: 4000, lo: 1 }, { t: 'NCLOB', hi: null, lo: 4001 }] } };
    click('#tm-save');
    await waitFor(() => expect($<HTMLInputElement>('#tm-V-1-t')!.disabled).toBe(false));
    expect(s.of('PUT', path)).toHaveLength(1);
    expect(toasts()).toContain('통합ERP 매핑 1건을 저장했습니다');
  });
  it('TP6403-02 — 결과를 모르는 저장 뒤 다른 화면에 갔다 와도 고정한 본문으로 다시 보낼 수 있다(F-1185)', async () => {
    const s = fakeTypes('tda');
    const { go } = renderApp('/datatypes#map', s.responder);
    await waitFor(() => expect($<HTMLInputElement>('#tm-D-0-t')?.value).toBeTruthy());
    const rev0 = s.cat.maps.ERP!.rev;
    set('tm-D-0-t', 'DATE2');
    s.queue['PUT /api/v1/systems/ERP/type-map'] = [{ status: 503, body: { code: 'SERVER_INTERNAL', message: 'x' } }];
    click('#tm-save');
    await waitFor(() => expect(toasts()).toContain('결과를 확인하지 못했습니다'));
    await go('/');
    const leave = screen.queryByText('버리고 이동');
    if (leave) fireEvent.click(leave);
    await waitFor(() => expect($('#tm-rows')).toBeNull());
    await go('/datatypes#map');
    await waitFor(() => expect($<HTMLInputElement>('#tm-D-0-t')?.value).toBe('DATE2'));
    expect([$<HTMLInputElement>('#tm-D-0-t')!.disabled, $<HTMLButtonElement>('#tm-save')!.disabled, text('#tm-save')]).toEqual([true, false, '저장 (1)']);
    click('#tm-save');
    await waitFor(() => expect(toasts()).toContain('통합ERP 매핑 1건을 저장했습니다'));
    const [a, b] = s.of('PUT', '/api/v1/systems/ERP/type-map');
    // 매핑 PUT 계약(typesUpdateSystemMap)에는 멱등 키가 없다 — 같은 본문 · 같은 If-Match(읽은 rev)로 다시 보내 두 번 반영되지 않는다
    expect([b!.body, b!.headers.get('if-match')]).toEqual([a!.body, String(rev0)]);
    expect(a!.headers.get('if-match')).toBe(String(rev0));
  });
  it('TP6403-RR1-02 — 첫 저장이 서버에 반영된 뒤 응답만 유실되면, 화면을 떠났다 와도 결과를 확인할 수 있고 두 번 반영하지 않는다', async () => {
    const s = fakeTypes('tda');
    const { go } = renderApp('/datatypes#map', s.responder);
    await waitFor(() => expect($<HTMLInputElement>('#tm-D-0-t')?.value).toBeTruthy());
    const m0 = s.cat.maps.ERP!;
    set('tm-D-0-t', 'DATE2');
    // 서버는 받은 요청을 반영하고(rev + 1) 응답만 잃는다
    const lost = {
      then: (_ok: unknown, fail: (e: unknown) => void) => {
        s.cat.maps.ERP = { ...m0, rev: m0.rev + 1, rules: { ...m0.rules, D: [{ lo: null, hi: null, t: 'DATE2' }] } };
        fail(new TypeError('Failed to fetch'));
      },
    };
    s.queue['PUT /api/v1/systems/ERP/type-map'] = [lost as unknown as Promise<{ status: number }>];
    click('#tm-save');
    await waitFor(() => expect(toasts()).toContain('결과를 확인하지 못했습니다'));
    expect(s.cat.maps.ERP!.rev).toBe(m0.rev + 1);
    await go('/');
    const leave = screen.queryByText('버리고 이동');
    if (leave) fireEvent.click(leave);
    await waitFor(() => expect($('#tm-rows')).toBeNull());
    await go('/datatypes#map');
    await waitFor(() => expect($<HTMLInputElement>('#tm-D-0-t')?.value).toBe('DATE2'));
    // 서버 값 = 고정한 본문 → 바꾼 칸은 0개여도 결과 확인(다시 누르기)은 막히지 않는다
    expect([$<HTMLInputElement>('#tm-D-0-t')!.disabled, $<HTMLButtonElement>('#tm-save')!.disabled]).toEqual([true, false]);
    click('#tm-save');
    await waitFor(() => expect(toasts()).toContain('통합ERP 매핑 1건을 저장했습니다'));
    expect(toasts()).not.toContain('앞 요청이 이미 반영됐을 수 있습니다');
    // 두 번 반영하지 않는다 — 첫 요청 한 번뿐 · rev는 첫 반영 그대로
    expect([s.of('PUT', '/api/v1/systems/ERP/type-map').length, s.cat.maps.ERP!.rev]).toEqual([1, m0.rev + 1]);
    await waitFor(() => expect($<HTMLInputElement>('#tm-D-0-t')!.disabled).toBe(false));
    expect([text('#tm-save'), $<HTMLButtonElement>('#tm-save')!.disabled]).toEqual(['저장', true]);
  });
});

describe('타입 추가 요청', () => {
  it('[BH-datatypes-073][BH-datatypes-075][BH-datatypes-045][BH-datatypes-076] DA — 배지 · 목록 · [등록하기]', async () => {
    const s = fakeTypes('tda', { reqs: [reqRow(), reqRow({ id: 'TR-2026-0002', system: { code: 'RQMS', name: '요구관리' }, canHandle: false }), reqRow({ id: 'TR-2026-0003', state: 'rejected', rejectWhy: 'L로 충분' }), reqRow({ id: 'TR-2026-0004', state: 'registered', ab: 'JS', doneBy: { id: 'tda', name: '시험 DA' }, doneAt: '2026-12-02T00:00:00Z' }), reqRow({ id: 'TR-2026-0005', state: 'withdrawn' })] });
    renderApp('/datatypes#reqs', s.responder);
    await waitFor(() => expect(text('#req-n')).toBe('2'));
    expect(text('#rq-lh')).toBe('대기 2건 · 전체 5건 — [등록하기]를 누르면 요청 내용으로 채운 등록 창이 열립니다');
    const row = (n: number) => $(`tr[data-req="TR-2026-000${n}"]`)!;
    expect([1, 2, 3, 4, 5].map((n) => row(n).querySelector('.badge')!.textContent)).toEqual(['내 차례', '대기', '거절', '등록 · JS', '회수']);
    expect([row(3).textContent, row(4).textContent]).toEqual([expect.stringContaining('L로 충분'), expect.stringContaining('시험 DA · 2026-12-02 09:00')]);
    const dim = within(row(2)).getByText('등록하기');
    expect([dim.getAttribute('aria-disabled'), dim.parentElement!.title]).toEqual(['true', '담당 시스템 밖이라 할 수 없습니다']);
    fireEvent.click(dim);
    expect($('#mo-type')).toBeNull();
    fireEvent.click(within(row(1)).getByText('등록하기'));
    expect(['t-scope', 'tp-Oracle', 't-desc', 't-why'].map((x) => $<HTMLInputElement>(`#${x}`)!.value)).toEqual(['ERP', 'JSONB', '영업 · 주문.원문에서 사용', 'TR-2026-0001 요청 — 연계 원문 저장']);
    set('t-ab', 'JB');
    set('t-n', 'JSON 이진');
    click('#t-go');
    await waitFor(() => expect(text('#t-go')).toBe('확인하고 저장'));
    click('#t-go');
    await waitFor(() => expect($('#mo-type')).toBeNull());
    expect(s.of('POST', '/api/v1/types')[0]!.body).toMatchObject({ requestId: 'TR-2026-0001', requestRev: 1 });
    await waitFor(() => expect(row(1).textContent).toContain('등록 · JB'));
  });
  it('[BH-datatypes-074][BH-datatypes-075] 모델러 — 내 요청만 · 처리 단추 없음 · 빈 목록', async () => {
    renderApp('/datatypes#reqs', fakeTypes('tmod', { reqs: [reqRow({ canHandle: false })] }).responder);
    await waitFor(() => expect(text('#rq-lh')).toBe('내 요청 1건 — 처리는 DA'));
    expect([$('#req-n'), screen.queryByText('거절')]).toEqual([null, null]);
    cleanup();
    renderApp('/datatypes#reqs', fakeTypes('tmod').responder);
    await waitFor(() => expect(text('#rq-rows')).toBe('보낸 요청이 없습니다'));
    cleanup();
    renderApp('/datatypes#reqs', fakeTypes('tda').responder);
    await waitFor(() => expect(text('#rq-rows')).toBe('요청이 없습니다'));
  });
  it('[BH-datatypes-077][BH-datatypes-078][BH-datatypes-079] 거절 — 사유 필수 · 그사이 바뀌었으면 새 rev로', async () => {
    const s = fakeTypes('tda', { reqs: [reqRow()] });
    renderApp('/datatypes#reqs', s.responder);
    fireEvent.click(await screen.findByText('거절'));
    expect([text('#mj-sum'), document.activeElement!.id]).toEqual(['TR-2026-0001 · 시험 모델러(외주) · jsonb — 연계 원문 저장', 'j-why']);
    click('#j-go');
    expect([$('#j-why')!.getAttribute('aria-invalid'), toasts()]).toEqual(['true', expect.stringContaining('거절 사유를 입력하세요')]);
    set('j-why', 'L을 쓰세요');
    s.st.reqs[0]!.rev = 3;
    click('#j-go');
    await waitFor(() => expect(toasts()).toContain('입력한 값은 그대로 두었습니다'));
    expect($<HTMLInputElement>('#j-why')!.value).toBe('L을 쓰세요');
    await waitFor(() => expect($<HTMLButtonElement>('#j-go')!.disabled).toBe(false));
    await act(async () => {});
    click('#j-go');
    await waitFor(() => expect($('#mo-rej')).toBeNull());
    expect(toasts()).toContain('TR-2026-0001를 거절했습니다 — 요청자에게 알렸습니다');
    expect(s.of('POST', '/api/v1/type-requests/TR-2026-0001/reject').map((x) => x.headers.get('if-match'))).toEqual(['1', '3']);
  });
  it('[BH-datatypes-080][BH-datatypes-084][BH-datatypes-085][BH-datatypes-086] 요청 보내기', async () => {
    const s = fakeTypes('tmod');
    renderApp(`/datatypes?req=1&sys=ERP&where=${encodeURIComponent('영업 · 주문.원문')}&phys=XMLTYPE&back=%2Fmodel`, s.responder);
    await waitFor(() => expect($('#mo-req')).toBeTruthy());
    expect([$<HTMLInputElement>('#r-where')!.value, $<HTMLInputElement>('#r-phys')!.value, document.activeElement!.id]).toEqual(['영업 · 주문.원문', 'XMLTYPE', 'r-why']);
    await waitFor(() => expect(text('#r-probs')).toContain('⚠ 통합ERP에는 이미 XML(XML 문서)가 XMLTYPE로 매핑돼 있습니다 — 그 타입의 도메인을 쓰면 됩니다'));
    click('#r-go');
    expect(toasts()).toContain('보내지 않았습니다 — 이유를 입력하세요');
    set('r-why', '연계');
    click('#r-go');
    await waitFor(() => expect($('#mo-req')).toBeNull());
    expect(s.of('POST', '/api/v1/type-requests')[0]!.body).toEqual({ system: 'ERP', phys: 'XMLTYPE', where: '영업 · 주문.원문', why: '연계' });
    expect(toasts()).toContain('TR-2026-0009 요청을 보냈습니다 — 등록되면 알림으로 알려 드립니다');
    await waitFor(() => expect(loc()).toContain('#reqs'));
    await waitFor(() => expect(text('#rq-rows')).toContain('TR-2026-0009'));
  });
});

describe('변경 이력', () => {
  it('[BH-datatypes-087] 판 · 목록 · 빈 목록', async () => {
    renderApp('/datatypes#log', fakeTypes('tda', { log: [logRow(), logRow({ id: 2, act: 'rename', target: '위치GE → 위치QB' })] }).responder);
    await waitFor(() => expect(text('#ver')).toBe('v4'));
    expect(text('#log')).toContain('등록 · JS · JSON 문서연계 원문2026-12-01 10:00 · 시험 DA');
    expect(text('#log')).toContain('도메인 이름 변경(축약명 옮김) · 위치GE → 위치QB');
    cleanup();
    renderApp('/datatypes#log', fakeTypes('tda').responder);
    await waitFor(() => expect(text('#log')).toBe('아직 변경이 없습니다'));
  });
});
