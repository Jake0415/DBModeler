import { describe, expect, it } from 'vitest';
import { DEFAULT_LOGICAL_TYPES, type LogicalType } from '@neodb/domain';
import { defaultTypeMap } from '@neodb/rules';
import {
  cloneRefPlan, copiesIn, denyError, denyOf, docPending, moveRefPlan, parseBulkBody, parseCleanupBody, parseCloneBody, parseEmptyBody, parseMoveBody, parsePurgeBody,
  parseRequestBody, parseTargetQuery, planHashOf, requestRoleDeny, typePlan, type AreaNode, type DocEnt, type SysTypes,
} from '../../src/area-life/area-life-plan.js';
import { holdDaysNow, purgeHistoryPolicy } from '../../src/area-life/area-life.service.js';

// T-P6-202 — 업무 영역 정리의 순수 계산(타입 변환 · 참조 계획 · 오류 모양 · 본문 해석 · 설정값)
const T = DEFAULT_LOGICAL_TYPES as readonly LogicalType[];
const sys = (code: string, dbms: string): SysTypes => ({ code, dbms, map: defaultTypeMap(dbms, T) });
const ORA = sys('LIVE', 'Oracle'), PG = sys('DST', 'PostgreSQL'), ORA2 = sys('ORA2', 'Oracle');
const ent = (id: string, attrs: DocEnt['attrs'], ref: DocEnt['ref'] = null): DocEnt => ({ id, name: `엔터티${id}`, ref, attrs });
const at = (id: string, type: string | null, len: number | null = null, scale: number | null = null) => ({ id, name: `속성${id}`, type, len, scale });
const node = (id: string, systemCode: string, o: Partial<AreaNode> = {}): AreaNode => ({ id, name: `영역${id}`, systemCode, off: false, deleted: false, copiedFrom: null, ...o });
const errBody = (e: unknown) => { const x = e as { getStatus(): number; getResponse(): Record<string, unknown> }; return { status: x.getStatus(), ...x.getResponse() }; };

describe('[BH-system-037] 타입 계획 — 대상 DBMS 매핑으로(변환 불가는 경고만)', () => {
  it('Oracle VARCHAR2 · NUMBER → PostgreSQL로 바뀐다 · 같은 DBMS면 바뀌지 않는다 · 참조 엔터티는 건너뛴다', () => {
    const ents = [ent('1', [at('a', 'VARCHAR2', 50), at('b', 'NUMBER', 10, 2), at('c', null)]), ent('2', [at('x', 'VARCHAR2', 9)], { area: 'R', id: 'E' })];
    const p = typePlan(ents, T, ORA, PG);
    expect(p.changes.map((c) => [c.attrId, c.type])).toEqual([['a', 'VARCHAR'], ['b', 'NUMERIC']]);
    expect(p.changes[0]).toMatchObject({ entityId: '1', len: 50 });
    expect(p.blocked).toEqual([]);
    expect(typePlan(ents, T, ORA, ORA2).changes).toEqual([]);
    expect(typePlan(ents, T, ORA, ORA)).toEqual({ changes: [], blocked: [] });
  });

  it('논리 타입 축약은 그대로 두고, 대상에 매핑이 없으면 blocked · 모르는 물리 타입은 그대로', () => {
    const v = T.find((x) => x.ab === 'V')!;
    const noMap: SysTypes = { code: 'NOMAP', dbms: 'PostgreSQL', map: {} };
    const p = typePlan([ent('1', [at('a', v.ab, 10), at('b', 'VARCHAR2', 5), at('c', 'GEOMETRY')])], T, ORA, { ...noMap, map: { [v.ab]: [] } });
    expect(p.changes).toEqual([]);
    expect(p.blocked).toEqual(['엔터티1.속성a V', '엔터티1.속성b VARCHAR2']);
  });
});

