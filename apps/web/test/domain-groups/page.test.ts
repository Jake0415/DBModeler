// @vitest-environment jsdom
// 도메인 그룹 · 분류 화면(SC-17) — 가짜 서버로 목록 · 선택 · 주소 · 그룹 저장 · 분류 담기 · 권한 · 실패를 본다.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { basketSnapshot, saveBasketNow } from '../../src/pages/dictionary/request/basketStore';
import { EMPTY_BASKET, type BasketRow } from '../../src/pages/dictionary/request/basket';
import { renderApp } from '../render';
import { meOf } from '../fixtures';
import { cls, dgServer, grp, sample } from './server';

beforeEach(() => localStorage.clear());
afterEach(cleanup);
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
const txt = (s: string) => ($(s)?.textContent ?? '').replace(/\s+/g, ' ').trim();
const loc = () => decodeURIComponent(screen.getByTestId('location').textContent ?? '').replaceAll('+', ' ');
const row = (id: string) => $(`#rows tr[data-id="${id}"]`);
const type = (s: string, value: string) => fireEvent.change($(s), { target: { value } });
const click = (s: string) => fireEvent.click($(s));
const toasts = () => txt('#toasts');
const said = (t: string) => waitFor(() => expect(toasts()).toContain(t));
const saveBk = (id: string, items: BasketRow[]) => saveBasketNow(id, { ...EMPTY_BASKET, items });
const bk = (id = 'tda') => basketSnapshot(id).items;
const addRow: BasketRow = { key: 'b1', kind: 'class', op: 'add', name: '비율', vals: { fw: '율', gid: 'G7', group: '빈그룹', desc: '' } };
const rt: BasketRow = { key: 'b2', kind: 'class', op: 'retire', id: 'K09', ver: 1, name: '여부', why: '안 씀' };

async function open(q = '', who = 'tda', list = sample()) {
  const s = dgServer(meOf(who), list);
  renderApp(`/domain-groups${q}`, s.responder);
  await waitFor(() => expect(document.querySelectorAll('#rows tr').length).toBeGreaterThan(0));
  return s;
}

