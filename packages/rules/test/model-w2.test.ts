import { describe, expect, it } from 'vitest';
import {
  EXPORT_APPENDIX_WHY, LIBRARY_STATE_TEXT, LIB_CHANGED_TOPIC, NOTIFY_TOPICS, OUTBOX_TOPICS, SYSCOL_DROP_WARN, SYSCOL_NOT_NULL_LATER_WARN, TEST_ACCOUNTS, UK_PROBLEM_TEXT, UNMAPPED_REASON_NAME,
  ERRORS, SUBTYPE_PREMISE_TEXT, libChangedBizKey, parseLibChangedPayload, type SubtypePremiseCode,
  type DictCompareChange, type NamingTemplate, type SystemColumnDef,
} from '@neodb/domain';
import {
  actorOf, complianceUnmapped, libChangedNotices, matrixCtx, type RulesCtx,
  attrSecurityEdit, dictCompare, dictComparePoints, dictPointAt, entityLevelOf, entityLibrary, entityTypeOf, exportAppendixEffective, exportAppendixWhy,
  libraryImportBlock, libraryNotifyTargets, libraryUnregisterBlock, setEntityClass, subtypeIssues, subtypePlan, subtypePremise, subtypeSaveBlock, syncDiffGroups, syscolsDdlDelta, syscolsExcl,
  syscolsFor, syscolsUpdateErrors, ukCheck, ukName, type LibraryAreaInput, type W2Entity,
} from '../src/index.js';

/**
 * T-P5-402 W2 판정(33-w2-mockup §3 · 목업 assets/w2.js 규칙 함수를 옮김) — 403 · 404 · 405 · 406 · 301 · 302 · 303이 이 판정을 그대로 쓴다.
 */
const at = (id: string, phys: string, o: Partial<W2Entity['attrs'][number]> = {}) => ({ id, name: id, phys, type: 'VARCHAR2(10)', pk: false, nn: false, ...o });
const sup: W2Entity = { id: 'e1', name: '산출물', phys: 'DLVRBL_M', attrs: [at('a1', 'DLVRBL_ID', { pk: true, nn: true }), at('a2', 'DLVRBL_NM'), at('a3', 'DLVRBL_TYPE_CD')] };
const k1: W2Entity = { id: 'e2', name: '문서산출물', phys: 'DOC_DLVRBL_M', attrs: [at('b1', 'DLVRBL_ID', { pk: true }), at('b2', 'PAGE_CNT')] };
const k2: W2Entity = { id: 'e3', name: '코드산출물', phys: 'CODE_DLVRBL_M', attrs: [at('c1', 'DLVRBL_ID', { pk: true }), at('c2', 'LANG_CD')] };

describe('엔터티 분류 · 단계 · 유형 (LG-R09)', () => {
  it('단계를 정하지 않으면 분류가 정한 단계 — K · M 본질적, A 실용적, 옛 값 · 없음은 null', () => {
    expect(entityLevelOf({ cls: 'K' })).toBe('essential');
    expect(entityLevelOf({ cls: 'M' })).toBe('essential');
    expect(entityLevelOf({ cls: 'A' })).toBe('practical');
    expect(entityLevelOf({ cls: 'A', lv: 'essential' })).toBe('essential');
    expect(entityLevelOf({ cls: '기본' })).toBeNull();
    expect(entityLevelOf({})).toBeNull();
  });
  it('[BH-model-540] 분류를 바꾸면 단계가 따라 바뀐다 — 바뀐 단계만 알린다 · 분류를 비우면 단계는 그대로', () => {
    expect(setEntityClass({ cls: 'K' }, 'A')).toEqual({ cls: 'A', lv: 'practical', levelChanged: 'practical' });
    expect(setEntityClass({ cls: 'K' }, 'M')).toEqual({ cls: 'M', lv: 'essential', levelChanged: null });
    expect(setEntityClass({ cls: 'A', lv: 'practical' }, '')).toEqual({ cls: null, lv: 'practical', levelChanged: null });
  });
  it('유형 — 없거나 모르는 값이면 일반', () => {
    expect(entityTypeOf({})).toBe('normal');
    expect(entityTypeOf({ ty: 'external' })).toBe('external');
    expect(entityTypeOf({ ty: '외부' })).toBe('normal');
  });
});

