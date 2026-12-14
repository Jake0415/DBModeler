// @vitest-environment jsdom
// 설정 › 권한표 탭(T-P4-105) — 목업 settings.html 148 ~ 160 · 823 ~ 826줄. 표는 @neodb/rules PERMS 한 곳에서 그린다(화면 검사와 같은 데이터).
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { PERMS } from '@neodb/rules';
import { renderApp } from './render';
import { fakeCatalog, sys } from './catalogServer';
import { meOf } from './fixtures';
import { AUDIT_VIEW_TIP, PERM_COLS, VIEW_TIP, permCell, permNote } from '../src/pages/settings/perms/permsRules';

afterEach(() => cleanup());

const ERP = sys({ code: 'ERP', name: '통합ERP' });
const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const loc = () => screen.getByTestId('location').textContent;
const open = async (path = '/settings#perms', who = 'tadm') => {
  renderApp(path, fakeCatalog(meOf(who), [ERP]).responder);
  await waitFor(() => expect(document.querySelector('#perm-tbl')).not.toBeNull());
};
const rowOf = (id: string) => [...document.querySelectorAll<HTMLTableRowElement>('#perm-tbl tbody tr')].find((r) => r.querySelector('.pm-n .mono')?.textContent === id)!;
const cellsOf = (id: string) => [...rowOf(id).querySelectorAll('td')].slice(1, 1 + PERM_COLS.length).map((td) => td.textContent);

describe('탭 · 권한', () => {
  it('[MS-settings-2][BH-settings-142] Admin — 탭 순서 기관 · 시스템 · 사용자 · 역할 · 권한표, #perms로 열림', async () => {
    await open();
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['기관', '시스템', '사용자 · 역할', '권한표']);
    expect(screen.getByRole('tab', { name: '권한표' }).getAttribute('aria-selected')).toBe('true');
  });
  it('[BH-settings-142] 탭을 눌러 열면 주소 해시가 #perms', async () => {
    renderApp('/settings#sys', fakeCatalog(meOf('tadm'), [ERP]).responder);
    await waitFor(() => expect(document.querySelector('#sys-pick')).not.toBeNull());
    expect(document.querySelector('#perm-tbl')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: '권한표' }));
    await waitFor(() => expect(document.querySelector('#perm-tbl')).not.toBeNull());
    expect(screen.getByTestId('location-hash').textContent).toBe('#perms');
  });
  it('[BH-settings-001] settings 권한 없는 역할(모델러 · DA · 기관 담당자 · 감리)은 #perms도 403 — 권한표는 마이페이지 [권한표 보기]로', async () => {
    for (const who of ['tmod', 'tda', 'town', 'taud']) {
      renderApp('/settings#perms', fakeCatalog(meOf(who), [ERP]).responder);
      await waitFor(() => expect(loc()).toBe('/error?code=403&need=Admin&what=%EC%84%A4%EC%A0%95'));
      expect(document.querySelector('#perm-tbl')).toBeNull();
      cleanup();
    }
  });
});