describe('[BH-system-037][TP6101-07] 참조 계획', () => {
  const nodes = [node('A', 'LIVE'), node('B', 'LIVE'), node('C', 'LIVE'), node('CB', 'DST', { copiedFrom: 'B' }), node('D', 'DST'), node('X', 'DST', { copiedFrom: 'C', off: true })];
  const ents = [ent('1', []), ent('2', [], { area: 'B', id: 'e' }), ent('3', [], { area: 'C', id: 'e' }), ent('4', [], { area: 'D', id: 'e' }), ent('5', [], { area: 'A', id: 'self' })];
  it('옮기기 — 들어오는(같은 시스템) · 나가는(복제본 있으면 다시 이음, 대상 시스템이면 그대로, 아니면 끊김)', () => {
    const p = moveRefPlan('A', ents, [node('C', 'LIVE'), node('Z', 'OTHER')], nodes, 'DST');
    expect(p.refsIn).toEqual(['영역C']);
    expect(p.refsRelink).toEqual(['영역B']);
    expect(p.refsOut).toEqual(['영역C']); // 사용 중지 복제본(X)은 잇지 않는다
    expect(p.relink).toEqual([{ from: 'B', to: 'CB', toName: '영역CB' }]);
    expect(p.relinkedEnts).toBe(1);
    expect([...copiesIn(nodes, 'DST').keys()]).toEqual(['B']);
  });
  it('복제 — keep(복제본 · 대상 시스템 · 같은 회차) · lost · 뺄 참조', () => {
    expect(cloneRefPlan('A', ents, nodes, 'DST')).toMatchObject({ keep: 2, lost: 1, dropRefsTo: ['C'], relink: [{ from: 'B', to: 'CB' }], relinkedEnts: 1 });
    expect(cloneRefPlan('A', ents, nodes, 'DST', new Set(['C']))).toMatchObject({ keep: 3, lost: 0, dropRefsTo: [] });
  });
});