describe('서브타입 물리 변환 (LG-R08)', () => {
  const E = [sup, k1, k2];
  const def = { kind: 'excl' as const, disc: 'a3', kids: ['e2', 'e3'] };
  /** 전제가 맞는 계획만 — ok가 아니면 시험 실패 */
  const okPlan = (...a: Parameters<typeof subtypePlan>) => {
    const p = subtypePlan(...a);
    if (!p.ok) throw new Error(`전제 위반 ${p.issue.code}`);
    return p;
  };
  it('[BH-model-544] 한 테이블로 합침 — 슈퍼타입 컬럼 + 서브타입 고유 컬럼(PK 제외 · NULL 허용 · 출처)', () => {
    const p = okPlan(sup, def, E, [], 'one');
    expect(p.warn).toBe('');
    expect(p.tables).toHaveLength(1);
    expect(p.tables[0]!.phys).toBe('DLVRBL_M');
    expect(p.tables[0]!.cols.map((c) => `${c.phys}${c.nullable ? '?' : ''}@${c.from}`)).toEqual(['DLVRBL_ID@e1', 'DLVRBL_NM@e1', 'DLVRBL_TYPE_CD@e1', 'PAGE_CNT?@e2', 'LANG_CD?@e3']);
  });
  it('[BH-model-545] 서브타입별 분할 — 슈퍼타입 컬럼 복사, 슈퍼타입이 부모인 관계가 있으면 경고', () => {
    const p = okPlan(sup, def, E, [{ id: 'r1', from: 'e1', to: 'e9' }], 'split');
    expect(p.tables.map((t) => t.phys)).toEqual(['DOC_DLVRBL_M', 'CODE_DLVRBL_M']);
    expect(p.tables[0]!.cols.map((c) => c.phys)).toEqual(['DLVRBL_ID', 'DLVRBL_NM', 'DLVRBL_TYPE_CD', 'PAGE_CNT']);
    expect(p.warn).toBe('슈퍼타입이 부모인 관계 1개는 분할하면 FK를 둘 테이블이 하나로 정해지지 않습니다 — ‘슈퍼 · 서브 각각 테이블’을 검토하세요');
  });
  it('슈퍼 · 서브 각각 — 서브 테이블은 슈퍼 PK를 PK이자 FK로, FK 이름은 명명 템플릿(LG-R05)', () => {
    const tpl: NamingTemplate = { table: '%(EntityStdName)', pk: 'PK_%(TableName)', fk: 'FK_%(ChildTable)_%(Seq2)', index: 'IX_%(TableName)_%(Seq)' };
    const p = okPlan(sup, def, E, [], 'each', { tpl });
    expect(p.tables.map((t) => t.phys)).toEqual(['DLVRBL_M', 'DOC_DLVRBL_M', 'CODE_DLVRBL_M']);
    expect(p.tables[1]!.cols.map((c) => `${c.phys}${c.pk ? '*' : ''}${c.fk ? '>' : ''}`)).toEqual(['DLVRBL_ID*>', 'PAGE_CNT']);
    expect(p.tables[1]!.fk).toEqual({ name: 'FK_DOC_DLVRBL_M_01', ref: 'DLVRBL_M', cols: ['DLVRBL_ID'] });
    expect(okPlan(sup, def, E, [], 'each').tables[2]!.fk!.name).toBe('CODE_DLVRBL_M_FK1');
  });
  it('서브타입이 없으면 합침 경고 · 물리명 없는 서브는 자리 이름', () => {
    expect(okPlan(sup, { ...def, kids: [] }, E, [], 'one').warn).toBe('서브타입이 없습니다');
    const noPhys = { ...k1, phys: '' };
    expect(okPlan({ ...sup, phys: 'DLVRBL_M' }, def, [sup, noPhys, k2], [], 'split').tables[0]!.phys).toBe('DLVRBL_S1_M');
  });
  it('[TP5402-03] 전략별 전제 — split = 서브타입 1개 이상 · one = 구분 속성(슈퍼타입에 있는) · each = 슈퍼 PK. 어기면 계획을 내지 않는다(테이블 없음 · 이유 코드)', () => {
    const noPkSup: W2Entity = { ...sup, attrs: sup.attrs.map((a) => ({ ...a, pk: false })) };
    const cases: Array<[string, ReturnType<typeof subtypePlan>, SubtypePremiseCode | 'disc']> = [
      ['split · 서브 0', subtypePlan(sup, { ...def, kids: [] }, E, [], 'split'), 'noKids'],
      ['split · 서브가 모두 참조 · 없음', subtypePlan(sup, { ...def, kids: ['e8'] }, E, [], 'split'), 'noKids'],
      ['one · 구분 속성 없음', subtypePlan(sup, { ...def, disc: null }, E, [], 'one'), 'noDisc'],
      ['one · 구분 속성이 슈퍼타입에 없음', subtypePlan(sup, { ...def, disc: 'zz' }, E, [], 'one'), 'disc'],
      ['each · 슈퍼 PK 없음', subtypePlan(noPkSup, def, [noPkSup, k1, k2], [], 'each'), 'noPk'],
    ];
    for (const [name, p, code] of cases) {
      expect(p.ok, name).toBe(false);
      expect('tables' in p, name).toBe(false);
      if (!p.ok) {
        expect(p.issue.code, name).toBe(code);
        expect(p.warn, name).toBe(p.issue.msg);
      }
    }
    expect(subtypePremise(sup, { ...def, kids: [] }, E, 'split')).toEqual({ code: 'noKids', id: 'e1', msg: SUBTYPE_PREMISE_TEXT.noKids });
    expect(subtypePremise(sup, { ...def, disc: null }, E, 'one')).toEqual({ code: 'noDisc', id: 'e1', msg: SUBTYPE_PREMISE_TEXT.noDisc });
    expect(subtypePremise(noPkSup, def, E, 'each')).toEqual({ code: 'noPk', id: 'e1', msg: SUBTYPE_PREMISE_TEXT.noPk });
    // 전제가 맞으면 null — 다른 전략의 전제는 묻지 않는다(구분 속성 없는 split · each, PK 없는 one · split, 서브 없는 one · each)
    expect(subtypePremise(sup, { ...def, disc: null }, E, 'split')).toBeNull();
    expect(subtypePremise(sup, { ...def, disc: null }, E, 'each')).toBeNull();
    expect(subtypePremise(noPkSup, def, E, 'one')).toBeNull();
    expect(subtypePremise(noPkSup, def, E, 'split')).toBeNull();
    expect(subtypePremise(sup, { ...def, kids: [] }, E, 'each')).toBeNull();
  });
  it('[TP5402-03] 저장 거부 — 저장된 전략(phys, 없으면 one)의 전제를 어기면 422 MODEL_SUBTYPE_INVALID(detail entityId · reason)', () => {
    const noPkSup: W2Entity = { ...sup, attrs: sup.attrs.map((a) => ({ ...a, pk: false })) };
    expect(subtypeIssues(sup, { ...def, phys: 'split', kids: [] }, E).map((p) => p.code)).toEqual(['noKids']);
    expect(subtypeIssues(sup, { ...def, disc: null }, E).map((p) => p.code)).toEqual(['noDisc']);
    expect(subtypeIssues(noPkSup, { ...def, phys: 'each' }, [noPkSup, k1, k2]).map((p) => p.code)).toEqual(['noPk']);
    expect(subtypeIssues(sup, { ...def, disc: 'zz' }, E).map((p) => p.code)).toEqual(['disc']);
    expect(subtypeSaveBlock(sup, { ...def, phys: 'split', kids: [] }, E)).toEqual({ code: 'MODEL_SUBTYPE_INVALID', status: 422, detail: { entityId: 'e1', reason: 'noKids' }, msg: SUBTYPE_PREMISE_TEXT.noKids });
    expect(subtypeSaveBlock(sup, { ...def, disc: null, kids: ['e1'] }, E)).toMatchObject({ code: 'MODEL_SUBTYPE_INVALID', detail: { entityId: 'e1', reason: 'self' } });
    expect(subtypeSaveBlock(sup, def, E)).toBeNull();
    expect(ERRORS.MODEL_SUBTYPE_INVALID).toMatchObject({ status: 422, area: 'validation' });
  });
  it('정의 검사 — 자기 자신 · 없는 엔터티 · 참조 엔터티 · 다른 슈퍼타입의 서브는 막음', () => {
    const ref: W2Entity = { ...k2, id: 'e4', ref: { area: 'x', id: 'y' } };
    expect(subtypeIssues(sup, { kind: 'excl', disc: 'a3', kids: ['e1', 'e8', 'e4'] }, [sup, ref]).map((p) => p.code)).toEqual(['self', 'missing', 'ref']);
    const other: W2Entity = { ...k2, id: 'e5', sub: { kind: 'incl', disc: null, kids: ['e2'] } };
    expect(subtypeIssues(sup, def, [sup, k1, k2, other]).map((p) => p.code)).toEqual(['taken']);
    expect(subtypeIssues(sup, def, E)).toEqual([]);
  });
});

