import { describe, expect, it } from 'vitest';
import { holdPurgeAt, type AreaUse } from '@neodb/domain';
import {
  AREA_LIFE_NEXT, areaBulkOrder, areaBulkPlan, areaBulkRunnable, areaCleanupKind, areaHasHistory, areaLifeGate, areaLifeNext, areaLifePreviewGate, areaLifeState, areaMoveMode, areaRequestGate,
  type AreaLifeGateInput,
} from '../src/index.js';

/** T-P6-101 영역 정리 판정 — 목업 app.js areaUse · areaHasHistory · areaActWhy · archiveArea · restoreArea · deleteArea · purgeExpiredAreas · moveAreaToSystem · copyAreaToSystem, system.html softDelArea · reviveArea · purgeArea · reqWhy · plan */
const NOW = new Date('2026-12-17T03:00:00Z');
const bare: AreaUse = { confirmed: false, docs: 0, review: false, refBy: [], ents: 4 };
const base = (o: Partial<AreaLifeGateInput> = {}): AreaLifeGateInput => ({ exists: true, state: 'live', use: bare, canManage: true, roleChanged: false, now: NOW, purgeAt: null, ...o });
const reason = (d: ReturnType<typeof areaLifeGate>) => d?.reason ?? null;

describe('이력 · 정리 종류 · 옮기기 방식', () => {
  it('이력 = 확정본 · 결재 문서 · 다른 영역의 참조(목업 areaHasHistory) — 결재 중만으로는 이력이 아니다', () => {
    expect(areaHasHistory(bare)).toBe(false);
    expect(areaHasHistory({ ...bare, confirmed: true })).toBe(true);
    expect(areaHasHistory({ ...bare, docs: 1 })).toBe(true);
    expect(areaHasHistory({ ...bare, refBy: ['정산'] })).toBe(true);
    expect(areaHasHistory({ ...bare, review: true })).toBe(false);
  });
  it('정리 종류: 이력 있으면 사용 중지, 없으면 삭제(30일 보관)', () => {
    expect(areaCleanupKind(bare)).toBe('delete');
    expect(areaCleanupKind({ ...bare, refBy: ['정산'] })).toBe('off');
  });
  it('옮기기 방식: 확정본 · 결재 문서가 있으면 복제(참조만 있으면 옮기기 — 목업 moveAreaToSystem)', () => {
    expect(areaMoveMode(bare)).toBe('move');
    expect(areaMoveMode({ ...bare, refBy: ['정산'] })).toBe('move');
    expect(areaMoveMode({ ...bare, confirmed: true })).toBe('clone');
    expect(areaMoveMode({ ...bare, docs: 2 })).toBe('clone');
  });
});

describe('상태 · 전이표', () => {
  it('DB 칸 → 상태: deleted_at이 먼저, 다음 off', () => {
    expect(areaLifeState({ off: false, deletedAt: null })).toBe('live');
    expect(areaLifeState({ off: true, deletedAt: null })).toBe('off');
    expect(areaLifeState({ off: true, deletedAt: new Date() })).toBe('deleted');
  });
  it('전이표', () => {
    expect(AREA_LIFE_NEXT).toEqual({
      live: { off: 'off', delete: 'deleted', move: 'live', clone: 'live' },
      off: { restore: 'live' },
      deleted: { revive: 'live', purge: 'gone', auto_purge: 'gone' },
    });
    expect(areaLifeNext('live', 'off')).toBe('off');
    expect(areaLifeNext('deleted', 'purge')).toBe('gone');
    expect(areaLifeNext('off', 'delete')).toBeNull();
    expect(areaLifeNext('live', 'revive')).toBeNull();
  });
});

