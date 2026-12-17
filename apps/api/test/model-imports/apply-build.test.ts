// T-P2-403b 할 일 3 — 새 영역 빌더(buildNewAreaDoc)가 공용 빌더(@neodb/model-doc buildImport)로 옮긴 뒤에도 같은 문서를 만든다(정규화 비교).
// 기준 파일(fixtures/new-area-golden.json)은 옮기기 전 코드로 만든 결과다. F-417 칸(defaultValue · fkCand · xDiff)은 옮긴 뒤 새로 생기므로 빼고 비교하고, 따로 단언한다.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import type { ModelDefDraft, ModelDefPlan } from '@neodb/domain';
import { canonicalize, importStdKey, liveItems } from '@neodb/model-doc';
import type { PlanEntity } from '@neodb/rules';
import { buildNewAreaDoc } from '../../src/model-imports/apply.js';

const GOLDEN = new URL('./fixtures/new-area-golden.json', import.meta.url);
const at = { sheet: 's', row: 1, col: 'A' } as never;
const col = (phys: string, logical: string, o: Partial<{ pk: boolean; required: boolean; len: string; defaultValue: string | null; fkCand: { table: string; column: string | null } | null }> = {}) => ({
  phys, logical, t: 'VARCHAR2', len: o.len ?? '10', scale: null, pk: o.pk ?? false, required: o.required ?? false, defaultValue: o.defaultValue ?? null, desc: null, fkCand: o.fkCand ?? null, at,
});
const draft = {
  ver: 1,
  tables: [
    { phys: 'DEPT_M', logical: '부서', desc: null, logicalAlts: [], descAlts: [], at, columns: [col('DEPT_CD', '부서코드', { pk: true, required: true }), col('DEPT_NM', '부서명', { defaultValue: "'미정'" })] },
    { phys: 'EMP_M', logical: '사원', desc: '사원 기본', logicalAlts: [{ value: '직원', at }], descAlts: [], at, columns: [col('EMP_NO', '사원번호', { pk: true }), col('DEPT_CD', '부서코드', { required: true, fkCand: { table: 'DEPT_M', column: 'DEPT_CD' } }), col('UP_EMP_NO', '상위사원번호'), col('X_NO', '외부번호')] },
    { phys: 'SKIP_M', logical: '건너뜀', desc: null, logicalAlts: [], descAlts: [], at, columns: [col('K', '키', { pk: true })] },
  ],
} as unknown as ModelDefDraft;
const other = '22222222-2222-4222-8222-222222222222';
const rel = (child: string, parentKind: 'file' | 'other', parentPhys: string, cols: [string, string][], o: { area?: string; id?: string } = {}) => ({
  child, parentKind, parentPhys, parentAreaId: o.area ?? null, parentEntityId: o.id ?? null, columns: cols.map(([c, p]) => ({ col: c, parentCol: p })), status: 'new', take: true,
});
const plan = {
  target: 'new_area', areaId: null,
  tables: [{ phys: 'DEPT_M', action: 'add', matches: [], revive: null, reviveChoice: null, issues: [] }, { phys: 'EMP_M', action: 'add', matches: [], revive: null, reviveChoice: null, issues: [] }, { phys: 'SKIP_M', action: 'exclude', matches: [], revive: null, reviveChoice: null, issues: [] }],
  relations: [rel('EMP_M', 'file', 'DEPT_M', [['DEPT_CD', 'DEPT_CD']]), rel('EMP_M', 'file', 'EMP_M', [['UP_EMP_NO', 'EMP_NO']]), rel('EMP_M', 'other', 'EXT_M', [['X_NO', 'X_NO']], { area: other, id: 'e-x' })],
  summary: {},
} as unknown as ModelDefPlan;
const others = new Map<string, PlanEntity>([[`${other}/e-x`, { id: 'e-x', phys: 'EXT_M', name: '외부', desc: '', ref: false, attrs: [{ id: 'x1', phys: 'X_NO', name: '번호', type: 'V', len: 5, scale: null, pk: true, nn: true, desc: '' }] }]]);