describe('UK 묶기 (LG-R05 키 몫)', () => {
  it('[BH-model-553] 고른 컬럼 없음 · PK와 같음 · 같은 UK 있음(순서 무관)', () => {
    expect(ukCheck(sup, [])).toEqual({ problem: 'empty', msg: UK_PROBLEM_TEXT.empty });
    expect(ukCheck(sup, ['a1'])).toEqual({ problem: 'samePk', msg: UK_PROBLEM_TEXT.samePk });
    expect(ukCheck({ ...sup, uks: [['a3', 'a2']] }, ['a2', 'a3'])).toEqual({ problem: 'dup', msg: '이미 같은 UK(DLVRBL_M_UK1)가 있습니다' });
    expect(ukCheck(sup, ['a2', 'a3'])).toBeNull();
  });
  it('UK 이름 = <테이블>_UK<n>(ddl 생성기와 같은 규칙 — 명명 템플릿에 UK 칸 없음)', () => {
    expect(ukName('DLVRBL_M', 2)).toBe('DLVRBL_M_UK2');
  });
});

describe('보안 직접 지정 — P3 attrSecurityEdit 그대로 (33 §3-3)', () => {
  it('고유식별 ↔ 민감 · 약하게 · 암호화 지우기 · 사유 필수 문구가 목업 w2SecEdit와 같다', () => {
    const dom = { kind: 'unique' as const, enc: 'two' as const, method: null, basis: null };
    const r = attrSecurityEdit(dom, { kind: 'sensitive', enc: 'none', why: '' });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.problems.map((p) => p.msg)).toEqual(['고유식별정보와 민감정보는 서로 바꿀 수 없습니다 — 도메인(고유식별정보)을 고치세요', '도메인에서 정한 암호화를 없앨 수 없습니다 — 도메인 값: 양방향', '도메인과 다르게 정하는 사유를 적으세요']);
    expect(attrSecurityEdit(dom, { kind: 'none', enc: 'two', why: '' })).toMatchObject({ ok: false, problems: [{ field: 'kind', msg: '도메인보다 약하게 바꿀 수 없습니다 — 도메인 값: 고유식별정보' }] });
  });
});

