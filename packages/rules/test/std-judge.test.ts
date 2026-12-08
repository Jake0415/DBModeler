import { describe, expect, it } from 'vitest';
import { defaultCheckPolicy, STD_JUDGE_LABEL, STD_JUDGE_STATES, type CheckDictEntry } from '@neodb/domain';
import { complianceOf, modelCheck, stdJudge, stdJudgeMap, stdNaMatch, STD_NA_RULES, type ModelCheckAttr, type ModelCheckModel } from '@neodb/rules';

/**
 * T-P2-602a — 표준 판정 stdJudge(목업 app.js 1843줄). 02-flows 327줄 이름 그대로:
 * 표준 · 사전에 있음 · 조합 가능 · 신청 중 · 미등록 단어 · 검수 기준 위반 · 예외 · 비대상. 602(신청 재검사) · 501(판정 투영)이 같은 함수를 쓴다.
 */

const W = (name: string, abbr: string, o: Partial<CheckDictEntry> = {}): CheckDictEntry => ({ id: `w-${name}`, kind: 'word', name, abbr, ver: 1, status: 'active', ...o });
const T = (name: string, abbr: string, o: Partial<CheckDictEntry> = {}): CheckDictEntry => ({ id: `t-${name}`, kind: 'term', name, abbr, ver: 1, status: 'active', ...o });
const entries: CheckDictEntry[] = [
  W('고객', 'CUST', { syn: ['손님'] }), W('번호', 'NO'), W('명', 'NM'), W('등급', 'GRD'), W('코드', 'CD'), W('일', 'DAY'), W('주문', 'ORD'), W('기본', 'M'),
  W('비속어', 'BAD', { forbid: ['욕설'] }),
  T('고객번호', 'CUST_NO'), T('고객명', 'CUST_NM', { status: 'archived' }), T('주문번호', 'ORD_NO'), T('규칙위반', 'RULE_VIOL'),
  { id: 'et-주문기본', kind: 'entity-term', name: '주문기본', abbr: 'ORD_M', ver: 1, status: 'active' },
];
const A = (id: string, name: string, o: Partial<ModelCheckAttr> = {}): ModelCheckAttr => ({ id, name, phys: id.toUpperCase(), type: 'V', len: 10, scale: null, pk: false, nn: false, desc: '충분히 긴 설명', ...o });