/** 정해진 id로 만든 새 영역 문서의 살아 있는 항목 */
function build() {
  let n = 0;
  vi.spyOn(globalThis.crypto, 'randomUUID').mockImplementation(() => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}` as `${string}-${string}-${string}-${string}-${string}`);
  const r = buildNewAreaDoc({ systemCode: 'ERP', areaId: '11111111-1111-4111-8111-111111111111', ver: 1, batchId: 'b1', draft, plan, otherEntities: others });
  const doc = new Y.Doc();
  Y.applyUpdate(doc, r.before);
  Y.applyUpdate(doc, r.update);
  return { live: liveItems(doc), built: r.built };
}
// 옮긴 뒤 새로 생긴 칸은 빼고 비교한다 — F-417(기본값 · FK 후보 · xDiff), T-P5-G6F6(분류 cls · 전체 · 물리 보기 배치 — 아래 시험이 따로 단언)
const F417 = new Set(['defaultValue', 'fkCand', 'xDiff', 'cls']);
const strip = (v: unknown): unknown => (Array.isArray(v) ? v.map(strip) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k]) => !F417.has(k)).map(([k, x]) => [k, k === 'views' ? [] : strip(x)])) : v);

afterEach(() => { vi.restoreAllMocks(); });

describe('새 영역 빌더 — 공용 빌더로 옮긴 뒤 같은 결과(T-P2-403b 할 일 3)', () => {
  it('[F-417][RV-R02] 정해진 id로 만든 문서가 옮기기 전 기준과 정규화 문자열이 같다(F-417 칸 제외) · 만든 id · 수가 같다', () => {
    const { live, built } = build();
    const now = { live: canonicalize(strip(live)), built };
    if (!existsSync(GOLDEN)) writeFileSync(GOLDEN, JSON.stringify(now, null, 1) + '\n'); // 기준을 만들 때 한 번(옮기기 전 코드로)
    const golden = JSON.parse(readFileSync(GOLDEN, 'utf8')) as typeof now;
    expect(now.live).toBe(golden.live);
    expect(now.built).toEqual(golden.built);
  });

  it('[F-417] 새 영역에도 기본값 · FK 후보 · xDiff가 들어간다', () => {
    const { live } = build();
    const emp = live.entities.find((e) => e.phys === 'EMP_M')!;
    expect(emp.xDiff).toEqual({ n: ['직원'], d: [] });
    expect(emp.attrs.find((a) => a.phys === 'DEPT_CD')!.fkCand).toEqual({ table: 'DEPT_M', column: 'DEPT_CD' });
    expect(live.entities.find((e) => e.phys === 'DEPT_M')!.attrs.find((a) => a.phys === 'DEPT_NM')!.defaultValue).toBe("'미정'");
  });

  it('[BH-import-021] 새 영역에 분류(_M → M) · FK 깊이별 배치(목업 import.html 305 ~ 307줄 — 자기 참조 빼고, 다른 영역 부모 참조 사본은 깊이 0) · 표준 상태(std)', () => {
    let n = 0;
    vi.spyOn(globalThis.crypto, 'randomUUID').mockImplementation(() => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}` as `${string}-${string}-${string}-${string}-${string}`);
    const r = buildNewAreaDoc({ systemCode: 'ERP', areaId: '11111111-1111-4111-8111-111111111111', ver: 1, batchId: 'b1', draft, plan, otherEntities: others, std: { [importStdKey('부서코드', 'DEPT_CD')]: { s: 'ok', term: 'T-DEPT-CD' }, [importStdKey('사원번호', 'EMP_NO')]: { s: 'comb' } } });
    const doc = new Y.Doc();
    Y.applyUpdate(doc, r.before);
    Y.applyUpdate(doc, r.update);
    const live = liveItems(doc);
    const id = (phys: string) => live.entities.find((e) => e.phys === phys)!.id;
    expect(live.entities.filter((e) => !e.ref).map((e) => [e.phys, e.cls])).toEqual(expect.arrayContaining([['DEPT_M', 'M'], ['EMP_M', 'M']]));
    const pos = (v: string, phys: string) => live.views.find((x) => x.id === v)!.pos.find((p) => p.entity === id(phys));
    expect([pos('all', 'DEPT_M'), pos('all', 'EXT_M'), pos('all', 'EMP_M')]).toEqual([
      { entity: id('DEPT_M'), x: 60, y: 60 }, { entity: id('EXT_M'), x: 440, y: 60 }, { entity: id('EMP_M'), x: 60, y: 360 },
    ]);
    expect(pos('phys', 'EXT_M')).toEqual({ entity: id('EXT_M'), x: 460, y: 60 });
    const s = (phys: string, col: string) => live.entities.find((e) => e.phys === phys)!.attrs.find((a) => a.phys === col)!.s;
    expect([s('DEPT_M', 'DEPT_CD'), s('EMP_M', 'DEPT_CD'), s('EMP_M', 'EMP_NO')]).toEqual(['ok', 'ok', 'comb']);
    // D-181 — ok는 용어 id를 함께 쓴다(comb는 없음)
    const term = (phys: string, col: string) => live.entities.find((e) => e.phys === phys)!.attrs.find((a) => a.phys === col)!.term;
    expect([term('DEPT_M', 'DEPT_CD'), term('EMP_M', 'DEPT_CD'), term('EMP_M', 'EMP_NO')]).toEqual(['T-DEPT-CD', 'T-DEPT-CD', undefined]);
  });
});