describe('시스템 컬럼 세트 (PH-R05 · D-159 ⑧ · 33 §3-1)', () => {
  const set: SystemColumnDef[] = [
    { termId: 't1', term: '등록일시', name: 'REG_DT', type: 'DATE', req: true },
    { termId: 't2', term: '등록자ID', name: 'REGR_ID', type: 'VARCHAR2(20)', req: true },
    { termId: 't3', term: '수정일시', name: 'MDFCN_DT', type: 'DATE', req: false },
  ];
  it('붙일 컬럼 — 엔터티 컬럼 뒤 세트 순서, 같은 물리명은 엔터티가 이김, 참조 엔터티는 없음', () => {
    expect(syscolsFor(sup, { cols: set, excl: [], codeTableRegOnly: true }).map((c) => c.name)).toEqual(['REG_DT', 'REGR_ID', 'MDFCN_DT']);
    expect(syscolsFor({ ...sup, attrs: [...sup.attrs, at('x', 'REG_DT')] }, { cols: set, excl: [], codeTableRegOnly: true }).map((c) => c.name)).toEqual(['REGR_ID', 'MDFCN_DT']);
    expect(syscolsFor({ ...sup, ref: { area: 'a', id: 'b' } }, { cols: set, excl: [], codeTableRegOnly: true })).toEqual([]);
  });
  it('제외할 테이블 유형 · 코드성 테이블(_R)은 등록 컬럼만', () => {
    expect(syscolsFor({ ...sup, ty: 'external' }, { cols: set, excl: ['external'], codeTableRegOnly: true })).toEqual([]);
    expect(syscolsFor({ ...sup, ty: 'virtual' }, { cols: set, excl: ['external'], codeTableRegOnly: true })).toHaveLength(3);
    expect(syscolsFor({ ...sup, phys: 'CMMN_CD_R' }, { cols: set, excl: [], codeTableRegOnly: true }).map((c) => c.name)).toEqual(['REG_DT', 'REGR_ID']);
    expect(syscolsFor({ ...sup, phys: 'CMMN_CD_R' }, { cols: set, excl: [], codeTableRegOnly: false })).toHaveLength(3);
  });
  it('저장 검사 — 컬럼명 규칙 · 겹침 · 빈 용어 · 타입 · 제외 유형 값', () => {
    expect(syscolsUpdateErrors(set, [])).toEqual([]);
    expect(syscolsUpdateErrors([...set, { ...set[0]!, termId: 't9' }], []).map((e) => `${e.field}:${e.index}:${e.reason}`)).toEqual(['cols:3:dupName']);
    expect(syscolsUpdateErrors([{ termId: null, term: ' ', name: 'reg dt', type: '', req: true }], ['normal' as never]).map((e) => `${e.field}:${e.reason}`)).toEqual([
      'cols:term', 'cols:name', 'cols:type', 'excl:value',
    ]);
    expect(syscolsUpdateErrors(Array.from({ length: 31 }, (_, i) => ({ ...set[0]!, name: `C${i}` })), []).map((e) => e.reason)).toEqual(['tooMany']);
    expect(syscolsExcl(['retired', 'external', 'external'])).toEqual(['external', 'retired']);
  });
  it('증분 DDL — 더하면 ADD(필수도 NULL 허용 + 경고), 빼면 DROP(데이터 손실 경고), 타입 · 필수 변경은 MODIFY', () => {
    const d = syscolsDdlDelta(set.slice(0, 2), [set[0]!, { ...set[1]!, req: false }, { termId: 't4', term: '수정자ID', name: 'MDFR_ID', type: 'VARCHAR2(20)', req: true }]);
    expect(d.add).toEqual([{ col: { termId: 't4', term: '수정자ID', name: 'MDFR_ID', type: 'VARCHAR2(20)', req: true }, nullable: true, warn: SYSCOL_NOT_NULL_LATER_WARN }]);
    expect(d.modify.map((m) => m.name)).toEqual(['REGR_ID']);
    expect(syscolsDdlDelta(set, set.slice(1)).drop).toEqual([{ name: 'REG_DT', warn: SYSCOL_DROP_WARN }]);
  });
});