describe('areaLifeGate — 실행 직전 판정(X-04)', () => {
  it('순서: 없음 → 권한 바뀜 → Admin 아님 → 결재 중 → 상태', () => {
    expect(reason(areaLifeGate('off', base({ exists: false, canManage: false })))).toBe('not_found');
    expect(reason(areaLifeGate('off', base({ roleChanged: true, canManage: false })))).toBe('role_changed');
    expect(reason(areaLifeGate('off', base({ canManage: false, use: { ...bare, review: true } })))).toBe('no_perm');
    expect(reason(areaLifeGate('off', base({ use: { ...bare, review: true }, state: 'off' })))).toBe('review');
    const d = areaLifeGate('off', base({ canManage: false }))!;
    expect(d).toEqual({ reason: 'no_perm', code: 'FORBIDDEN', msg: '업무 영역 옮기기 · 복제 · 사용 중지 · 삭제는 Admin만 할 수 있습니다' });
  });

  it('사용 중지: 사유 필수 · 1000자까지 · 이력과 상관없음 · 사용 중인 영역만', () => {
    expect(reason(areaLifeGate('off', base({ why: '  ' })))).toBe('why_required');
    expect(reason(areaLifeGate('off', base({ why: 'x'.repeat(1001) })))).toBe('why_too_long');
    expect(areaLifeGate('off', base({ why: '복제함' }))).toBeNull();
    expect(areaLifeGate('off', base({ why: '복제함', use: { ...bare, confirmed: true } }))).toBeNull();
    expect(reason(areaLifeGate('off', base({ why: 'a', state: 'off' })))).toBe('is_off');
    expect(reason(areaLifeGate('off', base({ why: 'a', state: 'deleted' })))).toBe('is_deleted');
  });

  it('삭제(30일 보관): 이력 있으면 막음 · 사유 선택(1000자까지)', () => {
    expect(areaLifeGate('delete', base())).toBeNull();
    expect(areaLifeGate('delete', base({ why: '' }))).toBeNull();
    expect(reason(areaLifeGate('delete', base({ why: 'x'.repeat(1001) })))).toBe('why_too_long');
    expect(reason(areaLifeGate('delete', base({ use: { ...bare, docs: 1 } })))).toBe('has_history');
    expect(reason(areaLifeGate('delete', base({ state: 'off' })))).toBe('is_off');
  });

  it('다시 사용: 사용 중지 상태만 · 결재 중이어도 됨 · 같은 이름 사용 중 영역이 있으면 막음', () => {
    expect(areaLifeGate('restore', base({ state: 'off', use: { ...bare, review: true } }))).toBeNull();
    expect(reason(areaLifeGate('restore', base({ state: 'live' })))).toBe('not_off');
    const d = areaLifeGate('restore', base({ state: 'off', nameTaken: true, name: '주문' }))!;
    expect(d.reason).toBe('name_taken_restore');
    expect(d.msg).toBe('같은 이름 ‘주문’의 업무 영역이 있어 다시 쓸 수 없습니다 — 그 영역 이름을 먼저 바꾸세요');
  });

  it('되살리기: 삭제 상태만 · 예정일이 지났으면 막음 · 이름 겹치면 막음', () => {
    const purgeAt = holdPurgeAt(NOW, 30);
    expect(areaLifeGate('revive', base({ state: 'deleted', purgeAt }))).toBeNull();
    expect(reason(areaLifeGate('revive', base({ state: 'off', purgeAt })))).toBe('not_deleted');
    const ex = areaLifeGate('revive', base({ state: 'deleted', purgeAt: holdPurgeAt(NOW, -1) }))!;
    expect(ex.reason).toBe('expired');
    expect(ex.msg).toBe('보관 기간(30일)이 2026-12-16에 끝나 되살릴 수 없습니다 — 자동 영구 삭제 대상입니다');
    expect(reason(areaLifeGate('revive', base({ state: 'deleted', purgeAt, nameTaken: true })))).toBe('name_taken_revive');
  });

  it('F-1904 · D-196 다시 사용 · 되살리기: 영역의 시스템이 사용 중지 · 삭제면 권한 판정 뒤 막음(system_off · system_deleted) — 시스템 정보가 없거나 켜져 있으면 지금 동작', () => {
    const purgeAt = holdPurgeAt(NOW, 30);
    const off = { name: '주문관리', state: 'off' as const };
    const del = { name: '주문관리', state: 'deleted' as const };
    const r1 = areaLifeGate('restore', base({ state: 'off', system: off }))!;
    expect(r1.reason).toBe('system_off');
    expect(r1.code).toBe('CONFLICT_STATE');
    expect(r1.msg).toBe('시스템 ‘주문관리’이(가) 사용 중지돼 있어 이 영역을 다시 사용할 수 없습니다 — 설정 › 시스템에서 시스템을 먼저 다시 사용하세요');
    const r2 = areaLifeGate('revive', base({ state: 'deleted', purgeAt, system: off }))!;
    expect(r2.reason).toBe('system_off');
    expect(r2.msg).toBe('시스템 ‘주문관리’이(가) 사용 중지돼 있어 이 영역을 되살릴 수 없습니다 — 설정 › 시스템에서 시스템을 먼저 다시 사용하세요');
    expect(areaLifeGate('restore', base({ state: 'off', system: del }))!.msg).toBe('시스템 ‘주문관리’이(가) 삭제(30일 보관)돼 있어 이 영역을 다시 사용할 수 없습니다 — 설정 › 시스템에서 시스템을 먼저 되살리세요');
    const r4 = areaLifeGate('revive', base({ state: 'deleted', purgeAt, system: del }))!;
    expect(r4.reason).toBe('system_deleted');
    expect(r4.msg).toBe('시스템 ‘주문관리’이(가) 삭제(30일 보관)돼 있어 이 영역을 되살릴 수 없습니다 — 설정 › 시스템에서 시스템을 먼저 되살리세요');
    // 권한이 먼저(숨김 · 403 그대로 — BH-system-056)
    expect(reason(areaLifeGate('restore', base({ state: 'off', system: off, canManage: false })))).toBe('no_perm');
    expect(reason(areaLifeGate('revive', base({ state: 'deleted', purgeAt, system: off, roleChanged: true })))).toBe('role_changed');
    // 켜진 시스템 · 정보 없음 = 지금 동작
    expect(areaLifeGate('restore', base({ state: 'off', system: { name: '주문관리', state: 'live' } }))).toBeNull();
    expect(areaLifeGate('revive', base({ state: 'deleted', purgeAt, system: { name: '주문관리', state: 'live' } }))).toBeNull();
    expect(areaLifeGate('restore', base({ state: 'off' }))).toBeNull();
    // 미리보기도 같은 판정
    expect(reason(areaLifePreviewGate('restore', base({ state: 'off', system: off })))).toBe('system_off');
    // 다른 행위는 시스템 상태를 보지 않는다(옮기기 · 사용 중지 등은 기존 판정)
    expect(reason(areaLifeGate('purge', base({ state: 'deleted', purgeAt, system: off })))).toBe('confirm_required');
  });

  it('영구 삭제: 삭제 상태 · 이력 없음 · 결재 중 아님 · 되돌릴 수 없음 확인', () => {
    const purgeAt = holdPurgeAt(NOW, 30);
    expect(reason(areaLifeGate('purge', base({ state: 'deleted', purgeAt })))).toBe('confirm_required');
    expect(areaLifeGate('purge', base({ state: 'deleted', purgeAt, confirm: true }))).toBeNull();
    expect(reason(areaLifeGate('purge', base({ state: 'deleted', purgeAt, confirm: true, use: { ...bare, refBy: ['정산'] } })))).toBe('has_history');
    expect(reason(areaLifeGate('purge', base({ state: 'deleted', purgeAt, confirm: true, use: { ...bare, review: true } })))).toBe('review');
    expect(reason(areaLifeGate('purge', base({ state: 'live', confirm: true })))).toBe('not_deleted');
  });

  it('자동 영구 삭제: 권한 · 역할과 무관(누가 열든) · 예정일 지난 것 · 결재 중 · 이력은 건드리지 않음', () => {
    const past = holdPurgeAt(NOW, -1);
    expect(areaLifeGate('auto_purge', base({ state: 'deleted', purgeAt: past, canManage: false, roleChanged: true }))).toBeNull();
    expect(reason(areaLifeGate('auto_purge', base({ state: 'deleted', purgeAt: holdPurgeAt(NOW, 0) })))).toBe('not_expired');
    expect(reason(areaLifeGate('auto_purge', base({ state: 'deleted', purgeAt: past, use: { ...bare, review: true } })))).toBe('review');
    expect(reason(areaLifeGate('auto_purge', base({ state: 'deleted', purgeAt: past, use: { ...bare, confirmed: true } })))).toBe('has_history');
    expect(reason(areaLifeGate('auto_purge', base({ state: 'live', purgeAt: past })))).toBe('not_deleted');
  });

  it('옮기기: 대상 시스템 · 같은 시스템 · 사용 안 하는 대상 · 이력(→ 복제) · 이름', () => {
    const t = { code: 'ERP', name: '통합ERP', active: true, same: false };
    expect(areaLifeGate('move', base({ target: t }))).toBeNull();
    expect(reason(areaLifeGate('move', base({ target: null })))).toBe('no_target');
    expect(reason(areaLifeGate('move', base({ target: { ...t, same: true } })))).toBe('same_system');
    expect(reason(areaLifeGate('move', base({ target: { ...t, active: false } })))).toBe('target_inactive');
    expect(reason(areaLifeGate('move', base({ target: t, use: { ...bare, confirmed: true } })))).toBe('needs_clone');
    const nt = areaLifeGate('move', base({ target: t, nameTaken: true }))!;
    expect(nt).toEqual({ reason: 'name_taken_move', code: 'CONFLICT_DUPLICATE', msg: '통합ERP에 같은 이름의 업무 영역이 있어 옮길 수 없습니다 — 먼저 [영역 정보 수정]으로 이름을 바꾸세요' });
    expect(reason(areaLifeGate('move', base({ target: t, use: { ...bare, review: true } })))).toBe('review');
  });

  it('복제: 복제본 이름 필수 · 대상에 같은 이름이면 막음 · 이력과 상관없음', () => {
    const t = { code: 'ERP', name: '통합ERP', active: true, same: false };
    expect(areaLifeGate('clone', base({ target: t, cloneName: '주문', use: { ...bare, confirmed: true } }))).toBeNull();
    expect(reason(areaLifeGate('clone', base({ target: t, cloneName: ' ' })))).toBe('name_required');
    expect(reason(areaLifeGate('clone', base({ target: t, cloneName: 'x'.repeat(101) })))).toBe('name_too_long');
    expect(areaLifeGate('clone', base({ target: t, cloneName: '주문', nameTaken: true }))!.msg).toBe('통합ERP에 같은 이름의 업무 영역이 있습니다');
  });
});

