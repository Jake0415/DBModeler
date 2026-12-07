import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { DEFAULT_IMPORT_CHOICES, MODEL_DEF_HEADER_SPEC } from '@neodb/domain';
import { liveItems, entitiesMap } from '@neodb/model-doc';
import { checkModelDef, planModelDef, type PlanArea, type PlanEntity, type SheetRows } from '@neodb/rules';
import { AppError } from '../../src/common/errors.js';
import { buildNewAreaDoc } from '../../src/model-imports/apply.js';
import { displayName } from '../../src/model-imports/upload.service.js';
import { keyPath } from '../../src/model-imports/access.js';
import { planChanges } from '../../src/model-imports/model-imports.service.js';
import { parseChoicesUpdate, parseCommit, parseIfMatch, parseIssuesQuery, parseTarget, parseUndo } from '../../src/model-imports/model-imports-input.js';

// T-P2-302 — 입력 검사 · 새 영역 문서 만들기(적용 ㉠) · 계획 차이 목록 · 경로 안전.
const NEW14 = MODEL_DEF_HEADER_SPEC.keys.map((k) => MODEL_DEF_HEADER_SPEC.labels[k]);
const sheet = (rows: string[][]): SheetRows => ({ name: 'S', rows: [{ n: 1, cells: NEW14 }, ...rows.map((cells, i) => ({ n: i + 2, cells }))] });
const code = (f: () => unknown) => { try { f(); return 'ok'; } catch (e) { return e instanceof AppError ? `${(e.getResponse() as { code: string }).code}:${(e.getResponse() as { field?: string }).field ?? ''}` : String(e); } };
const OTHER = 'aaaaaaaa-0000-4000-8000-0000000000aa';

describe('입력 검사', () => {
  it('[RV-R02] 대상 — 기본 new_area · 이름 정리 · 1 ~ 100자, existing_area는 uuid', () => {
    expect(parseTarget({ areaName: '  인사 ' })).toEqual({ target: 'new_area', areaId: null, areaName: '인사' });
    expect(code(() => parseTarget({}))).toBe('VALIDATION_REQUIRED_INPUT:areaName');
    expect(code(() => parseTarget({ areaName: 'x'.repeat(101) }))).toBe('VALIDATION_FORMAT:areaName');
    expect(code(() => parseTarget({ target: 'nope', areaName: 'a' }))).toBe('VALIDATION_FORMAT:target');
    expect(parseTarget({ target: 'existing_area', areaId: OTHER.toUpperCase() })).toEqual({ target: 'existing_area', areaId: OTHER, areaName: null });
    expect(code(() => parseTarget({ target: 'existing_area', areaId: 'x' }))).toBe('VALIDATION_FORMAT:areaId');
  });
  it('[RV-R02] 선택 · 적용 · 취소 · If-Match · 문제 쿼리', () => {
    expect(parseChoicesUpdate({ choices: { skipBlocked: true, asReference: ['A', 'A'], revive: { T: 'new' } } })).toEqual({ target: null, choices: { skipBlocked: true, asReference: ['A'], revive: { T: 'new' } } });
    expect(code(() => parseChoicesUpdate({ choices: { skipBlocked: 1, asReference: [], revive: {} } }))).toBe('VALIDATION_MALFORMED:choices.skipBlocked');
    expect(code(() => parseChoicesUpdate({ choices: { ...DEFAULT_IMPORT_CHOICES }, extra: 1 }))).toBe('VALIDATION_MALFORMED:extra');
    expect(parseChoicesUpdate({ target: 'new_area', areaName: '새', choices: DEFAULT_IMPORT_CHOICES }).target).toEqual({ target: 'new_area', areaId: null, areaName: '새' });
    expect(parseCommit({ planSeq: 0 })).toEqual({ planSeq: 0 });
    expect(code(() => parseCommit({}))).toBe('VALIDATION_REQUIRED_INPUT:planSeq');
    expect(parseUndo({ dryRun: true })).toEqual({ dryRun: true, seq: null, alsoRemove: [] });
    expect(code(() => parseUndo({ dryRun: false }))).toBe('VALIDATION_REQUIRED_INPUT:seq');
    expect(parseUndo({ dryRun: false, seq: 3, alsoRemove: ['x'] })).toEqual({ dryRun: false, seq: 3, alsoRemove: ['x'] });
    expect(parseIfMatch('"7"')).toBe(7);
    expect(code(() => parseIfMatch(undefined))).toBe('VALIDATION_REQUIRED_INPUT:If-Match');
    expect(parseIssuesQuery({ lv: 'warn' })).toMatchObject({ lv: 'warn', limit: 50, cursor: null });
    expect(code(() => parseIssuesQuery({ lv: 'bad' }))).toBe('VALIDATION_MALFORMED:lv');
  });
  it('[RV-R02] 경로 안전 — 표시 이름은 경로를 버리고, 저장 키는 파일 뿌리 밖이면 거부', () => {
    expect(displayName('C:\\Users\\x\\..\\정의서.xlsx')).toBe('정의서.xlsx');
    expect(displayName('../../etc/passwd.xlsx')).toBe('passwd.xlsx');
    expect(keyPath('/data/files', 'uploads/2026/12/a.xlsx').replace(/\\/g, '/')).toMatch(/\/data\/files\/uploads\/2026\/12\/a\.xlsx$/);
    expect(() => keyPath('/data/files', '../x')).toThrow();
  });
});