describe('공통 엔터티 라이브러리 (RP-R03 · 33 §3-2)', () => {
  const lib = (id: string, phys: string, o: Partial<W2Entity> = {}): W2Entity => ({ id, name: id, phys, attrs: [], ...o });
  const areas: LibraryAreaInput[] = [
    // 원본 B: 확정본 v3에 cust 등록 · addr는 작업본에서만 등록(확정 대기) · dept는 확정본 등록 · 작업본 해제(해제 대기)
    { id: 'B', name: '고객', base: 3, baseEntities: [lib('cust', 'CUST_M', { lib: true }), lib('dept', 'DEPT_X', { lib: true }), lib('addr', 'ADDR_M')], workEntities: [lib('cust', 'CUST_M', { lib: true }), lib('dept', 'DEPT_X'), lib('addr', 'ADDR_M', { lib: true })] },
    // 사용처 A(B보다 먼저 읽어도 사용처가 덮어써지지 않는다 — TP5401-12)
    { id: 'A', name: '주문', base: 1, baseEntities: [], workEntities: [lib('c1', 'CUST_M', { ref: { area: 'B', id: 'cust', ver: 2 } }), lib('g1', 'OLD_M', { ref: { area: 'C', id: 'gone', ver: 1 } }), lib('k1', 'DEPT_M', { ref: { area: '_common', id: 'dept' } })] },
    { id: 'D', name: '정산', base: 0, baseEntities: null, workEntities: [lib('c2', 'CUST_M', { ref: { area: 'B', id: 'cust', ver: 3 } })] },
    // C: 확정본에서 등록 해제가 확정됐는데 A가 참조 중 → reg false · 사용처만
    { id: 'C', name: '옛', base: 2, baseEntities: [lib('gone', 'OLD_M')], workEntities: [lib('gone', 'OLD_M')] },
  ];
  const common = [{ id: 'dept', name: '부서기본', phys: 'DEPT_M' }];
  const L = entityLibrary([areas[1]!, areas[0]!, areas[2]!, areas[3]!], common);
  const row = (area: string, id: string) => L.find((r) => r.areaId === area && r.entityId === id)!;
  it('[BH-model-548] 등록 = 원본 최신 확정본의 lib · 작업본 등록은 확정 대기 · 작업본 해제는 해제 대기(확정까지 등록 유지)', () => {
    expect(row('B', 'cust')).toMatchObject({ reg: true, base: 3, areaName: '고객' });
    expect(row('B', 'addr')).toMatchObject({ reg: false, pending: true });
    expect(row('B', 'dept')).toMatchObject({ reg: true, unreg: true });
  });
  it('[BH-model-550] 사용처는 영역 순서와 상관없이 한 행에 모이고, refVer < base면 갱신 필요 · 공통 묶음은 판 없음', () => {
    expect(row('B', 'cust').uses.map((u) => `${u.areaId}:${u.ver}:${u.stale}`)).toEqual(['A:2:true', 'D:3:false']);
    expect(row('B', 'cust').stale).toBe(1);
    expect(row('_common', 'dept')).toMatchObject({ reg: true, common: true, base: 0, stale: 0 });
    expect(row('_common', 'dept').uses[0]).toMatchObject({ areaId: 'A', common: true, stale: false });
    expect(row('C', 'gone')).toMatchObject({ reg: false, areaName: '옛' });
    expect(L[0]!.uses.length).toBeGreaterThanOrEqual(L[L.length - 1]!.uses.length);
  });
  it('[BH-model-551] 가져오기 막음 — 등록 안 됨(해제 확정) · 확정 대기 · 같은 영역 · 이미 같은 엔터티 참조', () => {
    expect(libraryImportBlock(row('C', 'gone'), 'D', [])).toBe(LIBRARY_STATE_TEXT.cannotImport);
    expect(libraryImportBlock(row('B', 'addr'), 'D', [])).toBe(LIBRARY_STATE_TEXT.pending);
    expect(libraryImportBlock(row('B', 'cust'), 'B', [])).toBe(LIBRARY_STATE_TEXT.ownPending.replace(' · 확정 대기', ''));
    expect(libraryImportBlock(row('B', 'cust'), 'D', areas[2]!.workEntities!)).toBe('이 영역에 이미 같은 엔터티가 있습니다');
    expect(libraryImportBlock(row('B', 'dept'), 'D', [])).toBeNull();
  });
  it('[BH-model-549] 등록 해제 — 사용처가 있으면 막음(LIBRARY_IN_USE · 수)', () => {
    expect(libraryUnregisterBlock(row('B', 'cust'))).toEqual({ code: 'LIBRARY_IN_USE', count: 2, msg: '다른 업무 영역 2곳이 참조 중이라 등록을 해제할 수 없습니다 — [사용처]에서 참조하는 영역을 확인하세요' });
    expect(libraryUnregisterBlock(row('B', 'addr'))).toBeNull();
  });
  it('[BH-model-552] 변경 알림 대상 — 원본이 새로 확정되면 그 판보다 옛 판을 참조하는 영역(영역마다 엔터티 묶음)', () => {
    expect(libraryNotifyTargets(L, 'B', 4)).toEqual([{ areaId: 'A', entityIds: ['cust'] }, { areaId: 'D', entityIds: ['cust'] }]);
    expect(libraryNotifyTargets(L, 'B', 3)).toEqual([{ areaId: 'A', entityIds: ['cust'] }]);
  });
});

