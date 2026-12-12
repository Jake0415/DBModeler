import { describe, expect, it } from 'vitest';
import { defaultCheckPolicy, type CheckDictEntry } from '@neodb/domain';
import {
  complianceJudgeByEnt, complianceOf, goneTermNames, judgeCounts, judgeDictOf, judgeDictNames, judgeRefs, modelCheck, modelCheckHead, stdJudge, stdJudgeMap,
  type DdlModel, type JudgeDictRows, type ModelCheckModel, type StdAlignTerm,
} from '../src/index.js';
import { A, E } from './fixtures/ddl/model.js';

/** T-P3-011 — 연결 끊김(F-809) · byEnt 준수율(F-599 · F-793) · 엔터티 행(F-711) · 머리 건수(F-689) · 판정 입력 조립(F-558) */
const policy = defaultCheckPolicy();
const word = (name: string, abbr: string): CheckDictEntry => ({ id: `w-${name}`, kind: 'word', name, abbr, ver: 1, status: 'active' });
const term = (id: string, name: string, abbr: string, status: CheckDictEntry['status'] = 'active'): CheckDictEntry => ({ id, kind: 'term', name, abbr, ver: 1, status });
const WORDS = [word('고객', 'CUST'), word('번호', 'NO')];

describe('goneTermNames — 사전에서 사라진 용어(FB-4)', () => {
  it('[BH-standardize-068] 삭제 보관 · 영구 삭제 이름 중 같은 이름의 살아 있는 용어가 없는 것만', () => {
    const g = goneTermNames({ entries: [term('t1', '고객번호', 'CUST_NO', 'archived'), term('t2', '주문번호', 'ORD_NO', 'archived'), term('t3', '주문번호', 'ORD_NO')], purged: ['배송번호', '주문번호'] });
    expect([...g].sort()).toEqual(['고객번호', '배송번호']);
  });

  it('[BH-standardize-068] 사용 중지(retired) 용어는 사라진 것이 아니다', () => {
    expect(goneTermNames({ entries: [term('t1', '고객번호', 'CUST_NO', 'retired')] }).size).toBe(0);
  });
});

describe('complianceJudgeByEnt — 준수율 입력(엔터티별)', () => {
  const model = (): DdlModel => ({
    entities: [E('e1', '고객', 'CUST_M', [A('a1', '고객번호', 'CUST_NO', 'V', 10), A('a2', '고객명', 'CUST_NM', 'V', 10)])],
    relations: [],
    extra: { entities: { e1: { term: 'et' } }, attrs: { a1: { s: 'ok', term: 't1' }, a2: { s: 'ok', term: 't2' } } },
  });

  it('[BH-model-536][BH-standardize-068] 삭제된 용어를 쓰는 표준 속성은 미준수(연결 끊김)로 센다 — 목록이 없으면 지금 그대로', () => {
    const m = model();
    const before = complianceOf(m, {}, undefined, undefined, { byEnt: complianceJudgeByEnt(m) });
    expect(before).toMatchObject({ rate: 100, bad: 0, gone: 0 });
    const after = complianceOf(m, {}, undefined, undefined, { byEnt: complianceJudgeByEnt(m, new Set(['고객번호'])) });
    expect(after).toMatchObject({ rate: 66, bad: 1, gone: 1, tot: 3 });
  });

  it('[BH-model-536] 예외 · 신청 중 표시는 이름이 삭제된 용어와 같아도 연결 끊김이 아니다', () => {
    const m: DdlModel = { ...model(), extra: { entities: { e1: { term: 'et' } }, attrs: { a1: { s: 'ex', exReason: '외부' }, a2: { s: 'req', reqDoc: 'D1' } } } };
    expect(complianceOf(m, {}, undefined, undefined, { byEnt: complianceJudgeByEnt(m, new Set(['고객번호', '고객명'])) })).toMatchObject({ bad: 0, gone: 0 });
  });

  it('[F-599][F-793] 두 엔터티에 같은 속성 id가 있으면 그 표시는 어느 쪽에도 쓰지 않는다 — 판정이 섞이지 않는다', () => {
    const m: DdlModel = {
      entities: [E('e1', '가', 'GA', [A('x', '고객번호', 'CUST_NO', 'V', 10)]), E('e2', '나', 'NA', [A('x', '딴이름', 'OTHER', 'V', 10)])],
      relations: [], extra: { entities: { e1: { term: 'p' }, e2: { term: 'q' } }, attrs: { x: { s: 'ok', term: 't1' } } },
    };
    expect(complianceJudgeByEnt(m)).toEqual({ e1: {}, e2: {} });
    // 판정기가 엔터티마다 준 값은 그대로 따로 쓴다
    expect(complianceOf(m, {}, undefined, undefined, { byEnt: { e1: { x: { s: 'ok' } }, e2: { x: { s: 'comb' } } } })).toMatchObject({ bad: 1, tot: 4 });
  });

  it('[F-599] 엔터티 · 속성 id가 __proto__ · constructor여도 자기 값만 읽는다', () => {
    const m: DdlModel = { entities: [E('__proto__', '가', 'GA', [A('constructor', '이름', 'NM', 'V', 1)])], relations: [] };
    const by = complianceJudgeByEnt(m);
    expect(Object.keys(by)).toEqual(['__proto__']);
    expect(complianceOf(m, {}, undefined, undefined, { byEnt: by })).toMatchObject({ tot: 2, bad: 2 });
  });
});

