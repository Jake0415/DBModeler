import { describe, expect, it, vi } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsMod from 'ajv-formats';
import {
  AREA_BULK_PLAN_CHANGED, AREA_LIFE_DENY, AREA_LIFE_DENY_REASONS, AREA_LIFE_STATES, ERROR_CODES, areaLifeDenyMsg, areaLifeDone, holdLeftText, holdPurgeAt, holdPurgeDate, httpStatusOf,
  type AreaArchive, type AreaLifeDenyReason, type AreaUse,
} from '@neodb/domain';
import { PERM_IDS, areaBulkPlan, areaLifeGate, areaLifePreviewGate, areaRequestGate } from '@neodb/rules';
import { main as checkMain } from '../src/cli/check.js';
import { PACKAGE_ROOT } from '../src/cli/shared.js';

/**
 * T-P6-101 계약① — 업무 영역 정리 조각(contract/fragments/area-life.openapi.json). 202(서버) · 402(화면)가 이어받는다:
 * operation · 권한 · 오류 코드가 rules 판정(areaLifeGate · areaRequestGate)의 막는 이유와 맞는지, 스키마가 domain · rules 함수의 실제 출력을 받아들이는지 본다.
 */
const FILE = resolve(PACKAGE_ROOT, 'contract/fragments/area-life.openapi.json');
const EMPTY_OPEN = resolve(PACKAGE_ROOT, 'test/fixtures/empty.open-operations.json');

type Media = { schema?: { $ref?: string }; example?: unknown; examples?: Record<string, { value: Record<string, unknown> }> };
type Op = {
  operationId: string; description: string; 'x-perm': string; 'x-errors': string[]; parameters?: Array<{ $ref?: string; name?: string; in?: string }>;
  requestBody?: { required: boolean; content: Record<string, Media> }; responses: Record<string, { description: string; content?: Record<string, Media> }>;
};
type Doc = { paths: Record<string, Record<string, Op>>; components: { schemas: Record<string, { enum?: unknown[]; properties?: Record<string, unknown> }> } };
const doc = (existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : { paths: {}, components: { schemas: {} } }) as Doc;
const ops = Object.entries(doc.paths).flatMap(([path, item]) => Object.entries(item).map(([m, o]) => ({ ...o, method: m.toUpperCase(), path })));
const opOf = (id: string) => ops.find((o) => o.operationId === id)!;
const paramsOf = (o: Op) => (o.parameters ?? []).map((p) => (p.$ref ? p.$ref.split('/').pop()! : `${p.in}:${p.name}`));

const ajv = new Ajv2020({ strict: false, allErrors: true });
(addFormatsMod as unknown as (a: Ajv2020) => void)(ajv);
if (existsSync(FILE)) ajv.addSchema({ $id: 'al', components: doc.components });
const valid = (name: string, v: unknown): true | string => {
  const f = ajv.getSchema(`al#/components/schemas/${name}`);
  if (!f) return `스키마 없음 ${name}`;
  return (f(v) as boolean) ? true : JSON.stringify(f.errors);
};

async function apiCheck(): Promise<{ code: number; out: string }> {
  const out: string[] = [];
  const l = vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
  const e = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
  const code = await checkMain([FILE], { openOperationsFile: EMPTY_OPEN });
  l.mockRestore();
  e.mockRestore();
  return { code, out: out.join('\n') };
}