describe('공통 엔터티 변경 알림 (RP-R03 — 토픽 model.lib_changed)', () => {
  const base = TEST_ACCOUNTS.map((a) => actorOf(a));
  const ctx: RulesCtx = { ...matrixCtx(base), org: { finalDict: true, finalModel: {} } };
  const o = { areaId: 'e_hr', areaName: '인사관리', live: { systemCode: 'ERP' }, srcAreaId: 'e_cm', srcAreaName: '공통', ver: 4, entityNames: ['고객', '부서'], by: 'tmod', byName: 'x' };
  it('[BH-model-552] 사용처 영역의 담당 모델러 가운데 편집 권한 · 열람 권한이 있는 사람만, 종류 rev · 모델 화면 링크', () => {
    const d = libChangedNotices(ctx, { ...o, modelers: ['tmodin', 'tview', 'tstop', 'tmod'] });
    expect(d).toMatchObject([{ to: ['tmodin'], kind: 'rev', title: '인사관리 — 공통 엔터티 원본에 새 확정본(공통 v4)', href: '/model?area=e_hr' }]);
    expect(d[0]!.body).toBe('고객 · 부서 — 갱신하면 속성이 새 확정본으로 바뀝니다');
    expect(libChangedNotices(ctx, { ...o, live: null, modelers: ['tmodin'] })).toEqual([]);
  });
  it('토픽 본문 · 업무 키 — 원본 영역 · 판마다 하나, 모양이 틀리면 읽지 않음 · 토픽은 404가 발행 · 처리기와 함께 켠다(TP5402-01)', () => {
    const p = { srcAreaId: '00000000-0000-4000-8000-000000000001', ver: 4, by: 'tmod', targets: [{ areaId: '00000000-0000-4000-8000-000000000002', entityIds: ['e1'] }] };
    expect(LIB_CHANGED_TOPIC).toBe('model.lib_changed');
    expect(libChangedBizKey(p)).toBe('lib:00000000-0000-4000-8000-000000000001:4');
    expect(parseLibChangedPayload(p)).toEqual(p);
    expect(parseLibChangedPayload({ ...p, targets: [{ areaId: 'x', entityIds: [] }] })).toBeNull();
    expect(parseLibChangedPayload({ ...p, targets: [] })).toBeNull();
    // T-P5-404가 발행 · 처리기(0046 · worker 처리기)와 함께 켰다 — 발행 가능 목록 · outbox 토픽에 있어야 한다(404 병합 통합 보정)
    expect(NOTIFY_TOPICS as readonly string[]).toContain('model.lib_changed');
    expect(OUTBOX_TOPICS as readonly string[]).toContain('model.lib_changed');
  });
});

