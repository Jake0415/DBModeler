// @vitest-environment jsdom
// 설정 › 시스템 탭(SC-41) 화면 — 가짜 catalog 서버로 시스템 고르기 · DBMS 고정 · 명명 템플릿 · 타입 매핑 요약 · 최종 승인 · 업무 영역 · 등록 · 정보 창 · 오류 · 403
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderApp } from './render';
import { area, fakeCatalog, sentOf, sys, typeMap } from './catalogServer';
import { meOf } from './fixtures';

afterEach(() => cleanup());

const ERP = sys({ code: 'ERP', name: '통합ERP', description: '전사 자원 관리', schema: 'ERP', rev: 3 });
const RQMS = sys({ code: 'RQMS', name: '요구사항관리', dbms: 'PostgreSQL', dbmsVersion: '16', schema: 'RQMS', finalModel: false });
const loc = () => screen.getByTestId('location').textContent;
const hashOf = () => screen.getByTestId('location-hash').textContent;
/** 창 닫기 · 새로고침 확인이 걸렸는지 — beforeunload를 보내 막혔는지 본다 */
const unloadBlocked = () => {
  const e = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(e);
  return e.defaultPrevented;
};
const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const open = async (path = '/settings#sys', who = 'tadm') => {
  const f = fakeCatalog(meOf(who), [ERP, RQMS], [area({ id: 'a1', name: '인사관리' }), area({ id: 'a2', name: '회계' })]);
  f.maps.RQMS = typeMap('RQMS', { dbms: 'PostgreSQL', rules: { V: [{ lo: 1, hi: null, t: 'VARCHAR(n)' }], N: [{ lo: null, hi: null, t: 'NUMERIC' }], JS: [{ lo: null, hi: null, t: 'JSONB' }] }, rev: 5 });
  const view = renderApp(path, f.responder);
  await waitFor(() => expect(document.querySelector('#sys-pick')).not.toBeNull());
  return { f, view };
};

describe('시스템 전환 · 되돌리기 중 공통 컬럼 저장', () => {
  const hide = () => screen.getByLabelText<HTMLInputElement>('논리 모델에는 표시하지 않음');
  const reg = () => screen.getByLabelText<HTMLInputElement>(/코드성 테이블/);
  const openColumns = async () => {
    const f = fakeCatalog(meOf('tadm'), [ERP, RQMS]);
    const releases: Array<() => void> = [];
    renderApp('/settings?sys=ERP#sys', async (url, init) => {
      const reply = await f.responder(url, init);
      if (init.method === 'PUT' && new URL(url, 'http://x').pathname === '/api/v1/system-columns') {
        await new Promise<void>((resolve) => releases.push(resolve));
      }
      return reply;
    });
    await screen.findByLabelText('논리 모델에는 표시하지 않음');
    const save = async () => {
      const count = releases.length;
      fireEvent.click($('#sb-save'));
      await waitFor(() => expect(releases).toHaveLength(count + 1));
    };
    return { f, save, release: (index: number) => act(async () => releases[index]!()) };
  };

  const saveAAndEditB = async (error?: { status: number; body: { code: string; message: string } }) => {
    const t = await openColumns();
    if (error) t.f.queue.updateColumns = [error];
    fireEvent.click(hide());
    await t.save();
    fireEvent.change($('#sys-pick'), { target: { value: 'RQMS' } });
    if (!error) await waitFor(() => expect($('#setbar').classList.contains('show')).toBe(false));
    fireEvent.click(reg());
    expect(reg().checked).toBe(false);
    return t;
  };

  it('[BH-settings-050][TP4105b-R301][TP4105b-R401] A 저장 중 B 체크는 편집되고 저장은 비활성, A 성공 뒤 B 입력을 새 버전으로 저장한다', async () => {
    const t = await saveAAndEditB();
    expect($<HTMLButtonElement>('#sb-save').disabled).toBe(true);
    await t.release(0);
    await waitFor(() => expect($<HTMLButtonElement>('#sb-save').disabled).toBe(false));
    expect($('#sb-msg').textContent).toBe('저장하지 않은 변경 1건 · 시스템');
    expect(hide().checked).toBe(false);
    expect(reg().checked).toBe(false);
    expect(unloadBlocked()).toBe(true);
    await t.save();
    expect(sentOf(t.f, 'PUT', '/api/v1/system-columns').map(r => r.headers.get('if-match'))).toEqual(['1', '2']);
    fireEvent.click(reg());
    await t.release(1);
    await waitFor(() => expect($('#sb-msg').textContent).toBe('저장하지 않은 변경 1건 · 시스템'));
    expect(reg().checked).toBe(true);
    await t.save();
    expect(sentOf(t.f, 'PUT', '/api/v1/system-columns')[2]!.headers.get('if-match')).toBe('3');
    await t.release(2);
    await waitFor(() => expect(unloadBlocked()).toBe(false));
  });

  it('[BH-settings-050][TP4105b-R301][TP4105b-R401] B 저장을 시도해도 PUT은 한 건이고 마지막 입력이 A 성공값이면 대기 중인 이동을 이어 간다', async () => {
    const t = await saveAAndEditB();
    fireEvent.click($('#sb-save'));
    expect(sentOf(t.f, 'PUT', '/api/v1/system-columns')).toHaveLength(1);
    fireEvent.click(reg());
    expect(reg().checked).toBe(true);
    await toUsersTab();
    fireEvent.click(home());
    await screen.findByRole('dialog', { name: '저장하지 않은 변경' });
    await t.release(0);
    await waitFor(() => expect(loc()).toBe('/'));
    expect(screen.queryByRole('dialog', { name: '저장하지 않은 변경' })).toBeNull();
    expect(unloadBlocked()).toBe(false);
  });

  it.each([
    [409, 'CONFLICT_STALE_REVISION', /그사이 다른 사람이 먼저 바꿨습니다/],
    [403, 'AUTH_FORBIDDEN', /Admin만 할 수 있습니다/],
  ] as const)('[BH-settings-050][TP4105b-R401] A 저장 실패(%i) 뒤 오류를 알리고 두 입력을 유지한 채 B에서 재시도한다', async (status, code, message) => {
    const t = await saveAAndEditB({ status, body: { code, message: 'x' } });
    expect($<HTMLButtonElement>('#sb-save').disabled).toBe(true);
    await t.release(0);
    await screen.findByText(message, { selector: '.toast *' });
    expect($<HTMLButtonElement>('#sb-save').disabled).toBe(false);
    expect(hide().checked).toBe(false);
    expect(reg().checked).toBe(false);
    expect(unloadBlocked()).toBe(true);
    await t.save();
    const puts = sentOf(t.f, 'PUT', '/api/v1/system-columns');
    expect(puts.map(r => r.headers.get('if-match'))).toEqual(['1', '1']);
    expect(puts[1]!.body).toEqual({ hideInLogical: false, codeTableRegOnly: false });
    await t.release(1);
    await waitFor(() => expect(unloadBlocked()).toBe(false));
  });

  it.each([
    [200, '', /저장했습니다 — 시스템/],
    [409, 'CONFLICT_STALE_REVISION', /그사이 다른 사람이 먼저 바꿨습니다/],
    [403, 'AUTH_FORBIDDEN', /Admin만 할 수 있습니다/],
  ] as const)('[BH-settings-050][TP4105b-R302] 저장 중 되돌리면 %i 응답 전후 모두 초안이 없고 결과를 안내한다', async (status, code, message) => {
    const t = await openColumns();
    if (status !== 200) t.f.queue.updateColumns = [{ status, body: { code, message: 'x' } }];
    fireEvent.click(hide());
    await t.save();
    fireEvent.click($('#sb-revert'));
    expect(hide().checked).toBe(true);
    expect(unloadBlocked()).toBe(false);
    await t.release(0);
    await screen.findByText(message, { selector: '.toast *' });
    await waitFor(() => expect(hide().checked).toBe(status !== 200));
    expect($('#setbar').classList.contains('show')).toBe(false);
    expect(unloadBlocked()).toBe(false);
  });

  it('[BH-settings-050][TP4105b-R302] 저장 없이 되돌리면 마지막 저장값을 표시하고 이탈 확인을 해제한다', async () => {
    const { f } = await openColumns();
    fireEvent.click(hide());
    fireEvent.click($('#sb-revert'));
    expect(hide().checked).toBe(true);
    expect($('#setbar').classList.contains('show')).toBe(false);
    expect(unloadBlocked()).toBe(false);
    expect(sentOf(f, 'PUT', '/api/v1/system-columns')).toHaveLength(0);
  });
});

