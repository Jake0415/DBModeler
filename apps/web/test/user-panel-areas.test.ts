// @vitest-environment jsdom
// 설정 › 사용자 할당 업무 영역(T-P2-605 · FB-7 — 목업 settings.html 514 · 546 · 553 · 601 · 602 · 632 ~ 634줄). 계약: iamUpdateUser areas ·
// catalogListSystems · areasList. 넓히기는 기관 담당자 확인(409 needs_owner_confirm — D-017), 줄이기만 바로.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderApp } from './render';
import { meOf, userItem } from './fixtures';
import { fakeIam, sentOf, type FakeIam } from './iamServer';
import { AREAS_BIZ_ONLY, AREAS_HINT, areasOutside, createBody, emptyForm, formOf, formProblems, patchOf } from '../src/pages/settings/userRules';
import { iamFailure } from '../src/session/iamError';

afterEach(() => cleanup());

const E_HR = '11111111-1111-4111-8111-111111111111';
const PAY = '22222222-2222-4222-8222-222222222222';
const RQ = '33333333-3333-4333-8333-333333333333';
const GONE = '55555555-5555-4555-8555-555555555555'; // 지운 영역 — 카탈로그 목록에 없고 사용자 할당에만 남음
const OPTS = [
  { id: E_HR, name: '인사관리', systemCode: 'ERP', systemName: '통합ERP' },
  { id: PAY, name: '급여', systemCode: 'ERP', systemName: '통합ERP' },
  { id: RQ, name: '요구사항', systemCode: 'RQMS', systemName: '요구사항관리' },
];
const area = (o: { id: string; name: string; systemCode: string }, off = false) => ({ ...o, description: '', off, owner: null, rev: 1, version: { ver: 1, state: 'edit' } });

function open(path: string, tbizAreas: string[] = [E_HR]) {
  const f = fakeIam(meOf('tadm'), [
    userItem({ id: 'tadm', name: '시험 Admin', roles: ['admin'], systems: ['전체'] }),
    userItem({ id: 'tbiz', name: '시험 업무 담당자', roles: ['biz'], systems: ['ERP'], areas: tbizAreas }),
    userItem({ id: 'tmod', name: '시험 모델러', roles: ['modeler'], systems: ['ERP'] }),
  ]);
  const base = f.responder;
  const responder: FakeIam['responder'] = (url, init) => {
    const p = new URL(url, 'http://x').pathname;
    if (p === '/api/v1/systems') return { status: 200, body: { items: [{ code: 'ERP', name: '통합ERP' }, { code: 'RQMS', name: '요구사항관리' }], nextCursor: null } };
    if (p === '/api/v1/systems/ERP/areas') return { status: 200, body: { items: [area(OPTS[0]!), area(OPTS[1]!), area({ id: '44444444-4444-4444-8444-444444444444', name: '중지된 영역', systemCode: 'ERP' }, true)], nextCursor: null } };
    if (p === '/api/v1/systems/RQMS/areas') return { status: 200, body: { items: [area(OPTS[2]!)], nextCursor: null } };
    return base(url, init);
  };
  const view = renderApp(path, responder);
  return { f, view };
}
const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel);
const areaBox = (id: string) => $<HTMLInputElement>(`#pn-acct input[data-area="${id}"]`)!;
const toastText = () => [...document.querySelectorAll('.toasts .toast .tx')].map((t) => t.textContent ?? '');
const save = (name: string) => fireEvent.click(screen.getByRole('button', { name: `${name} 저장` }));

