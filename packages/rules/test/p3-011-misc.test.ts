import { describe, expect, it } from 'vitest';
import { DEFAULT_IMPORT_CHOICES, DEFAULT_LOGICAL_TYPES, MODEL_DEF_HEADER_SPEC, type Actor, type Dbms, type LogicalType, type TypeMap } from '@neodb/domain';
import {
  checkModelDef, collabCloseReason, defaultTypeRules, globalSearchLike, globalSearchMatches, physArea, physAttrConv, planModelDef, planModelDefCtx, searchVersionOf, systemEditorCount,
  type ModelDefPlanInput, type PlanArea, type PlanAttr, type RulesCtx,
} from '../src/index.js';

/** T-P3-011 — 전체 검색 판정(708) · role-changed(F-804) · 시스템 편집자 수(F-728) · 가져오기 계획 문맥 공용화(F-758) */
const ctx: RulesCtx = { today: '2026-12-11', org: { finalDict: true, finalModel: {} }, users: [], systemOfArea: () => null };
const actor = (o: Partial<Actor> = {}): Actor => ({ id: 'kim', name: '김', roles: ['modeler'], systems: ['HR'], status: 'active', kind: 'in', ...o }) as Actor;

describe('전체 검색 — 일치 규칙', () => {
  it('[BH-_shell-023] 2글자 이하는 앞부분 일치(대소문자 무시) · 3글자 이상은 포함', () => {
    expect(globalSearchMatches('고객', '고객번호')).toBe(true);
    expect(globalSearchMatches('번호', '고객번호')).toBe(false);
    expect(globalSearchMatches('cu', 'CUST_NO')).toBe(true);
    expect(globalSearchMatches('고객번', '신규고객번호')).toBe(true);
    expect(globalSearchMatches('_no', 'CUST_NO')).toBe(true);
    expect(globalSearchMatches('고객', null)).toBe(false);
    expect(globalSearchMatches('  ', '고객')).toBe(false);
  });

  it('[BH-_shell-023] SQL 조건(ILIKE) — 특수문자 % _ \\는 글자 그대로', () => {
    expect(globalSearchLike('고객')).toBe('고객%');
    expect(globalSearchLike(' 고객번 ')).toBe('%고객번%');
    expect(globalSearchLike('A_%')).toBe('%A\\_\\%%');
    expect(globalSearchLike('a\\b')).toBe('%a\\\\b%');
    expect(globalSearchLike('')).toBeNull();
  });

  it('[BH-_shell-022] 모델 — 결재 중 제출본을 볼 수 없으면 마지막 확정본, 확정본도 없으면 그 영역은 빠진다', () => {
    const v = (ver: number, state: 'edit' | 'review' | 'confirmed', seen = true) => ({ ver, state, seen });
    expect(searchVersionOf([v(1, 'confirmed'), v(2, 'edit')])).toBe(2);
    expect(searchVersionOf([v(2, 'review', true), v(1, 'confirmed')])).toBe(2);
    expect(searchVersionOf([v(1, 'confirmed'), v(2, 'review', false)])).toBe(1);
    expect(searchVersionOf([v(1, 'review', false)])).toBeNull();
    expect(searchVersionOf([])).toBeNull();
  });
});

describe('collabCloseReason — 회수와 역할 변경 가르기(F-804)', () => {
  const was = actor({ roles: ['modeler', 'da'] });
  const close = (now: Actor | null, revChanged = true) => collabCloseReason(ctx, { was, now, revChanged, system: 'HR' });

  it('[BH-model-427] 역할이 바뀌었어도 이 시스템을 여전히 편집할 수 있으면 role-changed', () => {
    expect(close(actor({ roles: ['modeler'] }))).toBe('role-changed');
    expect(close(actor({ roles: ['da', 'modeler'], systems: ['HR', 'RQ'] }))).toBe('role-changed');
  });

  it('[BH-model-427] 역할이 그대로인 회수 · 편집 권한이 사라진 변경 · 중지 · 기한 만료 · 없는 계정은 session-revoked', () => {
    expect(close(actor({ roles: ['da', 'modeler'] }))).toBe('session-revoked');
    expect(close(actor({ roles: ['da'] }))).toBe('session-revoked');
    expect(close(actor({ roles: ['modeler'], systems: ['RQ'] }))).toBe('session-revoked');
    expect(close(actor({ roles: ['modeler'], status: 'stopped' }), false)).toBe('session-revoked');
    expect(close(actor({ roles: ['modeler'], until: '2026-12-10' }), false)).toBe('session-revoked');
    expect(close(null)).toBe('session-revoked');
  });

  it('[BH-model-427] 회수 번호가 그대로면 닫지 않는다(다음 판정부터 — 지금 그대로)', () => {
    expect(close(actor({ roles: ['modeler'] }), false)).toBeNull();
  });
});