describe('탭 · 권한', () => {
  it('[MS-settings-2][SC-41] Admin — 시스템 탭(목업 순서: 기관 · 시스템 · 사용자 · 역할 — 기관 탭은 T-P2-205), #sys로 열림', async () => {
    await open();
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['기관', '시스템', '사용자 · 역할', '권한표']);
    expect(screen.getByRole('tab', { name: '시스템' }).getAttribute('aria-selected')).toBe('true');
  });
  it('[BH-settings-001][MS-settings-3] settings 권한 없음(모델러 · DA) → 403 화면', async () => {
    for (const who of ['tmod', 'tda']) {
      renderApp('/settings#sys', fakeCatalog(meOf(who), [ERP]).responder);
      await waitFor(() => expect(loc()).toBe('/error?code=403&need=Admin&what=%EC%84%A4%EC%A0%95'));
      cleanup();
    }
  });
});

describe('시스템 고르기 · 표시', () => {
  it('[BH-settings-045] 고르면 설명 · DBMS · 버전 · 스키마 · 타입 매핑 요약 · 업무 영역 · 최종 승인이 바뀜, ?sys= 로 고른 채', async () => {
    await open();
    expect($('#sys-desc').textContent).toBe('전사 자원 관리');
    expect($<HTMLSelectElement>('#sys-dbms').value).toBe('Oracle');
    expect($<HTMLInputElement>('#sys-ver').value).toBe('19c · ERP');
    expect($<HTMLInputElement>('#fin-model-on').checked).toBe(true);
    await waitFor(() => expect($('#sys-areas').textContent).toBe('인사관리회계'));
    fireEvent.change($('#sys-pick'), { target: { value: 'RQMS' } });
    await waitFor(() => expect($<HTMLInputElement>('#sys-ver').value).toBe('16 · RQMS'));
    expect($<HTMLSelectElement>('#sys-dbms').value).toBe('PostgreSQL');
    expect($<HTMLInputElement>('#fin-model-on').checked).toBe(false);
    await waitFor(() => expect($('#sys-areas').textContent).toBe('업무 영역이 없습니다'));
    await waitFor(() => expect($('#tm-sum').textContent).toContain('모두 매핑됨'));
    cleanup();
    await open('/settings?sys=RQMS#sys');
    expect($<HTMLSelectElement>('#sys-pick').value).toBe('RQMS');
  });
  it('[BH-settings-046][MD-40] DBMS 흐리게 · 버전 · 스키마 읽기 전용 + 안내 문구', async () => {
    await open();
    expect($<HTMLSelectElement>('#sys-dbms').disabled).toBe(true);
    expect($<HTMLInputElement>('#sys-ver').readOnly).toBe(true);
    expect($('#sys-ro').textContent).toBe('DBMS는 시스템을 등록할 때 정하고 바꿀 수 없습니다. 버전 · 스키마는 위 [시스템 정보]에서 고칩니다.');
    expect([...$<HTMLSelectElement>('#sys-dbms').options].map((o) => o.textContent)).toEqual(['Oracle', 'PostgreSQL', 'Tibero', 'MySQL / MariaDB']);
  });
  it('[BH-settings-049] 타입 매핑 요약 — 매핑 없음 빨강 · 정책 판 · 표준 사전 링크', async () => {
    await open();
    await waitFor(() => expect($('#tm-sum').textContent).toBe('논리 타입 3개 (표준 2 · 추가 · DBMS 전용 1) · 매핑 없음 1 — JS · 정책 v2'));
    expect($('#tm-sum .u-danger').textContent).toBe('매핑 없음 1 — JS');
    expect($('#tm-link').getAttribute('href')).toBe('/datatypes?sys=ERP#map');
  });
  it('[BH-settings-053] 업무 영역 배지 + [추가] → 그 시스템의 시스템 홈 #new', async () => {
    await open();
    expect($('#sys-area-add').getAttribute('href')).toBe('/system?system=ERP#new');
  });
  it('[BH-settings-053] 사용 중지한 영역도 배지(‘ · 사용 중지’) — 목업 300줄', async () => {
    const f = fakeCatalog(meOf('tadm'), [ERP, RQMS], [area({ id: 'a1', name: '인사관리' }), area({ id: 'a3', name: '옛회계', off: true })]);
    renderApp('/settings#sys', f.responder);
    await waitFor(() => expect(document.querySelector('#sys-areas')?.textContent).toBe('인사관리옛회계 · 사용 중지'));
  });
  it('[BH-settings-053] 고른 시스템이 지금(상단 바) 시스템과 다르면 [추가] 숨김 + ‘상단 바에서 (시스템)을 고른 뒤 시스템 홈에서 추가합니다’', async () => {
    await open();
    expect($('#sys-area-add').hidden).toBe(false);
    expect($('#sys-area-hint').textContent).toBe('');
    fireEvent.change($('#sys-pick'), { target: { value: 'RQMS' } });
    await waitFor(() => expect($('#sys-area-hint').textContent).toBe('상단 바에서 요구사항관리를 고른 뒤 시스템 홈에서 추가합니다'));
    expect(document.querySelector('#sys-area-add')).toBeNull();
  });
});