describe('stdJudge 엔터티 행 — entityTerms를 줄 때(F-711 · MD-54)', () => {
  const et = (id: string, name: string, abbr: string, status: StdAlignTerm['status'] = 'active'): StdAlignTerm => ({ id, kind: 'entity-term', name, abbr, domainId: null, ver: 1, status });
  const model = (): ModelCheckModel => ({
    entities: [
      E('e1', '고객', 'CUST_M', []), E('e2', '주문', 'ORD_M', []), E('e3', '배송', 'DLV_X', []), E('e4', '결제', 'PAY_M', []), E('e5', '정산', '', []), E('e6', '회원', 'MBR_M', []),
    ],
    relations: [],
    extra: { entities: { e4: { ex: true, exReason: '외부 표' }, e2: { term: 'gone' }, e6: { term: 't6' } } },
  });
  const terms = [et('t1', '고객', 'cust_m'), et('t2', '주문', 'ORD_M'), et('t3', '배송', 'DLV_M'), et('t6', '회원기본', 'USER_M')];
  const run = (entityTerms?: StdAlignTerm[]) => stdJudge(model(), { entries: [] }, { policy, ...(entityTerms ? { entityTerms } : {}) })
    .map((r) => `${r.e}:${r.st}/${r.code}${r.reason ? `/${r.reason}` : ''}`);

  it('[F-711] entityTerms가 없으면 지금 그대로 — 테이블명 없는 엔터티만 행', () => {
    expect(run()).toEqual(['e5:comb/E-NAME']);
  });

  it('[F-711] 용어와 같으면 행 없음(대소문자 무시) · 연결 용어가 없으면 미지정 · 접미만 다르면 분류어 · 줄기가 다르면 테이블명 불일치 · 예외는 예외', () => {
    expect(run(terms)).toEqual([
      'e2:comb/E-NAME/entity_term_unset', 'e3:rule/P-RULE/class_suffix_mismatch', 'e4:ex/X-EX', 'e5:comb/E-NAME/entity_term_unset', 'e6:rule/P-RULE/table_ne_entity_term',
    ]);
  });

  it('[BH-standardize-069][S-18] 연결 용어가 없고 같은 이름 엔터티 용어 신청이 진행 중이면 신청 중(T-WAIT) — 일반 용어 · 다른 이름 신청은 풀지 않음', () => {
    const open = (kind: 'term' | 'entity-term', name: string) => ({ item: { kind, name, op: 'add' } });
    const runOpen = (o: ReturnType<typeof open>[]) =>
      stdJudge(model(), { entries: [], open: o } as Parameters<typeof stdJudge>[1], { policy, entityTerms: terms }).map((r) => `${r.e}:${r.st}/${r.code}`);
    // e2 주문(연결 용어 gone → 미지정) · e5 정산(테이블명 없음 — 기존 noPhys 분기)
    expect(runOpen([open('entity-term', '주문'), open('entity-term', '정산')])).toEqual(['e2:req/T-WAIT', 'e3:rule/P-RULE', 'e4:ex/X-EX', 'e5:req/T-WAIT', 'e6:rule/P-RULE']);
    expect(runOpen([open('term', '주문'), open('entity-term', '주문서')])).toContain('e2:comb/E-NAME');
    // G6F4-02 — 연결 용어 물리명 ≠ 테이블명(P-RULE) 행도 목업 app.js 1899 ~ 1901 순서: 같은 이름 엔터티 용어 신청이 진행 중이면 신청 중
    expect(runOpen([open('entity-term', '회원')])).toContain('e6:req/T-WAIT');
    expect(runOpen([open('entity-term', '배송')])).toContain('e3:req/T-WAIT');
  });

  it('[BH-standardize-069][G6F4-02] 물리명 ≠ 테이블명 · 미지정 행 — 사전에 같은 이름 사용 중 엔터티 용어가 있으면 신청보다 먼저 ‘사전에 있음’(T-HAVE), 없고 신청도 없으면 그대로', () => {
    const live = (id: string, name: string, abbr: string, status: CheckDictEntry['status'] = 'active'): CheckDictEntry => ({ id, kind: 'entity-term', name, abbr, ver: 1, status });
    const runDict = (entries: CheckDictEntry[], open: Array<{ item: { kind: string; name: string; op: string } }> = []) =>
      stdJudge(model(), { entries, open } as Parameters<typeof stdJudge>[1], { policy, entityTerms: terms }).map((r) => `${r.e}:${r.st}/${r.code}`);
    const entity = (name: string) => ({ item: { kind: 'entity-term', name, op: 'add' } });
    // e3 배송(연결 용어 DLV_M · 테이블 DLV_X) · e6 회원(연결 t6 회원기본 USER_M · 테이블 MBR_M) · e2 주문(미지정)
    expect(runDict([live('t3', '배송', 'DLV_M'), live('x6', '회원', 'MBR_M'), live('x2', '주문', 'ORD_M')], [entity('배송'), entity('회원')])).toEqual([
      'e2:okapply/T-HAVE', 'e3:okapply/T-HAVE', 'e4:ex/X-EX', 'e5:comb/E-NAME', 'e6:okapply/T-HAVE',
    ]);
    // 사용 중지된 같은 이름 용어는 없는 것과 같다 — 신청도 없으면 판정 그대로
    expect(runDict([live('t3', '배송', 'DLV_M', 'retired')])).toContain('e3:rule/P-RULE');
    // 예외(X-EX)는 사전 · 신청과 관계없이 그대로
    expect(runDict([live('x4', '결제', 'PAY_M')], [entity('결제')])).toContain('e4:ex/X-EX');
  });

  it('[F-711] 사용 중지된 엔터티 용어는 없는 것과 같다', () => {
    expect(run([...terms.filter((t) => t.id !== 't1'), et('t1', '고객', 'CUST_M', 'retired')])).toContain('e1:comb/E-NAME/entity_term_unset');
  });

  it('[F-711] 새 엔터티 행이 건수에 들어가고 modelCheck 막음은 늘지 않는다', () => {
    const rows = stdJudge(model(), { entries: [] }, { policy, entityTerms: terms });
    expect(judgeCounts(rows)).toMatchObject({ comb: 2, rule: 2, ex: 1, total: 5, todo: 4, left: 4 });
    const std = (x: typeof rows) => modelCheck(model(), { policy, judge: stdJudgeMap(x) }).items.filter((i) => i.grp === 'std');
    expect(std(rows)).toEqual(std(stdJudge(model(), { entries: [] }, { policy })));
  });
});