function model(): ModelCheckModel {
  return {
    entities: [
      {
        id: 'e1', name: '고객기본', phys: 'TB_CUST_M', desc: '고객 기본 정보', ref: null,
        attrs: [
          A('a1', '고객번호', { pk: true, nn: true }), // 표시 없음 + 사전 용어 있음 → 사전에 있음
          A('a2', '고객명'), // 표시 ok + 삭제 보관 용어 → T-GONE
          A('a3', '고객등급코드'), // 단어 모두 있음 · 용어 없음 → 조합 가능
          A('a4', '고객수령자명'), // 결재 중 단어 ‘수령자’ → W-PEND
          A('a5', '배송지'), // 후보 대기열 → W-CAND
          A('a6', '알수없음'), // → W-UNREG
          A('a7', '손님번호'), // 이음동의어는 표준 단어가 아님 → 미등록
          A('a8', '욕설코드'), // 금칙어도 표준 단어가 아님 → 미등록
          A('a9', '고객일'), // 1음절 단어(일) — 분해 의심 T-SUS
          A('b1', '등록일시', { phys: 'REG_DT' }), // 비대상 규칙 → X-NA-RULE
          A('b2', '예외속성'), // 표시 ex
          A('b3', '비대상속성'), // 표시 na
          A('b4', '신청한용어'), // req + 문서 done → T-DONE
          A('b5', '반려된용어'), // req + 문서 rejected → T-ENDED
          A('b6', '진행중용어'), // req + 문서 진행 중 → T-WAIT
          A('b7', '규칙위반', { phys: 'bad col' }), // ok인데 검수 기준 block → P-RULE
          A('b8', '주문번호코드'), // 열린 용어 신청 → T-WAIT
          A('b9', '고객등급', { del: { at: 't', by: 'u', grp: 'g' } }), // 지운 항목은 판정하지 않음
        ],
      },
      { id: 'e2', name: '주문기본', phys: '', desc: '주문 기본', ref: null, attrs: [A('c1', '주문번호', { pk: true, nn: true })] },
      { id: 'e3', name: '배송기본', phys: '', desc: '배송 기본', ref: null, attrs: [] },
      { id: 'e4', name: '결제기본', phys: '', desc: '결제 기본', ref: null, attrs: [] },
      { id: 'e5', name: '청구기본', phys: '', desc: '청구 기본', ref: null, attrs: [] },
      { id: 'e6', name: '참조기본', phys: '', desc: '참조', ref: { area: 'x', id: 'y' }, attrs: [A('z1', '아무거나')] },
    ],
    relations: [],
    extra: {
      attrs: {
        a2: { s: 'ok' }, b2: { s: 'ex', exReason: '외부 연계' }, b3: { s: 'na' }, b4: { s: 'req', reqDoc: 'D1' }, b5: { s: 'req', reqDoc: 'D2' }, b6: { s: 'req', reqDoc: 'D3' }, b7: { s: 'ok' },
      },
      entities: { e4: { reqDoc: 'D4' } },
    },
  };
}
const dict = {
  entries,
  open: [
    { doc: 'D9', item: { kind: 'word' as const, name: '수령자', abbr: 'RCPNT' } },
    { doc: 'D8', item: { kind: 'term' as const, name: '주문번호코드', abbr: 'ORD_NO_CD' } },
    { doc: null, item: { kind: 'entity-term' as const, name: '배송기본', abbr: 'DLV_M' } },
  ],
  cands: ['배송지'],
};
const it_ = (kind: 'term' | 'entity-term', ...names: string[]) => names.map((name) => ({ kind, name }));
const docs = {
  D1: { step: 'done', items: it_('term', '신청한용어') }, D2: { step: 'rejected', items: it_('term', '반려된용어') },
  D3: { step: 'da', items: it_('term', '진행중용어', '고객명') }, D4: { step: 'done', items: it_('entity-term', '결제기본') },
};

