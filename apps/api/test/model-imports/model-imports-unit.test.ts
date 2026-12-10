import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { DEFAULT_IMPORT_CHOICES, MODEL_DEF_HEADER_SPEC } from '@neodb/domain';
import { addEntity, buildImport, createDoc, deleteEntity, liveItems, entitiesMap } from '@neodb/model-doc';
import { checkModelDef, planModelDef, type PlanArea, type PlanEntity, type SheetRows } from '@neodb/rules';
import { AppError } from '../../src/common/errors.js';
import { buildNewAreaDoc } from '../../src/model-imports/apply.js';
import { displayName } from '../../src/model-imports/upload.service.js';
import { keyPath } from '../../src/model-imports/access.js';
import { AREA_DESC_MAX, importedAreaDescription, planChanges, undoRemoveSet } from '../../src/model-imports/model-imports.service.js';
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

describe('[TP2302-R1-03] 가져오기 취소 — 최종 삭제 집합 하나', () => {
  const ent = (id: string, attrs: string[]) => ({ id, name: id, phys: id, desc: '', ref: null, imp: null, attrs: attrs.map((a) => ({ id: a, name: a, phys: a, type: null, len: null, scale: null, pk: false, nn: false, dom: null, desc: '', imp: null })) });
  const live = { entities: [ent('E', ['a1', 'a2', 'a3']), ent('F', ['f1']), ent('OLD', ['o1'])], relations: [{ id: 'r1', from: 'OLD', to: 'E', kind: 'nonid' as const, name: '', card: '0n', opt: 'may', onDelete: 'none', imp: null, fk: [] }], views: [], memos: [] };
  const created = new Set(['E', 'a1', 'a2', 'a3', 'F', 'f1']);
  it('[RV-R02] 같은 엔터티의 속성 둘을 고치고 하나만 함께 지우기 — 고른 속성은 지우고(removed), 고르지 않은 속성과 그 엔터티는 남긴다', () => {
    const r = undoRemoveSet({ created, live, edited: new Set(['a1', 'a2']), alsoRemove: ['a1'] });
    expect([...r.remove].sort()).toEqual(['F', 'a1', 'f1']);
    expect(r.removed('a1')).toBe(true);
    expect(r.removed('a2')).toBe(false);
    expect(r.relations).toBe(0); // E가 남아 OLD → E 관계는 지우지 않는다
  });
  it('[RV-R02] 고친 항목이 없으면 만든 것 전부 · 지우는 엔터티에 이어진 기존 관계 수', () => {
    const r = undoRemoveSet({ created, live, edited: new Set(), alsoRemove: [] });
    expect(r.remove.size).toBe(6);
    expect(r.relations).toBe(1);
  });
  it('[RV-R02] 엔터티를 함께 지우기로 골라도 고르지 않은 고친 속성이 있으면 엔터티는 남고 removed false', () => {
    const r = undoRemoveSet({ created, live, edited: new Set(['E', 'a2']), alsoRemove: ['E'] });
    expect(r.removed('E')).toBe(false);
    expect(r.remove.has('a3')).toBe(false);
  });
  it('[TP2403b-05][F-427] 가져온 엔터티에 동료가 더한 속성(가져오기 밖 · 살아 있음)이 있으면 그 엔터티와 고르지 않은 가져온 속성을 남긴다 — 동료 속성이 함께 사라지지 않게', () => {
    const live2 = { ...live, entities: [ent('E', ['a1', 'a2', 'a3', 'peer']), ent('F', ['f1']), ent('OLD', ['o1'])] };
    const r = undoRemoveSet({ created, live: live2, edited: new Set(), alsoRemove: ['a3'] });
    expect([...r.remove].sort()).toEqual(['F', 'a3', 'f1']); // 고치기 전: E · a1 · a2도 지워져 peer가 부모와 함께 사라졌다
    expect(r.removed('E')).toBe(false);
    expect(r.relations).toBe(0);
  });
  it('[F-648] 확인 창 요약 단위 — 지울 것 = 지울 엔터티 수 · 함께 지워지는 관계 = 지우는 엔터티에 닿은 관계(가져온 관계 포함) 수(목업 import-excel 727 · 733줄 pick.size · goes)', () => {
    const rel = (id: string, from: string, to: string) => ({ id, from, to, kind: 'nonid' as const, name: '', card: '0n', opt: 'may', onDelete: 'none', imp: null, fk: [] });
    const live3 = { ...live, relations: [rel('r1', 'OLD', 'E'), rel('rEF', 'E', 'F'), rel('rFF', 'F', 'E')] };
    const created3 = new Set([...created, 'rEF', 'rFF']);
    const all = undoRemoveSet({ created: created3, live: live3, edited: new Set(), alsoRemove: [] });
    expect(all.entities).toBe(2); // E · F (속성 · 관계 id는 세지 않음)
    expect(all.relations).toBe(3); // 가져온 관계 2 + 기존 OLD → E 1
    // E를 고쳐 남기면 지울 것 = F 하나 · 관계 = F에 닿은 가져온 관계 2(OLD → E는 남는다)
    const keepE = undoRemoveSet({ created: created3, live: live3, edited: new Set(['E']), alsoRemove: [] });
    expect(keepE.entities).toBe(1);
    expect(keepE.relations).toBe(2);
    // 함께 지우기를 고르면 다시 2 · 3
    const both = undoRemoveSet({ created: created3, live: live3, edited: new Set(['E']), alsoRemove: ['E'] });
    expect([both.entities, both.relations]).toEqual([2, 3]);
  });
  it('[TP707g-01] 가져온 두 엔터티를 모두 고쳐 남기면 그 사이 관계(고치지 않음)는 요약에서 세지 않는다(0 · 0 — 목업 727줄 goes) · 실제 삭제 집합은 그대로', () => {
    const rel = (id: string, from: string, to: string) => ({ id, from, to, kind: 'nonid' as const, name: '', card: '0n', opt: 'may', onDelete: 'none', imp: null, fk: [] });
    const live4 = { ...live, relations: [rel('r1', 'OLD', 'E'), rel('rEF', 'E', 'F')] };
    const r = undoRemoveSet({ created: new Set([...created, 'rEF']), live: live4, edited: new Set(['E', 'F']), alsoRemove: [] });
    expect([r.entities, r.relations]).toEqual([0, 0]);
    expect(r.remove.has('rEF')).toBe(true); // removeIds — 지금 동작 그대로(가져온 관계 id는 삭제 집합에 남는다)
  });
});

