import { describe, expect, it } from 'vitest';
import { defaultCheckPolicy, judgeIdKey, judgeNameKey, type CheckDictEntry, type StdAlignChange, type StdAlignPick } from '@neodb/domain';
import {
  alignActions, alignAttrNow, alignAttrOwners, alignChanges, alignItemNow, alignStale, alignStaleFields, judgeCounts, judgeRefs, stdJudge,
  type ModelCheckAttr, type ModelCheckModel, type StdAlignDict, type StdJudgeRow,
} from '@neodb/rules';

/**
 * T-P2-501 표준 맞추기 순수 계산(브라우저 · 서버 공통 — 설계 §13.8). 목업 standardize.html procOpts 253줄 · wcF 218줄 · wcDiff 226줄 ·
 * model.html dbm-apply 2770 ~ 2785줄(처리마다 쓰는 칸) · app.js flowCounts 1860줄 · staleFields 2472줄(안정 id · 그 행이 쓰는 필드만).
 */
const W = (name: string, abbr: string, o: Partial<CheckDictEntry> = {}): CheckDictEntry => ({ id: `w-${name}`, kind: 'word', name, abbr, ver: 1, status: 'active', ...o });
const T = (name: string, abbr: string, o: Partial<CheckDictEntry> = {}): CheckDictEntry => ({ id: `t-${name}`, kind: 'term', name, abbr, ver: 1, status: 'active', ...o });
const entries: CheckDictEntry[] = [
  W('고객', 'CUST'), W('번호', 'NO'), W('명', 'NM'), W('등급', 'GRD'), W('코드', 'CD'), W('일', 'DAY'), W('주문', 'ORD'), W('기본', 'M'), W('Cust', 'CUSTX'),
  T('고객번호', 'CUST_NO'), T('고객명', 'CUST_NM', { status: 'archived' }), T('주문번호', 'ORD_NO'), T('규칙위반', 'RULE_VIOL'), T('고객성명', 'CUST_FNM'),
  { id: 'et-주문기본', kind: 'entity-term', name: '주문기본', abbr: 'ORD_M', ver: 1, status: 'active' },
];
const A = (id: string, name: string, o: Partial<ModelCheckAttr> = {}): ModelCheckAttr => ({ id, name, phys: id.toUpperCase(), type: 'V', len: 10, scale: null, pk: false, nn: false, desc: '충분히 긴 설명', ...o });