describe('rules.stdJudge', () => {
  it('[ARCH-13.3] 판정 이름은 02-flows 327줄 그대로 8가지', () => {
    expect(STD_JUDGE_STATES.map((s) => STD_JUDGE_LABEL[s])).toEqual(['표준', '사전에 있음', '조합 가능', '신청 중', '미등록 단어', '검수 기준 위반', '예외', '비대상']);
  });

  it('[ARCH-13.3] 단어 조합 · 동의어 · 금칙어 · 폐기 용어 · 신청 상태 · 비대상 규칙 — 속성별 판정 코드', () => {
    const rows = stdJudge(model(), dict, { policy: defaultCheckPolicy(), docs });
    const attr = Object.fromEntries(rows.filter((r) => !r.entRow).map((r) => [r.ai, `${r.st}/${r.code}`]));
    expect(attr).toEqual({
      a1: 'okapply/T-HAVE', a2: 'comb/T-GONE', a3: 'comb/T-COMB', a4: 'unreg/W-PEND', a5: 'unreg/W-CAND', a6: 'unreg/W-UNREG',
      a7: 'unreg/W-UNREG', a8: 'unreg/W-UNREG', a9: 'comb/T-SUS', b1: 'na/X-NA-RULE', b2: 'ex/X-EX', b3: 'na/X-NA', b4: 'ok/T-DONE',
      b5: 'comb/T-ENDED', b6: 'req/T-WAIT', b7: 'rule/P-RULE', b8: 'req/T-WAIT', c1: 'okapply/T-HAVE',
    });
    expect(rows.find((r) => r.ai === 'a4')!.cand).toBe('수령자');
    expect(rows.find((r) => r.ai === 'a5')!.cand).toBe('배송지');
    expect(rows.find((r) => r.ai === 'a1')).toMatchObject({ e: 'e1', ent: '고객기본', a: '고객번호', key: '고객기본.고객번호' });
  });

  it('[ARCH-13.3] 엔터티 행 — 테이블명 없음: 엔터티 용어 있음 · 신청 중 · 미정, 연결 신청 완료 · 참조 사본 제외', () => {
    const rows = stdJudge(model(), dict, { policy: defaultCheckPolicy(), docs }).filter((r) => r.entRow);
    expect(rows.map((r) => [r.e, r.st, r.code, r.key])).toEqual([
      ['e2', 'okapply', 'T-HAVE', '주문기본.주문기본'],
      ['e3', 'req', 'T-WAIT', '배송기본.배송기본'],
      ['e4', 'ok', 'T-DONE', '결제기본.결제기본'],
      ['e5', 'comb', 'E-NAME', '청구기본.청구기본'],
    ]);
  });

  it('[ARCH-13.3] 비대상 규칙 []이면 규칙 없이 판정 · 제안(proposal) 용어로 사전 조회', () => {
    const rows = stdJudge(model(), dict, { policy: defaultCheckPolicy(), docs, naRules: [], proposal: { '고객기본.고객등급코드': { term: '고객번호' } } });
    expect(rows.find((r) => r.ai === 'b1')!.code).not.toBe('X-NA-RULE');
    expect(rows.find((r) => r.ai === 'a3')).toMatchObject({ st: 'okapply', code: 'T-HAVE' });
  });

  it('[ARCH-13.3] 열린 신청도 행의 항목 종류로 찾는다 — 속성 행 = term, 엔터티 행 = entity-term(같은 이름 다른 종류 신청은 신청 중이 아님)', () => {
    const m: ModelCheckModel = {
      entities: [{ id: 'e1', name: '고객등급코드', phys: '', desc: '고객 등급 코드', ref: null, attrs: [A('a1', '고객등급코드')] }],
      relations: [],
    };
    const judge = (kind: 'term' | 'entity-term') => {
      const rows = stdJudge(m, { entries, open: [{ doc: 'D9', item: { kind, name: '고객등급코드', abbr: 'CUST_GRD_CD' } }] }, { policy: defaultCheckPolicy() });
      return { rows, attr: rows.find((r) => r.ai === 'a1')!, ent: rows.find((r) => r.entRow)! };
    };
    // entity-term 신청만 열림 → 속성 행은 조합 가능 그대로(확정 재검사 attrStd 막음 유지), 엔터티 행은 신청 중
    const et = judge('entity-term');
    expect(et.attr).toMatchObject({ st: 'comb', code: 'T-COMB', s: 'comb' });
    expect(et.ent).toMatchObject({ st: 'req', code: 'T-WAIT' });
    const r1 = modelCheck(m, { policy: defaultCheckPolicy(), judge: stdJudgeMap(et.rows) });
    expect(r1.items.some((x) => x.ai === 'a1' && x.code === 'attrStd' && x.lvl === 'block')).toBe(true);
    // term 신청만 열림 → 속성 행은 신청 중(기존대로), 엔터티 행은 term 신청에 풀리지 않음
    const t = judge('term');
    expect(t.attr).toMatchObject({ st: 'req', code: 'T-WAIT', s: 'req' });
    expect(t.ent).toMatchObject({ st: 'comb', code: 'E-NAME' });
  });

  it('[ARCH-13.3] stdNaMatch — * 패턴 · 대소문자 무시 · 물리명 또는 논리명', () => {
    expect(STD_NA_RULES).toContain('*_TMP');
    expect(stdNaMatch({ name: '아무', phys: 'val_tmp' })).toBe('*_TMP');
    expect(stdNaMatch({ name: '수정일시', phys: 'X' })).toBe('수정일시');
    expect(stdNaMatch({ name: '값', phys: 'VAL' })).toBeNull();
    expect(stdNaMatch({ name: '값', phys: 'A.B' }, ['A.B', ''])).toBe('A.B');
  });

  it('[ARCH-13.3] stdJudgeMap → modelCheck judge · 준수율 judge로 그대로 쓴다', () => {
    const m = model();
    const rows = stdJudge(m, dict, { policy: defaultCheckPolicy(), docs });
    const map = stdJudgeMap(rows, { xt: { a1: '전용 타입' } });
    expect(map.attrs.a1).toEqual({ s: 'comb', xt: '전용 타입' });
    expect(map.attrs.a2).toEqual({ s: 'ok', gone: true });
    expect(map.attrs.a4).toEqual({ s: 'unreg', cand: '수령자' });
    expect(map.attrs.b4).toEqual({ s: 'ok' });
    expect(map.attrs.b5).toEqual({ s: 'comb' });
    expect(map.attrs.b6).toEqual({ s: 'req' });
    expect(map.attrs.b7).toEqual({ s: 'ok' });
    expect(map.attrs.b1).toEqual({ s: 'na' });
    expect(map.entities).toEqual({ e2: { req: false }, e3: { req: true }, e4: { req: false }, e5: { req: false } });
    const r = modelCheck(m, { policy: defaultCheckPolicy(), judge: map });
    const std = r.items.filter((x) => x.grp === 'std');
    expect(std.find((x) => x.ai === 'a2')!.code).toBe('attrGone');
    expect(std.find((x) => x.ai === 'b7')!.code).toBe('attrRule');
    expect(std.find((x) => x.ai === 'a4')!.msg).toBe('단어 ‘수령자’ 승인 대기');
    expect(std.find((x) => x.e === 'e3')!.msg).toBe('엔터티 용어 신청 중');
    expect(std.some((x) => x.ai === 'b1' || x.ai === 'b2' || x.ai === 'b3' || x.ai === 'b6')).toBe(false);
    expect(complianceOf(m, map.attrs).na).toBe(2);
  });

  it('[F-636][ARCH-13.3] W-UNREG 행도 미등록 단어(cand)를 담는다 — 모델 검사 문구는 그대로 ‘미등록 단어’(승인 대기 아님)', () => {
    const m = model();
    const rows = stdJudge(m, dict, { policy: defaultCheckPolicy(), docs });
    expect(rows.find((r) => r.ai === 'a7')).toMatchObject({ code: 'W-UNREG', cand: '손님' });
    expect(rows.find((r) => r.ai === 'a8')).toMatchObject({ code: 'W-UNREG', cand: '욕설' });
    expect(rows.find((r) => r.ai === 'a6')!.cand).toBeTruthy();
    const map = stdJudgeMap(rows);
    expect(map.attrs.a7).toEqual({ s: 'unreg' });
    const std = modelCheck(m, { policy: defaultCheckPolicy(), judge: map }).items.filter((x) => x.grp === 'std');
    expect(std.find((x) => x.ai === 'a7')!.msg).toBe('미등록 단어');
    expect(std.find((x) => x.ai === 'a4')!.msg).toBe('단어 ‘수령자’ 승인 대기');
  });
});