describe('목록 [SC-17]', () => {
  it('머리 · 표 · 결과 줄', async () => {
    saveBk('tda', [addRow, rt]);
    await open();
    expect(txt('#sum')).toBe('공통 그룹 1 · 기관 그룹 3');
    expect(txt('#bk-n')).toBe('2');
    expect($('#b-basket').getAttribute('href')).toBe('/dictionary?basket=1');
    expect(txt('#lh')).toBe('그룹 4개 · 분류 5개 · 신청 중 · 바구니 분류 2개 · 변경 · 사용 중지 신청 중 · 바구니 2개 · 그룹 순');
    expect([...(row('G4') as HTMLTableRowElement).cells].map((c) => c.textContent)).toEqual(['코드', '—', '코드 설명', '기관', '유효', '4', '5', '22']);
    expect(row('G7').textContent).toContain('+신청 2');
    expect(row('K11').textContent).toContain('신청 중 REQ-2026-0007 · 변경');
    expect(row('K09').textContent).toContain('바구니 사용 중지');
    expect(row('b:b1').textContent).toContain('바구니');
    expect(row('b:b1').className).toContain('pend');
    expect(row('K10').className).toContain('off');
    expect(row('G8').className).toContain('off');
  });
  it('펼치기 · 접기 · 화살표 · 포커스', async () => {
    await open();
    click('[data-tw="G4"]');
    expect(row('K08')).toBeNull();
    expect($('[data-tw="G4"]').getAttribute('aria-label')).toBe('코드 펼치기');
    row('G4').focus();
    fireEvent.keyDown(row('G4'), { key: 'ArrowRight' });
    expect(row('K08')).toBeTruthy();
    expect(document.activeElement).toBe(row('G4'));
    fireEvent.keyDown(row('G4'), { key: 'ArrowLeft' });
    expect(row('K08')).toBeNull();
    click('#x-open');
    expect(row('K08')).toBeTruthy();
    click('#x-close');
    expect(row('K01')).toBeNull();
    type('#dg-q', '여부');
    expect(row('K09')).toBeTruthy();
    expect($('[data-tw="G8"]')).toBeNull();
  });
  it('조건이 주소에 남고, 칩을 지우면 다음 칩 · 검색칸으로', async () => {
    await open('?as=x&src=기관&st=사용&sel=G4');
    expect(txt('#lh')).toContain('(전체 그룹 4 · 분류 5)');
    expect(row('K01')).toBeNull();
    await waitFor(() => expect(txt('#pn-detail h2')).toBe('코드'));
    type('#dg-q', 'zz');
    expect(txt('#rows')).toContain('필터에 맞는 그룹 · 분류가 없습니다');
    await waitFor(() => expect(loc()).toContain('q=zz'));
    expect(loc()).toContain('as=x');
    click('#lh [data-gclr="q"]');
    expect(document.activeElement).toBe($('#lh [data-gclr="src"]'));
    click('#lh [data-gclr="all"]');
    await waitFor(() => expect(loc()).toBe('/domain-groups?as=x&sel=G4'));
    expect(document.activeElement).toBe($('#dg-q'));
    fireEvent.click(screen.getByRole('button', { name: '신청 중 · 바구니' }));
    expect(row('K11')).toBeTruthy();
    expect(row('K08')).toBeNull();
    await waitFor(() => expect(txt('#list-live')).toBe('그룹 2개, 분류 1개'));
  });
  it('다른 주소로 오면 그 주소로 열고, 없는 대상 · 새 분류 선택은 주소에 남기지 않는다', async () => {
    const s = dgServer(meOf('tda'));
    const { go } = renderApp('/domain-groups?sel=없음', s.responder);
    await waitFor(() => expect(loc()).toBe('/domain-groups'));
    go('/domain-groups?sel=K08&q=코드');
    await waitFor(() => expect(txt('#pn-detail h2')).toBe('코드'));
    expect($<HTMLInputElement>('#dg-q').value).toBe('코드');
    go('/domain-groups');
    await waitFor(() => expect($('#pn-detail').className).toBe('rpanel'));
    fireEvent.click(row('o:REQ-2026-0012:G7:순번'));
    expect(txt('#pn-detail')).toContain('REQ-2026-0012 결재 중');
    expect(screen.getByText('신청 내용 보기').getAttribute('href')).toBe('/approvals?doc=REQ-2026-0012');
    expect(loc()).toBe('/domain-groups');
  });
  it('다른 탭 · 화면에서 바구니가 바뀌면 다시 그린다. 없는 그룹을 가리키는 분류는 따로', async () => {
    await open();
    expect($('#bk-n')).toBeNull();
    act(() => void saveBk('tda', [{ ...addRow, vals: { gid: 'GX', fw: '율' } }]));
    expect(txt('#bk-n')).toBe('1');
    expect(txt('#rows')).toContain('이 분류가 가리키는 그룹(GX)이 없습니다 — 바구니에서 빼거나 다른 그룹으로 다시 신청하세요');
    fireEvent.click(row('b:b1'));
    expect(txt('#pn-detail')).toContain('내 바구니에 담김 — 아직 신청 전');
    expect(screen.getByText('바구니 열기').getAttribute('href')).toBe('/dictionary?basket=1');
    act(() => void saveBk('tda', []));
    await waitFor(() => expect($('#pn-detail').className).toBe('rpanel'));
  });
  it('못 읽으면 다시 시도', async () => {
    const s = dgServer(meOf('tda'));
    s.st.listFail.push('network');
    renderApp('/domain-groups', s.responder);
    await waitFor(() => expect(txt('#rows')).toContain('불러오지 못했습니다'));
    fireEvent.click(screen.getByText('다시 시도'));
    await waitFor(() => expect(row('G4')).toBeTruthy());
  });
});

describe('권한', () => {
  it.each([['tda', true, true], ['tmod', false, true], ['town', false, false], ['taud', false, false]])('%s — 그룹 추가 %s · 분류 신청 %s', async (who, g, c) => {
    await open('?sel=G7', who);
    expect([!!$('#b-gadd'), !!$('#b-cadd'), !!$('#b-basket')]).toEqual([g, c, c]);
    await waitFor(() => expect(txt('#pn-detail h2')).toBe('빈그룹'));
    expect(!!$('#g-edit')).toBe(g);
    if (!g) expect(txt('#pn-detail .rp-foot')).toBe('조회 전용 — 도메인 그룹 직접 관리는 DA만 할 수 있습니다');
    fireEvent.click(row('K09'));
    if (!c) expect(txt('#pn-detail .rp-foot')).toBe('조회 전용 — 분류 변경 · 사용 중지 신청은 모델러 · 업무 담당자 · DA만 할 수 있습니다');
    else await waitFor(() => expect($('#c-chg')).toBeTruthy());
  });
  it('저장 직전 — 권한이 없어졌거나 계정이 바뀌었으면 보내지 않는다', async () => {
    const s = await open('?sel=G7');
    await waitFor(() => expect($('#g-unuse')).toBeTruthy());
    const go = () => {
      click('#b-gadd');
      type('#g-name', '새그룹');
      type('#g-desc', '설명');
      type('#g-why', '사유');
      click('#g-go');
    };
    s.auth.state.me = { ...meOf('tda'), roles: ['modeler'] };
    go();
    await said('도메인 그룹 직접 관리 권한(DA)이 필요합니다');
    expect(s.st.posts).toEqual([]);
  });
  it('계정이 바뀐 것을 알면 앞 사람의 그룹 폼을 바로 버린다(D-056)', async () => {
    const s = await open('?sel=G7');
    click('#b-gadd');
    type('#g-name', '앞사람그룹');
    type('#g-desc', '설명');
    type('#g-why', '사유');
    s.auth.state.me = { ...meOf('tda'), id: 'other', name: '딴사람' };
    click('#g-go');
    await said('다른 탭에서 사용자가 바뀌었습니다(지금 딴사람) — 새로고침한 뒤 다시 처리하세요');
    await waitFor(() => expect($('#mg-t')).toBeNull());
    // 새 계정의 화면으로 다시 만들어진다
    await waitFor(() => expect(row('G7')).toBeTruthy());
    click('#b-gadd');
    expect($<HTMLInputElement>('#g-name').value).toBe('');
    expect(s.st.posts).toEqual([]);
  });
  it('계정이 바뀌면 분류 폼도 버리고 어느 바구니에도 담지 않는다', async () => {
    const s = await open('?sel=K09');
    await waitFor(() => expect($('#c-chg')).toBeTruthy());
    click('#c-chg');
    type('#cf-name', '유무');
    s.auth.state.me = { ...meOf('tda'), id: 'other', name: '딴사람' };
    click('#cf-go');
    await said('다른 탭에서 사용자가 바뀌었습니다(지금 딴사람)');
    await waitFor(() => expect($('#cf')).toBeNull());
    expect([bk('tda'), bk('other')]).toEqual([[], []]);
  });
});