function model(): ModelCheckModel {
  return {
    entities: [
      {
        id: 'e1', name: '고객기본', phys: 'TB_CUST_M', desc: '고객 기본 정보', ref: null,
        attrs: [
          A('a1', '고객번호', { pk: true, nn: true }), // 사전에 있음 T-HAVE
          A('a2', '고객명'), // 표시 ok + 삭제 보관 용어 → T-GONE
          A('a3', '고객등급코드'), // 조합 가능 T-COMB
          A('a4', '고객수령자명'), // W-PEND
          A('a5', '배송지'), // W-CAND
          A('a6', '알수없음'), // W-UNREG
          A('a9', '고객일'), // T-SUS
          A('b1', '등록일시', { phys: 'REG_DT' }), // X-NA-RULE
          A('b2', '예외속성'), // X-EX
          A('b6', '진행중용어'), // 저장된 req + 문서 진행 중 → T-WAIT(신청 중 맞춤 아님)
          A('b7', '규칙위반', { phys: 'bad col' }), // P-RULE
          A('b8', '주문번호코드'), // 열린 용어 신청 → T-WAIT(신청 중 용어로 맞춤 가능)
          A('b9', '고객등급', { del: { at: 't', by: 'u', grp: 'g' } }), // 지운 항목
        ],
      },
      { id: 'e2', name: '주문기본', phys: '', desc: '주문 기본', ref: null, attrs: [] }, // 엔터티 T-HAVE
      { id: 'e3', name: '배송기본', phys: '', desc: '배송 기본', ref: null, attrs: [] }, // 엔터티 열린 신청 T-WAIT
      { id: 'e5', name: '청구기본', phys: '', desc: '청구 기본', ref: null, attrs: [] }, // E-NAME
    ],
    relations: [],
    extra: {
      attrs: { a2: { s: 'ok', term: 't-고객명', domain: 'D-NM' }, b2: { s: 'ex', exReason: '외부 연계' }, b6: { s: 'req', reqDoc: 'D3' }, b7: { s: 'ok' }, a5: { cand: true } },
    },
  };
}
const jdict = {
  entries,
  open: [
    { doc: 'D9', item: { kind: 'word' as const, name: '수령자', abbr: 'RCPNT' } },
    { doc: 'D8', item: { kind: 'term' as const, name: '주문번호코드', abbr: 'ORD_NO_CD' } },
    { doc: null, item: { kind: 'entity-term' as const, name: '배송기본', abbr: 'DLV_M' } },
  ],
  cands: ['배송지'],
};
const opts = { policy: defaultCheckPolicy(), docs: { D3: { step: 'da', items: [{ kind: 'term', name: '진행중용어' }] } } };
const adict: StdAlignDict = {
  terms: [
    { id: 't-고객번호', kind: 'term', name: '고객번호', abbr: 'CUST_NO', domainId: 'D-NO', codeId: null, ver: 1, status: 'active' },
    { id: 't-고객성명', kind: 'term', name: '고객성명', abbr: 'CUST_FNM', domainId: 'D-NM', codeId: 'C-1', ver: 1, status: 'active' },
    { id: 't-고객명', kind: 'term', name: '고객명', abbr: 'CUST_NM', domainId: 'D-NM', codeId: null, ver: 1, status: 'archived' },
    { id: 'et-주문기본', kind: 'entity-term', name: '주문기본', abbr: 'ORD_M', domainId: null, ver: 1, status: 'active' },
  ],
  domainTypes: { 'D-NO': { t: 'N', len: 10, scale: null }, 'D-NM': { t: 'V', len: 100, scale: null }, 'D-CD': { t: 'C', len: 2, scale: null } },
};
const rows = (): StdJudgeRow[] => stdJudge(model(), jdict, opts);
const row = (rs: StdJudgeRow[], id: string) => rs.find((r) => (r.entRow ? r.e === id : r.ai === id))!;
const pick = (itemId: string, action: StdAlignPick['action'], o: Partial<StdAlignPick> = {}): StdAlignPick => ({ itemId, kind: itemId.startsWith('e') ? 'entity' : 'attr', action, ...o });
const one = (p: StdAlignPick, m = model()): StdAlignChange => alignChanges(stdJudge(m, jdict, opts), m, adict, [p])[0]!;

describe('alignActions — 행마다 고를 수 있는 처리(목업 procOpts + 일괄 줄 예외 · 비대상)', () => {
  it('[ARCH-13.3] 상태 · 코드별 처리 방법 — 사전에 있음 = 용어 적용, 연결 끊김 = 다시 연결 · 신청 · 예외, 저장된 신청 중 · 표준 · 예외는 고를 것 없음', () => {
    const rs = rows();
    const m = model();
    expect(alignActions(row(rs, 'a1'), m)).toEqual(['apply_term', 'keep_ex', 'mark_na']);
    expect(alignActions(row(rs, 'a2'), m)).toEqual(['relink', 'request_term', 'keep_ex', 'mark_na']);
    expect(alignActions(row(rs, 'a3'), m)).toEqual(['request_term', 'keep_ex', 'mark_na']);
    expect(alignActions(row(rs, 'a9'), m)).toEqual(['decompose_request', 'keep_ex', 'mark_na']);
    expect(alignActions(row(rs, 'a4'), m)).toEqual(['wait_prior', 'keep_ex', 'mark_na']);
    expect(alignActions(row(rs, 'a5'), m)).toEqual(['cand_register', 'keep_ex', 'mark_na']);
    expect(alignActions(row(rs, 'b7'), m)).toEqual(['keep_ex', 'mark_na']);
    expect(alignActions(row(rs, 'b8'), m)).toEqual(['wait_term', 'keep_ex', 'mark_na']);
    expect(alignActions(row(rs, 'b6'), m)).toEqual([]); // 이미 연결된 신청 진행 중
    expect(alignActions(row(rs, 'b2'), m)).toEqual([]);
    expect(alignActions(row(rs, 'b1'), m)).toEqual([]);
    // 엔터티(테이블명) 행 — 비대상은 없다(목업 dbm-apply na는 속성만)
    expect(alignActions(row(rs, 'e2'), m)).toEqual(['apply_term', 'keep_ex']);
    expect(alignActions(row(rs, 'e3'), m)).toEqual(['wait_term', 'keep_ex']);
    expect(alignActions(row(rs, 'e5'), m)).toEqual(['request_term', 'keep_ex']);
  });

  it('[F-601][ARCH-13.3] 속성 신청 연결은 실제 문서(reqDoc)로 — 표시 s req · reqDoc 없음 + 열린 신청 = 신청 중 용어로 맞춤 가능(목록 · 미리보기 같은 판정)', () => {
    // 판정 표: (s, reqDoc) → wait_term 있음?  (없음, 없음) 있음 · (req, 없음) 있음 · (req, 있음) 없음
    const m = model();
    m.extra!.attrs!.b8 = { s: 'req' };
    const rs = stdJudge(m, jdict, opts);
    expect(row(rs, 'b8')).toMatchObject({ st: 'req', code: 'T-WAIT' });
    expect(alignActions(row(rs, 'b8'), m)).toEqual(['wait_term', 'keep_ex', 'mark_na']);
    const c = alignChanges(rs, m, adict, [pick('b8', 'wait_term', { docId: 'D8', proposal: { name: '주문번호코드', phys: 'ORD_NO_CD' } })])[0]!;
    expect(c.skip).toBeUndefined();
    expect(c.fields.doc).toEqual({ before: null, after: 'D8' });
    // 연결된 신청(s req + reqDoc)은 그대로 고를 것 없음
    expect(alignActions(row(rs, 'b6'), m)).toEqual([]);
  });
});