/** operation → 권한 · 경로 · 매개변수 · rules 막는 이유 */
const OPS: Array<{ id: string; route: string; perm: string; params: string[]; reasons: AreaLifeDenyReason[] }> = [
  { id: 'areasArchive', route: 'GET /api/v1/systems/{code}/areas/archive', perm: 'model.view', params: ['SystemCode'], reasons: [] },
  { id: 'areasPurgeExpired', route: 'POST /api/v1/systems/{code}/areas/purge-expired', perm: 'model.view', params: ['SystemCode', 'ActorId'], reasons: [] },
  { id: 'areasCleanupPreview', route: 'GET /api/v1/areas/{areaId}/cleanup', perm: 'area.manage', params: ['AreaId'], reasons: ['not_found'] },
  { id: 'areasCleanup', route: 'POST /api/v1/areas/{areaId}/cleanup', perm: 'area.manage', params: ['AreaId', 'IfMatch', 'ActorId'], reasons: ['not_found', 'role_changed', 'no_perm', 'review', 'is_off', 'is_deleted', 'why_required', 'why_too_long', 'has_history'] },
  { id: 'areasRestore', route: 'POST /api/v1/areas/{areaId}/restore', perm: 'area.manage', params: ['AreaId', 'IfMatch', 'ActorId'], reasons: ['not_found', 'role_changed', 'no_perm', 'not_off', 'name_taken_restore', 'system_off', 'system_deleted'] },
  { id: 'areasRevive', route: 'POST /api/v1/areas/{areaId}/revive', perm: 'area.manage', params: ['AreaId', 'IfMatch', 'ActorId'], reasons: ['not_found', 'role_changed', 'no_perm', 'not_deleted', 'expired', 'name_taken_revive', 'system_off', 'system_deleted'] },
  { id: 'areasPurge', route: 'POST /api/v1/areas/{areaId}/purge', perm: 'area.manage', params: ['AreaId', 'IfMatch', 'ActorId'], reasons: ['not_found', 'role_changed', 'no_perm', 'review', 'not_deleted', 'has_history', 'confirm_required'] },
  { id: 'areasMovePreview', route: 'GET /api/v1/areas/{areaId}/move-preview', perm: 'area.manage', params: ['AreaId', 'query:target'], reasons: ['not_found'] },
  { id: 'areasMove', route: 'POST /api/v1/areas/{areaId}/move', perm: 'area.manage', params: ['AreaId', 'IfMatch', 'ActorId'], reasons: ['not_found', 'role_changed', 'no_perm', 'review', 'is_off', 'is_deleted', 'no_target', 'same_system', 'target_inactive', 'needs_clone', 'name_taken_move'] },
  { id: 'areasClone', route: 'POST /api/v1/areas/{areaId}/clone', perm: 'area.manage', params: ['AreaId', 'IfMatch', 'IdempotencyKey', 'ActorId'], reasons: ['not_found', 'role_changed', 'no_perm', 'review', 'is_off', 'is_deleted', 'no_target', 'same_system', 'target_inactive', 'name_required', 'name_too_long', 'name_taken_clone'] },
  { id: 'areasBulkPlan', route: 'GET /api/v1/systems/{code}/areas/bulk-plan', perm: 'area.manage', params: ['SystemCode', 'query:target'], reasons: ['no_target', 'same_system', 'target_inactive'] },
  { id: 'areasBulkRun', route: 'POST /api/v1/systems/{code}/areas/bulk', perm: 'area.manage', params: ['SystemCode', 'IdempotencyKey', 'ActorId'], reasons: ['role_changed', 'no_perm', 'no_target', 'same_system', 'target_inactive'] },
  { id: 'areasCleanupRequest', route: 'POST /api/v1/areas/{areaId}/cleanup-requests', perm: 'model.edit', params: ['AreaId', 'ActorId'], reasons: ['not_found', 'role_changed', 'admin_direct', 'not_modeler', 'not_scope', 'review_request', 'why_required', 'why_too_long', 'no_admin'] },
];

const NO_HIST: AreaUse = { confirmed: false, docs: 0, review: false, refBy: [], ents: 3 };
const NOW = new Date('2026-12-17T03:00:00Z');