describe('적용 ㉠ — 새 영역 문서', () => {
  it('[RV-R02] 추가 테이블 · 컬럼(t · len · scale) · imp = 묶음 id · 파일 부모 관계 · 다른 영역 부모 = 참조 엔터티', () => {
    const c = checkModelDef([sheet([
      ['DEPT_M', '부서', '', 'DEPT_CD', '부서코드', 'VARCHAR2', '5', '', 'Y', 'Y'],
      ['EMP_M', '사원', '', 'EMP_NO', '사원번호', 'NUMBER(10,2)', '', '', 'Y', 'Y'],
      ['EMP_M', '사원', '', 'DEPT_CD', '부서코드', 'VARCHAR2', '5', '', '', 'Y', '', '', 'DEPT_M', 'DEPT_CD'],
      ['EMP_M', '사원', '', 'CD', '코드', 'VARCHAR2', '5', '', '', '', '', '', 'CMM_CODE', 'CD'],
    ])]);
    const parent: PlanEntity = { id: 'p1', phys: 'CMM_CODE', name: '공통코드', desc: '', ref: false, attrs: [{ id: 'pa', phys: 'CD', name: '코드', type: 'VARCHAR2', len: 5, scale: null, pk: true, nn: true, desc: '' }] };
    const areas: PlanArea[] = [{ areaId: OTHER, name: '공통', visible: true, working: null, confirmed: { ver: 1, entities: [parent] } }];
    const r = planModelDef({ draft: c.draft, fileIssues: c.issues.map((x, i) => ({ n: i + 1, code: x.code, lv: x.lv, whole: x.whole, tables: x.tables })), target: 'new_area', areaId: null, areas, dbms: 'Oracle', dbmsLabel: 'Oracle', typeNames: [], choices: { ...DEFAULT_IMPORT_CHOICES, asReference: ['CMM_CODE'] } });
    const out = buildNewAreaDoc({ systemCode: 'ERP', areaId: 'area-1', ver: 1, batchId: 'batch-1', draft: c.draft, plan: r.plan, otherEntities: new Map([[`${OTHER}/p1`, parent]]) });
    const doc = new Y.Doc();
    Y.applyUpdate(doc, out.before);
    expect(liveItems(doc).entities).toEqual([]);
    Y.applyUpdate(doc, out.update);
    const live = liveItems(doc);
    const byPhys = Object.fromEntries(live.entities.map((e) => [e.phys, e]));
    expect(Object.keys(byPhys).sort()).toEqual(['CMM_CODE', 'DEPT_M', 'EMP_M']);
    expect(byPhys.EMP_M!.imp).toBe('batch-1');
    expect(byPhys.EMP_M!.attrs[0]).toMatchObject({ phys: 'EMP_NO', type: 'NUMBER', len: 10, scale: 2, pk: true, nn: true, imp: 'batch-1' });
    expect(byPhys.CMM_CODE!.ref).toEqual({ area: OTHER, id: 'p1' });
    expect(live.relations).toHaveLength(2);
    const toDept = live.relations.find((x) => x.from === byPhys.DEPT_M!.id)!;
    expect(toDept).toMatchObject({ to: byPhys.EMP_M!.id, kind: 'nonid', opt: 'must', imp: 'batch-1' });
    expect(toDept.fk).toEqual([{ child: byPhys.EMP_M!.attrs[1]!.id, parent: byPhys.DEPT_M!.attrs[0]!.id }]);
    expect(new Set(out.built.createdIds).size).toBe(out.built.createdIds.length);
    expect(out.built.createdIds).toEqual(expect.arrayContaining([byPhys.EMP_M!.id, toDept.id, byPhys.CMM_CODE!.id]));
    expect(out.built.counts).toEqual({ tables: 2, columns: 4, relations: 2, revived: 0 });
    expect(entitiesMap(doc).size).toBe(3);
  });
});

describe('계획 차이 목록(IMPORT_PLAN_CHANGED detail.changes)', () => {
  it('[RV-R02] 동작 · 일치 대상 · 관계가 바뀐 표를 적는다', () => {
    const c = checkModelDef([sheet([['A_M', '가', '', 'K', '키', 'VARCHAR2', '5', '', 'Y', 'Y'], ['B_M', '나', '', 'K', '키', 'VARCHAR2', '5', '', 'Y', 'Y', '', '', 'A_M', 'K']])]);
    const base = { draft: c.draft, fileIssues: [], target: 'existing_area' as const, areaId: OTHER, dbms: 'Oracle' as const, dbmsLabel: 'Oracle', typeNames: [], choices: DEFAULT_IMPORT_CHOICES };
    const before = planModelDef({ ...base, areas: [{ areaId: OTHER, name: '대상', visible: true, working: { ver: 1, entities: [], deleted: [] }, confirmed: null }] }).plan;
    const after = planModelDef({ ...base, areas: [{ areaId: OTHER, name: '대상', visible: true, working: { ver: 1, entities: [{ id: 'e', phys: 'A_M', name: '가', desc: '', ref: false, attrs: [{ id: 'k', phys: 'K', name: '키', type: 'VARCHAR2', len: 5, scale: null, pk: true, nn: true, desc: '' }] }], deleted: [] }, confirmed: null }] }).plan;
    const ch = planChanges(before, after);
    expect(ch).toContainEqual({ table: 'A_M', before: '추가', after: '건너뜀(이미 있음)', why: '그사이 같은 이름의 엔터티가 생겼습니다' });
    expect(ch.some((x) => x.table === 'B_M' && x.why.includes('A_M'))).toBe(true);
    expect(planChanges(before, before)).toEqual([]);
  });
});