describe('alignChanges — 승인 완료(T-DONE) 행의 용어 적용(D-082 · F-740)', () => {
  // a1이 신청 D4에 연결됐고 D4가 완료 — 목업 standardize.html 167줄 T-DONE(st ok · 처리 없음), 467 ~ 480줄 띠 [반영]은 그 행을 ‘용어 적용’으로 보낸다
  const doneModel = (): ModelCheckModel => { const m = model(); m.extra = { ...m.extra, attrs: { ...m.extra!.attrs, a1: { s: 'req', reqDoc: 'D4' } } }; return m; };
  const doneOpts = { ...opts, docs: { ...opts.docs, D4: { step: 'done', items: [{ kind: 'term', name: '고객번호' }] } } };
  const doneOne = (p: StdAlignPick) => { const m = doneModel(); return alignChanges(stdJudge(m, jdict, doneOpts), m, adict, [p])[0]!; };

  it('[BH-standardize-068] T-DONE 행 apply_term — 목록 처리는 그대로 비어 있고, 적용은 용어 값 · 표준 · 연결 문서 지움', () => {
    const m = doneModel();
    const r = row(stdJudge(m, jdict, doneOpts), 'a1');
    expect([r.st, r.code]).toEqual(['ok', 'T-DONE']);
    expect(alignActions(r, m)).toEqual([]);
    const c = doneOne(pick('a1', 'apply_term'));
    expect(c.skip).toBeUndefined();
    expect(c.fields).toMatchObject({ phys: { before: 'A1', after: 'CUST_NO' }, term: { before: null, after: 't-고객번호' }, s: { before: 'req', after: 'ok' }, doc: { before: 'D4', after: null } });
  });

  it('[BH-standardize-068] T-DONE 행의 다른 처리 · 다른 코드 행의 허용 밖 apply_term은 지금처럼 not_allowed', () => {
    expect(doneOne(pick('a1', 'keep_ex', { why: '사유' })).skip).toBe('not_allowed');
    expect(doneOne(pick('a1', 'relink', { termId: 't-고객성명' })).skip).toBe('not_allowed');
    expect(doneOne(pick('a3', 'apply_term')).skip).toBe('not_allowed');
    expect(one(pick('b6', 'apply_term')).skip).toBe('not_allowed'); // 진행 중 신청(T-WAIT)
  });

  it('[BH-standardize-068][TPG6F19-04] 엔터티 T-DONE 행 apply_term — 물리명 · 용어와 함께 신청 연결(reqDoc)도 지운다(목업 model.html 2750 — 승인되면 delete e.reqDoc). 반영 뒤 다시 판정하면 승인 완료(T-DONE) 목록에서 빠진다', () => {
    const m = model();
    m.extra = { ...m.extra, entities: { e2: { reqDoc: 'D5' } } };
    const o = { ...opts, docs: { ...opts.docs, D5: { step: 'done', items: [{ kind: 'entity-term', name: '주문기본' }] } } };
    const r = row(stdJudge(m, jdict, o), 'e2');
    expect([r.st, r.code]).toEqual(['ok', 'T-DONE']);
    const c = alignChanges(stdJudge(m, jdict, o), m, adict, [pick('e2', 'apply_term')])[0]!;
    expect(c.skip).toBeUndefined();
    expect(c.fields).toMatchObject({ phys: { before: null, after: 'ORD_M' }, term: { before: null, after: 'et-주문기본' }, doc: { before: 'D5', after: null } });
    // 반영(바꿀 값 그대로) → 다시 판정: 승인 완료 띠(code T-DONE)에 다시 뜨지 않는다
    const e = m.entities.find((x) => x.id === 'e2')!;
    const after = { ...m, entities: m.entities.map((x) => (x.id === 'e2' ? { ...e, phys: String(c.fields.phys!.after) } : x)), extra: { ...m.extra, entities: { e2: { term: String(c.fields.term!.after), ...(c.fields.doc!.after ? { reqDoc: String(c.fields.doc!.after) } : {}) } } } } as ModelCheckModel;
    expect(stdJudge(after, jdict, o).filter((x) => x.code === 'T-DONE').map((x) => x.e)).not.toContain('e2');
  });
});