describe('미매핑 목록 (OUT-R05 — 준수검사와 같은 판정)', () => {
  it('[BH-outputs-035] 엔터티(테이블명 없음 · 규칙 위반 · 용어 없음) · 속성(미등록 · 미준수 · 규칙 위반 · 삭제된 용어)만, 준수 · 예외 · 신청 · 비대상 · 참조 · 지운 것은 빼고 후보 표시', () => {
    const attr = (id: string, phys: string) => ({ id, name: id, phys, type: 'VARCHAR2(10)', len: null, scale: null, pk: false, nn: false, dom: null, desc: '' });
    const model = {
      entities: [
        { id: 'E1', name: '고객', phys: 'CUST_M', desc: '', attrs: [attr('ok', 'A'), attr('un', 'B'), attr('gone', 'C'), attr('ex', 'D'), attr('na', 'E'), { ...attr('del', 'F'), del: true }] },
        { id: 'E2', name: '임시', phys: '', desc: '', attrs: [] },
        { id: 'E3', name: '참조', phys: 'REF_M', desc: '', ref: { area: 'x', id: 'y' }, attrs: [attr('r1', 'R')] },
      ],
      relations: [],
      extra: { entities: { E1: { ex: true } }, attrs: { un: { cand: true } } },
    } as unknown as Parameters<typeof complianceUnmapped>[0];
    const judge = { ok: { s: 'ok' as const }, un: { s: 'unreg' as const }, gone: { s: 'ok' as const, gone: true }, ex: { s: 'ex' as const }, na: { s: 'na' as const } };
    const rows = complianceUnmapped(model, judge);
    expect(rows.map((r) => `${r.label}|${r.phys}|${r.reason}|${r.cand}`)).toEqual(['고객.un|B|unreg|true', '고객.gone|C|gone|false', '임시 (엔터티)|—|bad|false']);
    expect(UNMAPPED_REASON_NAME.unreg).toBe('미등록');
    // 엔터티 용어 — 사전에 없음(gone) · 테이블명 ≠ 용어 물리명(bad) · 맞음(빠짐) · 용어 신청 연결(빠짐) — complianceOf와 같은 판정
    const ents = { entities: [{ id: 'G', name: '옛', phys: 'OLD_M', desc: '', attrs: [] }, { id: 'M', name: '다름', phys: 'X_M', desc: '', attrs: [] }, { id: 'K', name: '맞음', phys: 'OK_M', desc: '', attrs: [] }, { id: 'Q', name: '신청', phys: 'Q_M', desc: '', attrs: [] }], relations: [], extra: { entities: { G: { term: 't0' }, M: { term: 't1' }, K: { term: 't2' }, Q: { reqDoc: 'REQ-1' } } } } as unknown as Parameters<typeof complianceUnmapped>[0];
    expect(complianceUnmapped(ents, {}, undefined, { t1: { phys: 'Y_M' }, t2: { phys: 'OK_M' } }).map((r) => `${r.entityId}:${r.reason}`)).toEqual(['G:gone', 'M:bad']);
  });
});

describe('논리 변경 반영 미리보기', () => {
  it('[BH-model-559] 종류(엔터티 · 속성 · 관계) · 작업별 묶음 — 빈 묶음은 빼고, ‘ — 물리에 반영 대기’ 꼬리는 지운다', () => {
    const g = syncDiffGroups([{ kind: 'A', op: 'add', en: '고객', a: '이메일', msg: '속성 추가 — 물리에 반영 대기' }, { kind: 'E', op: 'del', en: '옛', msg: '엔터티 삭제' }]);
    expect(g.map((x) => `${x.k}:${x.name}:${x.rows.map((r) => `${r.op}/${r.msg}`).join(',')}`)).toEqual(['E:엔터티(테이블):삭제/엔터티 삭제', 'A:속성(컬럼):추가/속성 추가']);
  });
});

describe('산출물 부록 · 같은 결과 옵션 중복 제거 (OUT-R05 · OUT-R03)', () => {
  it('[BH-outputs-036][BH-outputs-037] 이미지 형식은 부록 없음 · 준수검사 결과 본문과 같은 부록은 넣지 않음', () => {
    expect(exportAppendixWhy('erd', 'png', 'rate')).toBe('image');
    expect(exportAppendixWhy('compliance', 'xlsx', 'rate')).toBe('dupRate');
    expect(exportAppendixWhy('compliance', 'xlsx', 'unmap')).toBe('dupUnmap');
    expect(exportAppendixWhy('table_def', 'pdf', 'unmap')).toBeNull();
    expect(EXPORT_APPENDIX_WHY.image).toContain('PDF');
  });
  it('실제 넣을 부록 — 고른 것 가운데 이유가 없는 것만, 빠진 것은 이유와 함께', () => {
    expect(exportAppendixEffective('compliance', 'xlsx', { rate: true, unmap: true })).toEqual({ rate: false, unmap: false, dropped: { rate: 'dupRate', unmap: 'dupUnmap' } });
    expect(exportAppendixEffective('table_def', 'xlsx', { unmap: true })).toEqual({ rate: false, unmap: true, dropped: {} });
    expect(exportAppendixEffective('table_def', 'xlsx', undefined)).toEqual({ rate: false, unmap: false, dropped: {} });
  });
});