describe('엔터티에 신청 연결과 예외 표시가 함께 있을 때(TP3011-03)', () => {
  const et: StdAlignTerm = { id: 't1', kind: 'entity-term', name: '고객', abbr: 'CUST_M', domainId: null, ver: 1, status: 'active' };
  const model = { entities: [E('e1', '고객', 'CUST_M', [])], relations: [], extra: { entities: { e1: { ex: true, exReason: '외부 표', reqDoc: 'D1' } } } };
  const run = (step: string, entityTerms?: StdAlignTerm[]) =>
    stdJudge(model, { entries: [] }, { policy, docs: { D1: { step, items: [{ kind: 'entity-term', name: '고객' }] } }, ...(entityTerms ? { entityTerms } : {}) }).map((r) => `${r.st}/${r.code}`);

  it('[F-711] 판정 행은 신청 먼저 — 목업 app.js stdJudge 1898줄(신청이 연결되면 다른 것보다 먼저 행), entityTerms가 있든 없든 같다', () => {
    for (const terms of [undefined, [et]]) {
      expect(run('da', terms)).toEqual(['req/T-WAIT']);
      expect(run('done', terms)).toEqual(['ok/T-DONE']);
      expect(run('rejected', terms)).toEqual(['comb/T-ENDED']);
    }
  });

  it('[F-711] 준수율은 예외 먼저 — 목업 app.js entComp 1830줄', () => {
    expect(complianceOf(model as DdlModel, {})).toMatchObject({ ex: 1, req: 0, bad: 0 });
  });
});

