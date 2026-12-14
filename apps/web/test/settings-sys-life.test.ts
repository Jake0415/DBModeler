// @vitest-environment jsdom
// 설정 › 시스템 탭 — 시스템 정리 · 삭제(30일 보관) · 영구 삭제 · 코드 예약 · 시스템 컬럼(T-P4-105b · F-1428). 가짜 catalog 서버(catalogServer.ts)로 화면 · 보낸 요청을 본다.
// 목업 settings.html 111 ~ 124 · 182 ~ 189 · 277 ~ 400줄. 순수 규칙(sysLifeRules)은 위쪽 describe.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { SystemAdmin } from '@neodb/api-client';
import { renderApp } from './render';
import { area, fakeCatalog, sentOf, sys } from './catalogServer';
import { meOf } from './fixtures';
import { systemsKey } from '../src/pages/system/useCatalog';
import { colChanges, leftDays, lifeConfirm, lifeKindOf, purgeDay, sysDesc, sysTag, tidyView } from '../src/pages/settings/system/sysLifeRules';

afterEach(() => cleanup());

const NOW = new Date('2026-12-14T03:00:00Z'); // KST 2026-12-14 12:00
const adm = (o: Partial<SystemAdmin> & { live?: string[]; total?: number } = {}): SystemAdmin => ({
  system: sys({ code: 'ERP', name: '통합ERP', description: '전사' }),
  state: 'active', deletedAt: null, deletedByName: null, purgeAt: null,
  areas: { live: o.live ?? [], total: o.total ?? 0 },
  ...o,
});

describe('sysLifeRules — 정리 상태 · 문구(목업 343 ~ 352줄)', () => {
  it('[BH-settings-066][BH-settings-067] 상태별 버튼 · 설명 · 흐리게', () => {
    expect(tidyView(adm({ live: ['인사', '회계'], total: 2 }), NOW)).toMatchObject({ st: 'busy', label: '사용 중지', blocked: true, text: '업무 영역 2개(인사, 회계)가 있어 정리할 수 없습니다 — 먼저 옮기거나 사용 중지 · 삭제하세요.' });
    expect(tidyView(adm({ total: 1 }), NOW)).toMatchObject({ st: 'arch', label: '사용 중지', blocked: false });
    expect(tidyView(adm(), NOW)).toMatchObject({ st: 'empty', label: '삭제(30일 보관)' });
    expect(tidyView(adm({ state: 'off' }), NOW)).toMatchObject({ st: 'off', label: '다시 사용', danger: false, text: '사용 중지한 시스템입니다. 다시 쓰면 상단 시스템 목록에 나타납니다.' });
    const del = tidyView(adm({ state: 'deleted', deletedAt: '2026-12-10T01:02:00.000Z', deletedByName: '김관리', purgeAt: '2027-01-09' }), NOW);
    expect(del).toMatchObject({ st: 'del', label: '영구 삭제' });
    expect(del.text).toBe('삭제한 시스템입니다(김관리 · 2026-12-10 01:02). 2027-01-09(26일 뒤)에 자동으로 영구 삭제됩니다. 되살리면 상단 시스템 목록에 다시 나타납니다.');
    expect(tidyView(adm({ state: 'deleted', purgeAt: '2026-12-14' }), NOW).text).toContain('2026-12-14(오늘)에');
    expect(['del', 'arch', 'empty', 'busy', 'off'].map((s) => lifeKindOf(s as never))).toEqual(['purge', 'off', 'del', null, null]);
  });

  it('[BH-settings-045][BH-settings-144] 고르기 꼬리표 · 설명 · 예정일', () => {
    expect(sysTag(adm({ state: 'off' }), NOW)).toBe(' (사용 중지)');
    expect(sysTag(adm({ state: 'deleted', purgeAt: '2027-01-13' }), NOW)).toBe(' (삭제됨 · 30일 뒤 영구 삭제)');
    expect(sysTag(adm({ state: 'deleted', purgeAt: '2026-12-14' }), NOW)).toBe(' (삭제됨 · 오늘 영구 삭제)');
    expect(sysTag(adm(), NOW)).toBe('');
    expect(sysDesc(adm({ state: 'off' }), NOW)).toBe('사용 중지한 시스템 · 전사');
    expect(sysDesc(adm({ state: 'deleted', purgeAt: '2027-01-13' }), NOW)).toBe('삭제한 시스템 — 2027-01-13(30일 뒤 영구 삭제) · [시스템 정보]에서 되살리거나 영구 삭제합니다');
    expect(sysDesc(adm(), NOW)).toBe('전사');
    expect(purgeDay(NOW)).toBe('2027-01-13');
    expect(leftDays('2026-12-01', NOW)).toBe(0);
  });

  it('[BH-settings-071][BH-settings-072][BH-settings-146] 확인 창 글(WC-11)', () => {
    expect(lifeConfirm('off', adm({ total: 3 }), NOW)).toMatchObject({ title: '‘통합ERP’ 시스템 사용 중지', ok: '사용 중지', danger: false });
    expect(lifeConfirm('off', adm({ total: 3 }), NOW).body).toContain('사용 중지 · 삭제한 업무 영역 3개와 이력');
    expect(lifeConfirm('del', adm(), NOW).body).toContain('2027-01-13에 자동으로 영구 삭제됩니다. 코드 ERP는 다시 쓸 수 없습니다.');
    expect(lifeConfirm('purge', adm({ state: 'deleted', purgeAt: '2027-01-09' }), NOW)).toMatchObject({ title: '‘통합ERP’ 시스템 영구 삭제', ok: '영구 삭제' });
    expect(lifeConfirm('purge', adm({ state: 'deleted', purgeAt: '2027-01-09' }), NOW).body).toContain('2027-01-09(26일 뒤)');
  });

  it('[BH-settings-050] 시스템 컬럼 바뀐 수', () => {
    const b = { hideInLogical: true, codeTableRegOnly: true };
    expect(colChanges(b, b)).toBe(0);
    expect(colChanges(b, { hideInLogical: false, codeTableRegOnly: false })).toBe(2);
    expect(colChanges(undefined, b)).toBe(0);
  });
});