describe('areaRequestGate — 모델러의 Admin에게 정리 요청(W-7 · 권한표 변경 없음)', () => {
  const ok = { exists: true, roleChanged: false, canManage: false, modeler: true, canEditArea: true, review: false, admins: 2, why: '안 씀' };
  it('순서: 없음 → 권한 바뀜 → Admin(직접 정리) → 모델러 아님 → 담당 밖 → 결재 중 → 사유 → 받을 Admin', () => {
    expect(areaRequestGate(ok)).toBeNull();
    expect(areaRequestGate({ ...ok, exists: false })?.reason).toBe('not_found');
    expect(areaRequestGate({ ...ok, roleChanged: true })?.reason).toBe('role_changed');
    expect(areaRequestGate({ ...ok, canManage: true, modeler: false, roleChanged: true })?.reason).toBe('role_changed');
    expect(areaRequestGate({ ...ok, canEditArea: false })).toEqual({ reason: 'not_scope', code: 'FORBIDDEN_SCOPE', msg: '내 담당 시스템의 영역만 정리를 요청할 수 있습니다' });
    expect(areaRequestGate({ ...ok, review: true })?.msg).toBe('결재가 진행 중입니다 — 결재함에서 회수한 뒤 요청하세요');
    expect(areaRequestGate({ ...ok, why: '' })?.reason).toBe('why_required');
    expect(areaRequestGate({ ...ok, admins: 0 })?.reason).toBe('no_admin');
  });
  it('[TP6101-04 · BH-system-068] 요청은 Admin이 아닌 모델러만(목업 system.html reqRole = !admin && modeler) — model.edit가 있는 biz 단독 · Admin+모델러 겸임은 거절', () => {
    // biz 단독: 담당 영역에 model.edit가 있어도(권한표 그대로) 모델러가 아니다
    expect(areaRequestGate({ ...ok, modeler: false })).toEqual({ reason: 'not_modeler', code: 'FORBIDDEN', msg: '업무 영역 정리 요청은 담당 시스템 모델러만 보낼 수 있습니다' });
    // Admin(area.manage) — 겸임이어도 요청하지 않고 직접 정리한다
    expect(areaRequestGate({ ...ok, canManage: true })).toEqual({ reason: 'admin_direct', code: 'FORBIDDEN', msg: 'Admin은 요청하지 않고 ⋯ 메뉴에서 직접 정리합니다' });
    expect(areaRequestGate({ ...ok, canManage: true, modeler: false })?.reason).toBe('admin_direct');
    // 모델러 + biz 겸임은 모델러로 본다 · 모델러여도 담당 밖이면 not_scope
    expect(areaRequestGate({ ...ok, modeler: true })).toBeNull();
    expect(areaRequestGate({ ...ok, modeler: true, canEditArea: false })?.reason).toBe('not_scope');
  });
});