describe('할당 업무 영역 — 양식 규칙(userRules)', () => {
  const opt = { isNew: false, users: [], editingId: 'tbiz', allAck: false, areaOptions: OPTS };
  const biz = { ...formOf(userItem({ id: 'tbiz', roles: ['biz'], systems: ['ERP'], areas: [E_HR] })) };

  it('[BH-settings-155][FB-7] 업무 담당자가 아닌데 영역 → 목업 601줄 · 담당 시스템 밖 → 602줄(영역 이름)', () => {
    expect(formProblems({ ...biz, roles: ['modeler'] }, opt).areas).toBe(AREAS_BIZ_ONLY);
    expect(AREAS_BIZ_ONLY).toBe('할당 업무 영역은 업무 담당자 역할에만 둡니다');
    expect(formProblems({ ...biz, areas: [E_HR, RQ] }, opt).areas).toBe('담당 시스템 밖 업무 영역은 할당할 수 없습니다 — 요구사항');
    expect(areasOutside(['a', 'b'])).toBe('담당 시스템 밖 업무 영역은 할당할 수 없습니다 — a, b');
    expect(formProblems({ ...biz, systems: ['전체'], areas: [E_HR, RQ] }, opt).areas).toBeUndefined();
    expect(formProblems(biz, opt).areas).toBeUndefined();
  });

  it('[BH-settings-155] 수정 요청 · 등록 본문에 areas — 바뀐 때만', () => {
    const prev = userItem({ id: 'tbiz', roles: ['biz'], systems: ['ERP'], areas: [E_HR] });
    expect(patchOf(prev, biz, false)).toEqual({});
    expect(patchOf(prev, { ...biz, areas: [] }, false)).toEqual({ areas: [] });
    expect(createBody({ ...emptyForm(), roles: ['biz'], systems: ['ERP'], areas: [E_HR] }).areas).toEqual([E_HR]);
    expect('areas' in createBody({ ...emptyForm(), roles: ['modeler'], systems: ['ERP'] })).toBe(false);
  });

  it('[BH-settings-155][F7-01] 409 needs_owner_confirm에 할당 영역이 있으면 ‘할당 업무 영역 넓히기 — 기관 담당자 확인 필요’, 400 areas는 그 칸', () => {
    const c = iamFailure({ status: 409, error: { code: 'CONFLICT_STATE', message: '서버 문구', detail: { reason: 'needs_owner_confirm', roles: [], systems: [], areas: [PAY] } } }, 'save');
    expect(c).toEqual({ kind: 'text', text: '할당 업무 영역 넓히기 — 기관 담당자 확인 필요(확인 흐름이 생기기 전이라 저장하지 않았습니다)' });
    const r = iamFailure({ status: 409, error: { code: 'CONFLICT_STATE', message: '서버 문구', detail: { reason: 'needs_owner_confirm', roles: ['biz'], systems: [], areas: [PAY] } } }, 'save');
    expect(r).toMatchObject({ text: expect.stringMatching(/^업무 담당자 · 할당 업무 영역 넓히기 — 기관 담당자 확인 필요/) });
    expect(iamFailure({ status: 409, error: { code: 'CONFLICT_STATE', message: '서버 문구', detail: { reason: 'needs_owner_confirm', roles: ['da'], systems: [] } } }, 'save')).toEqual({ kind: 'text', text: '서버 문구' });
    expect(iamFailure({ status: 400, error: { code: 'VALIDATION_FORMAT', message: '담당 시스템 밖 업무 영역은 할당할 수 없습니다 — 급여', field: 'areas' } }, 'save')).toEqual({ kind: 'field', field: 'areas', text: '담당 시스템 밖 업무 영역은 할당할 수 없습니다 — 급여' });
  });
});