describe('그룹 상세 · 저장', () => {
  it('공통 그룹 — 안내와 흐린 단추', async () => {
    await open('?sel=G1');
    await waitFor(() => expect(txt('#pn-detail')).toContain('공통 표준(행안부) — 그룹 자체는 조회 전용입니다.'));
    expect([$<HTMLButtonElement>('#g-edit').disabled, $<HTMLButtonElement>('#g-unuse').disabled]).toEqual([true, true]);
    expect(txt('#pn-detail .why')).toBe('공통(행안부) 표준은 조회 전용입니다');
  });
  it('쓰는 그룹 — 도메인 링크 · 수정은 설명만 · 닫기', async () => {
    const s = await open('?sel=G4');
    s.st.domains.K09 = [];
    await waitFor(() => expect(screen.getByText('코드C1').getAttribute('href')).toBe('/dictionary?sel=D-O001'));
    expect(txt('#pn-detail .kv')).toContain('4개 (유효 3)');
    expect(txt('#pn-detail')).toContain('변경 기록이 없습니다.');
    expect(txt('#pn-detail .why')).toContain('사용 중인 분류 3개(코드, 여부, 상태)');
    expect($<HTMLButtonElement>('#g-unuse').disabled).toBe(true);
    click('#g-edit');
    expect(txt('#mg-t')).toBe('도메인 그룹 수정 — 코드');
    expect($<HTMLInputElement>('#g-name').disabled).toBe(true);
    expect(document.activeElement).toBe($('#g-desc'));
    expect(txt('#g-name-h')).toContain('분류 4개 · 도메인 5개가 이 그룹 이름으로 묶여 있어');
    expect(txt('.m-foot')).toContain('바뀐 내용이 없습니다');
    type('#g-desc', '가'.repeat(501));
    expect(txt('#g-cnt')).toBe('501/500');
    expect($('#g-cnt').className).toContain('over');
    fireEvent.keyDown($('#g-desc'), { key: 'Escape' });
    expect($('#mg-t')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '상세 닫기 — 그룹 · 분류는 그대로' }));
    await waitFor(() => expect(loc()).toBe('/domain-groups'));
    expect($('#pn-detail').className).toBe('rpanel');
  });
  it('추가 — 빈 칸 · 겹침이면 막고, 저장하면 골라 펼치고 기록을 보인다', async () => {
    const s = await open();
    click('#x-close');
    click('#b-gadd');
    expect(document.activeElement).toBe($('#g-name'));
    expect($<HTMLButtonElement>('#g-go').disabled).toBe(true);
    expect(txt('.m-foot')).toContain('그룹명 · 설명 · 변경 사유를 입력해야 저장할 수 있습니다');
    type('#g-name', '코드');
    expect(txt('#g-probs')).toBe('같은 이름의 그룹 ‘코드’가 있습니다');
    type('#g-name', ' 새그룹 ');
    type('#g-desc', '설명');
    type('#g-why', '초기 구성');
    s.st.fail.push('network');
    click('#g-go');
    await said('저장하지 않았습니다');
    click('#g-go');
    await said('도메인 그룹 ‘새그룹’을 추가했습니다 — 변경 기록에 남겼습니다');
    expect(s.st.posts.map((p) => p.body)).toEqual(Array(2).fill({ name: '새그룹', description: '설명', why: '초기 구성' }));
    // 결과를 모르는 실패 뒤에는 같은 멱등 키
    expect(s.st.posts[0]!.headers.get('idempotency-key')).toBe(s.st.posts[1]!.headers.get('idempotency-key'));
    await waitFor(() => expect(txt('#g-log')).toMatch(/^그룹 추가 · 새그룹초기 구성2026-12-1\d \d\d:02 · /));
    await waitFor(() => expect(loc()).toBe('/domain-groups?sel=G9'));
  });
  it('추가 — 서버가 앞 요청을 처리 중인 409면 같은 멱등 키로 다시 보낸다', async () => {
    const s = await open();
    click('#b-gadd');
    type('#g-name', '새그룹');
    type('#g-desc', '설명');
    type('#g-why', '사유');
    s.st.fail.push({ status: 409, body: { code: 'CONFLICT_DUPLICATE', message: '앞 요청을 처리 중입니다', detail: { reason: 'idempotency_in_progress' } } });
    click('#g-go');
    await said('앞 요청을 처리 중입니다');
    await waitFor(() => expect($<HTMLButtonElement>('#g-go').disabled).toBe(false));
    click('#g-go');
    await said('도메인 그룹 ‘새그룹’을 추가했습니다');
    const keys = s.st.posts.map((p) => p.headers.get('idempotency-key'));
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
  });
  it('수정 — 그사이 바뀌었으면(409) 다시 읽고 입력을 남긴 채 새 판으로 다시 저장', async () => {
    const s = await open('?sel=G7');
    await waitFor(() => expect($('#g-edit')).toBeTruthy());
    click('#g-edit');
    type('#g-name', '고친그룹');
    type('#g-why', '이름 정리');
    s.st.list = { ...s.st.list, items: s.st.list.items.map((g) => (g.id === 'G7' ? { ...g, rev: 4 } : g)) };
    s.st.fail.push({ status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: '낡음', detail: { rev: 4 } } });
    click('#g-go');
    await said('그사이 다른 사람이 이 그룹을 바꿨습니다');
    expect($<HTMLInputElement>('#g-name').value).toBe('고친그룹');
    click('#g-go');
    await said('도메인 그룹 ‘고친그룹’을 수정했습니다');
    expect(s.st.posts.map((p) => [p.method, p.url, p.headers.get('if-match')])).toEqual([['PATCH', '/api/v1/domain-groups/G7', '1'], ['PATCH', '/api/v1/domain-groups/G7', '4']]);
    await waitFor(() => expect(txt('#g-log')).toContain('그룹 수정(이름 빈그룹 → 고친그룹)'));
  });
  it('실행 때 잠긴 이름이면 알린다', async () => {
    const s = await open('?sel=G8');
    await waitFor(() => expect($('#g-edit')).toBeTruthy());
    click('#g-edit');
    type('#g-name', '다른이름');
    type('#g-why', '사유');
    s.st.fail.push({ status: 409, body: { code: 'CONFLICT_STATE', message: 'x', detail: { reason: 'name_locked' } } });
    click('#g-go');
    await said('사용 중인 그룹은 이름을 바꿀 수 없습니다');
  });
  const only = () => ({ items: [grp({ id: 'G7', name: '빈그룹' }), grp({ id: 'G8', name: '옛그룹', status: 'retired' })], pending: [] });
  it('사용 중지 · 다시 사용', async () => {
    const s = await open('?sel=G7', 'tda', only());
    await waitFor(() => expect($('#g-unuse')).toBeTruthy());
    click('#g-unuse');
    expect(txt('#ms-t')).toBe('그룹 사용 중지 — 빈그룹');
    expect(txt('#ms-sum')).toBe('사용 중지된 그룹에는 새 분류를 신청할 수 없습니다. 분류가 없는 그룹만 사용 중지할 수 있습니다.');
    expect(document.activeElement).toBe($('#s-why'));
    expect(txt('.m-foot')).toContain('변경 사유를 입력해야 저장할 수 있습니다');
    type('#s-why', '안 씀');
    click('#s-go');
    await said('도메인 그룹 ‘빈그룹’ → 사용 중지');
    expect(s.st.posts[0]).toMatchObject({ url: '/api/v1/domain-groups/G7/status', body: { status: 'retired', why: '안 씀' } });
    fireEvent.click(row('G8'));
    click('#g-reuse');
    expect(txt('#ms-t')).toBe('그룹 다시 사용 — 옛그룹');
    expect(txt('#ms-sum')).toBe('다시 사용하면 이 그룹에 분류를 신청할 수 있습니다.');
    type('#s-why', '다시');
    click('#s-go');
    await said('도메인 그룹 ‘옛그룹’ → 유효');
  });
  it('사용 중지 창을 연 사이 남이 먼저 중지했으면 — 거꾸로 다시 사용하지 않고 닫고 안내한다', async () => {
    const s = await open('?sel=G7', 'tda', only());
    await waitFor(() => expect($('#g-unuse')).toBeTruthy());
    click('#g-unuse');
    type('#s-why', '안 씀');
    s.st.list = { ...s.st.list, items: s.st.list.items.map((g) => (g.id === 'G7' ? { ...g, rev: 2, status: 'retired' as const } : g)) };
    s.st.fail.push({ status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: '낡음', detail: { rev: 2 } } });
    click('#s-go');
    await said('도메인 그룹 ‘빈그룹’은 이미 사용 중지 상태입니다');
    expect($('#ms-t')).toBeNull();
    expect(toasts()).not.toContain('다시 저장하세요');
    expect(s.st.posts.map((p) => p.body.status)).toEqual(['retired']);
  });
  it('409 뒤에도 아직 목표와 다르면 창의 목표는 그대로다', async () => {
    const s = await open('?sel=G7', 'tda', only());
    await waitFor(() => expect($('#g-unuse')).toBeTruthy());
    click('#g-unuse');
    type('#s-why', '안 씀');
    s.st.list = { ...s.st.list, items: s.st.list.items.map((g) => (g.id === 'G7' ? { ...g, rev: 2 } : g)) };
    s.st.fail.push({ status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: '낡음', detail: { rev: 2 } } });
    click('#s-go');
    await said('그사이 다른 사람이 이 그룹을 바꿨습니다');
    expect(txt('#ms-t')).toBe('그룹 사용 중지 — 빈그룹');
    await waitFor(() => expect($<HTMLButtonElement>('#s-go').disabled).toBe(false));
    click('#s-go');
    await said('도메인 그룹 ‘빈그룹’ → 사용 중지');
    expect(s.st.posts.map((p) => [p.body.status, p.headers.get('if-match')])).toEqual([['retired', '1'], ['retired', '2']]);
  });
  it('사용 중지 창이 열린 사이 막히게 됐으면 이유를 알리고 닫는다(바구니 · 서버)', async () => {
    const s = await open('?sel=G7', 'tda', only());
    await waitFor(() => expect($('#g-unuse')).toBeTruthy());
    click('#g-unuse');
    type('#s-why', '안 씀');
    act(() => void saveBk('tda', [addRow]));
    click('#s-go');
    await said('신청 중 · 바구니 분류 1개(비율)가 이 그룹을 가리킵니다');
    expect($('#ms-t')).toBeNull();
    act(() => void saveBk('tda', []));
    click('#g-unuse');
    type('#s-why', '안 씀');
    s.st.fail.push({ status: 409, body: { code: 'CONFLICT_STATE', message: '사용 중인 분류가 있습니다', detail: { reason: 'in_use' } } });
    click('#s-go');
    await said('사용 중인 분류가 있습니다');
    expect($('#ms-t')).toBeNull();
  });
});