describe('[TP6101-05] areaLifePreviewGate — 미리보기(GET)는 권한 · 상태 · 대상 조건만, 사유 · 복제 이름 · 확인 체크는 실행 때', () => {
  const hist: AreaUse = { ...bare, confirmed: true, docs: 2, refBy: ['결제'] };
  it('이력 있는 정상 영역의 정리 미리보기 — kind off, 사유가 없어도 막지 않는다(실행 판정은 why_required)', () => {
    const i = base({ use: hist });
    expect(areaCleanupKind(hist)).toBe('off');
    expect(areaLifePreviewGate('off', i)).toBeNull();
    expect(reason(areaLifeGate('off', i))).toBe('why_required');
    // 권한 · 결재 중 · 상태는 미리보기에서도 막는다
    expect(reason(areaLifePreviewGate('off', { ...i, canManage: false }))).toBe('no_perm');
    expect(reason(areaLifePreviewGate('off', { ...i, use: { ...hist, review: true } }))).toBe('review');
    expect(reason(areaLifePreviewGate('off', { ...i, state: 'off' }))).toBe('is_off');
    // 이력 없는 영역 삭제 미리보기 · 영구 삭제 미리보기(확인 체크는 실행 때)
    expect(areaLifePreviewGate('delete', base())).toBeNull();
    expect(areaLifePreviewGate('purge', base({ state: 'deleted', purgeAt: holdPurgeAt(NOW, 30) }))).toBeNull();
    expect(reason(areaLifeGate('purge', base({ state: 'deleted', purgeAt: holdPurgeAt(NOW, 30) })))).toBe('confirm_required');
  });
  it('이력 있는 영역의 복제 미리보기 — 복제 이름 없이도 막지 않는다(실행 판정은 name_required) · 대상 조건 · 이름 겹침은 본다', () => {
    const t = { code: 'ERP', name: '통합ERP', active: true, same: false };
    const i = base({ use: hist, target: t });
    expect(areaMoveMode(hist)).toBe('clone');
    expect(areaLifePreviewGate('clone', i)).toBeNull();
    expect(reason(areaLifeGate('clone', i))).toBe('name_required');
    expect(reason(areaLifePreviewGate('clone', { ...i, target: null }))).toBe('no_target');
    expect(reason(areaLifePreviewGate('clone', { ...i, target: { ...t, active: false } }))).toBe('target_inactive');
    // TP6101-RR1-02: 복제 미리보기는 이름 겹침으로 막지 않는다(GET에 고친 이름이 없음 — 목업 system.html 210줄 nameHit = !copy) · 실행 판정이 제출 이름으로 본다(254줄)
    expect(areaLifePreviewGate('clone', { ...i, nameTaken: true })).toBeNull();
    expect(reason(areaLifeGate('clone', { ...i, cloneName: '인사', nameTaken: true }))).toBe('name_taken_clone');
    expect(areaLifeGate('clone', { ...i, cloneName: '인사2', nameTaken: false })).toBeNull();
    // 옮기기 미리보기는 이름 겹침으로 막는다(이름을 바꿀 칸 없음)
    expect(reason(areaLifePreviewGate('move', base({ target: t, nameTaken: true })))).toBe('name_taken_move');
    // 옮기기 미리보기는 실행 판정과 같다(입력 칸 없음)
    expect(reason(areaLifePreviewGate('move', i))).toBe('needs_clone');
    expect(areaLifePreviewGate('move', base({ target: t }))).toBeNull();
  });
});