describe('alignChanges — 고른 처리 → 바꿀 필드 전후', () => {
  it('[ARCH-13.3] 용어 적용 — 용어의 이름 · 물리명 · 도메인 → 시스템 타입 매핑 타입 · 용어 id · 표준', () => {
    const c = one(pick('a1', 'apply_term'));
    expect(c).toMatchObject({ itemId: 'a1', kind: 'attr', entityId: 'e1', action: 'apply_term' });
    expect(c.skip).toBeUndefined();
    expect(c.fields).toEqual({
      phys: { before: 'A1', after: 'CUST_NO' }, t: { before: 'V', after: 'N' }, domain: { before: null, after: 'D-NO' }, term: { before: null, after: 't-고객번호' }, s: { before: null, after: 'ok' },
    });
    // 이름 · 길이는 이미 같아 바뀌지 않음 → fields에 없음, 비교 필드(was)에는 이름 · 표준 상태 포함
    expect(c.was).toEqual({ name: '고객번호', phys: 'A1', t: 'V', len: 10, scale: null, domain: null, term: null, s: null, doc: null, cand: null });
  });

  it('[ARCH-13.3] 용어 적용 — 고른 용어(termId)를 쓰고, 없는 · 삭제 보관 용어면 계산하지 않음(no_term)', () => {
    expect(one(pick('a1', 'apply_term', { termId: 't-고객성명' })).fields.name).toEqual({ before: '고객번호', after: '고객성명' });
    expect(one(pick('a1', 'apply_term', { termId: 't-고객명' })).skip).toBe('no_term');
    expect(one(pick('a1', 'apply_term', { termId: 'nope' })).skip).toBe('no_term');
  });

  it('[ARCH-13.3] 다른 용어로 연결(사라진 용어) — 고른 유효 용어로 이름 · 물리명 · 도메인 · 타입 · 용어, 표준 상태는 그대로', () => {
    const c = one(pick('a2', 'relink', { termId: 't-고객성명' }));
    expect(Object.keys(c.fields)).toEqual(['name', 'phys', 'len', 'term']);
    expect(c.fields.term).toEqual({ before: 't-고객명', after: 't-고객성명' });
    expect(c.fields.len).toEqual({ before: 10, after: 100 });
    expect(one(pick('a2', 'relink')).skip).toBe('no_term');
  });

  it('[ARCH-13.3] 신청 중 용어로 맞춤 — 신청 문서 · 제안 이름 · 물리명 · 신청 중, 문서 없으면 no_doc', () => {
    const c = one(pick('b8', 'wait_term', { docId: 'D8', proposal: { name: '주문번호코드', phys: 'ORD_NO_CD', domainId: 'D-CD' } }));
    expect(c.fields).toEqual({
      phys: { before: 'B8', after: 'ORD_NO_CD' }, t: { before: 'V', after: 'C' }, len: { before: 10, after: 2 }, domain: { before: null, after: 'D-CD' }, s: { before: null, after: 'req' }, doc: { before: null, after: 'D8' },
    });
    expect(one(pick('b8', 'wait_term')).skip).toBe('no_doc');
    // 엔터티 행 — 테이블명 · 신청 문서만
    const e = one(pick('e3', 'wait_term', { docId: 'D7', proposal: { name: '배송기본', phys: 'DLV_M' } }));
    expect(e.fields).toEqual({ phys: { before: null, after: 'DLV_M' }, doc: { before: null, after: 'D7' } });
    expect(e.was).toEqual({ name: '배송기본', phys: null, doc: null });
  });

  it('[ARCH-13.3] 예외로 유지 · 비대상 지정 — 표준 상태 · 사유(후보 연결은 예외에서 지움), 사유 없으면 no_why', () => {
    expect(one(pick('a5', 'keep_ex', { why: '외부 연계' })).fields).toEqual({ s: { before: null, after: 'ex' }, cand: { before: true, after: null }, why: { before: null, after: '외부 연계' } });
    expect(one(pick('a3', 'mark_na', { why: '임시 칸' })).fields).toEqual({ s: { before: null, after: 'na' }, why: { before: null, after: '임시 칸' } });
    expect(one(pick('a3', 'keep_ex', { why: '  ' })).skip).toBe('no_why');
    expect(one(pick('e5', 'keep_ex', { why: '외부 표' })).fields).toEqual({ s: { before: null, after: 'ex' }, why: { before: null, after: '외부 표' } });
  });

  it('[ARCH-13.3] 엔터티 용어 적용 — 엔터티 용어 물리명이 테이블명 · 엔터티 용어 id', () => {
    expect(one(pick('e2', 'apply_term')).fields).toEqual({ phys: { before: null, after: 'ORD_M' }, term: { before: null, after: 'et-주문기본' } });
  });

  it('[ARCH-13.3] 모델을 안 바꾸는 처리(용어 신청 · 분해 확인 · 후보 등록 · 선행 승인 대기)는 변경 0 · 비교 필드는 이름 · 표준 상태', () => {
    for (const [id, a] of [['a3', 'request_term'], ['a9', 'decompose_request'], ['a5', 'cand_register'], ['a4', 'wait_prior']] as const) {
      const c = one(pick(id, a));
      expect(c.skip, `${id} ${a}`).toBeUndefined();
      expect(c.fields, `${id} ${a}`).toEqual({});
      expect(Object.keys(c.was)).toEqual(['name', 's']);
    }
  });

  it('[ARCH-13.3] 그 행에 없는 처리는 not_allowed · 없는 · 지운 항목은 gone(이름으로 찾지 않음)', () => {
    expect(one(pick('a3', 'apply_term')).skip).toBe('not_allowed');
    expect(one(pick('b2', 'keep_ex', { why: 'x' })).skip).toBe('not_allowed');
    expect(one(pick('e2', 'mark_na', { why: 'x' })).skip).toBe('not_allowed');
    expect(one(pick('b9', 'keep_ex', { why: 'x' })).skip).toBe('gone');
    expect(one(pick('zz', 'keep_ex', { why: 'x' })).skip).toBe('gone');
    expect(one(pick('e9', 'keep_ex', { why: 'x' })).skip).toBe('gone');
  });
});