describe('T-P6-101 업무 영역 정리 조각 — 계약 검사 · operation · 권한', () => {
  it('조각이 있고 계약 검사(05 §3)를 통과한다', async () => {
    expect(existsSync(FILE)).toBe(true);
    const r = await apiCheck();
    expect(r.out).toContain('계약 검사 통과');
    expect(r.code).toBe(0);
  });

  it('[BH-system-033 ~ 072 · W-6 · W-7] operation 13개 — 경로 · 권한(이미 있는 권한 — PERMS 변경 없음) · 매개변수', () => {
    expect(ops.map((o) => o.operationId).sort()).toEqual(OPS.map((o) => o.id).sort());
    for (const e of OPS) {
      const o = opOf(e.id);
      expect(`${o.method} ${o.path}`, e.id).toBe(e.route);
      expect(o['x-perm'], e.id).toBe(e.perm);
      expect(PERM_IDS as readonly string[]).toContain(o['x-perm']);
      expect(paramsOf(o), e.id).toEqual(e.params);
    }
  });

  it('[X-04] 막는 이유마다 오류 코드가 x-errors에 있고, 오류 예시의 코드 · HTTP 상태가 맞다(ERROR_CODES 안)', () => {
    for (const e of OPS) {
      const o = opOf(e.id);
      for (const c of o['x-errors']) expect(ERROR_CODES as readonly string[], `${e.id} ${c}`).toContain(c);
      expect(new Set(o['x-errors']).size, e.id).toBe(o['x-errors'].length);
      for (const r of e.reasons) expect(o['x-errors'], `${e.id} ${r}`).toContain(AREA_LIFE_DENY[r].code);
      for (const [st, res] of Object.entries(o.responses).filter(([s]) => /^[45]/.test(s))) {
        for (const [name, ex] of Object.entries(res.content?.['application/json']?.examples ?? {})) {
          const code = String(ex.value.code);
          expect(o['x-errors'], `${e.id} ${st} ${name}`).toContain(code);
          expect(httpStatusOf(code), `${e.id} ${st} ${name}`).toBe(Number(st));
          const reason = (ex.value.detail as { reason?: string } | undefined)?.reason;
          if (reason && (AREA_LIFE_DENY_REASONS as readonly string[]).includes(reason)) {
            expect(e.reasons, `${e.id} ${name}`).toContain(reason);
            expect(AREA_LIFE_DENY[reason as AreaLifeDenyReason].code).toBe(code);
          }
        }
      }
    }
  });

  it('[F-1904 · D-196 · BH-system-055 · 069] 다시 사용 · 되살리기 409 예시에 시스템 사용 중지(system_off) — 문구 = 목업 areaSysOffWhy', () => {
    for (const [id, act] of [['areasRestore', 'restore'], ['areasRevive', 'revive']] as const) {
      const o = opOf(id);
      const ex = Object.values(o.responses['409']?.content?.['application/json']?.examples ?? {}).map((x) => x.value);
      const sys = ex.find((v) => (v.detail as { reason?: string } | undefined)?.reason === 'system_off');
      expect(sys, id).toBeDefined();
      expect(sys!.message, id).toBe(areaLifeDenyMsg('system_off', { system: '인사관리', act }));
      expect(o.description, id).toContain('system_off');
    }
  });

  it('[F-1904 · D-196] 보관함 응답에 영역 시스템 이름 · 상태(화면이 [다시 사용] · [되살리기]를 흐리게 + 이유)', () => {
    const s = doc.components.schemas.AreaArchive as { required?: string[]; properties?: Record<string, unknown> };
    expect(s.required).toContain('system');
    expect(valid('AreaArchive', { off: [], deleted: [], holdDays: 30, system: { name: '인사관리', state: 'off' } })).toBe(true);
    expect(valid('AreaArchive', { off: [], deleted: [], holdDays: 30 })).not.toBe(true);
    expect(valid('AreaArchive', { off: [], deleted: [], holdDays: 30, system: { name: '인사관리', state: 'stopped' } })).not.toBe(true);
  });

  it('쓰기는 409 CONFLICT_STALE_REVISION(If-Match) · SESSION_ACTOR_MISMATCH · SERVER_AUDIT_FAILED를 x-errors에 둔다', () => {
    for (const e of OPS.filter((x) => x.params.includes('IfMatch'))) expect(opOf(e.id)['x-errors'], e.id).toContain('CONFLICT_STALE_REVISION');
    for (const e of OPS.filter((x) => x.params.includes('ActorId'))) {
      expect(opOf(e.id)['x-errors'], e.id).toContain('SESSION_ACTOR_MISMATCH');
      expect(opOf(e.id)['x-errors'], e.id).toContain('SERVER_AUDIT_FAILED');
    }
    expect(opOf('areasBulkRun')['x-errors']).toContain('CONFLICT_STALE_REVISION');
    const plan = opOf('areasBulkRun').responses['409']!.content!['application/json']!.examples!.plan!.value;
    expect(plan).toEqual({ code: AREA_BULK_PLAN_CHANGED.code, message: AREA_BULK_PLAN_CHANGED.msg, detail: { reason: AREA_BULK_PLAN_CHANGED.reason } });
  });
});