describe('[BH-import-excel-068][T-P2-302c] 새 영역 설명', () => {
  it('엑셀 ‘<파일 이름>’에서 가져옴 — 목업 문구 그대로', () => {
    expect(importedAreaDescription('정의서.xlsx')).toBe('엑셀 ‘정의서.xlsx’에서 가져옴');
  });
  it('길면 파일 이름을 잘라 최대 길이 안에 맞춘다(글자 단위)', () => {
    const d = importedAreaDescription(`${'가'.repeat(2000)}.xlsx`);
    expect([...d].length).toBe(AREA_DESC_MAX);
    expect(d.startsWith('엑셀 ‘가')).toBe(true);
    expect(d.endsWith('…’에서 가져옴')).toBe(true);
  });
  it('[F-465][TP2302c-02] 자르는 자리가 서로게이트 쌍(😀)이어도 가르지 않는다 — 코드포인트 단위 1000자', () => {
    // 머리 4자 + 꼬리 7자 → 파일 이름 자리 989자, 잘라서 988자 + … — 988번째 글자가 😀이 되게
    const d = importedAreaDescription(`${'a'.repeat(987)}😀${'b'.repeat(30)}.xlsx`);
    expect([...d].length).toBe(AREA_DESC_MAX);
    expect(d).toContain('a😀…’에서 가져옴');
    const lone = (s: string) => [...s].some((ch) => ch.length === 1 && ch.charCodeAt(0) >= 0xd800 && ch.charCodeAt(0) <= 0xdfff);
    expect(lone(d)).toBe(false);
    const e = importedAreaDescription(`${'a'.repeat(988)}😀.xlsx`); // 😀이 자리 밖 — 통째로 빠진다(반쪽이 남지 않음)
    expect([...e].length).toBe(AREA_DESC_MAX);
    expect(lone(e)).toBe(false);
    expect(e).not.toContain('😀');
  });
});

describe('[F-521] 되살린 항목이 든 가져오기 묶음의 취소 — 지금 동작 고정(정책 확인 전, 26 §8-1 · BH-import-excel-097)', () => {
  const col = (phys: string, logical: string, pk = false) => ({ phys, logical, t: 'VARCHAR2', len: '10', scale: null, pk, required: pk, defaultValue: null, desc: null, fkCand: null });
  const table = (phys: string, logical: string, columns: ReturnType<typeof col>[]) => ({ phys, logical, desc: null, logicalAlts: [], descAlts: [], columns });

  it('[F-521][BH-import-excel-097] 지운 엔터티를 되살린(revive · deleted) 가져오기를 취소하면 — 되살린 엔터티 · 그 속성도 삭제 집합에 든다(가져오기가 만든 항목과 똑같이 다시 지움) · 기존 엔터티는 남김', () => {
    const doc = createDoc({ systemCode: 'ERP', area: '11111111-1111-4111-8111-111111111111', ver: 1 });
    addEntity(doc, { id: 'e-keep', name: '회사', phys: 'KEEP_M', attrs: [{ id: 'a-keep', name: '회사코드', phys: 'KEEP_CD', pk: true, nn: true }] });
    addEntity(doc, { id: 'e-old', name: '옛표', phys: 'OLD_M', attrs: [{ id: 'a-old', name: '옛코드', phys: 'OLD_CD', pk: true, nn: true }] });
    deleteEntity(doc, 'e-old', { by: 'u', at: '2026-12-01T00:00:00Z', grp: 'g-old' });
    let n = 0;
    const built = buildImport(doc, {
      batchId: 'b-revive', draft: { tables: [table('OLD_M', '옛표', [col('OLD_CD', '옛코드', true)]), table('NEW_M', '새표', [col('NEW_CD', '새코드', true)])] },
      plan: { tables: [{ phys: 'OLD_M', action: 'revive', revive: { source: 'deleted', entityId: 'e-old' } }, { phys: 'NEW_M', action: 'add', revive: null }], relations: [] },
      otherEntities: {}, reviveEntities: {}, newId: () => `n-${++n}`,
    });
    expect(built.review).toEqual([]);
    expect(built.counts.revived).toBe(1);
    const live = liveItems(doc);
    expect(live.entities.map((e) => e.id).filter((x) => x !== 'e-keep' && x !== 'e-old')).toHaveLength(1);
    expect(live.entities.map((e) => e.id)).toEqual(expect.arrayContaining(['e-keep', 'e-old']));
    const r = undoRemoveSet({ created: new Set(built.createdIds), live, edited: new Set(), alsoRemove: [] });
    // 지금 동작: 되살린 e-old · a-old도 지운다(되살리기 전 ‘지움’ 상태로 돌아감) — 남기는 정책이 정해지면 이 시험을 바꾼다(F-521)
    expect(r.remove.has('e-old')).toBe(true);
    expect(r.remove.has('a-old')).toBe(true);
    expect(r.remove.has('e-keep')).toBe(false);
    expect(r.remove.has('a-keep')).toBe(false);
    expect(r.entities).toBe(2);
  });
});