describe('사전 시점 비교 (SC-16 W2 · 33 §3-4)', () => {
  const c = (atv: string, seq: number, item: string, act: DictCompareChange['act'], fields: Array<[string, string, string]> = [], docId = 'D1'): DictCompareChange =>
    ({ at: atv, seq, itemId: item, item, kind: 'term', act, fields, docId });
  const L = [
    c('2026-12-01T00:00:00Z', 1, 'x', 'add'),
    c('2026-12-02T00:00:00Z', 3, 'x', 'retire'),
    c('2026-12-02T00:00:00Z', 2, 'y', 'change', [['정의', 'a', 'b']]),
    c('2026-12-03T00:00:00Z', 4, 'y', 'change', [['정의', 'b', 'c']], 'D2'),
    c('2026-12-03T00:00:00Z', 5, 'z', 'retire'),
    c('2026-12-03T00:00:00Z', 6, 'w', 'add'),
    c('2026-12-03T00:00:00Z', 7, 'v', 'add'),
    c('2026-12-04T00:00:00Z', 8, 'v', 'delete'),
  ];
  it('[BH-dict-history-024] 결과 다섯 가지 — 위에서 먼저 맞는 것', () => {
    const r = dictCompare(L, '2026-11-30T00:00:00Z', '2026-12-31T00:00:00Z');
    expect(r.why).toBe('');
    expect(Object.fromEntries(r.rows.map((x) => [x.item, x.res]))).toEqual({ x: 'added_retired', y: 'changed', z: 'retired', w: 'added', v: 'archived' });
    expect(r.sum).toEqual({ added: 1, added_retired: 1, changed: 1, retired: 1, archived: 1 });
  });
  it('[BH-dict-history-024] (A, B] 구간 · 필드마다 첫 이전 값 → 마지막 새 값 · 결재 문서 모음', () => {
    const r = dictCompare(L, '2026-12-01T00:00:00Z', '2026-12-03T00:00:00Z');
    const y = r.rows.find((x) => x.item === 'y')!;
    expect(y).toMatchObject({ n: 2, det: '정의: a → c', docs: ['D1', 'D2'], last: '2026-12-03T00:00:00Z' });
    expect(r.rows.find((x) => x.item === 'x')!.res).toBe('retired');
    expect(r.rows.find((x) => x.item === 'v')!.res).toBe('added');
    expect(r.rows.some((x) => x.item === 'z')).toBe(true);
    expect(dictCompare(L, '2026-12-03T00:00:00Z', '2026-12-31T00:00:00Z').rows.map((x) => x.item)).toEqual(['v']);
  });
  it('[BH-dict-history-024] 같은 시각이면 반영 순번(seq) 순 — 저장 순서와 상관없다', () => {
    const same = [c('2026-12-05T00:00:00Z', 11, 'q', 'retire'), c('2026-12-05T00:00:00Z', 10, 'q', 'add')];
    expect(dictCompare(same, '2026-12-04T00:00:00Z', '2026-12-06T00:00:00Z').rows[0]!.res).toBe('added_retired');
  });
  it('[BH-dict-history-025] A ≥ B면 이유 · 결과 없음', () => {
    expect(dictCompare(L, '2026-12-03T00:00:00Z', '2026-12-03T00:00:00Z')).toMatchObject({ why: '앞 시점(A)이 뒤 시점(B)보다 늦거나 같습니다 — 시점을 바꾸세요', rows: [] });
  });
  it('[BH-dict-history-023] 시점 목록 — 처음 · 공표 차수 · 30일 전 · 7일 전(한국 0시) · 지금, 시각 순 · 값 풀기', () => {
    const now = new Date('2026-12-15T03:00:00Z');
    const P = dictComparePoints([{ round: 2, at: '2026-12-10T01:00:00Z' }, { round: 1, at: '2026-11-01T01:00:00Z' }], now);
    expect(P.map((p) => p.v)).toEqual(['start', 'pub1', 'd30', 'd7', 'pub2', 'now']);
    expect(P.find((p) => p.v === 'd7')!.at).toBe('2026-12-07T15:00:00.000Z');
    expect(P.find((p) => p.v === 'pub2')!.label).toBe('제정 2차 공표');
    expect(dictPointAt('pub1', P)).toBe('2026-11-01T01:00:00Z');
    expect(dictPointAt('2026-12-01T09:00:00+09:00', P)).toBe('2026-12-01T00:00:00.000Z');
    expect(dictPointAt('pub9', P)).toBeNull();
    expect(dictPointAt('나쁜 값', P)).toBeNull();
  });
});