describe('modelCheckHead — 머리 ‘신청 전 풀 것 n · 경고 n’(BH-model-525)', () => {
  const model = (phys: string): ModelCheckModel => ({ entities: [E('e1', '고객', phys, [A('a1', '고객번호', 'CUST_NO', 'V', 10, { pk: true, nn: true, desc: '고객을 구분하는 번호입니다' })], { desc: '고객의 기본 정보를 담습니다' })], relations: [] });

  it('[BH-model-525] 편집 중 물리 반영 대기는 풀 것에 더하고 경고에서 뺀다', () => {
    const base = modelCheckHead(modelCheck(model('CUST_M'), { policy, editing: true }));
    const r = modelCheck(model('CUST_M'), { policy, editing: true, phys: model('CUST_OLD') });
    expect(r.syncBasis).toBe('phys');
    expect(modelCheckHead(r)).toEqual({ todo: base.todo + 1, warn: base.warn, sync: 1 });
  });

  it('[BH-model-525] 신청 재검사(막음)에서는 이미 막음이라 두 번 세지 않는다', () => {
    const r = modelCheck(model('CUST_M'), { policy, phys: model('CUST_OLD') });
    expect(modelCheckHead(r)).toMatchObject({ todo: r.block, warn: r.warn, sync: 1 });
  });
});