describe('모두 옮기기 · 복제 계획(목업 system.html plan · order)', () => {
  it('순서: 참조되는 영역 먼저(깊이 우선) · 고리는 한 번만 · 목록 밖 참조는 무시', () => {
    expect(areaBulkOrder([{ id: 'a', refsTo: ['b'] }, { id: 'b', refsTo: ['c'] }, { id: 'c', refsTo: [] }])).toEqual(['c', 'b', 'a']);
    expect(areaBulkOrder([{ id: 'a', refsTo: ['b'] }, { id: 'b', refsTo: ['a'] }])).toEqual(['b', 'a']);
    expect(areaBulkOrder([{ id: 'a', refsTo: ['zz'] }, { id: 'b', refsTo: [] }])).toEqual(['a', 'b']);
  });

  it('행: 옮기기 / 복제(확정본 · 결재 이력) / 건너뜀(막는 이유 · 같은 이름 · 이미 복제함)', () => {
    const rows = areaBulkPlan([
      { id: 'a', name: '주문', use: bare, deny: null, nameHit: null, typeChanges: 2, refsKeep: 1, refsLost: 0 },
      { id: 'b', name: '정산', use: { ...bare, confirmed: true }, deny: null, nameHit: null, typeChanges: 0, refsKeep: 0, refsLost: 1 },
      { id: 'c', name: '회원', use: { ...bare, docs: 1 }, deny: null, nameHit: { copiedFromThis: true }, typeChanges: 0, refsKeep: 0, refsLost: 0 },
      { id: 'd', name: '상품', use: bare, deny: { reason: 'review', code: 'LOCK_HELD', msg: '결재가 진행 중입니다 — 결재함에서 회수한 뒤 다시 하세요' }, nameHit: null, typeChanges: 0, refsKeep: 0, refsLost: 0 },
      { id: 'e', name: '배송', use: bare, deny: null, nameHit: { copiedFromThis: false }, typeChanges: 0, refsKeep: 0, refsLost: 0 },
    ], '통합ERP');
    expect(rows.map((r) => [r.order, r.areaId, r.action, r.why, r.skipWhy])).toEqual([
      [1, 'a', 'move', null, null],
      [2, 'b', 'clone', '확정본', null],
      [3, 'c', 'skip', '결재 이력', '통합ERP에 같은 이름 ‘회원’이 있음(이미 복제함)'],
      [4, 'd', 'skip', null, '결재가 진행 중입니다 — 결재함에서 회수한 뒤 다시 하세요'],
      [5, 'e', 'skip', null, '통합ERP에 같은 이름 ‘배송’이 있음'],
    ]);
    expect(rows[0]).toMatchObject({ name: '주문', typeChanges: 2, refsKeep: 1, refsLost: 0 });
    expect(areaBulkRunnable(rows)).toBe(true);
    expect(areaBulkRunnable(rows.filter((r) => r.action === 'skip'))).toBe(false);
  });
});