describe('rules.stdJudge — F-483 연결 용어 삭제 + 속성 이름 규칙 위반', () => {
  it('[F-483][ARCH-13.3] P-RULE 분기에서도 gone을 잃지 않는다 — stdJudge → stdJudgeMap → modelCheck에 attrGone · attrRule이 순서대로 둘 다', () => {
    const m = model();
    // a2(고객명 — 삭제 보관 용어 · 표시 ok)에 검수 기준 위반 물리명을 더한다(목업 app.js 2046줄: attrGone 다음 attrRule)
    const e1 = m.entities.find((e) => e.id === 'e1')!;
    const m2: ModelCheckModel = { ...m, entities: m.entities.map((e) => (e === e1 ? { ...e, attrs: e.attrs.map((a) => (a.id === 'a2' ? { ...a, phys: 'bad col' } : a)) } : e)) };
    const rows = stdJudge(m2, dict, { policy: defaultCheckPolicy(), docs });
    const a2 = rows.find((r) => r.ai === 'a2')!;
    expect(`${a2.st}/${a2.code}`).toBe('rule/P-RULE');
    expect(a2.gone).toBe(true);
    const map = stdJudgeMap(rows);
    expect(map.attrs.a2).toEqual({ s: 'ok', gone: true });
    const r = modelCheck(m2, { policy: defaultCheckPolicy(), judge: map });
    expect(r.items.filter((x) => x.grp === 'std' && x.ai === 'a2').map((x) => x.code)).toEqual(['attrGone', 'attrRule']);
    // req 표시(신청 중) + 규칙 위반은 gone이 아니다(사라진 용어는 ok 연결에만)
    const m3: ModelCheckModel = { ...m2, extra: { ...m2.extra, attrs: { ...m2.extra!.attrs, a2: { s: 'req', reqDoc: 'D3' } } } };
    expect(stdJudge(m3, dict, { policy: defaultCheckPolicy(), docs }).find((r) => r.ai === 'a2')!.gone).toBeUndefined();
  });
});