describe('분류 상세 · 변경 · 사용 중지', () => {
  it('상세 — 도메인 · 용어 · 이력', async () => {
    const list = sample();
    list.items[0]!.classes.push(cls({ id: 'K02', name: '시각', groupId: 'G1' }));
    const s = dgServer(meOf('tda'), list);
    s.st.history = [
      { ver: 1, op: 'add', doc: 'REQ-2026-0001', at: '2026-01-01T00:00:00Z', by: { id: 'a', name: null }, why: null, diff: [] },
      { ver: 2, op: 'change', doc: 'REQ-2026-0002', at: '2026-02-01T00:00:00Z', by: { id: 'a', name: '김' }, why: null, diff: [{ field: 'group', before: 'G7', after: 'G4' }] },
    ];
    renderApp('/domain-groups?sel=K08', s.responder);
    await waitFor(() => expect(txt('#c-hist')).toContain('V2 · 변경 · REQ-2026-0002도메인그룹: 빈그룹 → 코드'));
    expect(txt('#pn-detail .rp-head')).toContain('코드 그룹 · K08 · V1');
    expect(txt('#pn-detail .kv')).toContain('최근 문서REQ-2026-0002');
    expect(txt('#pn-detail .kv')).toContain('예: 코드C8 · 코드V100');
    expect(txt('#pn-detail')).toContain('용어의 끝 단어가 코드이면 이 분류의 도메인(코드…)을 써야 합니다.');
    expect(txt('#pn-detail')).toContain('외 2개');
    expect(txt('#pn-detail .why')).toContain('사용 중지: 도메인 5개(코드C1, 코드C2, 코드C3, 코드C4 외)가 이 분류를 써서');
    fireEvent.click(row('K01'));
    await waitFor(() => expect(txt('#pn-detail .rp-foot')).toBe('공통표준 원문 — 공통표준 관리에서 새 판 신청'));
    fireEvent.click(row('K02'));
    expect(txt('#pn-detail .kv')).toContain('(공통 그룹 아래 기관 분류)');
    fireEvent.click(row('K11'));
    expect(txt('#pn-detail')).toContain('신청 중 — REQ-2026-0007에서 변경 결재 중입니다.');
  });
  it('상세를 못 읽으면 다시 시도', async () => {
    const s = dgServer(meOf('tda'));
    s.st.getFail.push('network');
    renderApp('/domain-groups?sel=K09', s.responder);
    fireEvent.click(await screen.findByText('다시 시도'));
    await waitFor(() => expect($('#c-chg')).toBeTruthy());
  });
  const openChg = async (id = 'K09') => {
    const s = await open(`?sel=${id}`);
    await waitFor(() => expect($('#c-chg')).toBeTruthy());
    click('#c-chg');
    return s;
  };
  it('변경 폼 — 바뀐 칸 표시 · 검사 · 담기, 다시 열면 담은 값으로 고쳐 쓴다', async () => {
    await openChg();
    expect(document.activeElement).toBe($('#cf-name'));
    expect($('#b-cadd').className).toBe('btn');
    expect(txt('#cf-probs')).toBe('막힘 · 바뀐 칸이 없습니다');
    expect($<HTMLButtonElement>('#cf-go').disabled).toBe(true);
    type('#cf-name', '유무');
    expect($('#cf-name').closest('.field')!.className).toBe('field chg');
    expect(txt('#cf-name-h')).toBe('도메인명 = 분류명 + 타입 + 길이 — 예: 유무C8');
    expect(txt('#cf-probs')).toBe('검사 통과 — 바구니에 담을 수 있습니다');
    await waitFor(() => expect(txt('#cf-fw-h')).toContain('연결 안 된 형식단어: 구분, 율.'));
    // 다른 곳에서 바구니가 바뀌어 다시 그려져도 입력은 남는다
    act(() => void saveBk('tda', [addRow]));
    expect($<HTMLInputElement>('#cf-name').value).toBe('유무');
    type('#cf-group', 'G7');
    click('#cf-go');
    await said('분류 ‘여부’의 변경(분류명 · 도메인그룹)을 바구니에 담았습니다');
    expect(bk().find((r) => r.id === 'K09')).toMatchObject({ kind: 'class', op: 'change', ver: 1, chg: { 분류명: ['여부', '유무'], 도메인그룹: ['코드', '빈그룹'] }, vals: { gid: 'G7' } });
    expect($('#b-cadd').className).toBe('btn primary');
    expect(txt('#pn-detail')).toContain('바구니에 변경으로 담김 — 아직 신청 전');
    click('#c-chg');
    expect($<HTMLInputElement>('#cf-name').value).toBe('유무');
    type('#cf-name', '여부');
    type('#cf-group', 'G4');
    expect(txt('#cf-probs')).toBe('막힘 · 바뀐 칸이 없습니다 — 담긴 변경을 빼려면 바구니에서 지우세요');
    type('#cf-desc', '예 · 아니요');
    click('#cf-go');
    await said('바구니의 분류 ‘여부’의 변경 내용을 고쳤습니다 — 설명');
    const r = bk().find((x) => x.id === 'K09')!;
    expect(Object.keys(r.chg!)).toEqual(['설명']);
    expect(r.vals).toBeUndefined();
  });
  it('도메인이 쓰는 분류는 이름이 잠기고 형식단어 칸에 포커스, [취소]는 [변경 담기]로', async () => {
    await openChg('K08');
    expect($<HTMLInputElement>('#cf-name').disabled).toBe(true);
    expect(txt('#cf-name-h')).toContain('의 이름이 분류명으로 시작해 분류명은 바꿀 수 없습니다');
    expect(document.activeElement).toBe($('#cf-fw'));
    await waitFor(() => expect(txt('#cf-fw')).toContain('여부 — 분류 ‘여부’에 연결됨'));
    type('#cf-fw', '여부');
    expect(txt('#cf-fw-h')).toContain('선택한 단어는 분류 ‘여부’에 이미 연결되어 있습니다.');
    expect(txt('#cf-probs')).toContain('주의 · 기존 형식단어 ‘코드’는 연결이 풀립니다');
    click('#cf-x');
    expect($('#cf')).toBeNull();
    expect(document.activeElement).toBe($('#c-chg'));
  });
  it('실행 때 다시 본다 — 그사이 신청됐으면 이유를 알리고 폼을 닫는다', async () => {
    const s = await openChg();
    type('#cf-name', '유무');
    s.st.list = { ...s.st.list, items: s.st.list.items.map((g) => ({ ...g, classes: g.classes.map((c) => (c.id === 'K09' ? { ...c, request: { doc: 'REQ-2026-0099', op: 'retire' as const } } : c)) })) };
    click('#cf-go');
    await said('REQ-2026-0099에서 이 분류를 신청 중(사용 중지)');
    expect($('#cf')).toBeNull();
    expect(bk()).toEqual([]);
  });
  const bump = (s: Awaited<ReturnType<typeof open>>, o: Partial<ReturnType<typeof cls>>) => {
    s.st.list = { ...s.st.list, items: s.st.list.items.map((g) => ({ ...g, classes: g.classes.map((c) => (c.id === 'K09' ? { ...c, ver: 2, ...o } : c)) })) };
  };
  it('담기 직전 판(ver)이 달라졌으면 담지 않고 새 값을 보여 준 뒤 다시 확인받는다 — 내가 바꾼 칸만 담긴다', async () => {
    const s = await openChg();
    type('#cf-desc', '내 설명');
    bump(s, { name: '유무' });
    click('#cf-go');
    await said('그사이 이 분류가 바뀌었습니다');
    expect(bk()).toEqual([]);
    expect(txt('#cf-moved')).toContain('분류명: 여부 → 유무');
    // 남이 바꾼 이름은 새 값으로 보이고(내가 바꾼 칸이 아님), 내가 쓴 설명은 남는다
    expect($<HTMLInputElement>('#cf-name').value).toBe('유무');
    expect($('#cf-name').closest('.field')!.className).toBe('field');
    expect($<HTMLInputElement>('#cf-desc').value).toBe('내 설명');
    await waitFor(() => expect($<HTMLButtonElement>('#cf-go').disabled).toBe(false));
    click('#cf-go');
    await said('분류 ‘유무’의 변경(설명)을 바구니에 담았습니다');
    expect(bk()).toMatchObject([{ id: 'K09', ver: 2, chg: { 설명: ['', '내 설명'] } }]);
    expect(Object.keys(bk()[0]!.chg!)).toEqual(['설명']);
  });
  it('폼을 연 뒤 목록이 새로 읽혀도 손대지 않은 칸을 바뀐 칸으로 보지 않는다', async () => {
    const s = dgServer(meOf('tda'));
    const { queryClient } = renderApp('/domain-groups?sel=K09', s.responder);
    await waitFor(() => expect($('#c-chg')).toBeTruthy());
    click('#c-chg');
    type('#cf-desc', '내 설명');
    s.st.list = { ...s.st.list, items: s.st.list.items.map((g) => ({ ...g, classes: g.classes.map((c) => (c.id === 'K09' ? { ...c, ver: 2, name: '유무' } : c)) })) };
    await act(async () => queryClient.invalidateQueries({ queryKey: ['domain-groups'] }));
    await waitFor(() => expect(txt('#pn-detail h2')).toBe('유무'));
    expect([...document.querySelectorAll('#cf .field.chg label')].map((l) => l.textContent)).toEqual(['설명바뀜']);
  });
  it('담기를 기다리는 동안 취소하고 다시 연 폼은 앞 담기의 늦은 응답이 덮지 않는다', async () => {
    const s = dgServer(meOf('tda'));
    let hold: Promise<void> | null = null;
    let free = () => {};
    const { queryClient } = renderApp('/domain-groups?sel=K09', async (u, i) => {
      if (hold && u.includes('/auth/me')) await hold;
      return s.responder(u, i);
    });
    await waitFor(() => expect($('#c-chg')).toBeTruthy());
    click('#c-chg');
    type('#cf-desc', '앞 설명');
    hold = new Promise<void>((r) => (free = r));
    click('#cf-go');
    // 기다리는 동안 남이 이름을 바꿨고, 취소한 뒤 새 판으로 다시 열어 쓴다
    bump(s, { name: '유무' });
    await act(async () => queryClient.invalidateQueries({ queryKey: ['domain-groups'] }));
    await waitFor(() => expect(txt('#pn-detail h2')).toBe('유무'));
    click('#cf-x');
    await waitFor(() => expect($('#c-chg')).toBeTruthy());
    click('#c-chg');
    type('#cf-name', '여부');
    type('#cf-desc', '새 설명');
    hold = null;
    await act(async () => free());
    await said('그사이 이 분류가 바뀌었습니다');
    await waitFor(() => expect($<HTMLButtonElement>('#cf-go').disabled).toBe(false));
    expect($<HTMLInputElement>('#cf-name').value).toBe('여부');
    expect($<HTMLInputElement>('#cf-desc').value).toBe('새 설명');
    expect($('#cf-moved')).toBeNull();
    expect(bk()).toEqual([]);
  });
  it('사용 중지도 판이 달라졌으면 한 번 더 확인받는다', async () => {
    const s = await open('?sel=K09');
    await waitFor(() => expect($('#c-unuse')).toBeTruthy());
    click('#c-unuse');
    type('#cu-why', '안 씀');
    bump(s, { fw: '율' });
    click('#cu-go');
    await said('그사이 이 분류가 바뀌었습니다');
    expect(bk()).toEqual([]);
    expect(txt('#cf-moved')).toContain('연결 형식단어: 여부 → 율');
    expect($<HTMLInputElement>('#cu-why').value).toBe('안 씀');
    await waitFor(() => expect($<HTMLButtonElement>('#cu-go').disabled).toBe(false));
    click('#cu-go');
    await waitFor(() => expect(bk()).toMatchObject([{ op: 'retire', ver: 2 }]));
  });
  it('실행 때 목록을 못 읽으면 담지 않는다', async () => {
    const s = await openChg();
    type('#cf-name', '유무');
    s.st.listFail.push('network');
    click('#cf-go');
    await said('바구니에 담지 않았습니다');
    expect(bk()).toEqual([]);
  });
  it('사용 중지 — 사유가 있어야 담고, 담긴 뒤에는 둘 다 막힌다', async () => {
    await open('?sel=K09');
    await waitFor(() => expect($('#c-unuse')).toBeTruthy());
    click('#c-unuse');
    expect(document.activeElement).toBe($('#cu-why'));
    expect(txt('#cf .banner')).toBe('반영되면 이 분류로 새 도메인을 만들 수 없고, 형식단어 여부는 연결 안 된 상태가 됩니다. 결재(DA → 최종 승인)를 거쳐 반영됩니다.');
    expect(txt('#cu-probs')).toBe('검사 통과 — 바구니에 담을 수 있습니다');
    expect(txt('#pn-detail .rp-foot')).toContain('사용 중지 사유를 입력해야 담을 수 있습니다');
    type('#cu-why', '안 씀');
    click('#cu-go');
    await said('분류 ‘여부’의 사용 중지를 바구니에 담았습니다 — 결재가 끝나면 반영됩니다');
    expect(bk()).toMatchObject([{ kind: 'class', op: 'retire', id: 'K09', why: '안 씀' }]);
    expect(txt('#pn-detail')).toContain('바구니에 사용 중지로 담김 — 아직 신청 전 · 사유: 안 씀');
    expect([$<HTMLButtonElement>('#c-chg').disabled, $<HTMLButtonElement>('#c-unuse').disabled]).toEqual([true, true]);
  });
});