describe('[F-1212] 속성 id가 겹치는 두 엔터티 — (entityId, itemId) 쌍으로만 대상을 찾는다', () => {
  // e1.a3 = 고객등급코드(조합 가능 — 용어 적용 불가), e9.a3 = 고객번호(사전에 있음 — 용어 적용 가능). 속성 id는 엔터티 안에서만 고유하다(D-057)
  const dup = (o: { delE1?: boolean } = {}): ModelCheckModel => {
    const m = model();
    if (o.delE1) m.entities[0]!.attrs = m.entities[0]!.attrs.map((a) => (a.id === 'a3' ? { ...a, del: { at: 't', by: 'u', grp: 'g' } } : a));
    m.entities.push({ id: 'e9', name: '주문기본', phys: 'TB_ORD', desc: '주문 기본', ref: null, attrs: [A('a3', '고객번호', { phys: 'ORD_CUST_NO', type: 'V', len: 20 })] });
    return m;
  };
  it('[F-1212] alignAttrOwners — 그 속성 id를 가진 (지우지 않은 · 참조 아닌) 엔터티 목록', () => {
    expect(alignAttrOwners(dup(), 'a3')).toEqual(['e1', 'e9']);
    expect(alignAttrOwners(dup(), 'a1')).toEqual(['e1']);
    expect(alignAttrOwners(dup(), 'zz')).toEqual([]);
  });
  it('[F-1212] alignItemNow에 entityId를 주면 그 엔터티의 속성 값 — 주지 않으면 예전대로 처음 찾은 것', () => {
    const m = dup();
    expect(alignItemNow(m, 'attr', 'a3', 'e9')).toMatchObject({ name: '고객번호', phys: 'ORD_CUST_NO', len: 20 });
    expect(alignItemNow(m, 'attr', 'a3', 'e1')).toMatchObject({ name: '고객등급코드', phys: 'A3' });
    expect(alignItemNow(m, 'attr', 'a3', 'e5')).toBeNull();
  });
  it('[F-1212] 지정한 엔터티(e9)의 속성만 바뀐다 — 변경 entityId · was · fields가 e9 속성 값, 같은 id의 e1 속성은 판정 행도 값도 쓰지 않음', () => {
    const m = dup();
    const c = alignChanges(stdJudge(m, jdict, opts), m, adict, [pick('a3', 'apply_term', { entityId: 'e9' })])[0]!;
    expect(c.skip).toBeUndefined();
    expect(c.entityId).toBe('e9');
    expect(c.was).toMatchObject({ name: '고객번호', phys: 'ORD_CUST_NO' });
    expect(c.fields).toMatchObject({ phys: { before: 'ORD_CUST_NO', after: 'CUST_NO' }, t: { before: 'V', after: 'N' }, term: { before: null, after: 't-고객번호' } });
    // e1의 a3(조합 가능)를 지정하면 그 행의 처리로 판단 — 용어 적용은 not_allowed
    const c1 = alignChanges(stdJudge(m, jdict, opts), m, adict, [pick('a3', 'apply_term', { entityId: 'e1' })])[0]!;
    expect([c1.entityId, c1.skip]).toEqual(['e1', 'not_allowed']);
  });
  it('[F-1212] 지정한 엔터티의 속성이 지워졌으면 gone · 다른 엔터티의 같은 id 속성이 지워졌어도 지정한 쪽은 그대로', () => {
    const m = dup({ delE1: true });
    expect(alignChanges(stdJudge(m, jdict, opts), m, adict, [pick('a3', 'mark_na', { entityId: 'e1', why: 'x' })])[0]!.skip).toBe('gone');
    const c = alignChanges(stdJudge(m, jdict, opts), m, adict, [pick('a3', 'mark_na', { entityId: 'e9', why: 'x' })])[0]!;
    expect([c.entityId, c.skip, c.fields.s]).toEqual(['e9', undefined, { before: null, after: 'na' }]);
  });
  it('[F-1212] 겹친 속성 id의 표준 표시는 엔터티별(attrsBy)로 읽는다 — extra.attrs(속성 id만)에 없어도 was · 지금 값이 그 엔터티 것(TP6G7A2-03)', () => {
    const m: ModelCheckModel = { ...dup(), attrsBy: { e1: { a3: { term: 't-고객등급코드', s: 'ok' } }, e9: { a3: { s: 'ex', exReason: '연계 컬럼', reqDoc: 'TD-9' } } } };
    expect(alignAttrNow(m, { entityId: 'e1', itemId: 'a3' })).toMatchObject({ term: 't-고객등급코드', s: 'ok', why: null, doc: null });
    expect(alignAttrNow(m, { entityId: 'e9', itemId: 'a3' })).toMatchObject({ term: null, s: 'ex', why: '연계 컬럼', doc: 'TD-9' });
    expect(alignItemNow(m, 'attr', 'a3', 'e9')).toMatchObject({ s: 'ex', doc: 'TD-9' });
    // 미리보기 was(비교 칸)도 그 엔터티의 표준 표시 — null로 비우지 않는다
    const c = alignChanges(stdJudge(m, jdict, opts), m, adict, [pick('a3', 'mark_na', { entityId: 'e9', why: 'x' })])[0]!;
    expect(c.was).toMatchObject({ s: 'ex', why: '연계 컬럼' });
    // 엔터티별 값이 없으면 예전처럼 extra.attrs
    const m2: ModelCheckModel = { ...model(), extra: { attrs: { a1: { term: 't-고객번호' } } }, attrsBy: { e9: {} } };
    expect(alignAttrNow(m2, { entityId: 'e1', itemId: 'a1' })).toMatchObject({ term: 't-고객번호' });
  });
});