describe('rules.stdJudge — 문서 표시 확인(T-P2-602s 수정 1 · D-057)', () => {
  const one = (attrs: ModelCheckAttr[], extra: ModelCheckModel['extra'], o: { entName?: string; entries?: CheckDictEntry[]; docs?: Record<string, { step: string; items?: Array<{ kind: string; name: string; rejected?: boolean }> }> } = {}) =>
    stdJudge({ entities: [{ id: 'e1', name: o.entName ?? '고객기본', phys: o.entName ? '' : 'TB_CUST_M', desc: '고객 기본', ref: null, attrs }], relations: [], extra }, { entries: o.entries ?? entries }, { policy: defaultCheckPolicy(), docs: o.docs ?? {} });
  it('[TP2602s-01][F-572] req 연결은 사전 신청 문서에 같은 이름 · 종류 항목이 있을 때만 — 문서 없음 · 항목 없음 · 다른 종류면 일반 판정', () => {
    const m = (reqDoc: string) => ({ attrs: { x1: { s: 'req' as const, reqDoc } } });
    const ds = { D1: { step: 'da', items: [{ kind: 'term', name: '고객등급코드' }] }, D2: { step: 'da', items: [{ kind: 'term', name: '다른용어' }] }, D3: { step: 'da', items: [{ kind: 'entity-term', name: '고객등급코드' }] }, D4: { step: 'da' } };
    const r = (doc: string) => one([A('x1', '고객등급코드')], m(doc), { docs: ds })[0]!;
    expect(r('D1')).toMatchObject({ st: 'req', code: 'T-WAIT', s: 'req' });
    for (const d of ['NOPE', 'D2', 'D3', 'D4']) expect(r(d), d).toMatchObject({ st: 'comb', code: 'T-COMB', s: 'comb' });
    // 엔터티 행도 entity-term 항목이 있어야
    const ent = (doc: string) => one([], { entities: { e1: { reqDoc: doc } } }, { entName: '청구기본', docs: { E1: { step: 'done', items: [{ kind: 'entity-term', name: '청구기본' }] }, E2: { step: 'done', items: [{ kind: 'term', name: '청구기본' }] } } })[0]!;
    expect(ent('E1')).toMatchObject({ code: 'T-DONE' });
    expect(ent('E2')).toMatchObject({ code: 'E-NAME' });
    // 잘못된 연결 → modelCheck 표준 막음(신청 · 승인 재검사가 같은 함수)
    const bad = one([A('x1', '고객등급코드')], m('D2'), { docs: ds });
    const mc = modelCheck({ entities: [{ id: 'e1', name: '고객기본', phys: 'TB_CUST_M', desc: '고객 기본', ref: null, attrs: [A('x1', '고객등급코드')] }], relations: [], extra: m('D2') }, { policy: defaultCheckPolicy(), judge: stdJudgeMap(bad) });
    expect(mc.items.some((x) => x.ai === 'x1' && x.code === 'attrStd' && x.lvl === 'block')).toBe(true);
  });
  it('[TP2602s-02][F-572] ex는 공백을 뺀 사유가 있을 때만', () => {
    const r = (exReason?: string) => one([A('x1', '고객등급코드')], { attrs: { x1: { s: 'ex', ...(exReason !== undefined ? { exReason } : {}) } } })[0]!;
    expect(r('외부 연계')).toMatchObject({ st: 'ex', code: 'X-EX' });
    for (const v of [undefined, '', '   ']) expect(r(v), String(v)).toMatchObject({ st: 'comb', code: 'T-COMB' });
  });
  it('[TP2602s-03][D-050] ok는 살아 있는 같은 이름 용어(term이 있으면 그 id)일 때만 · 보관 용어면 T-GONE', () => {
    const r = (name: string, term?: string, es: CheckDictEntry[] = entries) => one([A('x1', name)], { attrs: { x1: { s: 'ok', ...(term ? { term } : {}) } } }, { entries: es })[0]!;
    expect(r('고객번호')).toMatchObject({ st: 'ok', code: 'OK' });
    expect(r('고객번호', 't-고객번호')).toMatchObject({ st: 'ok', code: 'OK' });
    expect(r('고객번호', 't-주문번호')).toMatchObject({ st: 'okapply', code: 'T-HAVE', s: 'comb' }); // 다른 용어 id → 일반 판정
    expect(r('고객등급코드')).toMatchObject({ st: 'comb', code: 'T-COMB' }); // 같은 이름 용어 없음
    expect(r('고객번호', undefined, entries.map((x) => (x.name === '고객번호' && x.kind === 'term' ? { ...x, ver: 0 } : x)))).toMatchObject({ code: 'T-COMB' }); // 반영 전
    expect(r('고객번호', undefined, entries.map((x) => (x.name === '고객번호' && x.kind === 'term' ? { ...x, kind: 'entity-term' as const } : x)))).toMatchObject({ code: 'T-COMB' }); // 다른 종류
    expect(r('고객명')).toMatchObject({ st: 'comb', code: 'T-GONE', gone: true });
  });
});