describe('오류 · 본문 · 지문 · 설정값', () => {
  it('막힘 → { code, message, field?, detail.reason }(domain AREA_LIFE_DENY 상태 코드)', () => {
    expect(errBody(denyOf('why_required'))).toMatchObject({ status: 400, code: 'VALIDATION_REQUIRED_INPUT', message: '사유를 입력하세요', field: 'why', detail: { reason: 'why_required' } });
    expect(errBody(denyOf('review'))).toMatchObject({ status: 409, code: 'LOCK_HELD', detail: { reason: 'review' } });
    expect(errBody(denyError({ reason: 'no_perm', code: 'FORBIDDEN', msg: 'm' }))).toMatchObject({ status: 403, code: 'FORBIDDEN', message: 'm' });
    expect(errBody(docPending())).toMatchObject({ status: 503, code: 'SERVER_UNAVAILABLE', message: '작업본 변경 준비 중 — 잠시 뒤 다시 시도하세요', detail: { reason: 'area_doc_pending' } });
  });

  it('본문 해석 — 모르는 칸 · 형식 틀림은 400 VALIDATION_MALFORMED', () => {
    expect(parseCleanupBody({ kind: 'off', why: 'x' })).toEqual({ kind: 'off', why: 'x' });
    for (const b of [null, [], { kind: 'gone', why: '' }, { kind: 'off' }, { kind: 'off', why: 1 }, { kind: 'off', why: '', extra: 1 }, { kind: 'off', why: 'x'.repeat(4001) }]) {
      expect(() => parseCleanupBody(b), JSON.stringify(b)).toThrow();
    }
    expect(parsePurgeBody({ confirm: false })).toEqual({ confirm: false });
    expect(() => parsePurgeBody({ confirm: 'yes' })).toThrow();
    expect(() => parseEmptyBody(undefined)).not.toThrow();
    expect(() => parseEmptyBody({})).not.toThrow();
    expect(() => parseEmptyBody({ a: 1 })).toThrow();
    expect(parseMoveBody({ target: 'DST' })).toEqual({ target: 'DST' });
    expect(() => parseMoveBody({ target: 'dst' })).toThrow();
    expect(parseCloneBody({ target: 'DST', name: ' 새 ' })).toEqual({ target: 'DST', name: ' 새 ' });
    expect(() => parseCloneBody({ target: 'DST' })).toThrow();
    expect(parseBulkBody({ target: 'DST', planHash: 'a'.repeat(64), owners: true, offOriginals: false })).toMatchObject({ owners: true });
    expect(() => parseBulkBody({ target: 'DST', planHash: 'zz', owners: true, offOriginals: false })).toThrow();
    expect(() => parseBulkBody({ target: 'DST', planHash: 'a'.repeat(64), owners: 1, offOriginals: false })).toThrow();
    expect(parseRequestBody({ why: 'w' })).toEqual({ why: 'w' });
    expect(parseTargetQuery(undefined, false)).toBeNull();
    expect(parseTargetQuery('DST', true)).toBe('DST');
    expect(() => parseTargetQuery(undefined, true)).toThrow();
    expect(() => parseTargetQuery('x', false)).toThrow();
  });

  it('계획 지문 — 같은 입력은 같고 행이 바뀌면 다르다', () => {
    const rows = [{ order: 1, areaId: 'a' }];
    expect(planHashOf('DST', rows)).toMatch(/^[0-9a-f]{64}$/);
    expect(planHashOf('DST', rows)).toBe(planHashOf('DST', [{ order: 1, areaId: 'a' }]));
    expect(planHashOf('DST', rows)).not.toBe(planHashOf('DST2', rows));
  });

  it('[F-1810][TP6202-RR1-03] 계획 지문 — 원본 시스템 · 영역 rev가 다르면 행이 같아도 다르다', () => {
    const rows = [{ order: 1, areaId: 'a' }];
    const base = { system: 3, areas: [['a', 1]] as Array<[string, number]> };
    expect(planHashOf('DST', rows, base)).toBe(planHashOf('DST', rows, { system: 3, areas: [['a', 1]] }));
    expect(planHashOf('DST', rows, base)).not.toBe(planHashOf('DST', rows));
    expect(planHashOf('DST', rows, base)).not.toBe(planHashOf('DST', rows, { system: 4, areas: [['a', 1]] }));
    expect(planHashOf('DST', rows, base)).not.toBe(planHashOf('DST', rows, { system: 3, areas: [['a', 2]] }));
  });

  it('[F-1806][TP6202-07] 정리 요청 역할별 사유 — Admin → 모델러 아님 → 담당 밖 순서, 담당 안 모델러는 null', () => {
    const r = (e: ReturnType<typeof requestRoleDeny>) => (e ? [e.getStatus(), (e.getResponse() as { code: string; detail: { reason: string } }).code, (e.getResponse() as { detail: { reason: string } }).detail.reason] : null);
    expect(r(requestRoleDeny(true, true, true))).toEqual([403, 'FORBIDDEN', 'admin_direct']);
    expect(r(requestRoleDeny(true, false, false))).toEqual([403, 'FORBIDDEN', 'admin_direct']);
    expect(r(requestRoleDeny(false, false, true))).toEqual([403, 'FORBIDDEN', 'not_modeler']);
    expect(r(requestRoleDeny(false, true, true))).toEqual([403, 'FORBIDDEN_SCOPE', 'not_scope']);
    expect(requestRoleDeny(false, true, false)).toBeNull();
  });

  it('[F-903] 보관 일수 — 개발 · 시험만 NEODB_HOLD_DAYS(-1 ~ 30), 운영은 늘 30 · [F-431] 정책은 block만(다른 값은 경고)', () => {
    expect(holdDaysNow({})).toBe(30);
    expect(holdDaysNow({ NEODB_HOLD_DAYS: '-1' })).toBe(-1);
    expect(holdDaysNow({ NEODB_HOLD_DAYS: '-1', NODE_ENV: 'production' })).toBe(30);
    expect(holdDaysNow({ NEODB_HOLD_DAYS: 'x' })).toBe(30);
    const warns: string[] = [];
    expect(purgeHistoryPolicy({}, (m) => warns.push(m))).toBe('block');
    expect(purgeHistoryPolicy({ NEODB_PURGE_HISTORY_POLICY: 'block' }, (m) => warns.push(m))).toBe('block');
    expect(warns).toEqual([]);
    expect(purgeHistoryPolicy({ NEODB_PURGE_HISTORY_POLICY: 'keep_snapshots' }, (m) => warns.push(m))).toBe('block');
    expect(purgeHistoryPolicy({ NEODB_PURGE_HISTORY_POLICY: 'zzz' }, (m) => warns.push(m))).toBe('block');
    expect(warns).toHaveLength(2);
    expect(warns[1]).toContain('모르는 값');
  });
});
