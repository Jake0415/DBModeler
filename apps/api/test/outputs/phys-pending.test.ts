import { describe, expect, it } from 'vitest';
import { DEFAULT_NAMING_TEMPLATE, defaultCheckPolicy } from '@neodb/domain';
import { ddl, complianceOf, type DdlResult, type ModelCheckModel, type StdAlignTerm } from '@neodb/rules';
import { modelOfBody, type BasisModel } from '../../src/outputs/basis.js';
import { pendingDdl, physicalModel } from '../../src/outputs/phys-pending.js';
import { complianceEntities, complianceInput, compliancePolicy, judgedModel } from '../../src/outputs/outputs.service.js';
import { judgeRowsNow } from '../../src/std-align/std-align-calc.js';

/* T-P3-014b — 작업본 DDL = 마지막 [물리에 반영] 물리 모델(목업 app.js physicalModel 2006줄 · ddl.html 119 ~ 125 · 225 · 268 · 296줄), 준수율 입력(F-599 · F-788 · F-809) */
const at = (id: string, name: string, phys: string, o: Record<string, unknown> = {}) => ({ id, name, phys, type: 'V', len: 10, scale: null, pk: false, nn: false, dom: null, desc: '', ...o });
const ent = (id: string, name: string, phys: string, attrs: unknown[], o: Record<string, unknown> = {}) => ({ id, name, phys, desc: '', ref: null, attrs, ...o });
const rel = (id: string, from: string, to: string, child: string, parent: string) => ({ id, from, to, kind: 'nonid', onDelete: 'none', fk: [{ child, parent }] });
const PHYS = modelOfBody({
  entities: [
    ent('e1', '사원', 'EMP', [at('a1', '사원번호', 'EMP_NO', { pk: true, nn: true }), at('a2', '사원명', 'EMP_NM', { defaultValue: "'X'" })], { uks: [['a2']] }),
    ent('e2', '부서', 'DEPT', [at('b1', '부서번호', 'DEPT_NO', { pk: true, nn: true }), at('b2', '사원번호', 'EMP_NO'), at('b3', '상위사원', 'UP_EMP_NO')]),
    ent('e3', '지울표', 'OLD_T', [at('c1', '번호', 'NO', { pk: true, nn: true }), at('c2', '사원번호', 'EMP_NO')]),
  ],
  relations: [rel('r1', 'e1', 'e2', 'b2', 'a1'), rel('r2', 'e1', 'e3', 'c2', 'a1'), rel('r3', 'e1', 'e2', 'b3', 'a1')],
});
// 논리: e1 이름 · 테이블명 · 길이 바뀜 · 속성 추가 + 설명 고침, e2 그대로(관계 r3 지움), e3 지움(관계 r2도), e4 추가
const LOGICAL = modelOfBody({
  entities: [
    ent('e1', '직원', 'EMPLOYEE', [at('a9', '새칸', 'NEW_COL'), at('a1', '사원번호', 'EMP_NO', { pk: true, nn: true, desc: '고친 설명', s: 'ok', term: 't1' }), at('a2', '직원명', 'EMP_NAME', { len: 50, dom: 'D1' })]),
    ent('e2', '부서', 'DEPT', [at('b1', '부서번호', 'DEPT_NO', { pk: true, nn: true }), at('b2', '사원번호', 'EMP_NO'), at('b3', '상위사원', 'UP_EMP_NO')]),
    ent('e4', '새표', 'NEW_T', [at('d1', '번호', 'NO', { pk: true, nn: true })]),
    ent('rf', '참조표', 'REF_T', [], { ref: { area: 'x', id: 'y' } }),
  ],
  relations: [rel('r1', 'e1', 'e2', 'b2', 'a1'), rel('r9', 'e4', 'e2', 'b1', 'd1')],
});
const draw = (m: BasisModel): DdlResult => ddl({
  model: m, dbms: 'Oracle', schema: 'ERP', types: [{ ab: 'V', name: '문자', arg: 'len', kind: 'char', scope: 'common', status: 'active', description: '' } as never], naming: DEFAULT_NAMING_TEMPLATE,
  opts: { preset: 'create', scope: 'area', comments: true, fk: true }, header: { system: 'ERP', area: '인사', badge: 'v1 작업본', provenance: { kind: 'work', ver: 1, docId: null, snapshotHash: null } },
});