describe('rules.stdJudge — 재리뷰 1(T-P2-602s 수정 2)', () => {
  it('[TP2602s-R1-01] 연결 항목의 반려는 종류 · 이름이 맞은 그 항목의 상태로 — 맞은 항목이 모두 반려면 T-ENDED, 하나라도 살아 있으면 문서 단계', () => {
    const r = (items: Array<{ kind: string; name: string; rejected?: boolean }>, step = 'da') =>
      stdJudge({ entities: [{ id: 'e1', name: '고객기본', phys: 'TB_CUST_M', desc: '고객 기본', ref: null, attrs: [A('x1', '고객등급코드')] }], relations: [], extra: { attrs: { x1: { s: 'req', reqDoc: 'D1' } } } },
        { entries }, { policy: defaultCheckPolicy(), docs: { D1: { step, items } } })[0]!;
    expect(r([{ kind: 'term', name: '고객등급코드', rejected: true }])).toMatchObject({ st: 'comb', code: 'T-ENDED' });
    expect(r([{ kind: 'term', name: '고객등급코드', rejected: true }], 'done')).toMatchObject({ code: 'T-ENDED' });
    expect(r([{ kind: 'term', name: '고객등급코드' }, { kind: 'term', name: '다른용어', rejected: true }], 'done')).toMatchObject({ st: 'ok', code: 'T-DONE' });
    expect(r([{ kind: 'term', name: '고객등급코드', rejected: true }, { kind: 'term', name: '고객등급코드' }])).toMatchObject({ code: 'T-WAIT' });
  });

  it('[TP2602s-R1-02][F-594] 같은 속성 id가 두 엔터티에 — 판정은 (엔터티 id, 속성 id)로: 앞 미등록 속성의 attrStd 막음이 뒤 비대상 판정에 덮이지 않음', () => {
    const m: ModelCheckModel = {
      entities: [
        { id: 'e1', name: '고객기본', phys: 'TB_CUST_M', desc: '고객 기본', ref: null, attrs: [A('x1', '알수없음', { pk: true, nn: true })] },
        { id: 'e2', name: '주문기본', phys: 'TB_ORD_M', desc: '주문 기본', ref: null, attrs: [A('x1', '등록일시', { phys: 'REG_DT', pk: true, nn: true })] },
      ],
      relations: [],
    };
    const rows = stdJudge(m, { entries }, { policy: defaultCheckPolicy(), docs: {} });
    expect(rows.filter((r) => !r.entRow).map((r) => [r.e, r.code])).toEqual([['e1', 'W-UNREG'], ['e2', 'X-NA-RULE']]);
    const map = stdJudgeMap(rows);
    expect(map.byEnt).toEqual({ e1: { x1: { s: 'unreg' } }, e2: { x1: { s: 'na' } } });
    const r = modelCheck(m, { policy: defaultCheckPolicy(), judge: map });
    expect(r.items.filter((x) => x.grp === 'std' && x.ai === 'x1').map((x) => [x.e, x.code, x.lvl])).toEqual([['e1', 'attrStd', 'block']]);
  });

  describe('[TP2602s-R2-01] 객체 상속 속성명과 겹치는 id — 판정 맵은 자기 키만(프로토타입 오염 · 엔터티 간 섞임 없음)', () => {
    const own = (o: object, k: string) => Object.hasOwn(o, k);
    const ents = (ids: readonly string[], ai: string): ModelCheckModel => ({
      entities: ids.map((id, i) => ({
        id, name: i === 0 ? '고객기본' : i === 1 ? '주문기본' : '사원기본', phys: i === 0 ? 'TB_CUST_M' : i === 1 ? 'TB_ORD_M' : 'TB_EMP_M', desc: '충분히 긴 정의', ref: null,
        // 첫 엔터티만 미등록(막음), 나머지는 비대상(등록일시)
        attrs: [i === 0 ? A(ai, '알수없음', { phys: 'UNK', pk: true, nn: true }) : A(ai, '등록일시', { phys: 'REG_DT', pk: true, nn: true })],
      })),
      relations: [],
    });
    const pristine = () => {
      expect(Object.getOwnPropertyNames(Object.prototype).filter((k) => k === 'x1' || k === 'req' || k === 's')).toEqual([]);
      expect(own(Object, 'x1') || own(Object.prototype.toString, 'x1')).toBe(false);
      expect(({} as Record<string, unknown>).x1).toBeUndefined();
    };

    it.each([
      [['__proto__', 'constructor', 'toString']],
      [['constructor', '__proto__', 'toString']],
      [['toString', 'constructor', '__proto__']],
    ])('엔터티 id %j — byEnt가 엔터티마다 자기 판정 · Object.prototype 그대로 · 앞 엔터티만 막음', (ids) => {
      const m = ents(ids, 'x1');
      const map = stdJudgeMap(stdJudge(m, { entries }, { policy: defaultCheckPolicy(), docs: {} }));
      pristine();
      const byEnt = map.byEnt!;
      for (const id of ids) expect(own(byEnt, id), id).toBe(true);
      expect(ids.map((id) => [id, byEnt[id]!.x1?.s])).toEqual([[ids[0], 'unreg'], [ids[1], 'na'], [ids[2], 'na']]);
      const r = modelCheck(m, { policy: defaultCheckPolicy(), judge: map });
      pristine();
      expect(r.items.filter((x) => x.grp === 'std' && x.ai === 'x1').map((x) => [x.e, x.code, x.lvl])).toEqual([[ids[0], 'attrStd', 'block']]);
    });

    it('속성 id __proto__ — 엔터티별로 자기 칸(프로토타입 바꿈 아님) · 엔터티 id __proto__와 겹쳐도 던지지 않음', () => {
      for (const ids of [['e1', 'e2'], ['__proto__', 'e2'], ['e1', '__proto__']]) {
        const m = ents(ids, '__proto__');
        const map = stdJudgeMap(stdJudge(m, { entries }, { policy: defaultCheckPolicy(), docs: {} }));
        pristine();
        expect(own(map.attrs, '__proto__')).toBe(true);
        expect(ids.map((id) => [id, own(map.byEnt![id]!, '__proto__'), map.byEnt![id]!['__proto__']?.s])).toEqual([[ids[0], true, 'unreg'], [ids[1], true, 'na']]);
        const r = modelCheck(m, { policy: defaultCheckPolicy(), judge: map });
        expect(r.items.filter((x) => x.grp === 'std' && x.ai === '__proto__').map((x) => [x.e, x.code, x.lvl])).toEqual([[ids[0], 'attrStd', 'block']]);
      }
    });
  });

  it('[TP2602s-R1-02] 같은 속성 id의 표시(본문 extra 병합으로 들어온 것 포함)는 어느 속성 것인지 몰라 판정에 쓰지 않는다', () => {
    const m: ModelCheckModel = {
      entities: [
        { id: 'e1', name: '고객기본', phys: 'TB_CUST_M', desc: '고객 기본', ref: null, attrs: [A('x1', '알수없음'), A('y1', '예외속성')] },
        { id: 'e2', name: '주문기본', phys: 'TB_ORD_M', desc: '주문 기본', ref: null, attrs: [A('x1', '주문번호')] },
      ],
      relations: [],
      extra: { attrs: { x1: { s: 'ex', exReason: '외부' }, y1: { s: 'ex', exReason: '외부' } } },
    };
    const rows = stdJudge(m, { entries }, { policy: defaultCheckPolicy(), docs: {} });
    expect(rows.filter((r) => !r.entRow).map((r) => [r.e, r.ai, r.code])).toEqual([['e1', 'x1', 'W-UNREG'], ['e1', 'y1', 'X-EX'], ['e2', 'x1', 'T-HAVE']]);
  });
});