describe('judgeRefs — 엔터티 id(F-776 준비)', () => {
  it('[F-776] 같은 속성 id라도 엔터티마다 참조 줄이 따로 · 줄마다 entId', () => {
    const m: ModelCheckModel = { entities: [E('e1', '가', 'GA', [A('x', '고객번호', 'CUST_NO', 'V', 10)]), E('e2', '나', 'NA', [A('x', '고객번호', 'CUST_NO', 'V', 10)])], relations: [] };
    const refs = judgeRefs(stdJudge(m, { entries: WORDS }, { policy }), m, { entries: WORDS }, [], { key: 'entity' });
    expect(refs.every((r) => typeof r.entId === 'string')).toBe(true);
    expect(refs.filter((r) => r.itemId === 'x' && r.refKind === 'term').map((r) => r.entId)).toEqual(['e1', 'e2']);
    expect(refs.filter((r) => r.refKind === 'entity_term').every((r) => r.entId === r.itemId)).toBe(true);
  });

  it('[F-776] 지금 저장 열쇠(속성 id)로는 겹치지 않게 먼저 온 엔터티 것만 — 저장이 기본 키 위반으로 실패하지 않는다', () => {
    const m: ModelCheckModel = { entities: [E('e1', '가', 'GA', [A('x', '고객번호', 'CUST_NO', 'V', 10)]), E('e2', '나', 'NA', [A('x', '고객번호', 'CUST_NO', 'V', 10)])], relations: [] };
    const refs = judgeRefs(stdJudge(m, { entries: WORDS }, { policy }), m, { entries: WORDS });
    const keys = refs.map((r) => `${r.itemId}|${r.refKind}|${r.refKey}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('judgeDictOf — 판정 입력 조립(F-558 · F-809)', () => {
  const rows = (): JudgeDictRows => ({
    words: [{ id: 'w1', name: '고객', abbr: 'CUST', ver: 2, status: 'active', syn: ['손님'], forbid: [], isFormat: false, cls: null }, { id: 'w2', name: '번호', abbr: 'NO', ver: 1, status: 'active', syn: [], forbid: [], isFormat: true, cls: '번호' }],
    terms: [
      { id: 't1', name: '고객번호', abbr: 'CUST_NO', ver: 1, status: 'retired', domainId: 'd1', codeId: null },
      { id: 't2', name: '고객명', abbr: 'CUST_NM', ver: 1, status: 'retired', domainId: null, codeId: null },
    ],
    entityTerms: [{ id: 'et1', name: '고객', abbr: 'CUST_M', ver: 1, status: 'active' }],
    deleted: [{ kind: 'term', itemId: 't1', name: '고객번호', exists: true }, { kind: 'term', itemId: 't9', name: '배송번호', exists: false }],
    open: [{ key: 'k', kind: 'term', op: 'add', itemId: null, name: '옛이름', abbr: 'OLD', after: { name: ' 주문번호 ', abbr: 'ORD_NO' } }],
    docs: [{ id: 'D1', step: 'da', items: [{ key: 'k', kind: 'term', op: 'add', itemId: null, name: '옛이름', abbr: null, after: { name: '주문번호' }, status: 'rejected' }] }],
  });

  it('[BH-standardize-068] 삭제가 승인된 용어(사전에는 폐기로 남음)는 삭제 보관, 사전에 없는 것은 영구 삭제 — 그냥 폐기는 그대로', () => {
    const { dict } = judgeDictOf(rows());
    expect(dict.entries.filter((x) => x.kind === 'term').map((x) => `${x.name}/${x.status}`)).toEqual(['고객번호/archived', '고객명/retired']);
    expect(dict.purged).toEqual(['배송번호']);
    expect([...goneTermNames(dict)].sort()).toEqual(['고객번호', '배송번호']);
  });

  it('[BH-standardize-068] 그 입력으로 판정하면 T-GONE · 모델 검증 막음 attrGone', () => {
    const m: ModelCheckModel = { entities: [E('e1', '고객', 'CUST_M', [A('a1', '고객번호', 'CUST_NO', 'V', 10)])], relations: [], extra: { attrs: { a1: { s: 'ok', term: 't1' } } } };
    const { dict, docs } = judgeDictOf(rows());
    const judged = stdJudge(m, dict, { policy, docs });
    expect(judged.find((r) => r.ai === 'a1')).toMatchObject({ st: 'comb', code: 'T-GONE', gone: true });
    expect(modelCheck(m, { policy, judge: stdJudgeMap(judged) }).items.map((i) => i.code)).toContain('attrGone');
  });

  it('[F-558] 열린 신청 · 연결 문서는 신청 값(after)의 이름을 다듬어 쓰고 문서 번호를 싣지 않는다 · 용어 목록에 도메인', () => {
    const r = judgeDictOf(rows());
    expect(r.dict.open).toEqual([{ doc: null, item: expect.objectContaining({ kind: 'term', name: '주문번호', abbr: 'ORD_NO' }) }]);
    expect(r.docs).toEqual({ D1: { step: 'da', items: [{ kind: 'term', name: '주문번호', rejected: true }] } });
    expect(r.terms.find((t) => t.id === 't1')).toMatchObject({ kind: 'term', domainId: 'd1', status: 'archived' });
    expect(r.dict.entries.find((x) => x.id === 'w2')).toMatchObject({ isFormat: true, cls: '번호' });
  });

  it('[F-558] 판정에 읽을 이름 — 지움 · 참조 제외, 연결 문서 · 용어 id', () => {
    const m: ModelCheckModel = {
      entities: [E('e1', '고객', 'C', [A('a1', '고객번호', 'X', 'V', 1), A('a2', '지움', 'Y', 'V', 1, { del: { at: 'x', by: 'u', grp: 'g' } })]), E('e2', '참조', 'R', [A('r', '참조속성', 'Z', 'V', 1)], { ref: { area: 'x', id: 'y' } })],
      relations: [], extra: { attrs: { a1: { s: 'req', reqDoc: 'D1', term: 't1' } }, entities: { e1: { term: 'et1', reqDoc: 'D2' } } },
    };
    expect(judgeDictNames(m)).toEqual({ attrs: ['고객번호'], entities: ['고객'], docs: ['D1', 'D2'], termIds: ['t1', 'et1'] });
  });
});