const ERP = sys({ code: 'ERP', name: '통합ERP', description: '전사', rev: 3 });
const OLD = sys({ code: 'OLD', name: '옛시스템', rev: 2 });
const EMP = sys({ code: 'EMP', name: '빈시스템', rev: 4 });
const open = async (path = '/settings#sys') => {
  const f = fakeCatalog(meOf('tadm'), [ERP, OLD, EMP], [area({ id: 'a1', name: '인사관리' }), area({ id: 'a2', systemCode: 'OLD', name: '옛영역', off: true })]);
  const view = renderApp(path, f.responder);
  await waitFor(() => expect(document.querySelector('#sys-pick')).not.toBeNull());
  return { f, view };
};
const info = async () => {
  fireEvent.click(document.querySelector('#sys-info')!);
  return screen.findByRole('dialog', { name: '시스템 정보' });
};

describe('설정 › 시스템 탭 — 시스템 정리 화면', () => {
  it('[BH-settings-067] 사용 중인 영역이 남음 → 정리 버튼 흐리게 + 이유, 누르면 이유 알림 · 요청 없음', async () => {
    const { f } = await open('/settings?sys=ERP#sys');
    const dlg = await info();
    const b = within(dlg).getByRole('button', { name: '사용 중지' });
    expect(b.getAttribute('aria-disabled')).toBe('true');
    expect(b.getAttribute('aria-describedby')).toBe('si-off-t');
    fireEvent.click(b);
    expect(await screen.findByText('업무 영역 1개(인사관리)가 있어 정리할 수 없습니다 — 먼저 옮기거나 사용 중지 · 삭제하세요.', { selector: '.toast *, .toast' })).toBeTruthy();
    expect(sentOf(f, 'POST', '/api/v1/systems/ERP/stop')).toHaveLength(0);
  });

  it('[BH-settings-071][BH-settings-072] 사용 중지 — 첫 클릭은 확인 창, 취소하면 정보 창으로 · 확인하면 If-Match로 보내고 알림 · 꼬리표', async () => {
    const { f } = await open('/settings?sys=OLD#sys');
    let dlg = await info();
    fireEvent.click(within(dlg).getByRole('button', { name: '사용 중지' }));
    let cf = await screen.findByRole('dialog', { name: '‘옛시스템’ 시스템 사용 중지' });
    expect(sentOf(f, 'POST', '/api/v1/systems/OLD/stop')).toHaveLength(0);
    fireEvent.click(within(cf).getByRole('button', { name: '취소' }));
    dlg = await screen.findByRole('dialog', { name: '시스템 정보' });
    fireEvent.click(within(dlg).getByRole('button', { name: '사용 중지' }));
    cf = await screen.findByRole('dialog', { name: '‘옛시스템’ 시스템 사용 중지' });
    fireEvent.click(within(cf).getByRole('button', { name: '사용 중지' }));
    expect(await screen.findByText('‘옛시스템’을(를) 사용 중지했습니다 — 상단 시스템 목록에서 빠집니다')).toBeTruthy();
    const s = sentOf(f, 'POST', '/api/v1/systems/OLD/stop');
    expect(s).toHaveLength(1);
    expect(s[0]!.headers.get('if-match')).toBe('2');
    await waitFor(() => expect(document.querySelector('#sys-pick option[value="OLD"]')!.textContent).toBe('옛시스템 · OLD (사용 중지)'));
    expect(document.querySelector('#sys-desc')!.textContent).toBe('사용 중지한 시스템');
  });

  it('[BH-settings-074][BH-settings-073][BH-settings-145][BH-settings-146] 다시 사용 · 삭제(30일 보관) · 되살리기 · 영구 삭제(확인 칸)', async () => {
    const { f } = await open('/settings?sys=EMP#sys');
    let dlg = await info();
    fireEvent.click(within(dlg).getByRole('button', { name: '삭제(30일 보관)' }));
    let cf = await screen.findByRole('dialog', { name: '‘빈시스템’ 시스템 삭제(30일 보관)' });
    fireEvent.click(within(cf).getByRole('button', { name: '삭제(30일 보관)' }));
    expect(await screen.findByText(/^‘빈시스템’ 시스템을 삭제했습니다 — \d{4}-\d{2}-\d{2}까지/)).toBeTruthy();
    await waitFor(() => expect(document.querySelector('#sys-desc')!.textContent).toContain('삭제한 시스템 — 2027-01-13'));
    // 되살리기 — 바로
    dlg = await info();
    fireEvent.click(within(dlg).getByRole('button', { name: '되살리기' }));
    expect(await screen.findByText('‘빈시스템’ 시스템을 되살렸습니다 — 상단 시스템 목록에 다시 나타납니다 · 감사 로그에 기록')).toBeTruthy();
    expect(sentOf(f, 'POST', '/api/v1/systems/EMP/restore')).toHaveLength(1);
    // 다시 삭제 → 영구 삭제(확인 칸 없이 누르면 오류, 체크하면 보냄)
    await waitFor(() => expect(document.querySelector('#sys-desc')!.textContent).toBe(''));
    dlg = await info();
    fireEvent.click(within(dlg).getByRole('button', { name: '삭제(30일 보관)' }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: '‘빈시스템’ 시스템 삭제(30일 보관)' })).getByRole('button', { name: '삭제(30일 보관)' }));
    await waitFor(() => expect(document.querySelector('#sys-desc')!.textContent).toContain('삭제한 시스템'));
    dlg = await info();
    fireEvent.click(within(dlg).getByRole('button', { name: '영구 삭제' }));
    cf = await screen.findByRole('dialog', { name: '‘빈시스템’ 시스템 영구 삭제' });
    fireEvent.click(within(cf).getByRole('button', { name: '영구 삭제' }));
    expect(within(cf).getByRole('alert').textContent).toBe('되돌릴 수 없다는 것을 확인해 주세요');
    expect(sentOf(f, 'POST', '/api/v1/systems/EMP/purge')).toHaveLength(0);
    fireEvent.click(within(cf).getByLabelText('되돌릴 수 없다는 것을 확인했습니다'));
    fireEvent.click(within(cf).getByRole('button', { name: '영구 삭제' }));
    expect(await screen.findByText('‘빈시스템’ 시스템을 영구 삭제했습니다 · 감사 로그에 기록')).toBeTruthy();
    expect(sentOf(f, 'POST', '/api/v1/systems/EMP/purge')[0]!.body).toEqual({ confirm: true });
    await waitFor(() => expect(document.querySelector('#sys-pick option[value="EMP"]')).toBeNull());
    // 예약 줄이 나타난다(BH-settings-150)
    await waitFor(() => expect(document.querySelector('#resv-row')).not.toBeNull());
  });

  it('[BH-settings-074] 사용 중지한 시스템 → [다시 사용] 바로 · 409는 서버 문구', async () => {
    const f = fakeCatalog(meOf('tadm'), [ERP, OLD], [area({ id: 'a2', systemCode: 'OLD', name: '옛영역', off: true })]);
    f.life.OLD = { state: 'off', deletedAt: null, deletedByName: null, purgeAt: null };
    f.queue.resume = [{ status: 409, body: { code: 'CONFLICT_STATE', message: '사용 중지한 시스템이 아닙니다 — 새로고침하세요', detail: { reason: 'state' } } }];
    renderApp('/settings?sys=OLD#sys', f.responder);
    await waitFor(() => expect(document.querySelector('#sys-desc')!.textContent).toBe('사용 중지한 시스템'));
    let dlg = await info();
    fireEvent.click(within(dlg).getByRole('button', { name: '다시 사용' }));
    expect(await screen.findByText('사용 중지한 시스템이 아닙니다 — 새로고침하세요')).toBeTruthy();
    dlg = await screen.findByRole('dialog', { name: '시스템 정보' });
    fireEvent.click(within(dlg).getByRole('button', { name: '다시 사용' }));
    expect(await screen.findByText('‘옛시스템’을(를) 다시 씁니다')).toBeTruthy();
  });

  it('[BH-settings-150][BH-settings-151][BH-settings-152] 예약 줄 — 없으면 숨김 · [예약 풀기] 확인 창 → DELETE · 409 이유 알림', async () => {
    const { f } = await open();
    expect(document.querySelector('#resv-row')).toBeNull();
    f.reserved.push({ code: 'GONE', name: '없앤시스템', purgedAt: '2026-12-01T00:00:00.000Z' });
    cleanup();
    const view = renderApp('/settings#sys', f.responder);
    expect(view).toBeTruthy();
    await waitFor(() => expect(document.querySelector('#resv-list .badge')?.textContent).toBe('GONE'));
    f.queue.release = [{ status: 409, body: { code: 'CONFLICT_STATE', message: '코드 GONE을(를) 가리키는 담당 배정이 남아 있어 예약을 풀지 않았습니다', detail: { reason: 'refs' } } }];
    fireEvent.click(screen.getByRole('button', { name: '코드 GONE 예약 풀기' }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: '코드 GONE 예약 풀기' })).getByRole('button', { name: '예약 풀기' }));
    expect(await screen.findByText('코드 GONE을(를) 가리키는 담당 배정이 남아 있어 예약을 풀지 않았습니다')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '코드 GONE 예약 풀기' }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: '코드 GONE 예약 풀기' })).getByRole('button', { name: '예약 풀기' }));
    expect(await screen.findByText('코드 GONE의 예약을 풀었습니다 — 이제 [시스템 등록]에서 쓸 수 있습니다 · 감사 로그에 기록')).toBeTruthy();
    await waitFor(() => expect(document.querySelector('#resv-row')).toBeNull());
    expect(sentOf(f, 'DELETE', '/api/v1/system-codes/reserved/GONE')).toHaveLength(2);
  });

  it('[BH-settings-153][BH-settings-148] 예약된 코드로 등록 → 화면에서 막음 · 서버 409 code_reserved도 같은 문구', async () => {
    const { f } = await open();
    f.reserved.push({ code: 'GONE', name: '없앤시스템', purgedAt: '2026-12-01T00:00:00.000Z' });
    cleanup();
    renderApp('/settings#sys', f.responder);
    await waitFor(() => expect(document.querySelector('#resv-row')).not.toBeNull());
    fireEvent.click(document.querySelector('#sys-reg')!);
    const dlg = await screen.findByRole('dialog', { name: '시스템 등록' });
    fireEvent.change(within(dlg).getByLabelText('시스템 이름 *'), { target: { value: '새시스템' } });
    fireEvent.change(within(dlg).getByLabelText('코드 *'), { target: { value: 'GONE' } });
    fireEvent.change(within(dlg).getByLabelText('기본 스키마 *'), { target: { value: 'GONE' } });
    fireEvent.click(within(dlg).getByLabelText('DBMS를 바꿀 수 없다는 것을 확인했습니다'));
    fireEvent.click(within(dlg).getByRole('button', { name: '등록' }));
    await waitFor(() => expect(document.querySelector('#sr-sum')!.textContent).toContain('영구 삭제한 시스템의 코드입니다 — 다시 쓰려면 Admin이 [영구 삭제한 시스템 코드]에서 예약을 먼저 풉니다'));
    expect(sentOf(f, 'POST', '/api/v1/systems')).toHaveLength(0);
    // 화면 목록이 낡아 서버가 막은 경우
    f.queue.createSystem = [{ status: 409, body: { code: 'CONFLICT_DUPLICATE', field: 'code', message: 'x', detail: { reason: 'code_reserved' } } }];
    fireEvent.change(within(dlg).getByLabelText('코드 *'), { target: { value: 'NEWC' } });
    fireEvent.click(within(dlg).getByRole('button', { name: '등록' }));
    await waitFor(() => expect(sentOf(f, 'POST', '/api/v1/systems')).toHaveLength(1));
    await waitFor(() => expect(document.querySelector('#sr-sum')!.textContent).toContain('영구 삭제한 시스템의 코드입니다'));
  });

  it('[BH-settings-050] 시스템 컬럼 — 표 · 체크 바꾸면 저장 바 1건 · 저장하면 PUT(If-Match) · 되돌리기', async () => {
    const { f } = await open('/settings?sys=ERP#sys');
    await waitFor(() => expect(screen.getByRole('cell', { name: 'REG_DT' })).toBeTruthy());
    const hide = screen.getByLabelText('논리 모델에는 표시하지 않음') as HTMLInputElement;
    expect(hide.checked).toBe(true);
    fireEvent.click(hide);
    await waitFor(() => expect(document.querySelector('#sb-msg')!.textContent).toBe('저장하지 않은 변경 1건 · 시스템'));
    fireEvent.click(document.querySelector('#sb-revert')!);
    await waitFor(() => expect(hide.checked).toBe(true));
    fireEvent.click(hide);
    fireEvent.click(screen.getByLabelText('코드성 테이블(_R)은 등록 컬럼만'));
    await waitFor(() => expect(document.querySelector('#sb-msg')!.textContent).toBe('저장하지 않은 변경 2건 · 시스템'));
    fireEvent.click(document.querySelector('#sb-save')!);
    await waitFor(() => expect(document.querySelector('#sb-msg')!.textContent).toContain('저장됨'));
    const s = sentOf(f, 'PUT', '/api/v1/system-columns');
    expect(s).toHaveLength(1);
    expect(s[0]!.body).toEqual({ hideInLogical: false, codeTableRegOnly: false });
    expect(s[0]!.headers.get('if-match')).toBe('1');
    expect(sentOf(f, 'PATCH', '/api/v1/systems/ERP')).toHaveLength(0);
    // 낡은 rev → 저장 안 됨 알림
    fireEvent.click(hide);
    f.queue.updateColumns = [{ status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: 'x' } }];
    fireEvent.click(document.querySelector('#sb-save')!);
    await waitFor(() => expect(sentOf(f, 'PUT', '/api/v1/system-columns')).toHaveLength(2));
    expect(document.querySelector('#sb-msg')!.textContent).toBe('저장하지 않은 변경 1건 · 시스템');
  });

  it('[BH-settings-072][TP4105b-03] 사용 중지한 시스템의 정보를 저장해도 상단 시스템 목록(공용 캐시)에 다시 넣지 않는다 — 설정 목록에만 반영', async () => {
    const { view } = await open('/settings?sys=OLD#sys');
    let dlg = await info();
    fireEvent.click(within(dlg).getByRole('button', { name: '사용 중지' }));
    const cf = await screen.findByRole('dialog', { name: '‘옛시스템’ 시스템 사용 중지' });
    fireEvent.click(within(cf).getByRole('button', { name: '사용 중지' }));
    await waitFor(() => expect(document.querySelector('#sys-pick option[value="OLD"]')!.textContent).toBe('옛시스템 · OLD (사용 중지)'));
    const top = () => (view.queryClient.getQueryData<Array<{ code: string }>>(systemsKey()) ?? []).map((s) => s.code);
    expect(top()).not.toContain('OLD');
    dlg = await info();
    fireEvent.change(document.querySelector('#si-ver')!, { target: { value: '21c' } });
    fireEvent.click(within(dlg).getByRole('button', { name: '저장' }));
    expect(await screen.findByText('시스템 정보를 저장했습니다 — 확정본과 이미 만든 DDL은 당시 값으로 남습니다 · 감사 로그에 기록', { selector: '.toast *' })).toBeTruthy();
    expect(top()).not.toContain('OLD');
    expect(document.querySelector('#sys-pick option[value="OLD"]')!.textContent).toBe('옛시스템 · OLD (사용 중지)');
  });

  it('[BH-settings-050][TP4105b-04] 시스템 컬럼 미저장 변경 — 시스템 · 탭을 바꿔도 남고 · 다른 화면으로 떠날 때 확인 · 창 닫기 확인', async () => {
    await open('/settings?sys=ERP#sys');
    await waitFor(() => expect(screen.getByRole('cell', { name: 'REG_DT' })).toBeTruthy());
    const hide = () => screen.getByLabelText('논리 모델에는 표시하지 않음') as HTMLInputElement;
    fireEvent.click(hide());
    await waitFor(() => expect(document.querySelector('#sb-msg')!.textContent).toBe('저장하지 않은 변경 1건 · 시스템'));
    fireEvent.change(document.querySelector('#sys-pick')!, { target: { value: 'EMP' } });
    await waitFor(() => expect((document.querySelector('#sys-pick') as HTMLSelectElement).value).toBe('EMP'));
    await waitFor(() => expect(hide().checked).toBe(false));
    expect(document.querySelector('#sb-msg')!.textContent).toBe('저장하지 않은 변경 1건 · 시스템');
    fireEvent.click(screen.getByRole('tab', { name: /^사용자/ }));
    await waitFor(() => expect(document.querySelector('#sys-pick')).toBeNull());
    const ev = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    fireEvent.click(screen.getByRole('tab', { name: /^시스템/ }));
    await waitFor(() => expect(hide().checked).toBe(false));
    fireEvent.click(document.querySelector<HTMLAnchorElement>('a[href="/"]')!);
    const dlg = await screen.findByRole('dialog', { name: '저장하지 않은 변경' });
    expect(dlg.textContent).toContain('시스템 설정에 저장하지 않은 변경이 있습니다');
  });

  it('[BH-settings-050][TP4105b-R02] 시스템 컬럼 초안은 사용자 입력으로만 — 다른 관리자가 저장한 뒤 시스템을 바꿔도 편집 없이 초안 · 떠나기 확인이 생기지 않고 최신 서버 값을 보인다', async () => {
    const { f } = await open('/settings?sys=ERP#sys');
    await waitFor(() => expect(screen.getByRole('cell', { name: 'REG_DT' })).toBeTruthy());
    const hide = () => screen.getByLabelText('논리 모델에는 표시하지 않음') as HTMLInputElement;
    await waitFor(() => expect(hide().checked).toBe(true));
    // 다른 관리자가 저장(서버 값만 바뀜 — 이 화면의 캐시는 옛 값)
    f.cols = { ...f.cols, hideInLogical: false, rev: f.cols.rev + 1 };
    const gets = sentOf(f, 'GET', '/api/v1/system-columns').length;
    fireEvent.change(document.querySelector('#sys-pick')!, { target: { value: 'EMP' } });
    await waitFor(() => expect((document.querySelector('#sys-pick') as HTMLSelectElement).value).toBe('EMP'));
    await waitFor(() => expect(sentOf(f, 'GET', '/api/v1/system-columns').length).toBeGreaterThan(gets));
    await waitFor(() => expect(hide().checked).toBe(false));
    expect(document.querySelector('#sb-msg')?.textContent ?? '').not.toContain('저장하지 않은 변경');
    const ev = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(false);
    fireEvent.click(document.querySelector<HTMLAnchorElement>('a[href="/"]')!);
    await waitFor(() => expect(document.querySelector('#sys-pick')).toBeNull());
    expect(screen.queryByRole('dialog', { name: '저장하지 않은 변경' })).toBeNull();
    // 이전 값으로 덮어쓰는 저장이 나가지 않았다
    expect(sentOf(f, 'PUT', '/api/v1/system-columns')).toHaveLength(0);
  });

  it('[BH-settings-050][TP4105b-R02] 사용자가 바꾼 시스템 컬럼 초안은 서버 값이 바뀌어도 그대로 · 서버 값과 같아지면 초안이 사라진다', async () => {
    const { f } = await open('/settings?sys=ERP#sys');
    await waitFor(() => expect(screen.getByRole('cell', { name: 'REG_DT' })).toBeTruthy());
    const reg = () => screen.getByLabelText(/코드성 테이블/) as HTMLInputElement;
    await waitFor(() => expect(reg().checked).toBe(true));
    fireEvent.click(reg());
    await waitFor(() => expect(document.querySelector('#sb-msg')!.textContent).toBe('저장하지 않은 변경 1건 · 시스템'));
    // 다른 관리자가 같은 값으로 저장 → 시스템 전환(재조회) 뒤 사용자 입력 = 서버 값이라 초안이 없어진다
    f.cols = { ...f.cols, codeTableRegOnly: false, rev: f.cols.rev + 1 };
    fireEvent.change(document.querySelector('#sys-pick')!, { target: { value: 'EMP' } });
    await waitFor(() => expect((document.querySelector('#sys-pick') as HTMLSelectElement).value).toBe('EMP'));
    await waitFor(() => expect(document.querySelector('#sb-msg')?.textContent ?? '').not.toContain('저장하지 않은 변경'));
    expect(reg().checked).toBe(false);
  });

  it('[BH-settings-075][TP4105b-R03] 시스템 정보 저장 순간 403 → ‘Admin만 할 수 있습니다’ · 창 그대로 · 설정 목록을 서버에서 다시 읽는다(정리와 같게)', async () => {
    const { f } = await open('/settings?sys=ERP#sys');
    await waitFor(() => expect(sentOf(f, 'GET', '/api/v1/system-admin/systems').length).toBeGreaterThan(0));
    const dlg = await info();
    fireEvent.change(within(dlg).getByLabelText(/설명/), { target: { value: '바꾼 설명' } });
    const before = sentOf(f, 'GET', '/api/v1/system-admin/systems').length;
    f.queue.updateSystem = [{ status: 403, body: { code: 'FORBIDDEN', message: 'x. y. z' } }];
    fireEvent.click(document.querySelector('#si-go')!);
    expect(await screen.findByText('Admin만 할 수 있습니다', { selector: '.toast *' })).toBeTruthy();
    await waitFor(() => expect(sentOf(f, 'GET', '/api/v1/system-admin/systems').length).toBeGreaterThan(before));
    expect(screen.getByRole('dialog', { name: '시스템 정보' })).toBe(dlg);
  });

  it('[BH-settings-147] 탭을 열 때 한 번 자동 영구 삭제 — 지운 것이 있으면 알림', async () => {
    const f = fakeCatalog(meOf('tadm'), [ERP]);
    f.queue.purgeExpired = [{ status: 200, body: { purged: [{ code: 'X1', name: '오래된시스템', refs: { users: 0, projects: 0 } }] } }];
    renderApp('/settings#sys', f.responder);
    expect(await screen.findByText('보관 기간(30일)이 지난 삭제 시스템 1개를 자동으로 영구 삭제했습니다 — 오래된시스템 · 감사 로그에 기록')).toBeTruthy();
    expect(sentOf(f, 'POST', '/api/v1/systems/purge-expired')).toHaveLength(1);
  });
});