describe('T-P6-101 스키마 = domain · rules 출력', () => {
  const S = () => doc.components.schemas;

  it('값 목록 — 상태 · 막는 이유', () => {
    expect(S().AreaLifeState?.enum).toEqual([...AREA_LIFE_STATES]);
    expect(S().AreaLifeDenyReason?.enum).toEqual([...AREA_LIFE_DENY_REASONS]);
  });

  it('[X-04] rules 판정 출력(막힘)이 AreaLifeDeny 스키마를 통과하고, 문구가 목업 그대로', () => {
    const d = areaLifeGate('delete', { exists: true, state: 'live', use: { ...NO_HIST, confirmed: true }, canManage: true, roleChanged: false, now: NOW, purgeAt: null });
    expect(d?.reason).toBe('has_history');
    expect(valid('AreaLifeDeny', d)).toBe(true);
    const r = areaRequestGate({ exists: true, roleChanged: false, canManage: false, modeler: true, canEditArea: true, review: false, admins: 0, why: '안 씀' });
    expect(valid('AreaLifeDeny', r)).toBe(true);
    expect(r!.msg).toBe(areaLifeDenyMsg('no_admin'));
  });

  it('[TP6101-04 · BH-system-068] 정리 요청 — biz 단독(model.edit 있음)은 403 not_modeler, Admin+모델러 겸임은 403 admin_direct, 모델러는 통과(PERMS 그대로)', () => {
    const o = opOf('areasCleanupRequest');
    expect(o['x-perm']).toBe('model.edit');
    const ex = o.responses['403']!.content!['application/json']!.examples!;
    const req = { exists: true, roleChanged: false, canEditArea: true, review: false, admins: 2, why: '안 씀' };
    const biz = areaRequestGate({ ...req, canManage: false, modeler: false });
    const both = areaRequestGate({ ...req, canManage: true, modeler: true });
    expect(ex.notModeler!.value).toEqual({ code: biz!.code, message: biz!.msg, detail: { reason: 'not_modeler' } });
    expect(ex.adminDirect!.value).toEqual({ code: both!.code, message: both!.msg, detail: { reason: 'admin_direct' } });
    expect(areaRequestGate({ ...req, canManage: false, modeler: true })).toBeNull();
    expect(o.description).toContain('Admin이 아닌');
  });

  it('[TP6101-05] 이력 있는 정상 영역의 정리 · 복제 미리보기 — 실제 규칙 출력(areaLifePreviewGate)이 deny null이고 스키마를 통과, 사유 · 이름은 실행 판정', () => {
    const hist: AreaUse = { ...NO_HIST, confirmed: true, docs: 1, refBy: ['결제'] };
    const i = { exists: true, state: 'live' as const, use: hist, canManage: true, roleChanged: false, now: NOW, purgeAt: null };
    const off = areaLifePreviewGate('off', i);
    expect(off).toBeNull();
    expect(valid('AreaCleanupPreview', { areaId: '0b6d2d5e-0000-4000-8000-000000000009', name: '정산', rev: 4, kind: 'off', use: hist, purgeDate: null, deny: off })).toBe(true);
    expect(areaLifeGate('off', i)?.reason).toBe('why_required');
    const t = { code: 'LOG', name: '물류', active: true, same: false };
    const cl = areaLifePreviewGate('clone', { ...i, target: t });
    expect(cl).toBeNull();
    expect(areaLifeGate('clone', { ...i, target: t })?.reason).toBe('name_required');
    // TP6101-RR1-02: 원본 이름이 대상에 있어도 복제 미리보기는 막지 않는다 — 실행(areasClone)이 제출한 이름으로 name_taken_clone
    expect(areaLifePreviewGate('clone', { ...i, target: t, nameTaken: true })).toBeNull();
    expect(areaLifeGate('clone', { ...i, target: t, cloneName: '정산', nameTaken: true })?.reason).toBe('name_taken_clone');
    expect(opOf('areasMovePreview').description).not.toContain('기본 복제 이름(원본 이름 — 목업 am-name)으로 본다');
    expect(opOf('areasMovePreview').description).toContain('복제 미리보기는 이름 겹침으로 막지 않는다');
    expect(opOf('areasClone').description).toContain('제출한 이름');
    for (const id of ['areasCleanupPreview', 'areasMovePreview']) expect(opOf(id).description, id).toContain('areaLifePreviewGate');
  });

  it('[TP6101-06 · BH-system-037] 변환 불가 타입은 경고 자료 — 미리보기가 typeBlocked를 가진 채 deny null, 이동 계약은 그대로 남기고 옮긴다', () => {
    expect(opOf('areasMovePreview').description).not.toContain('흐리게 + 매핑');
    expect(opOf('areasMovePreview').description).toContain('막지 않는다');
    expect(opOf('areasMove').description).toContain('그대로 남긴다');
    expect(valid('AreaMovePreview', {
      areaId: '0b6d2d5e-0000-4000-8000-000000000003', name: '인사', rev: 3, mode: 'move', cloneWhy: null, targets: [{ code: 'LOG', name: '물류', dbms: 'PostgreSQL' }], target: 'LOG',
      typeChanges: 2, typeBlocked: ['사원.사진 BFILE'], refsIn: [], refsOut: [], refsRelink: [], refsKeep: 0, refsLost: 0, noModeler: false, deny: null,
    })).toBe(true);
  });

  it('[TP6101-07 · FB-7 · F7-04] 단건 이동 — 할당 해제 · 감사 unassign · 대상 복제본으로 참조 다시 잇기, 미리보기는 들어오는 · 나가는 참조를 나눈다', () => {
    const d = opOf('areasMove').description;
    for (const s of ['user_areas', '감사 unassign', '복제본으로 다시 잇는다', 'refsIn', 'refsOut']) expect(d, s).toContain(s);
    const pv = S().AreaMovePreview as { required: string[] };
    expect(pv.required).toEqual(expect.arrayContaining(['refsIn', 'refsOut', 'refsRelink']));
    expect(pv.required).not.toContain('refsCut');
    expect(valid('AreaMoveResult', { areaId: '0b6d2d5e-0000-4000-8000-000000000003', target: 'LOG', converted: 2, relinked: 1, message: 'x' })).not.toBe(true);
    expect(valid('AreaMoveResult', { areaId: '0b6d2d5e-0000-4000-8000-000000000003', target: 'LOG', converted: 2, relinked: 1, unassigned: 2, message: 'x' })).toBe(true);
  });

  it('[BH-system-054 · 067 · 072] 보관함 · 정리 미리보기 · 결과', () => {
    const purgeAt = holdPurgeAt(NOW, 30);
    const archive: AreaArchive = {
      off: [{ id: '0b6d2d5e-0000-4000-8000-000000000001', name: '정산', description: '', systemCode: 'ERP', state: 'off', ver: 2, verState: 'confirmed', why: '업무 종료', at: NOW.toISOString(), byName: '관리자', purgeDate: null, leftText: null, expired: false, rev: 4 }],
      deleted: [{ id: '0b6d2d5e-0000-4000-8000-000000000002', name: '임시', description: '', systemCode: 'ERP', state: 'deleted', ver: 1, verState: 'edit', why: '', at: NOW.toISOString(), byName: null, purgeDate: holdPurgeDate(purgeAt), leftText: holdLeftText(purgeAt, NOW), expired: false, rev: 2 }],
      holdDays: 30,
      system: { name: '통합ERP', state: 'live' },
    };
    expect(valid('AreaArchive', archive)).toBe(true);
    expect(valid('AreaCleanupPreview', { areaId: archive.deleted[0]!.id, name: '임시', rev: 2, kind: 'delete', use: NO_HIST, purgeDate: '2027-01-16', deny: null })).toBe(true);
    expect(valid('AreaLifeResult', { areaId: archive.deleted[0]!.id, name: '임시', state: 'gone', purgeDate: null, rev: null, message: areaLifeDone('purge', { name: '임시' }) })).toBe(true);
    expect(valid('AreaCleanupBody', { kind: 'off', why: '업무 종료' })).toBe(true);
    expect(valid('AreaCleanupBody', { kind: 'off', why: '업무 종료', rev: 3 })).not.toBe(true);
    expect(valid('AreaPurgeBody', { confirm: true })).toBe(true);
    expect(valid('AreaPurgeExpiredResult', { purged: [], count: 2 })).toBe(true);
  });

  it('[BH-system-033 ~ 039 · 057 ~ 063] 옮기기 · 복제 · 모두 처리 계획(rules areaBulkPlan 출력)', () => {
    const rows = areaBulkPlan([
      { id: '0b6d2d5e-0000-4000-8000-000000000003', name: '인사', use: NO_HIST, deny: null, nameHit: null, typeChanges: 2, refsKeep: 1, refsLost: 0 },
      { id: '0b6d2d5e-0000-4000-8000-000000000004', name: '급여', use: { ...NO_HIST, docs: 1 }, deny: null, nameHit: { copiedFromThis: true }, typeChanges: 0, refsKeep: 0, refsLost: 1 },
    ], '물류');
    for (const r of rows) expect(valid('AreaBulkPlanRow', r)).toBe(true);
    expect(valid('AreaBulkPlan', { from: 'ERP', target: 'LOG', rows, owners: [{ id: 'tmod', name: '모델러' }], planHash: 'a'.repeat(64) })).toBe(true);
    expect(valid('AreaBulkBody', { target: 'LOG', planHash: 'a'.repeat(64), owners: true, offOriginals: false })).toBe(true);
    expect(valid('AreaBulkResult', { rows: [{ areaId: rows[0]!.areaId, name: '인사', result: 'ok', text: '옮김', openId: rows[0]!.areaId }], relinked: 1, left: 0 })).toBe(true);
    expect(valid('AreaMoveBody', { target: 'LOG' })).toBe(true);
    expect(valid('AreaCloneBody', { target: 'LOG', name: '급여' })).toBe(true);
    expect(valid('AreaMoveResult', { areaId: rows[0]!.areaId, target: 'LOG', converted: 2, relinked: 1, unassigned: 0, message: areaLifeDone('move', { name: '인사', system: '물류', converted: 2 }) })).toBe(true);
    expect(valid('AreaCloneResult', { areaId: rows[1]!.areaId, cloneId: rows[0]!.areaId, name: '급여', target: 'LOG', converted: 0, relinked: 0, dropped: 1, message: areaLifeDone('clone', { name: '급여', system: '물류' }) })).toBe(true);
    expect(valid('AreaMovePreview', {
      areaId: rows[0]!.areaId, name: '인사', rev: 3, mode: 'move', cloneWhy: null, targets: [{ code: 'LOG', name: '물류', dbms: 'Oracle' }], target: 'LOG',
      typeChanges: 2, typeBlocked: [], refsIn: ['급여'], refsOut: ['공통'], refsRelink: ['코드'], refsKeep: 0, refsLost: 0, noModeler: false, deny: null,
    })).toBe(true);
    expect(valid('AreaRequestBody', { why: '더 쓰지 않음' })).toBe(true);
    expect(valid('AreaRequestResult', { kind: 'off', to: 2, message: '요청을 보냈습니다' })).toBe(true);
  });
});