describe('표', () => {
  it('[BH-settings-142] 안내 · 머리(할 수 있는 일 + 역할 6열 + 참고, 역할 칸 가운데) · 영역 묶음 행 · 권한 id', async () => {
    await open();
    expect($('.pm-intro').textContent).toBe(
      '역할은 겹칠 수 있고, 겹치면 할 수 있는 일을 합칩니다. 담당 시스템 범위인 일은 사용자의 담당 시스템에서만 됩니다(‘전체’는 모든 시스템). 역할이 없는 사용자는 조회만 합니다. 이 표는 화면들이 실제로 확인하는 규칙과 같은 데이터에서 그립니다.',
    );
    const th = [...document.querySelectorAll('#perm-tbl thead th')];
    expect(th.map((t) => t.textContent)).toEqual(['할 수 있는 일', '모델러', 'DA', '기관 담당자', 'Admin', '감리', '조회만', '참고']);
    expect(th.slice(1, 7).every((t) => t.classList.contains('pm-r'))).toBe(true);
    const groups = [...document.querySelectorAll('#perm-tbl tr.grp')].map((r) => r.textContent);
    expect(groups).toEqual(['모델', 'DB 카탈로그', '표준 사전', '결재', '관리']);
    // PERMS 한 줄 = 표 한 줄(묶음 행 빼고), 같은 순서
    const ids = [...document.querySelectorAll('#perm-tbl tbody tr:not(.grp) .pm-n .mono')].map((s) => s.textContent);
    expect(ids).toEqual(PERMS.map((p) => p.id));
    expect(rowOf('model.submit').querySelector('.pm-n span')!.textContent).toBe('모델 확정 신청');
  });
  it('[BH-settings-142] 칸 — 전체 · 담당 시스템 · 조회 범위(툴팁) · 없으면 ‘—’(aria-label 없음)', async () => {
    await open();
    expect(cellsOf('model.view')).toEqual(['조회 범위', '조회 범위', '조회 범위', '조회 범위', '조회 범위', '조회 범위']);
    const tip = rowOf('model.view').querySelector('td:nth-child(2) .badge')!;
    expect(tip.getAttribute('title')).toBe('내부는 기관 전체 · 외주 · 감리는 담당 시스템만');
    expect(tip.classList.contains('b-info')).toBe(true);
    // adminAll — Admin만 ‘전체’
    expect(cellsOf('area.create')).toEqual(['담당 시스템', '담당 시스템', '—', '전체', '—', '—']);
    // 영역 관리 — Admin 전체만
    expect(cellsOf('area.manage')).toEqual(['—', '—', '—', '전체', '—', '—']);
    const none = rowOf('area.manage').querySelector('td:nth-child(2)')!;
    expect(none.getAttribute('aria-label')).toBe('없음');
    expect(none.classList.contains('faint')).toBe(true);
    // 내보내기 — 모델러만 담당 시스템, 나머지 조회 범위, 감리 줄 포함
    expect(cellsOf('out.export')).toEqual(['담당 시스템', '조회 범위', '조회 범위', '—', '조회 범위', '—']);
    // 감리 — 감사 로그 보기(감리 단독은 rules auditScopeOf = 좁은 범위 → ‘조회 범위’, 15-rbac §50 · TP4105-03) · 끝난 결재 문서 보기
    expect(cellsOf('audit.view')).toEqual(['—', '전체', '전체', '전체', '조회 범위', '—']);
    expect(cellsOf('appr.viewall')).toEqual(['—', '조회 범위', '조회 범위', '—', '조회 범위', '—']);
    expect(cellsOf('dict.view')).toEqual(['전체', '전체', '전체', '전체', '전체', '전체']);
    expect(rowOf('dict.view').querySelector('td:nth-child(7) .badge')!.classList.contains('b-info')).toBe(false);
  });
  it('[BH-settings-142][R-22] 결재 줄(appr.* 담당 시스템 범위)은 ‘사전 전체’ + ‘모델 담당’ 두 배지', async () => {
    await open();
    const da = rowOf('appr.da').querySelector('td:nth-child(3)')!;
    expect([...da.querySelectorAll('.badge')].map((b) => [b.textContent, b.getAttribute('title'), b.classList.contains('b-info')])).toEqual([
      ['사전 전체', '사전 신청', false],
      ['모델 담당', '모델 확정', true],
    ]);
    expect(cellsOf('appr.final')).toEqual(['—', '—', '사전 전체 모델 담당', '—', '—', '—']);
    // 범위가 담당 시스템이 아닌 결재 줄은 배지 하나
    expect(cellsOf('admin.confirm')).toEqual(['—', '—', '전체', '—', '—', '—']);
  });
  it('[BH-settings-142] 참고 — 회수 · 영역 관리 · 내보내기 · 감리 문구(목업 PERMS note)', async () => {
    await open();
    const note = (id: string) => rowOf(id).lastElementChild!.textContent;
    expect(note('model.submit')).toBe('회수는 신청한 사람만 — 사업 종료 인계 때는 인수자 · DA');
    expect(note('area.manage')).toBe('결재 중인 영역은 회수 뒤 (25)');
    expect(note('out.export')).toBe('모델러는 담당 시스템 · 내려받을 때마다 감사 로그 · 개인정보 컬럼 목록은 DA · 기관 담당자 · 감리만, 사유 (R-14)');
    expect(note('audit.view')).toBe('감리는 기관 관리 기록(설정 · 계정) 빼고 조회 범위 안 (R-12 · R-15)');
    // F-1426(TP4105-05) — 업무 검토 승인자도 최종 승인 불가(15-rbac §2-1 · rules actSelf final: !bizIds)
    expect(note('appr.final')).toBe('사전 신청은 기관 전체, 모델 확정은 담당 시스템만 · 신청자 · 1단계 승인자 · 업무 검토 승인자는 최종 승인할 수 없다');
  });
  it('[BH-settings-142] F-1435(TP4105-R101) 감리 감사 로그 ‘조회 범위’ 배지 — 공통 도움말이 아니라 기록 유형으로 거르는 전용 도움말', async () => {
    await open();
    const badge = rowOf('audit.view').querySelector('td:nth-child(6) .badge')!;
    expect(badge.textContent).toBe('조회 범위');
    expect(badge.getAttribute('title')).toBe(AUDIT_VIEW_TIP);
    expect(AUDIT_VIEW_TIP).not.toBe(VIEW_TIP);
    // F-1457 · D-144 ⑤ — 반려 · 회수로 끝난 문서는 감리 범위가 아니다(‘끝난’이 아니라 ‘승인 완료된’)
    expect(AUDIT_VIEW_TIP).toBe('감리는 기관 관리 기록(설정 · 계정)을 빼고 조회 범위 안의 내려받기 · 공표 · 사전 반영 · 영구 삭제 · 승인 완료된 결재 문서 기록만');
    // 다른 줄의 조회 범위는 공통 도움말 그대로
    expect(rowOf('appr.viewall').querySelector('td:nth-child(6) .badge')!.getAttribute('title')).toBe(VIEW_TIP);
  });
  it('[BH-settings-143][R-02] 표 아래 ‘함께 지키는 규칙’ 네 줄', async () => {
    await open();
    expect($('.pm-list').previousElementSibling!.textContent).toBe('함께 지키는 규칙');
    const li = [...document.querySelectorAll('.pm-list li')].map((l) => l.textContent);
    expect(li).toHaveLength(4);
    expect(li[0]).toBe(
      '자기가 신청한 문서를 DA 역할로 승인하면 자기 승인으로 기록됩니다(설정 › 기관에서 허용한 경우에만 — 비허용이면 다른 결재자가 승인)(역할 겸임 1-3). 허용이어도 자기 승인한 문서는 최종 승인 단계가 붙어 다른 사람이 한 번 더 봅니다.',
    );
    expect(li[1]).toBe('자기 역할과 계정 상태는 스스로 바꿀 수 없고, 마지막 Admin의 Admin 역할은 뺄 수 없습니다.');
    expect(li[2]).toBe('사용 중지된 계정은 아무 권한도 없습니다. 권한을 빼면 그 사람의 열린 세션이 끝납니다.');
    expect(li[3]).toBe('확정 결재 중이거나 확정된 버전은 권한과 상관없이 조회만 됩니다.');
  });
});