describe('명명 템플릿 · 최종 승인 · 저장 바', () => {
  it('[BH-settings-048] 템플릿 편집 → 서버 미리보기 줄 · 저장 바 변경 1건 → 저장(If-Match rev, 바뀐 칸만) → ‘저장됨’', async () => {
    const { f } = await open();
    await waitFor(() => expect($('#nm-prev').textContent).toBe('DLVRBL_M · DLVRBL_M_PK · DLVRBL_M_RQRM_D_FK1'));
    expect($('#setbar').classList.contains('show')).toBe(false);
    fireEvent.change($('#nm-pk'), { target: { value: 'PK_%(TableName)' } });
    await waitFor(() => expect($('#nm-prev').textContent).toBe('DLVRBL_M · PK_DLVRBL_M · DLVRBL_M_RQRM_D_FK1'));
    expect($('#sb-msg').textContent).toBe('저장하지 않은 변경 1건 · 시스템');
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect($('#sb-msg').textContent).toMatch(/^저장됨 · \d\d:\d\d$/));
    expect(await screen.findByText('저장했습니다 — 시스템', { selector: '.toast *' })).toBeTruthy();
    const s = sentOf(f, 'PATCH', '/api/v1/systems/ERP')[0]!;
    expect(s.headers.get('if-match')).toBe('3');
    expect(s.body).toEqual({ naming: { ...ERP.naming, pk: 'PK_%(TableName)' } });
    expect(f.systems[0]!.naming.pk).toBe('PK_%(TableName)');
    expect(screen.queryByRole('button', { name: '저장' })).toBeNull();
  });
  it('[BH-settings-048] 되돌리기 → 마지막 저장값 · ‘마지막 저장값으로 되돌렸습니다’', async () => {
    await open();
    fireEvent.change($('#nm-table'), { target: { value: 'T_%(EntityStdName)' } });
    fireEvent.click(screen.getByRole('button', { name: '되돌리기' }));
    expect($<HTMLInputElement>('#nm-table').value).toBe('%(EntityStdName)%(ClassSuffix)');
    expect(await screen.findByText('마지막 저장값으로 되돌렸습니다', { selector: '.toast *' })).toBeTruthy();
  });
  it('잘못된 패턴(빈 칸 · 모르는 자리표시)은 저장하지 않고 그 칸으로', async () => {
    const { f } = await open();
    fireEvent.change($('#nm-fk'), { target: { value: '%(Nope)_FK' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByText(/저장하지 않았습니다 — 명명 템플릿 FK: 모르는 자리표시: %\(Nope\)/, { selector: '.toast *' })).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe($('#nm-fk')));
    expect(sentOf(f, 'PATCH', '/api/v1/systems/ERP')).toHaveLength(0);
  });
  it('[BH-settings-052][MD-40] 최종 승인 켜기 → 바로 저장(finalModel true)', async () => {
    const { f } = await open('/settings?sys=RQMS#sys');
    fireEvent.click($('#fin-model-on'));
    expect($('#sb-msg').textContent).toBe('저장하지 않은 변경 1건 · 시스템');
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(sentOf(f, 'PATCH', '/api/v1/systems/RQMS')).toHaveLength(1));
    expect(sentOf(f, 'PATCH', '/api/v1/systems/RQMS')[0]!.body).toEqual({ finalModel: true });
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(f.systems[1]!.finalModel).toBe(true));
    // 목업 settings.html 499: 저장 바 ‘저장됨’과 함께 바뀐 결재선을 알림으로(G6F37 — MD-40)
    expect(await screen.findByText('저장했습니다 — 결재선: 모델 확정 최종 승인 켬. 다음 신청부터 적용되고 감사 로그에 남았습니다', { selector: '.toast *' })).toBeTruthy();
  });
  const until7 = () => new Date(Date.now() + 7 * 86_400_000).toISOString();
  const offAndSave = async () => {
    const r = await open();
    fireEvent.click($('#fin-model-on'));
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    const dlg = await screen.findByRole('dialog', { name: '결재 정책 — 기관 담당자 확인 요청' });
    return { ...r, dlg };
  };
  it('[BH-settings-052][R-01] 최종 승인 끄기 → 확인 요청 사유 창(빈 사유 오류) → 사유와 함께 보냄 → 확인 요청 알림 · 체크는 적용 중 값', async () => {
    const { f, dlg } = await offAndSave();
    expect(dlg.textContent).toContain('모델 확정 최종 승인 끔(통합ERP) — 결재 통제가 느슨해지는 변경이라 기관 담당자가 확인한 뒤 적용됩니다.');
    expect(sentOf(f, 'PATCH', '/api/v1/systems/ERP')).toHaveLength(0);
    fireEvent.click(within(dlg).getByRole('button', { name: '확인' }));
    expect(within(dlg).getByText('사유을(를) 적어 주세요')).toBeTruthy();
    f.queue.updateSystem = [{ status: 200, body: { ...ERP, rev: 4, adminRequest: { id: 'ar1', no: 'AR-1', kind: 'policy_loosen', until: until7() } } }];
    fireEvent.change(within(dlg).getByRole('textbox'), { target: { value: '시범 운영 기간' } });
    fireEvent.click(within(dlg).getByRole('button', { name: '확인' }));
    await waitFor(() => expect(sentOf(f, 'PATCH', '/api/v1/systems/ERP')).toHaveLength(1));
    expect(sentOf(f, 'PATCH', '/api/v1/systems/ERP')[0]!.body).toEqual({ finalModel: false, why: '시범 운영 기간' });
    expect(await screen.findByText('기관 담당자 확인을 요청했습니다 — 확인되면 적용됩니다(7일 안)', { selector: '.toast *' })).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect($<HTMLInputElement>('#fin-model-on').checked).toBe(true);
    await waitFor(() => expect($('#setbar').classList.contains('show')).toBe(false));
    expect(unloadBlocked()).toBe(false);
  });
  it('[BH-settings-052][R-01] 사유 창 취소 → 보내지 않음 · ‘확인 요청을 만들지 않았습니다’ · 편집값은 저장 바에 남음', async () => {
    const { f, dlg } = await offAndSave();
    fireEvent.click(within(dlg).getByRole('button', { name: '취소' }));
    expect(await screen.findByText('확인 요청을 만들지 않았습니다 — 느슨해지는 변경은 적용되지 않았습니다', { selector: '.toast *' })).toBeTruthy();
    expect(sentOf(f, 'PATCH', '/api/v1/systems/ERP')).toHaveLength(0);
    expect($<HTMLInputElement>('#fin-model-on').checked).toBe(false);
    expect($('#sb-msg').textContent).toBe('저장하지 않은 변경 1건 · 시스템');
  });
  it('[BH-settings-052][BH-settings-044] 확인할 기관 담당자 없음(409 no_confirmer) → 안내 · 끄기는 편집값에서 뺌', async () => {
    const { f, dlg } = await offAndSave();
    f.queue.updateSystem = [{ status: 409, body: { code: 'CONFLICT_STATE', message: 'x', detail: { reason: 'no_confirmer' } } }];
    fireEvent.change(within(dlg).getByRole('textbox'), { target: { value: '사유' } });
    fireEvent.click(within(dlg).getByRole('button', { name: '확인' }));
    expect(await screen.findByText('최종 승인 끄기 · 자기 승인 허용은 기관 담당자 확인이 필요한데, 확인할 기관 담당자(나 말고)가 없습니다 — 바꾸지 않았습니다', { selector: '.toast *' })).toBeTruthy();
    await waitFor(() => expect($<HTMLInputElement>('#fin-model-on').checked).toBe(true));
    await waitFor(() => expect($('#setbar').classList.contains('show')).toBe(false));
  });
  it('[BH-settings-075] 저장 순간 403 → ‘Admin만 할 수 있습니다’ · 409 rev → 다시 불러오라는 안내', async () => {
    const { f } = await open();
    f.queue.updateSystem = [{ status: 403, body: { code: 'FORBIDDEN', message: 'x. y. z' } }];
    fireEvent.change($('#nm-pk'), { target: { value: 'PK_%(TableName)' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByText('Admin만 할 수 있습니다', { selector: '.toast *' })).toBeTruthy();
    f.systems[0]!.rev = 7;
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByText(/그사이 다른 사람이 먼저 바꿨습니다/, { selector: '.toast *' })).toBeTruthy();
  });
});