describe('작업본 DDL — 마지막 [물리에 반영] 기준', () => {
  const p = physicalModel(LOGICAL, PHYS);
  it('[BH-ddl-042] 물리 모델 — 논리에서 바꾼 이름 · 테이블명 · 타입 · 추가는 빠지고(반영본 값 · 물리 순서), 설명 · 도메인 · 표준 표시는 지금 값', () => {
    const e1 = p.model.entities.find((e) => e.id === 'e1')!;
    expect([e1.name, e1.phys, e1.attrs.map((a) => a.id)]).toEqual(['사원', 'EMP', ['a1', 'a2']]);
    expect(e1.attrs[0]).toMatchObject({ desc: '고친 설명' });
    expect(e1.attrs[1]).toMatchObject({ name: '사원명', phys: 'EMP_NM', len: 10, dom: 'D1' });
    expect(p.model.entities.map((e) => e.id)).toEqual(['e1', 'e2', 'rf', 'e3']);
    expect(p.model.relations.map((r) => r.id)).toEqual(['r1', 'r2', 'r3']);
    expect([[...p.ghostEntities], [...p.ghostRelations]]).toEqual([['e3'], ['r2', 'r3']]);
    // 반영 전 UK · 기본값은 반영본 것
    expect(e1).toMatchObject({ uks: [['a2']] });
    expect(e1.attrs[1]).toMatchObject({ defaultValue: "'X'" });
    expect(e1.attrs[0]).toMatchObject({ s: 'ok', term: 't1' });
  });

  it('[BH-ddl-042] 머리 주석 — 논리 변경 n건 문장을 첫 줄 다음에, 0건이면 없음', () => {
    const r = pendingDdl(draw(p.model), p, { pending: 7, schema: 'ERP' });
    expect(r.lines[1]).toEqual({ text: '-- 논리 변경 7건이 물리에 반영되지 않았습니다 — 이 DDL에는 빠져 있습니다(마지막 [물리에 반영] 기준)', kind: 'comment' });
    expect(r.text).toBe(r.lines.map((l) => l.text).join('\n'));
    expect(r.lineCount).toBe(r.lines.length);
    const plain = draw(PHYS);
    expect(pendingDdl(plain, physicalModel(PHYS, PHYS), { pending: 0, schema: 'ERP' })).toEqual(plain);
  });

  it('[BH-ddl-044] 논리에서 지운 엔터티 · 관계 — 테이블 주석 · FK 줄 끝에 ‘논리에서 지움 — 물리에 반영 대기’, 남아 있는 관계에는 없음', () => {
    const r = pendingDdl(draw(p.model), p, { pending: 7, schema: 'ERP' });
    const lines = r.lines.map((l) => l.text);
    expect(lines).toContain('-- OLD_T 지울표 · 논리에서 지움 — 물리에 반영 대기(반영하면 이 테이블이 빠집니다)');
    expect(lines).toContain('-- EMP 사원');
    const fk = lines.filter((x) => x.includes('FOREIGN KEY'));
    expect(fk).toHaveLength(3);
    expect(fk.filter((x) => x.endsWith(' -- 논리에서 지움 — 물리에 반영 대기'))).toEqual([expect.stringContaining('(UP_EMP_NO)'), expect.stringContaining('ERP.OLD_T')]);
    expect(fk.find((x) => x.includes('ERP.DEPT') && x.includes('(EMP_NO) REFERENCES'))!.endsWith(';')).toBe(true);
    expect(lines.join('\n')).not.toContain('NEW_T');
  });

  it('[BH-ddl-042] 두 엔터티가 같은 속성 id를 쓰면 기본값은 제 컬럼에만 — 작업본 · 확정본(judgedModel) · 반영본(physicalModel) 모두', () => {
    const m = modelOfBody({ entities: [
      ent('e1', '가', 'T_A', [at('x', '값', 'C_A', { defaultValue: "'A'" })]), ent('e2', '나', 'T_B', [at('x', '값', 'C_B', { defaultValue: "'B'" })]), ent('e3', '다', 'T_C', [at('x', '값', 'C_C')]),
    ], relations: [] });
    for (const x of [m, physicalModel(m, m).model]) {
      const t = draw(judgedModel(x)).text;
      expect(t).toMatch(/C_A +\S+ DEFAULT 'A'/);
      expect(t).toMatch(/C_B +\S+ DEFAULT 'B'/);
      expect(t).not.toMatch(/C_C +\S+ DEFAULT/);
    }
  });
});