describe('alignStale — 동료 편집 보호(그 행이 쓰는 필드만 비교)', () => {
  it('[ARCH-13.3] 비교 필드가 그대로면 ok — 다른 필드(설명 · 다른 칸)가 바뀌어도 · seq가 달라도', () => {
    const c = one(pick('a3', 'mark_na', { why: '임시' }));
    const m = model();
    m.entities[0]!.attrs[2]!.desc = '다른 사람이 바꾼 설명';
    m.entities[0]!.attrs[2]!.phys = 'CHANGED'; // 비대상 지정은 물리명을 쓰지 않는다
    expect(alignStale(c, alignItemNow(m, 'attr', 'a3'))).toBe('ok');
  });

  it('[ARCH-13.3] 비교 필드가 바뀌면 changed(바뀐 필드와 전후) · 항목이 지워지면 gone', () => {
    const c = one(pick('a1', 'apply_term'));
    const m = model();
    m.entities[0]!.attrs[0]!.phys = 'CUST_NUM';
    expect(alignStale(c, alignItemNow(m, 'attr', 'a1'))).toBe('changed');
    expect(alignStaleFields(c.was, alignItemNow(m, 'attr', 'a1'))).toEqual({ phys: { before: 'A1', after: 'CUST_NUM' } });
    m.entities[0]!.attrs[0]!.del = { at: 't', by: 'u', grp: 'g' };
    expect(alignItemNow(m, 'attr', 'a1')).toBeNull();
    expect(alignStale(c, alignItemNow(m, 'attr', 'a1'))).toBe('gone');
    // 지운 엔터티 아래 속성도 gone
    const m2 = model();
    m2.entities[0]!.del = { at: 't', by: 'u', grp: 'g' };
    expect(alignItemNow(m2, 'attr', 'a3')).toBeNull();
  });

  it('[ARCH-13.3] 같은 이름으로 새로 만든 항목은 다른 대상 — 안정 id로만 찾는다', () => {
    const c = one(pick('a3', 'mark_na', { why: '임시' }));
    const m = model();
    m.entities[0]!.attrs[2] = A('a3-new', '고객등급코드');
    expect(alignStale(c, alignItemNow(m, 'attr', 'a3'))).toBe('gone');
  });

  it('[ARCH-13.3] 빈 문자열 · null · 없음은 같은 값, was가 비면(미리보기 생략) 비교할 것이 없어 ok', () => {
    const now = alignItemNow(model(), 'attr', 'a3')!;
    expect(alignStale({ was: { why: '', doc: null } }, now)).toBe('ok');
    expect(alignStale({}, now)).toBe('ok');
  });

  it('[ARCH-13.3] TP2501-07 처리 방법을 아는 변경은 비교 필드(alignWatch) 전체를 견준다 — was에서 빠진 필드가 있으면 changed(동료 편집을 놓치지 않음)', () => {
    const c = one(pick('a1', 'apply_term'));
    const m = model();
    expect(alignStale(c, alignItemNow(m, 'attr', 'a1'))).toBe('ok');
    const { phys: _p, ...partial } = c.was;
    m.entities[0]!.attrs[0]!.phys = 'CUST_NUM';
    expect(alignStale({ ...c, was: partial }, alignItemNow(m, 'attr', 'a1'))).toBe('changed');
    expect(alignStale({ kind: 'attr', action: 'apply_term', was: {} }, alignItemNow(model(), 'attr', 'a1'))).toBe('changed');
  });
});