describe('시스템 등록 창', () => {
  const openReg = async () => {
    const r = await open();
    fireEvent.click($('#sys-reg'));
    await screen.findByRole('dialog', { name: '시스템 등록' });
    return r;
  };
  const fill = (v: Record<string, string>) => Object.entries(v).forEach(([id, value]) => fireEvent.change($(`#${id}`), { target: { value } }));
  it('[BH-settings-054] 빈 값으로 열리고 이름 칸 포커스 · DBMS 고정 경고 · 확인 체크', async () => {
    await openReg();
    await waitFor(() => expect(document.activeElement).toBe($('#sr-name')));
    expect($<HTMLInputElement>('#sr-code').value).toBe('');
    expect($('#mo-sysreg').textContent).toContain('DBMS는 등록 뒤 바꿀 수 없습니다.');
    expect($<HTMLInputElement>('#sr-ok').checked).toBe(false);
  });
  it('[BH-settings-055] 코드 입력 — 대문자 · 숫자만 · 10자', async () => {
    await openReg();
    fill({ 'sr-code': 'dlv-01_abcdefgh' });
    expect($<HTMLInputElement>('#sr-code').value).toBe('DLV01ABCDE');
  });
  it('[BH-settings-056][BH-settings-062][BH-settings-063] 비운 채 등록 → 오류 요약 n건 · 칸 빨간 표시 · 첫 오류 칸 포커스, 요청 없음', async () => {
    const { f } = await openReg();
    fireEvent.click(screen.getByRole('button', { name: '등록' }));
    await waitFor(() => expect($('#sr-sum').textContent).toContain('저장하지 않았습니다 — 오류 4건'));
    expect($('#sr-sum').textContent).toContain('시스템 이름을 입력하세요');
    expect($('#sr-sum').textContent).toContain('기본 스키마를 입력하세요');
    expect($('#sr-sum').textContent).toContain('DBMS를 바꿀 수 없다는 것을 확인해 주세요');
    expect($('#sr-name').getAttribute('aria-invalid')).toBe('true');
    await waitFor(() => expect(document.activeElement).toBe($('#sr-name')));
    expect(sentOf(f, 'POST', '/api/v1/systems')).toHaveLength(0);
  });
  it('[BH-settings-064][ST-R02] 올바르게 등록 → 고르기 상자에 새 시스템이 선택, 안내 토스트, DBMS · 스키마를 보냄', async () => {
    const { f } = await openReg();
    fill({ 'sr-name': '산출물관리', 'sr-code': 'dlv', 'sr-desc': '산출물', 'sr-dbms': 'Tibero', 'sr-ver': '7', 'sr-schema': 'DLV' });
    fireEvent.click($('#sr-ok'));
    fireEvent.click(screen.getByRole('button', { name: '등록' }));
    expect(await screen.findByText('시스템 ‘산출물관리’을(를) 등록했습니다 — 옮길 업무 영역이 있으면 원래 시스템 홈의 영역 ⋯ › [다른 시스템으로 옮기기 · 복제]', { selector: '.toast *' })).toBeTruthy();
    await waitFor(() => expect($<HTMLSelectElement>('#sys-pick').value).toBe('DLV'));
    expect($<HTMLSelectElement>('#sys-dbms').value).toBe('Tibero');
    const s = sentOf(f, 'POST', '/api/v1/systems')[0]!;
    expect(s.body).toEqual({ code: 'DLV', name: '산출물관리', description: '산출물', dbms: 'Tibero', dbmsVersion: '7', schema: 'DLV' });
    expect(s.headers.get('idempotency-key')).toBeTruthy();
    // [TP4105-04] 알림의 ‘(지금 시스템) 시스템 홈’ 단추(목업 settings.html 339줄) — 누르면 등록 전 지금 시스템(ERP)의 시스템 홈으로
    const go = within(screen.getByText(/등록했습니다/, { selector: '.toast *' }).closest('.toast') as HTMLElement).getByRole('button', { name: '통합ERP 시스템 홈' });
    fireEvent.click(go);
    await waitFor(() => expect(loc()).toBe('/system?system=ERP'));
  });
  it('[BH-settings-065] 그사이 다른 탭이 먼저 등록(409) → ‘다른 탭에서 같은 코드 · 이름의 시스템을 먼저 등록했습니다’, 창은 남음', async () => {
    const { f } = await openReg();
    f.queue.createSystem = [{ status: 409, body: { code: 'CONFLICT_DUPLICATE', message: 'x. y. z', field: 'code' } }];
    fill({ 'sr-name': '산출물관리', 'sr-code': 'DLV', 'sr-schema': 'DLV' });
    fireEvent.click($('#sr-ok'));
    fireEvent.click(screen.getByRole('button', { name: '등록' }));
    await waitFor(() => expect($('#sr-sum').textContent).toContain('다른 탭에서 같은 코드 · 이름의 시스템을 먼저 등록했습니다'));
    expect($('#sr-code').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByRole('dialog', { name: '시스템 등록' })).toBeTruthy();
  });
  it('[F-318][BH-settings-064] 네트워크 실패 뒤 같은 내용 재시도는 같은 Idempotency-Key, 내용을 바꾸면 새 키', async () => {
    const { f } = await openReg();
    f.queue.createSystem = ['network', 'network'];
    fill({ 'sr-name': '산출물관리', 'sr-code': 'DLV', 'sr-schema': 'DLV' });
    fireEvent.click($('#sr-ok'));
    const send = async (n: number) => {
      const reg = screen.queryByRole('button', { name: '등록' });
      if (reg) fireEvent.click(reg);
      await waitFor(() => expect(sentOf(f, 'POST', '/api/v1/systems').length).toBe(n));
      await waitFor(() => expect(document.querySelector('.toast')).not.toBeNull());
      await new Promise((r) => setTimeout(r, 30));
    };
    await send(1);
    await send(2);
    fill({ 'sr-desc': '설명 바꿈' });
    await send(3);
    const keys = sentOf(f, 'POST', '/api/v1/systems').map((s) => s.headers.get('idempotency-key'));
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });
  it('[BH-settings-057][BH-settings-060] 화면 검사 — 같은 이름 · 같은 코드', async () => {
    await openReg();
    fill({ 'sr-name': '통합ERP', 'sr-code': 'ERP', 'sr-schema': 'X' });
    fireEvent.click($('#sr-ok'));
    fireEvent.click(screen.getByRole('button', { name: '등록' }));
    await waitFor(() => expect($('#sr-sum').textContent).toContain('오류 2건'));
    expect($('#sr-sum').textContent).toContain('사용 중인 시스템에 같은 이름이 있습니다');
    expect($('#sr-sum').textContent).toContain('같은 코드의 시스템이 있습니다(사용 중지한 시스템 포함 — 코드는 다시 쓸 수 없습니다)');
  });
  it('[BH-settings-075] 등록 순간 403 → ‘Admin만 할 수 있습니다’ · Esc로 닫으면 [시스템 등록]으로 포커스', async () => {
    const { f } = await openReg();
    f.queue.createSystem = [{ status: 403, body: { code: 'FORBIDDEN', message: 'x. y. z' } }];
    fill({ 'sr-name': '산출물관리', 'sr-code': 'DLV', 'sr-schema': 'DLV' });
    fireEvent.click($('#sr-ok'));
    fireEvent.click(screen.getByRole('button', { name: '등록' }));
    expect(await screen.findByText('Admin만 할 수 있습니다', { selector: '.toast *' })).toBeTruthy();
    fireEvent.keyDown($('#sr-name'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe($('#sys-reg')));
  });
});

describe('시스템 정보 창', () => {
  const openInfo = async () => {
    const r = await open();
    fireEvent.click($('#sys-info'));
    await screen.findByRole('dialog', { name: '시스템 정보' });
    return r;
  };
  it('[BH-settings-066] 이름 · 코드(읽기 전용) · 설명 · DBMS(읽기 전용 + 안내) · 버전 · 스키마', async () => {
    await openInfo();
    expect($<HTMLInputElement>('#si-name').value).toBe('통합ERP');
    expect($<HTMLInputElement>('#si-code').readOnly).toBe(true);
    expect($<HTMLInputElement>('#si-dbms').readOnly).toBe(true);
    expect($<HTMLInputElement>('#si-dbms').value).toBe('Oracle');
    expect($('#si-dbms-h').textContent).toContain('DBMS는 바꿀 수 없습니다');
    expect($<HTMLInputElement>('#si-ver').value).toBe('19c');
    expect($<HTMLInputElement>('#si-schema').value).toBe('ERP');
  });
  it('[BH-settings-068] 이름 · 스키마 비움 → 오류 요약', async () => {
    await openInfo();
    fireEvent.change($('#si-name'), { target: { value: '' } });
    fireEvent.change($('#si-schema'), { target: { value: '' } });
    fireEvent.click(within($('#mo-sysinfo')).getByRole('button', { name: '저장' }));
    await waitFor(() => expect($('#si-sum').textContent).toContain('오류 2건'));
    expect($('#si-sum').textContent).toContain('시스템 이름을 입력하세요');
    expect($('#si-sum').textContent).toContain('기본 스키마를 입력하세요');
  });
  it('[BH-settings-069] 바뀐 것 없이 저장 → 닫히고 ‘바뀐 내용이 없습니다’', async () => {
    const { f } = await openInfo();
    fireEvent.click(within($('#mo-sysinfo')).getByRole('button', { name: '저장' }));
    expect(await screen.findByText('바뀐 내용이 없습니다', { selector: '.toast *' })).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(sentOf(f, 'PATCH', '/api/v1/systems/ERP')).toHaveLength(0);
  });
  it('[BH-settings-070] 고쳐서 저장 → 바뀐 칸만 · 안내 토스트 · 화면에 반영', async () => {
    const { f } = await openInfo();
    fireEvent.change($('#si-ver'), { target: { value: '21c' } });
    fireEvent.click(within($('#mo-sysinfo')).getByRole('button', { name: '저장' }));
    expect(await screen.findByText('시스템 정보를 저장했습니다 — 확정본과 이미 만든 DDL은 당시 값으로 남습니다 · 감사 로그에 기록', { selector: '.toast *' })).toBeTruthy();
    expect(sentOf(f, 'PATCH', '/api/v1/systems/ERP')[0]!.body).toEqual({ dbmsVersion: '21c' });
    await waitFor(() => expect($<HTMLInputElement>('#sys-ver').value).toBe('21c · ERP'));
  });
  it('[BH-settings-070] 그사이 다른 탭이 같은 이름(409) → ‘다른 탭에서 같은 이름을 먼저 썼습니다 — 다시 열어 확인하세요’', async () => {
    const { f } = await openInfo();
    f.queue.updateSystem = [{ status: 409, body: { code: 'CONFLICT_DUPLICATE', message: 'x. y. z', field: 'name' } }];
    fireEvent.change($('#si-name'), { target: { value: '새이름' } });
    fireEvent.click(within($('#mo-sysinfo')).getByRole('button', { name: '저장' }));
    expect(await screen.findByText('다른 탭에서 같은 이름을 먼저 썼습니다 — 다시 열어 확인하세요', { selector: '.toast *' })).toBeTruthy();
  });
  it('세션 만료(401) → 로그인으로', async () => {
    const { f } = await openInfo();
    f.queue.updateSystem = [{ status: 401, body: { code: 'SESSION_EXPIRED', message: 'x' } }];
    fireEvent.change($('#si-ver'), { target: { value: '21c' } });
    fireEvent.click(within($('#mo-sysinfo')).getByRole('button', { name: '저장' }));
    await waitFor(() => expect(loc()).toMatch(/^\/login\?.*expired=1/));
  });
  it('시스템 목록 실패 → 실패 문구 + [다시 시도]', async () => {
    const f = fakeCatalog(meOf('tadm'), [ERP]);
    // 시스템 탭의 고르기 목록은 설정 목록(systemLifeList — T-P4-105b)
    f.queue.admin = [{ status: 500, body: { code: 'SERVER_INTERNAL', message: 'x. y. z' } }];
    renderApp('/settings#sys', f.responder);
    fireEvent.click(await screen.findByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(document.querySelector('#sys-pick')).not.toBeNull());
  });
});

describe('수정 1 — 리뷰 지적(TP2405-03 · 04)', () => {
  const tab = (name: string) => screen.getByRole('tab', { name: new RegExp(`^${name}`) });
  it('[TP2405-03] ?tab=users에서 시스템 탭을 누르면 주소 · 활성 탭이 함께 바뀜', async () => {
    const f = fakeCatalog(meOf('tadm'), [ERP, RQMS]);
    renderApp('/settings?tab=users', f.responder);
    await waitFor(() => expect(tab('사용자').getAttribute('aria-selected')).toBe('true'));
    fireEvent.click(tab('시스템'));
    await waitFor(() => expect(tab('시스템').getAttribute('aria-selected')).toBe('true'));
    expect(loc()).toBe('/settings?tab=users');
    expect(hashOf()).toBe('#sys');
    await waitFor(() => expect(document.querySelector('#sys-pick')).not.toBeNull());
    fireEvent.click(tab('사용자'));
    await waitFor(() => expect(tab('사용자').getAttribute('aria-selected')).toBe('true'));
    expect(loc()).toBe('/settings?tab=users');
    expect(hashOf()).toBe('#users');
  });
  it('[TP2405-03] 목업 별칭 #system으로 열면 시스템 탭', async () => {
    await open('/settings#system');
    expect(tab('시스템').getAttribute('aria-selected')).toBe('true');
  });
  it('[TP2405-04][BH-settings-045][BH-settings-048][BH-settings-052] 저장 전 편집값은 탭 · 시스템을 바꿨다 돌아와도 남음', async () => {
    await open();
    fireEvent.change($('#nm-table'), { target: { value: 'T_%(EntityStdName)' } });
    fireEvent.click($('#fin-model-on'));
    expect($('#sb-msg').textContent).toBe('저장하지 않은 변경 2건 · 시스템');
    // 탭 전환 → 돌아옴
    fireEvent.click(tab('사용자'));
    await waitFor(() => expect(document.querySelector('#sys-pick')).toBeNull());
    fireEvent.click(tab('시스템'));
    await waitFor(() => expect(document.querySelector('#nm-table')).not.toBeNull());
    expect($<HTMLInputElement>('#nm-table').value).toBe('T_%(EntityStdName)');
    expect($<HTMLInputElement>('#fin-model-on').checked).toBe(false);
    expect($('#sb-msg').textContent).toBe('저장하지 않은 변경 2건 · 시스템');
    // 시스템 전환 → 다른 시스템은 제 값, 돌아오면 편집값
    fireEvent.change($('#sys-pick'), { target: { value: 'RQMS' } });
    await waitFor(() => expect($<HTMLInputElement>('#nm-table').value).toBe('%(EntityStdName)%(ClassSuffix)'));
    expect($('#setbar').classList.contains('show')).toBe(false);
    fireEvent.change($('#sys-pick'), { target: { value: 'ERP' } });
    await waitFor(() => expect($<HTMLInputElement>('#nm-table').value).toBe('T_%(EntityStdName)'));
    expect($('#sb-msg').textContent).toBe('저장하지 않은 변경 2건 · 시스템');
    // 되돌리면 남긴 값도 지워짐 — 다시 와도 저장값
    fireEvent.click(screen.getByRole('button', { name: '되돌리기' }));
    fireEvent.change($('#sys-pick'), { target: { value: 'RQMS' } });
    fireEvent.change($('#sys-pick'), { target: { value: 'ERP' } });
    await waitFor(() => expect($<HTMLInputElement>('#nm-table').value).toBe('%(EntityStdName)%(ClassSuffix)'));
  });
  it('[TP2405-04] 저장하지 않은 변경이 있는 채 다른 화면으로 → 확인(취소면 머묾, 버리면 이동)', async () => {
    await open();
    fireEvent.change($('#nm-pk'), { target: { value: 'PK_%(TableName)' } });
    fireEvent.click($('#sys-area-add'));
    const dlg = await screen.findByRole('dialog', { name: '저장하지 않은 변경' });
    fireEvent.click(within(dlg).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(loc()).toBe('/settings');
    expect($<HTMLInputElement>('#nm-pk').value).toBe('PK_%(TableName)');
    fireEvent.click($('#sys-area-add'));
    fireEvent.click(within(await screen.findByRole('dialog', { name: '저장하지 않은 변경' })).getByRole('button', { name: '버리고 이동' }));
    await waitFor(() => expect(loc()).toBe('/system?system=ERP'));
  });
});

/** 수정 2 · 3 공용 — 탭 · 홈 링크 · 저장(PATCH) 응답을 늦추는 열기 */
const tab = (name: string) => screen.getByRole('tab', { name: new RegExp(`^${name}`) });
const home = () => document.querySelector<HTMLAnchorElement>('a[href="/"]')!;
/** ERP 저장(PATCH) 응답을 release() 할 때까지 늦춘다 */
const openGated = async () => {
  const f = fakeCatalog(meOf('tadm'), [ERP, RQMS]);
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  renderApp('/settings#sys', (url, init) => (init.method === 'PATCH' && url.includes('/api/v1/systems/ERP') ? gate.then(() => f.responder(url, init)) : f.responder(url, init)));
  await waitFor(() => expect(document.querySelector('#sys-pick')).not.toBeNull());
  return { f, release };
};
const toUsersTab = async () => {
  fireEvent.click(tab('사용자'));
  await waitFor(() => expect(document.querySelector('#sys-pick')).toBeNull());
};
const toSysTab = async () => {
  fireEvent.click(tab('시스템'));
  await waitFor(() => expect(document.querySelector('#nm-pk')).not.toBeNull());
};

describe('수정 2 — 재리뷰 지적(TP2405-R1-01 · 02)', () => {
  it('[TP2405-R1-01] 시스템 탭 편집 → 사용자 탭 → 다른 화면으로 이동하면 확인(취소면 머묾, 버리면 이동) · 창 닫기 확인도 유지', async () => {
    await open();
    expect(unloadBlocked()).toBe(false);
    fireEvent.change($('#nm-pk'), { target: { value: 'PK_%(TableName)' } });
    await toUsersTab();
    expect(unloadBlocked()).toBe(true);
    fireEvent.click(home());
    const dlg = await screen.findByRole('dialog', { name: '저장하지 않은 변경' });
    expect(dlg.textContent).toContain('시스템 설정에 저장하지 않은 변경이 있습니다');
    fireEvent.click(within(dlg).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(loc()).toBe('/settings');
    // 머문 뒤 시스템 탭으로 돌아오면 편집값 그대로
    await toSysTab();
    expect($<HTMLInputElement>('#nm-pk').value).toBe('PK_%(TableName)');
    await toUsersTab();
    fireEvent.click(home());
    fireEvent.click(within(await screen.findByRole('dialog', { name: '저장하지 않은 변경' })).getByRole('button', { name: '버리고 이동' }));
    await waitFor(() => expect(loc()).toBe('/'));
    expect(unloadBlocked()).toBe(false);
  });
  it('[TP2405-R1-01] 초안이 없으면 사용자 탭에서 이동해도 묻지 않음', async () => {
    await open();
    await toUsersTab();
    expect(unloadBlocked()).toBe(false);
    fireEvent.click(home());
    await waitFor(() => expect(loc()).toBe('/'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('[TP2405-R1-02] 저장 응답 전에 탭을 바꿔도 성공하면 초안이 지워짐 — 새로고침 · 이동 확인 없음, 돌아오면 저장값', async () => {
    const { f, release } = await openGated();
    fireEvent.change($('#nm-pk'), { target: { value: 'PK_%(TableName)' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await toUsersTab();
    expect(unloadBlocked()).toBe(true);
    release();
    await waitFor(() => expect(f.systems[0]!.naming.pk).toBe('PK_%(TableName)'));
    await waitFor(() => expect(unloadBlocked()).toBe(false));
    await toSysTab();
    expect($<HTMLInputElement>('#nm-pk').value).toBe('PK_%(TableName)');
    expect($('#setbar').classList.contains('show')).toBe(false);
    await toUsersTab();
    fireEvent.click(home());
    await waitFor(() => expect(loc()).toBe('/'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('[TP2405-R1-02] 저장 응답 전에 시스템을 바꿔도 성공하면 초안이 지워짐', async () => {
    const { f, release } = await openGated();
    fireEvent.change($('#nm-pk'), { target: { value: 'PK_%(TableName)' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    fireEvent.change($('#sys-pick'), { target: { value: 'RQMS' } });
    await waitFor(() => expect($<HTMLInputElement>('#nm-pk').value).toBe(RQMS.naming.pk));
    release();
    await waitFor(() => expect(f.systems[0]!.naming.pk).toBe('PK_%(TableName)'));
    await waitFor(() => expect(unloadBlocked()).toBe(false));
    fireEvent.change($('#sys-pick'), { target: { value: 'ERP' } });
    await waitFor(() => expect($<HTMLInputElement>('#nm-pk').value).toBe('PK_%(TableName)'));
    expect($('#setbar').classList.contains('show')).toBe(false);
  });
  it('[TP2405-R1-02] 요청 중 더 바꾼 편집은 성공 뒤에도 남음(탭을 바꿨다 돌아와도)', async () => {
    const { f, release } = await openGated();
    fireEvent.change($('#nm-pk'), { target: { value: 'PK_%(TableName)' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    fireEvent.click($('#fin-model-on'));
    await toUsersTab();
    release();
    await waitFor(() => expect(f.systems[0]!.naming.pk).toBe('PK_%(TableName)'));
    expect(f.systems[0]!.finalModel).toBe(true);
    expect(unloadBlocked()).toBe(true);
    await toSysTab();
    expect($<HTMLInputElement>('#nm-pk').value).toBe('PK_%(TableName)');
    expect($<HTMLInputElement>('#fin-model-on').checked).toBe(false);
    expect($('#sb-msg').textContent).toBe('저장하지 않은 변경 1건 · 시스템');
  });
});

describe('수정 3 — 재리뷰 2 지적(TP2405-R2-01 · 02) · 초안 상태는 설정 페이지 한 곳', () => {
  const A = ERP.naming.pk;
  const B = 'PK_%(TableName)';
  const C = 'PK2_%(TableName)';
  it('[TP2405-R2-01] A → B 저장 후 응답 전에 A로 되돌리고 탭을 바꾸면 — 성공 뒤에도 마지막 입력 A가 남고 차단 유지', async () => {
    const { f, release } = await openGated();
    fireEvent.change($('#nm-pk'), { target: { value: B } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    fireEvent.change($('#nm-pk'), { target: { value: A } });
    await toUsersTab();
    release();
    await waitFor(() => expect(f.systems[0]!.naming.pk).toBe(B));
    expect(unloadBlocked()).toBe(true);
    await toSysTab();
    expect($<HTMLInputElement>('#nm-pk').value).toBe(A);
    expect($('#sb-msg').textContent).toBe('저장하지 않은 변경 1건 · 시스템');
    await toUsersTab();
    fireEvent.click(home());
    expect(await screen.findByRole('dialog', { name: '저장하지 않은 변경' })).toBeTruthy();
    expect(loc()).toBe('/settings');
  });
  it('[TP2405-R2-01] A → B 저장 후 응답 전에 A로 되돌리면(탭 그대로) — 성공 뒤 A · 변경 1건', async () => {
    const { f, release } = await openGated();
    fireEvent.change($('#nm-pk'), { target: { value: B } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    fireEvent.change($('#nm-pk'), { target: { value: A } });
    expect(unloadBlocked()).toBe(true);
    release();
    await waitFor(() => expect(f.systems[0]!.naming.pk).toBe(B));
    await waitFor(() => expect($('#sb-msg').textContent).toBe('저장하지 않은 변경 1건 · 시스템'));
    expect($<HTMLInputElement>('#nm-pk').value).toBe(A);
    expect(unloadBlocked()).toBe(true);
  });
  it('[TP2405-R2-01] 요청 중 추가 편집(A → B 저장 → C)은 탭을 바꿨다 돌아와도 C로 남음', async () => {
    const { f, release } = await openGated();
    fireEvent.change($('#nm-pk'), { target: { value: B } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    fireEvent.change($('#nm-pk'), { target: { value: C } });
    await toUsersTab();
    release();
    await waitFor(() => expect(f.systems[0]!.naming.pk).toBe(B));
    expect(unloadBlocked()).toBe(true);
    await toSysTab();
    expect($<HTMLInputElement>('#nm-pk').value).toBe(C);
    expect($('#sb-msg').textContent).toBe('저장하지 않은 변경 1건 · 시스템');
  });
  it('[TP2405-R2-02] 저장 요청 중 사용자 탭에서 다른 화면으로 → 확인 창, 저장 성공으로 초안이 0이 되면 창을 닫고 이동을 이어 감', async () => {
    const { f, release } = await openGated();
    fireEvent.change($('#nm-pk'), { target: { value: B } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await toUsersTab();
    fireEvent.click(home());
    expect(await screen.findByRole('dialog', { name: '저장하지 않은 변경' })).toBeTruthy();
    expect(loc()).toBe('/settings');
    release();
    await waitFor(() => expect(loc()).toBe('/'));
    expect(f.systems[0]!.naming.pk).toBe(B);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(unloadBlocked()).toBe(false);
  });
  it('[TP2405-R2-02] 저장 실패면 확인 창은 그대로 · 초안 유지', async () => {
    const { f, release } = await openGated();
    f.queue.updateSystem = [{ status: 403, body: { code: 'FORBIDDEN', message: 'x. y. z' } }];
    fireEvent.change($('#nm-pk'), { target: { value: B } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await toUsersTab();
    fireEvent.click(home());
    const dlg = await screen.findByRole('dialog', { name: '저장하지 않은 변경' });
    release();
    expect(await screen.findByText('Admin만 할 수 있습니다', { selector: '.toast *' })).toBeTruthy();
    expect(screen.getByRole('dialog', { name: '저장하지 않은 변경' })).toBe(dlg);
    expect(loc()).toBe('/settings');
    expect(unloadBlocked()).toBe(true);
    fireEvent.click(within(dlg).getByRole('button', { name: '취소' }));
    await toSysTab();
    expect($<HTMLInputElement>('#nm-pk').value).toBe(B);
    expect($('#sb-msg').textContent).toBe('저장하지 않은 변경 1건 · 시스템');
  });
  it('[TP2405-R2-02] 초안이 남으면(요청 중 추가 편집) 저장 성공 뒤에도 확인 창 유지', async () => {
    const { f, release } = await openGated();
    fireEvent.change($('#nm-pk'), { target: { value: B } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    fireEvent.change($('#nm-pk'), { target: { value: C } });
    await toUsersTab();
    fireEvent.click(home());
    const dlg = await screen.findByRole('dialog', { name: '저장하지 않은 변경' });
    release();
    await waitFor(() => expect(f.systems[0]!.naming.pk).toBe(B));
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.getByRole('dialog', { name: '저장하지 않은 변경' })).toBe(dlg);
    expect(loc()).toBe('/settings');
    expect(unloadBlocked()).toBe(true);
  });
});

describe('수정 4 — 재리뷰 3 지적(TP2405-R3-01) · 막힌 이동은 그려진 최신 차단 상태로 처리', () => {
  const B = 'PK_%(TableName)';
  /** act 안에서 초안이 0이 될 때까지(저장 응답이 처리될 때까지) 기다린다 — act가 끝나기 전이라 라우터의 차단 상태 변화는 아직 그려지지 않는다 */
  const untilDrained = async () => {
    for (let i = 0; i < 100 && unloadBlocked(); i++) await new Promise((r) => setTimeout(r, 10));
    expect(unloadBlocked()).toBe(false);
  };
  /** 처리되지 않은 예외(비동기 저장 흐름의 거부 포함)를 모은다 */
  const catchRejections = () => {
    const errs: unknown[] = [];
    const on = (e: unknown) => errs.push(e);
    process.on('unhandledRejection', on);
    return { errs, off: () => process.off('unhandledRejection', on) };
  };
  it('[TP2405-R3-01] 이동이 막힌 직후(확인 창을 그리기 전) 저장이 성공해도 막힌 이동을 이어 감', async () => {
    const { f, release } = await openGated();
    fireEvent.change($('#nm-pk'), { target: { value: B } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await toUsersTab();
    await act(async () => {
      home().click(); // 라우터는 바로 막는다 — 다시 그리기는 act가 끝난 뒤
      release();
      await untilDrained();
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(loc()).toBe('/settings');
    });
    await waitFor(() => expect(loc()).toBe('/'));
    expect(f.systems[0]!.naming.pk).toBe(B);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(unloadBlocked()).toBe(false);
  });
  it('[TP2405-R3-01] 확인 창 취소 직후(다시 그리기 전) 저장이 성공하면 — 예외 없음 · 이동 없음 · 저장 결과 반영', async () => {
    const { f, release } = await openGated();
    fireEvent.change($('#nm-pk'), { target: { value: B } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await toUsersTab();
    fireEvent.click(home());
    const dlg = await screen.findByRole('dialog', { name: '저장하지 않은 변경' });
    const cancel = within(dlg).getByRole('button', { name: '취소' });
    const rej = catchRejections();
    try {
      await act(async () => {
        cancel.click(); // 라우터는 바로 차단을 푼다 — 다시 그리기는 act가 끝난 뒤
        release();
        await untilDrained();
      });
      await new Promise((r) => setTimeout(r, 50));
      expect(rej.errs).toEqual([]);
    } finally {
      rej.off();
    }
    expect(f.systems[0]!.naming.pk).toBe(B);
    expect(loc()).toBe('/settings');
    expect(screen.queryByRole('dialog')).toBeNull();
    // 저장 결과가 목록 캐시에 반영됨 — 돌아오면 서버 저장값 B, 남은 변경 없음
    await toSysTab();
    expect($<HTMLInputElement>('#nm-pk').value).toBe(B);
    expect($('#sb-msg').textContent).not.toMatch(/저장하지 않은 변경/);
    expect(unloadBlocked()).toBe(false);
  });
});

describe('수정 5 — 계정 정체가 바뀐 뒤 늦게 온 저장 응답(TP2407f-R4-01 · D-056)', () => {
  it('[TP2407f-R4-01][D-056][R-11] 저장 시작 → 계정 정체 바뀜 → 저장 완료 — 이전 계정의 결과를 공유 시스템 목록에 넣지 않음, 시스템 홈에 이전 이름이 한 번도 그려지지 않음', async () => {
    const f = fakeCatalog(meOf('tadm'), [ERP, RQMS], [area({ id: 'a1', name: '인사관리' })]);
    let release = () => {};
    const held = new Promise<void>((r) => (release = r));
    let patchSent = 0;
    const view = renderApp('/settings?sys=RQMS#sys', (url, init) => {
      if ((init.method ?? 'GET') === 'PATCH' && new URL(url, 'http://x').pathname === '/api/v1/systems/RQMS') {
        patchSent += 1;
        return held.then(() => ({ status: 200, body: { ...RQMS, rev: RQMS.rev + 1, naming: { ...RQMS.naming, pk: 'PK_%(TableName)' } } }));
      }
      return f.responder(url, init);
    });
    await waitFor(() => expect($<HTMLInputElement>('#sys-ver')?.value).toBe('16 · RQMS'));
    fireEvent.change($('#nm-pk'), { target: { value: 'PK_%(TableName)' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(patchSent).toBe(1));
    // 다른 탭에서 다른 계정으로 로그인 — 새 계정은 ERP만 본다. 같은 경로에서 나를 다시 확인
    f.me = { ...meOf('tadm'), id: 'other-admin', systems: ['ERP'] };
    f.systems = [ERP];
    void view.queryClient.invalidateQueries({ queryKey: ['auth', 'me'] });
    await waitFor(() => expect(document.body.textContent).not.toContain('요구사항관리'));
    let hit = false;
    const mo = new MutationObserver(() => {
      if ((document.body.textContent ?? '').includes('요구사항관리')) hit = true;
    });
    mo.observe(document.body, { subtree: true, childList: true, characterData: true });
    release();
    await waitFor(() => expect([...document.querySelectorAll('#sys-pick option')].map((o) => o.getAttribute('value'))).toEqual(['ERP']));
    await new Promise((r) => setTimeout(r, 30));
    expect(view.queryClient.getQueryData<Array<{ code: string }>>(['catalog', 'systems'])?.map((s) => s.code)).toEqual(['ERP']);
    view.go('/system');
    await screen.findByRole('heading', { level: 1, name: '통합ERP' });
    mo.disconnect();
    expect(hit).toBe(false);
  });
});

describe('시스템 탭 보임(T-P2-G6F07)', () => {
  it('[ST-R02][SC-41] 시스템 탭 내용 묶음은 켜진 pane(.pane.on) — 공통 CSS .pane{display:none}에 가려 [시스템 등록]을 누를 수 없던 결함', async () => {
    await open();
    const reg = await screen.findByRole('button', { name: /시스템 등록/ });
    const pane = reg.closest('.pane');
    expect(pane?.classList.contains('on')).toBe(true);
    fireEvent.click(reg);
    expect(await screen.findByRole('dialog', { name: '시스템 등록' })).toBeTruthy();
  });
});

describe('T-P4-105 수정 1 — 리뷰 1 지적(TP4105-01 · 02)', () => {
  const until7 = () => new Date(Date.now() + 7 * 86_400_000).toISOString();
  /** 끄기 → 사유 창에 사유 → [확인](PATCH는 release() 할 때까지 대기) */
  const offAndConfirm = async () => {
    const g = await openGated();
    fireEvent.click($('#fin-model-on'));
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    const dlg = await screen.findByRole('dialog', { name: '결재 정책 — 기관 담당자 확인 요청' });
    fireEvent.change(within(dlg).getByRole('textbox'), { target: { value: '시범 운영 기간' } });
    fireEvent.click(within(dlg).getByRole('button', { name: '확인' }));
    await waitFor(() => expect(within(dlg).getByRole('button', { name: '취소' }).hasAttribute('disabled')).toBe(true));
    return { ...g, dlg };
  };
  it('[TP4105-01][BH-settings-052] 확인 요청 응답 전에 다른 탭으로 떠나도 요청 성공이면 끄기는 초안에서 빠짐 — 돌아오면 적용 중 값(켬) · 저장 바 없음', async () => {
    const { f, release } = await offAndConfirm();
    f.queue.updateSystem = [{ status: 200, body: { ...ERP, rev: 4, adminRequest: { id: 'ar1', no: 'AR-1', kind: 'policy_loosen', until: until7() } } }];
    await toUsersTab();
    expect(unloadBlocked()).toBe(true);
    release();
    await waitFor(() => expect(unloadBlocked()).toBe(false));
    await toSysTab();
    expect($<HTMLInputElement>('#fin-model-on').checked).toBe(true);
    expect($('#setbar').classList.contains('show')).toBe(false);
  });
  it('[TP4105-01] 응답 전에 떠났다 돌아와 바꾼 명명 템플릿은 요청 성공 뒤에도 남고, 끄기만 적용 중 값으로', async () => {
    const { f, release } = await offAndConfirm();
    f.queue.updateSystem = [{ status: 200, body: { ...ERP, rev: 4, adminRequest: { id: 'ar1', no: 'AR-1', kind: 'policy_loosen', until: until7() } } }];
    await toUsersTab();
    await toSysTab();
    expect($<HTMLInputElement>('#fin-model-on').checked).toBe(false);
    fireEvent.change($('#nm-pk'), { target: { value: 'PK_%(TableName)' } });
    release();
    await waitFor(() => expect($<HTMLInputElement>('#fin-model-on').checked).toBe(true));
    expect($<HTMLInputElement>('#nm-pk').value).toBe('PK_%(TableName)');
    await waitFor(() => expect($('#sb-msg').textContent).toBe('저장하지 않은 변경 1건 · 시스템'));
    await toUsersTab();
    await toSysTab();
    expect($<HTMLInputElement>('#fin-model-on').checked).toBe(true);
    expect($<HTMLInputElement>('#nm-pk').value).toBe('PK_%(TableName)');
  });
  it('[TP4105-01][BH-settings-044] 응답 전에 떠났고 409 no_confirmer면 끄기는 초안에서 빠짐', async () => {
    const { f, release } = await offAndConfirm();
    f.queue.updateSystem = [{ status: 409, body: { code: 'CONFLICT_STATE', message: 'x', detail: { reason: 'no_confirmer' } } }];
    await toUsersTab();
    release();
    await waitFor(() => expect(unloadBlocked()).toBe(false));
    await toSysTab();
    expect($<HTMLInputElement>('#fin-model-on').checked).toBe(true);
    expect($('#setbar').classList.contains('show')).toBe(false);
  });
  it('[TP4105-02][BH-settings-052] 사유 창 [확인] 뒤 응답을 기다리는 동안 [취소] · Esc로 닫히지 않고 ‘만들지 않았습니다’도 없음', async () => {
    const { f, release, dlg } = await offAndConfirm();
    f.queue.updateSystem = [{ status: 200, body: { ...ERP, rev: 4, adminRequest: { id: 'ar1', no: 'AR-1', kind: 'policy_loosen', until: until7() } } }];
    fireEvent.click(within(dlg).getByRole('button', { name: '취소' }));
    fireEvent.keyDown(dlg, { key: 'Escape' });
    expect(screen.getByRole('dialog', { name: '결재 정책 — 기관 담당자 확인 요청' })).toBeTruthy();
    expect(screen.queryByText(/확인 요청을 만들지 않았습니다/, { selector: '.toast *' })).toBeNull();
    release();
    expect(await screen.findByText('기관 담당자 확인을 요청했습니다 — 확인되면 적용됩니다(7일 안)', { selector: '.toast *' })).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.queryByText(/확인 요청을 만들지 않았습니다/, { selector: '.toast *' })).toBeNull();
  });
});