describe('systemEditorCount — 이 시스템을 편집할 수 있는 사용자 수(F-728)', () => {
  it('[BH-system-014] 담당 범위 · 중지 · 기한을 canUser(model.edit)로 본다', () => {
    const us = [actor(), actor({ id: 'a', systems: ['RQ'] }), actor({ id: 'b', status: 'stopped' }), actor({ id: 'c', until: '2026-12-10' }), actor({ id: 'd', roles: ['da'] }), actor({ id: 'e', roles: ['biz'] })];
    expect(systemEditorCount(ctx, us, 'HR')).toBe(2);
    expect(systemEditorCount(ctx, [], 'HR')).toBe(0);
  });
});

describe('가져오기 계획 문맥(F-758) — 두 앱이 같이 쓰는 순수 계산', () => {
  const dbms: Dbms = 'Oracle';
  const V: LogicalType = DEFAULT_LOGICAL_TYPES.find((t) => t.ab === 'V')!;
  const map: TypeMap = { V: defaultTypeRules(dbms, V) };
  const a = (o: Partial<PlanAttr>): PlanAttr => ({ id: 'a', phys: 'CUST_NO', name: '고객번호', type: 'V', len: 10, scale: null, pk: true, nn: true, desc: '', ...o });
  const area = (): PlanArea => ({ areaId: 'ar', name: '영역', visible: true, working: { ver: 1, entities: [{ id: 'e', phys: 'CUST_M', name: '고객', desc: '', ref: false, attrs: [a({})] }], deleted: [] }, confirmed: null });

  it('[F-758] 논리 타입 축약은 물리 타입 이름으로 · 논리 타입이 아니면 그대로 · 원본은 바꾸지 않는다', () => {
    const conv = physAttrConv([V], { code: 'HR', map }, dbms);
    expect(conv(a({ type: 'NUMBER' }))).toEqual(a({ type: 'NUMBER' }));
    const src = area();
    const got = physArea(src, conv).working!.entities[0]!.attrs[0]!;
    expect(got.type).not.toBe('V');
    expect(got.len).toBe(10);
    expect(src.working!.entities[0]!.attrs[0]!.type).toBe('V');
  });

  it('[F-758] planModelDefCtx는 planModelDef와 같은 계획 — 파일과 다른 점만 원본 속성으로 다시 센다', () => {
    const NEW14 = MODEL_DEF_HEADER_SPEC.keys.map((k) => MODEL_DEF_HEADER_SPEC.labels[k]);
    const c = checkModelDef([{ name: '테이블 설계', rows: [{ n: 1, cells: NEW14 }, { n: 2, cells: ['CUST_M', '고객', '', 'CUST_NO', '고객번호', 'V', '10', '', 'Y', 'Y'] }] }]);
    const input: Omit<ModelDefPlanInput, 'areas'> = {
      draft: c.draft, fileIssues: [], target: 'existing_area', areaId: 'ar', dbms: 'Oracle', dbmsLabel: 'Oracle 19c', typeNames: ['V'], choices: DEFAULT_IMPORT_CHOICES,
    };
    const areas = [area()];
    expect(planModelDefCtx(input, { areas, relAreas: areas })).toEqual(planModelDef({ ...input, areas }));
    // 물리 타입 사본으로 관계를 판정해도 ‘파일과 다른 점’은 원본 타입(V = V)과 견준다
    const relAreas = areas.map((x) => physArea(x, physAttrConv([V], { code: 'HR', map }, dbms)));
    const diffOf = (r: ReturnType<typeof planModelDef>) => r.plan.tables.flatMap((t) => t.matches.map((m) => m.fileDiff));
    expect(diffOf(planModelDefCtx(input, { areas, relAreas }))).toEqual(diffOf(planModelDef({ ...input, areas })));
    expect(diffOf(planModelDef({ ...input, areas: relAreas }))).not.toEqual(diffOf(planModelDef({ ...input, areas })));
  });
});