const T = (id: string, abbr: string, status: StdAlignTerm['status'] = 'active'): StdAlignTerm => ({ id, kind: 'entity-term', name: id, abbr, domainId: null, ver: 1, status });

describe('[F-809][F-599][F-788] 준수율 입력', () => {
  const pol = compliancePolicy({ code: 'ERP', name: 'ERP', dbms: 'Oracle', dbmsVersion: '', schemaName: 'ERP', namingTemplateId: 'default', namingTemplateVer: 1 });
  it('[F-599] 두 엔터티에 같은 속성 id가 있으면 표시를 어느 쪽에도 쓰지 않는다 · 엔터티별 합도 같은 판정', () => {
    const m = modelOfBody({ entities: [ent('e1', '고객', 'CUST', [at('x', '고객번호', 'CUST_NO', { s: 'ok', term: 't1' })]), ent('e2', '주문', 'ORD', [at('x', '모름', 'UNK')])], relations: [] });
    const i = complianceInput(m);
    expect(complianceOf(i.model, {}, pol, i.entityTerms, { byEnt: i.byEnt })).toMatchObject({ tot: 4, bad: 4 });
    expect(complianceEntities(i, pol).map((e) => [e.entityId, e.bad])).toEqual([['e1', 1], ['e2', 1]]);
  });

  it('[F-809][F-788] 작업본 — 삭제된 용어의 표준 속성 · 없어진 엔터티 용어 · 테이블명 ≠ 엔터티 용어 물리명은 미준수, 사전을 주지 않으면(확정본) 그대로', () => {
    const m = modelOfBody({ entities: [ent('e1', '고객', 'CUST', [at('a', '고객번호', 'CUST_NO', { s: 'ok', term: 't1' })], { term: 'et1' }), ent('e2', '주문', 'ORD', [], { term: 'et2' })], relations: [] });
    const work = complianceInput(m, { gone: new Set(['고객번호']), terms: [T('et1', 'CUSTOMER')] });
    expect(complianceOf(work.model, {}, pol, work.entityTerms, { byEnt: work.byEnt })).toMatchObject({ tot: 3, bad: 3, gone: 2, rate: 0 });
    expect(complianceEntities(work, pol).find((e) => e.entityId === 'e1')!.violations).toEqual([{ entityId: 'e1', attrId: 'a' }]);
    const conf = complianceInput(m);
    expect(complianceOf(conf.model, {}, pol, conf.entityTerms, { byEnt: conf.byEnt })).toMatchObject({ tot: 3, bad: 0, rate: 100 });
  });

  it('[F-788] 연결 엔터티 용어의 준수는 표준 맞추기(worker 투영과 같은 stdJudge)와 같은 답 — 사용 중지 · 삭제 보관 · 없음 = 끊김, 물리명은 대소문자 무시, 같은 용어를 여럿이 써도 따로', () => {
    const E = [['e1', 'CUST_M', 'act'], ['e2', 'cust_m', 'act'], ['e3', 'CUST_D', 'act'], ['e4', 'OLD_M', 'ret'], ['e5', 'DEL_M', 'arc'], ['e6', 'NO_M', 'none']] as const;
    const m = modelOfBody({ entities: E.map(([id, phys, term]) => ent(id, `표${id}`, phys, [], { term })), relations: [] });
    const terms = [T('act', 'CUST_M'), T('ret', 'OLD_M', 'retired'), T('arc', 'DEL_M', 'archived')];
    const rows = judgeRowsNow(judgedModel(m) as unknown as ModelCheckModel, { dict: { entries: [] }, docs: {}, terms }, { policy: defaultCheckPolicy() });
    const i = complianceInput(m, { gone: new Set(), terms });
    for (const [id] of E) {
      const one = complianceOf({ ...i.model, entities: i.model.entities.filter((e) => e.id === id) }, {}, undefined, i.entityTerms, { byEnt: i.byEnt }); // 이름 규칙(정책)을 빼고 용어만 견준다
      expect(one.bad === 0, id).toBe(!rows.some((r) => r.entRow && r.e === id));
    }
    expect(complianceOf(i.model, {}, pol, i.entityTerms, { byEnt: i.byEnt })).toMatchObject({ tot: 6, bad: 5, gone: 3, rule: 1 });
    // 사전을 주지 않으면(확정본) 연결 표시만 본다
    expect(complianceOf(complianceInput(m).model, {})).toMatchObject({ tot: 6, bad: 0 });
  });
});