describe('permsRules', () => {
  it('permCell — PERMS 역할 · 범위로만(하드코딩 없음)', () => {
    const p = (id: string) => PERMS.find((x) => x.id === id)!;
    expect(permCell(p('model.edit'), 'modeler')).toEqual({ kind: 'one', text: '담당 시스템' });
    expect(permCell(p('model.edit'), 'da')).toEqual({ kind: 'none' });
    expect(permCell(p('settings'), 'admin')).toEqual({ kind: 'one', text: '전체' });
    expect(permCell(p('appr.da'), 'da')).toEqual({ kind: 'appr' });
    expect(permCell(p('model.view'), '_view')).toEqual({ kind: 'one', text: '조회 범위' });
    expect(permCell(p('model.edit'), '_view')).toEqual({ kind: 'none' });
    // 감사 로그 — rules auditScopeOf 판정: 감리 단독 = 좁은 범위(조회 범위), 나머지 허용 역할 = 전체(TP4105-03)
    expect(permCell(p('audit.view'), 'auditor')).toEqual({ kind: 'one', text: '조회 범위', tip: AUDIT_VIEW_TIP });
    expect(permCell(p('audit.view'), 'da')).toEqual({ kind: 'one', text: '전체' });
    expect(permCell(p('audit.view'), 'modeler')).toEqual({ kind: 'none' });
    // 목업 note가 없는 권한은 PERMS note, 둘 다 없으면 빈 글
    expect(permNote(p('model.edit'))).toBe(p('model.edit').note);
    expect(permNote({ ...p('model.edit'), id: 'users', note: undefined })).toBe('자기 역할 · 상태는 바꿀 수 없다 · DA · 기관 담당자 · Admin · 감리 부여는 기관 담당자 확인 (R-03)');
  });
});