describe('할당 업무 영역 — 화면(UserPanel)', () => {
  it('[BH-settings-155][FB-7] 칸 — ‘시스템 › 영역’ 체크(사용 중지 영역 제외) · role=group · 역할 설명 · 업무 담당자일 때만 켜짐', async () => {
    open('/settings?user=tbiz');
    await waitFor(() => expect(areaBox(E_HR)).toBeTruthy());
    const g = screen.getByRole('group', { name: '할당 업무 영역' });
    expect(g.getAttribute('aria-describedby')).toBe('ue-areas');
    expect(g.textContent).toContain('통합ERP › 인사관리');
    expect(g.textContent).toContain('요구사항관리 › 요구사항');
    expect(g.textContent).not.toContain('중지된 영역');
    expect(areaBox(E_HR).checked).toBe(true);
    expect(areaBox(PAY).disabled).toBe(false);
    expect(document.body.textContent).toContain('할당 영역 업무 검토·담당 시스템 모델 수정·사전 신청');
    expect($('#ue-areas')).toBeTruthy();
  });

  it('[BH-settings-155][FB-7] 업무 담당자가 아니면 흐리게 + 이유(칸 설명) · 업무 담당자를 고르면 켜진다', async () => {
    open('/settings?user=tmod');
    await waitFor(() => expect(areaBox(E_HR)).toBeTruthy());
    const g = screen.getByRole('group', { name: '할당 업무 영역' });
    expect(g.getAttribute('aria-disabled')).toBe('true');
    expect(g.getAttribute('aria-describedby')).toBe('ue-areas uh-areas');
    expect($('#uh-areas')!.textContent).toBe(AREAS_HINT);
    expect(areaBox(E_HR).disabled).toBe(true);
    fireEvent.click($<HTMLInputElement>('#pn-acct input[data-role="biz"]')!);
    await waitFor(() => expect(areaBox(E_HR).disabled).toBe(false));
  });

  it('[BH-settings-155][FB-7] 업무 담당자를 빼고 영역이 남으면 601줄 문구, 담당 시스템 밖 영역은 602줄 문구 — 보내지 않는다', async () => {
    const { f } = open('/settings?user=tbiz');
    await waitFor(() => expect(areaBox(RQ)).toBeTruthy());
    fireEvent.click(areaBox(RQ));
    save('시험 업무 담당자');
    await waitFor(() => expect($('#ue-areas')!.textContent).toBe('담당 시스템 밖 업무 영역은 할당할 수 없습니다 — 요구사항'));
    fireEvent.click(areaBox(RQ));
    fireEvent.click($<HTMLInputElement>('#pn-acct input[data-role="biz"]')!);
    fireEvent.click($<HTMLInputElement>('#pn-acct input[data-role="modeler"]')!);
    save('시험 업무 담당자');
    await waitFor(() => expect($('#ue-areas')!.textContent).toBe(AREAS_BIZ_ONLY));
    expect(sentOf(f, 'PATCH', '/api/v1/users/tbiz')).toHaveLength(0);
  });

  it('[BH-settings-155][F7-01] 넓히기 저장 → 409 안내(할당 업무 영역 넓히기 — 기관 담당자 확인 필요) · 줄이기 저장 → areas만 보냄 · 저장 알림', async () => {
    const { f } = open('/settings?user=tbiz');
    await waitFor(() => expect(areaBox(PAY)).toBeTruthy());
    f.queue.patch = [{ status: 409, body: { code: 'CONFLICT_STATE', message: '저장하지 않았습니다', detail: { reason: 'needs_owner_confirm', roles: [], systems: [], areas: [PAY] } } }];
    fireEvent.click(areaBox(PAY));
    save('시험 업무 담당자');
    await waitFor(() => expect(toastText().join()).toContain('할당 업무 영역 넓히기 — 기관 담당자 확인 필요'));
    expect(sentOf(f, 'PATCH', '/api/v1/users/tbiz')[0]!.body).toEqual({ areas: [E_HR, PAY] });
    fireEvent.click(areaBox(PAY));
    fireEvent.click(areaBox(E_HR));
    save('시험 업무 담당자');
    await waitFor(() => expect(sentOf(f, 'PATCH', '/api/v1/users/tbiz')).toHaveLength(2));
    expect(sentOf(f, 'PATCH', '/api/v1/users/tbiz')[1]!.body).toEqual({ areas: [] });
    await waitFor(() => expect(toastText().join()).toContain('정보를 저장했습니다'));
  });
it('[BH-settings-155][TP2605-03] 지운 영역 할당 — 체크된 칸 ‘삭제된 영역’으로 보이고 해제 · 저장(areas에서 뺌), 해제한 뒤에도 칸은 남는다', async () => {
    const { f } = open('/settings?user=tbiz', [E_HR, GONE]);
    await waitFor(() => expect(areaBox(PAY)).toBeTruthy());
    const gone = areaBox(GONE);
    expect(gone).toBeTruthy();
    expect(gone.checked).toBe(true);
    expect(gone.disabled).toBe(false);
    expect(gone.closest('label')!.textContent).toContain('삭제된 영역');
    fireEvent.click(gone);
    expect(areaBox(GONE).checked).toBe(false);
    save('시험 업무 담당자');
    await waitFor(() => expect(sentOf(f, 'PATCH', '/api/v1/users/tbiz')).toHaveLength(1));
    expect(sentOf(f, 'PATCH', '/api/v1/users/tbiz')[0]!.body).toEqual({ areas: [E_HR] });
  });

  it('[BH-settings-155][TP2605-03] 지운 영역은 할당이 없는 사용자에게 보이지 않는다(새로 추가 못 함)', async () => {
    open('/settings?user=tbiz');
    await waitFor(() => expect(areaBox(PAY)).toBeTruthy());
    expect($(`#pn-acct input[data-area="${GONE}"]`)).toBeNull();
    expect(document.querySelectorAll('#pn-acct input[data-area]')).toHaveLength(3);
  });
});