describe('분류 추가 신청', () => {
  it('고른 그룹이 기본 — 검사하고 담으면 표에 바구니 행이 생긴다', async () => {
    const s = await open('?sel=G7');
    await waitFor(() => expect(txt('#pn-detail h2')).toBe('빈그룹'));
    click('#b-cadd');
    expect(document.activeElement).toBe($('#c-name'));
    expect($<HTMLSelectElement>('#c-group').value).toBe('G7');
    expect([...$<HTMLSelectElement>('#c-group').options].map((o) => o.textContent)).toEqual(['날짜/시간 (공통)', '코드', '빈그룹']);
    expect(txt('.m-foot')).toContain('분류명을 입력하세요');
    type('#c-name', '비율');
    expect(txt('#c-name-h')).toBe('도메인명 = 분류명 + 타입 + 길이 — 예: 비율C8, 비율V100');
    expect(txt('#c-probs')).toContain('막힘 · 연결 형식단어가 비어 있음');
    await waitFor(() => expect(txt('#c-fw-h')).toContain('연결 안 된 형식단어 2개: 구분, 율.'));
    type('#c-fw', '율');
    type('#c-desc', '나눈 값');
    expect(txt('#c-probs')).toBe('검사 통과 — 바구니에 담을 수 있습니다');
    click('#c-go');
    await said('분류 ‘비율’을 바구니에 담았습니다 — 도메인 신청과 함께 결재하면 순서대로 반영됩니다');
    expect(bk()).toMatchObject([{ kind: 'class', op: 'add', name: '비율', vals: { fw: '율', gid: 'G7', group: '빈그룹', desc: '나눈 값' } }]);
    expect($('#mc-t')).toBeNull();
    expect($('#pn-detail').className).toBe('rpanel');
    expect(txt('#rows tr.pend')).toContain('비율');
    expect(s.st.posts).toEqual([]);
  });
  it('담기 직전 권한이 없어졌으면 담지 않고, [취소]는 그냥 닫는다', async () => {
    const s = await open('', 'tmod');
    click('#b-cadd');
    type('#c-name', '비율');
    await waitFor(() => expect(txt('#c-fw')).toContain('율 — 연결 안 됨'));
    type('#c-fw', '율');
    s.auth.state.me = { ...meOf('tmod'), roles: ['owner'] };
    click('#c-go');
    await said('사전 신청 권한이 없습니다');
    expect(bk('tmod')).toEqual([]);
  });
  it('Esc로 닫으면 담지 않는다', async () => {
    await open();
    click('#b-cadd');
    type('#c-name', '비율');
    fireEvent.keyDown($('#c-name'), { key: 'Escape' });
    expect($('#mc-t')).toBeNull();
    expect(bk()).toEqual([]);
  });
});
