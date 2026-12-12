import { describe, expect, it } from 'vitest';
import { defaultCheckPolicy } from '@neodb/domain';
import { judgeDictOf, stdJudge, type JudgeDictRows, type ModelCheckModel, type StdAlignTerm } from '@neodb/rules';
import { foreignItem, scopeOpenEntityTerms } from '../../src/model-versions/model-check.ctx.js';
import { foreignItem as alignForeign } from '../../src/std-align/context.js';
import { proposalOf } from '../../src/std-align/std-align-calc.js';
import { scopeOpenEntityTerms as workerScope } from '../../../worker/src/judge/context.js';

/**
 * T-P3-G6F4 수정 1 · G6F4-01 — 열린 엔터티 용어 신청의 시스템 범위(R-28).
 * 투영(worker judge context) · 원본 재판정(api loadStdJudgeInput · std-align judgeInput) · 문서 연결 단계(waitItems — foreignItem)가 같은 규칙인지.
 */
type Row = JudgeDictRows['open'][number];
const open = (kind: Row['kind'], name: string, after: Record<string, unknown> | null): Row => ({ key: `${kind}:${name}`, kind, op: 'add', itemId: null, name, abbr: null, after });
const CASES: Row[] = [
  open('entity-term', '고객', null), // 범위 없음(기관 공통)
  open('entity-term', '주문', { scope: 'common' }),
  open('entity-term', '배송', { scope: 'system', targetSystem: 'ERP' }), // 이 시스템 전용
  open('entity-term', '결제', { scope: 'system', targetSystem: 'SCM' }), // 다른 시스템 전용 — 뺀다
  open('entity-term', '정산', { scope: 'system', targetSystem: ' SCM ' }),
  open('term', '고객번호', { scope: 'system', targetSystem: 'SCM' }), // 속성 용어는 이번 범위 밖 — 그대로
];

describe('사전에 있음(T-HAVE) 엔터티 행의 제안 · 적용 용어(G6F4-R1-01)', () => {
  const et = (id: string, name: string, abbr: string): StdAlignTerm => ({ id, kind: 'entity-term', name, abbr, domainId: null, ver: 1, status: 'active' });
  const terms = [et('t6', '회원기본', 'USER_M'), et('x6', '회원', 'MBR_M')];
  const ctx = { dict: [], open: [] };
  it('[BH-standardize-069][G6F4-R1-01] 기존 연결(회원기본)이 있어도 판정에 쓴 같은 이름 용어(회원)를 제안 · [용어 적용] 용어로 — 판정과 같은 용어', () => {
    // 판정: 연결 t6(USER_M) ≠ 테이블 MBR_M → 같은 이름 ‘회원’ 사용 중 → T-HAVE(okapply)
    const model: ModelCheckModel = { entities: [{ id: 'e6', name: '회원', phys: 'MBR_X', desc: '', attrs: [] } as never], relations: [], extra: { entities: { e6: { term: 't6' } } } };
    const entries = terms.map((t) => ({ id: t.id, kind: 'entity-term' as const, name: t.name, abbr: t.abbr, ver: 1, status: 'active' as const }));
    const [row] = stdJudge(model, { entries, open: [] }, { policy: defaultCheckPolicy(), entityTerms: terms });
    expect([row!.st, row!.code]).toEqual(['okapply', 'T-HAVE']);
    expect(proposalOf({ kind: 'entity', name: '회원', termId: 't6', st: 'okapply' }, terms, ctx)).toEqual({ termId: 'x6', name: '회원', phys: 'MBR_M', domainId: null });
    // 그 밖의 행은 예전대로 연결 용어 먼저
    expect(proposalOf({ kind: 'entity', name: '회원', termId: 't6', st: 'rule' }, terms, ctx)?.termId).toBe('t6');
  });
});

describe('열린 엔터티 용어 신청의 시스템 범위(G6F4-01)', () => {
  it('[BH-standardize-069][G6F4-01] 다른 시스템 전용 엔터티 용어만 뺀다 — api · worker가 같은 결과, 규칙은 문서 연결 단계 foreignItem과 같다', () => {
    const api = scopeOpenEntityTerms(CASES, 'ERP').map((r) => r.name);
    expect(api).toEqual(['고객', '주문', '배송', '고객번호']);
    expect(workerScope(CASES, 'ERP').map((r) => r.name)).toEqual(api);
    for (const sys of ['ERP', 'SCM', 'HR']) expect(workerScope(CASES, sys)).toEqual(scopeOpenEntityTerms(CASES, sys));
    expect(alignForeign).toBe(foreignItem);
    for (const r of CASES.filter((x) => x.kind === 'entity-term')) expect(scopeOpenEntityTerms([r], 'ERP').length === 0).toBe(foreignItem(r.after, 'ERP'));
  });

  it('[BH-standardize-069][G6F4-01] 테이블명 있는 엔터티 — 다른 시스템 전용 신청만 있으면 미지정(E-NAME) 그대로, 이 시스템 · 공통 신청이면 신청 중(T-WAIT)', () => {
    const model: ModelCheckModel = { entities: [{ id: 'e1', name: '결제', phys: 'PAY_X', desc: '', attrs: [] } as never], relations: [] };
    const terms: StdAlignTerm[] = [];
    const judge = (rows: Row[]) => {
      const j = judgeDictOf({ words: [], terms: [], entityTerms: [], deleted: [], open: scopeOpenEntityTerms(rows, 'ERP'), docs: [] });
      return stdJudge(model, j.dict, { policy: defaultCheckPolicy(), entityTerms: terms, docs: j.docs }).map((r) => `${r.st}/${r.code}`);
    };
    expect(judge([open('entity-term', '결제', { scope: 'system', targetSystem: 'SCM' })])).toEqual(['comb/E-NAME']);
    expect(judge([open('entity-term', '결제', { scope: 'system', targetSystem: 'ERP' })])).toEqual(['req/T-WAIT']);
    expect(judge([open('entity-term', '결제', null)])).toEqual(['req/T-WAIT']);
    // 거르지 않은 입력이면 다른 시스템 전용만으로도 신청 중이 되던 것(리뷰 재현)
    const raw = judgeDictOf({ words: [], terms: [], entityTerms: [], deleted: [], open: [open('entity-term', '결제', { scope: 'system', targetSystem: 'SCM' })], docs: [] });
    expect(stdJudge(model, raw.dict, { policy: defaultCheckPolicy(), entityTerms: terms }).map((r) => r.code)).toEqual(['T-WAIT']);
  });
});