describe('judgeCounts — 진행 띠 · 칩 수(목업 flowCounts)', () => {
  it('[ARCH-13.3] 상태별 수 · left = 미등록 + 조합 가능 + 기준 위반(신청 중 제외) · todo = + 사전에 있음 · done = T-DONE', () => {
    const c = judgeCounts(rows());
    expect(c).toEqual({ ok: 0, okapply: 2, comb: 4, req: 3, unreg: 3, rule: 1, ex: 1, na: 1, total: 15, done: 0, todo: 10, left: 8 });
    expect(judgeCounts([])).toMatchObject({ total: 0, left: 0, todo: 0 });
  });
});

describe('judgeRefs — 역참조 색인 키(단어 → 용어 → 속성 · 도메인 → 용어 → 속성)', () => {
  const refs = judgeRefs(rows(), model(), jdict, adict.terms);
  const of = (id: string) => refs.filter((r) => r.itemId === id).map((r) => `${r.refKind} ${r.refKey}`).sort();

  it('[ARCH-13.3] 속성 — 이름 용어 키 · 구성 단어 이름 · id 키 · 연결 용어 id · 도메인 id(용어의 도메인 포함) · 코드', () => {
    expect(of('a1')).toEqual([
      `domain ${judgeIdKey('D-NO')}`, `term ${judgeIdKey('t-고객번호')}`, `term ${judgeNameKey('고객번호')}`,
      `word ${judgeIdKey('w-고객')}`, `word ${judgeIdKey('w-번호')}`, `word ${judgeNameKey('고객')}`, `word ${judgeNameKey('번호')}`,
    ].sort());
    // 연결 용어(extra term) · 도메인(extra domain)
    expect(of('a2')).toEqual(expect.arrayContaining([`term ${judgeIdKey('t-고객명')}`, `domain ${judgeIdKey('D-NM')}`]));
  });

  it('[ARCH-13.3] 미등록 단어는 이름 키로만 걸린다(나중에 등록되면 그 이름으로 영향 범위를 찾음)', () => {
    expect(of('a6')).toEqual([`term ${judgeNameKey('알수없음')}`, `word ${judgeNameKey('알수없음')}`].sort());
    expect(of('a4')).toEqual(expect.arrayContaining([`word ${judgeNameKey('수령자')}`]));
    expect(of('a4')).not.toContain(`word ${judgeIdKey('수령자')}`);
  });

  it('[ARCH-13.3][TPG6F11-02] 엔터티 — 엔터티 용어 이름 · id 키 · 구성 단어. 판정 행이 없는 엔터티(테이블명 있음)도 살아 있으면 같은 키(사용처 · 엔터티 용어가 바뀔 때 다시 판정) · 키는 중복 없음', () => {
    expect(of('e2')).toEqual(expect.arrayContaining([`entity_term ${judgeNameKey('주문기본')}`, `entity_term ${judgeIdKey('et-주문기본')}`, `word ${judgeIdKey('w-주문')}`]));
    // e1은 테이블명이 있어 stdJudge 엔터티 행이 없다 — 그래도 엔터티 용어 이름 키 · 구성 단어 키는 건다
    const e1 = model().entities.find((e) => e.id === 'e1')!;
    expect(rows().some((r) => r.entRow && r.e === 'e1')).toBe(false);
    expect(of('e1')).toEqual(expect.arrayContaining([`entity_term ${judgeNameKey(e1.name)}`]));
    expect(of('e1').some((k) => k.startsWith('word '))).toBe(true);
    // 같은 이름의 살아 있는 엔터티 용어가 있으면 id 키도
    const withTerm = judgeRefs(rows(), model(), jdict, [...adict.terms, { id: 'et-e1', kind: 'entity-term', name: e1.name, abbr: e1.phys ?? '', domainId: null, ver: 1, status: 'active' }]);
    expect(withTerm.filter((r) => r.itemId === 'e1').map((r) => `${r.refKind} ${r.refKey}`)).toContain(`entity_term ${judgeIdKey('et-e1')}`);
    // 지운 엔터티 · 참조 엔터티는 키 없음
    const m2 = { ...model(), entities: [...model().entities, { id: 'gone', name: '지운표', phys: 'TB_GONE', desc: '', ref: null, del: { at: 'x' }, attrs: [] }, { id: 'refd', name: '참조표', phys: 'TB_REF', desc: '', ref: { area: 'x', id: 'y' }, attrs: [] }] } as unknown as ReturnType<typeof model>;
    const r2 = judgeRefs(rows(), m2, jdict, adict.terms);
    expect(r2.filter((r) => r.itemId === 'gone' || r.itemId === 'refd')).toEqual([]);
    const keys = refs.map((r) => `${r.itemId}|${r.refKind}|${r.refKey}`);
    expect(new Set(keys).size).toBe(keys.length);
    // 판정하지 않는(지운) 항목은 키 없음
    expect(of('b9')).toEqual([]);
  });

  it('[ARCH-13.3] 이름 키는 NFC · 라틴 소문자 — 모델 이름이 대문자여도 사전 키와 같다', () => {
    const m = model();
    m.entities[0]!.attrs.push(A('c9', 'Cust번호'));
    const r = judgeRefs(stdJudge(m, jdict, opts), m, jdict, adict.terms).filter((x) => x.itemId === 'c9').map((x) => x.refKey);
    expect(r).toContain('name:cust번호');
    expect(r).toContain(judgeIdKey('w-Cust'));
  });

  it('[ARCH-13.3] 코드 — 연결 용어의 코드 id 키', () => {
    const m = model();
    (m.extra!.attrs as Record<string, object>).a3 = { term: 't-고객성명' };
    const r = judgeRefs(stdJudge(m, jdict, opts), m, jdict, adict.terms).filter((x) => x.itemId === 'a3').map((x) => `${x.refKind} ${x.refKey}`);
    expect(r).toEqual(expect.arrayContaining([`code ${judgeIdKey('C-1')}`, `domain ${judgeIdKey('D-NM')}`]));
  });
});
