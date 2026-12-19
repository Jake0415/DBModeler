// @vitest-environment jsdom
// 용어 자동분석 마법사(SC-35 · T-P3-603) 순수 규칙 — 주소 · 분석 조건 · 근거 글 · ④ 항목 · ⑤ 행 · 그사이 바뀜 · 저장 본문 · 표준 맞추기에서 넘긴 행
import { describe, expect, it } from 'vitest';
import { parseTermDraft, type StdAlignWizardChange, type TermAlt, type TermPart, type TermRow } from '@neodb/domain';
import { STD_NA_RULES, termPicks } from '@neodb/rules';
import { applyRows, baseOf, draftOf, editWords, formOf, handoffKeys, modelSum, optionsOf, parseWizSearch, regList, regSum, staleOf, typeLabel, whyOf, wizBandSteps } from '../../src/pages/term-wizard/rules';
import { HANDOFF_KEY, noDictTargets, wizardHandoff } from '../../src/pages/term-wizard/handoff';
import { itemKey } from '../../src/pages/term-wizard/port';
import { bandSteps } from '../../src/pages/standardize/band';
import { row as stdRow } from '../standardize/stdServer';

const part = (w: string, abbr: string, kind: TermPart['kind'] = 'word'): TermPart => ({ w, abbr, kind, src: kind === 'word' ? 'common' : null, doc: null });
const alt = (parts: TermPart[], o: Partial<TermAlt> = {}): TermAlt => ({
  parts, term: parts.map((p) => p.w).join(''), phys: parts.map((p) => p.abbr || '?').join('_'), score: 90, why: '단어 2개 모두 일치', unknown: parts.filter((p) => p.kind === 'unknown').map((p) => p.w),
  sus: [], termId: null, openDoc: null, openHidden: false, domainId: null, domainBy: null, fix: null, edited: false, ...o,
});
const row = (itemId: string, o: Partial<TermRow> = {}): TermRow => ({
  key: `${o.kind ?? 'attr'}:${o.entityId ?? 'E1'}:${itemId}`, kind: 'attr', entityId: 'E1', itemId, entityName: '산출물', name: itemId, phys: '', st: 'comb', code: 'T-NONE' as TermRow['code'], domainId: null,
  state: 'comb', auto: false, rule: null, actionable: true, alts: [], altTotal: 0, ...o,
});

describe('주소', () => {
  it('[BH-term-wizard-002] from은 standardize(옛 std 포함) · model 두 가지', () => {
    expect(parseWizSearch('?area=a1&from=std').from).toBe('standardize');
    expect(parseWizSearch('?area=a1&from=standardize').from).toBe('standardize');
    expect(parseWizSearch('?area=a1&from=ddl').from).toBe('model');
  });
  it('[BH-term-wizard-078] rows=<E:엔터티 | A:엔터티.속성> → 행 열쇠 · rows=@s면 세션 저장의 목록(같은 영역만)', () => {
    const s = parseWizSearch(`?area=a1&ents=E1,E2&rows=${encodeURIComponent('E:E2|A:E1.at3')}&auto=1`);
    expect(s).toMatchObject({ ents: ['E1', 'E2'], auto: true });
    expect(handoffKeys(s.rows, 'a1')).toEqual(['entity:E2:E2', 'attr:E1:at3']);
    sessionStorage.setItem(HANDOFF_KEY, JSON.stringify({ area: 'a1', rows: ['A:E1.at3'] }));
    expect(handoffKeys('@s', 'a1')).toEqual(['attr:E1:at3']);
    expect(handoffKeys('@s', 'a2')).toBeNull();
    expect(handoffKeys(null, 'a1')).toBeNull();
    sessionStorage.clear();
  });
});

describe('표준 맞추기에서 넘기기', () => {
  it('[BH-standardize-055] 행 종류를 함께 — E:엔터티 | A:엔터티.속성, 길면 rows=@s + 세션 저장', () => {
    const one = [stdRow({ itemId: 'E2', kind: 'entity', entityId: 'E2' }), stdRow({ itemId: 'at3' })];
    const u = new URL(wizardHandoff('a1', one), 'http://x');
    expect(u.pathname).toBe('/term-wizard');
    expect(Object.fromEntries(u.searchParams)).toEqual({ area: 'a1', from: 'standardize', ents: 'E2,E1', rows: 'E:E2|A:E1.at3', auto: '1' });
    const many = Array.from({ length: 200 }, (_, i) => stdRow({ itemId: `attr-${i}` }));
    expect(new URL(wizardHandoff('a1', many), 'http://x').searchParams.get('rows')).toBe('@s');
    expect((JSON.parse(sessionStorage.getItem(HANDOFF_KEY)!) as { rows: string[] }).rows).toHaveLength(200);
    sessionStorage.clear();
  });
  it('[BH-standardize-055] 고른 행 중 조합 가능 · 미등록만, 고른 것이 없으면 보이는 그 상태 행 — 없으면 빈 목록(넓히지 않음)', () => {
    const rs = [stdRow({ itemId: 'a', st: 'comb' }), stdRow({ itemId: 'b', st: 'unreg' }), stdRow({ itemId: 'c', st: 'okapply' })];
    expect(noDictTargets(rs, [rs[1]!, rs[2]!]).map((r) => r.itemId)).toEqual(['b']);
    expect(noDictTargets(rs, [rs[2]!]).map((r) => r.itemId)).toEqual(['a', 'b']);
    expect(noDictTargets([rs[2]!], [])).toEqual([]);
  });
});

describe('① 분석 조건', () => {
  it('[BH-term-wizard-018] 처음 값 — 논리명 · 미준수만 · 5개 · 긴 단어 · 연결자는 검수 기준의 단어 사이 기호', () => {
    expect(formOf('-')).toMatchObject({ basis: 'logical', range: 'todo', max: 5, prio: 'long', sep: '-', entityRows: true, strip: '공백 ( ) - .', suffix: '기본 = _M\n내역 = _D\n이력 = _H', na: STD_NA_RULES.join('\n') });
  });
  it('[BH-term-wizard-019] 제외 문자 — 띄어 써서 나열, ‘공백’ = 공백, 붙여 쓴 것은 한 글자씩', () => {
    expect(optionsOf({ ...formOf('_'), strip: '공백 /( -' }, {}).strip).toEqual([' ', '/', '(', '-']);
  });
  it('[BH-term-wizard-020] Suffix — 형식이 맞지 않는 줄은 무시', () => {
    expect(optionsOf({ ...formOf('_'), suffix: '기본 = _M\n이상한 줄\n = _X\n내역=_D' }, {}).suffix).toEqual({ 기본: '_M', 내역: '_D' });
  });
  it('[BH-term-wizard-021] 비대상 규칙 — 공용 규칙 그대로면 null(공용), 고치면 그 줄만', () => {
    expect(optionsOf(formOf('_'), {}).naRules).toBeNull();
    expect(optionsOf({ ...formOf('_'), na: ' *_TMP \n\nX*' }, {}).naRules).toEqual(['*_TMP', 'X*']);
    expect(optionsOf({ ...formOf('_'), na: '' }, {}).naRules).toEqual([]);
  });
});

describe('② 근거', () => {
  it('[BH-term-wizard-028] 자동 비대상 · 예외 · 이미 표준 · 후보 없음(물리명 기준이면 이유까지)', () => {
    expect(whyOf(row('x', { state: 'na', auto: true, rule: '*_TMP' }), 'logical')).toBe('비대상 규칙 *_TMP 일치');
    expect(whyOf(row('x', { state: 'std', actionable: false, alts: [alt([part('고객', 'CUST')])] }), 'logical')).toBe('모델에서 표준 판정 · 단어 2개 모두 일치');
    expect(whyOf(row('x'), 'logical')).toBe('분해 후보 없음');
    expect(whyOf(row('x'), 'physical')).toBe('분해 후보 없음 — 물리명 없음');
  });
  it('타입 글 — 길이 · 소수점', () => {
    expect([typeLabel('V', 20, null), typeLabel('N', 15, 3), typeLabel('D', null, null), typeLabel(null, null, null)]).toEqual(['V(20)', 'N(15,3)', 'D', '']);
  });
});

describe('③ 조각 고치기', () => {
  it('[BH-term-wizard-041] 그 조각만 바꾼 나누기', () => {
    expect(editWords(alt([part('고객', 'CUST'), part('수령자', '', 'unknown')]), 1, '담당자')).toEqual(['고객', '담당자']);
  });
});

const R = [
  row('a', { name: '고객수령자명', alts: [alt([part('고객', 'CUST'), part('수령자', 'RCPNT', 'new'), part('명', 'NM')], { domainId: 'D1' })] }),
  row('b', { name: '고객빙글', state: 'unknown', alts: [alt([part('고객', 'CUST'), part('빙글', '', 'unknown')])] }),
  row('c', { name: '고객번호', state: 'std', alts: [alt([part('고객', 'CUST'), part('번호', 'NO')], { termId: 'T-1' })] }),
  row('d', { name: '고객신청', state: 'req', alts: [alt([part('고객', 'CUST'), part('신청', 'APLY')], { openDoc: 'REQ-1' })] }),
];
describe('④ 용어 등록', () => {
  const ctx = { domains: { D1: { name: '명V100' } }, suggest: { 빙글: 'BNGL' }, inBasket: (k: string, n: string) => k === 'term' && n === '고객수령자명', cands: new Map([['빙글', '대기']]) };
  it('[BH-term-wizard-048] 새 단어 · 새 용어 · 미등록 단어 목록과 상태', () => {
    const L = regList(R, ctx);
    expect(L.map((x) => [x.label, x.name, x.abbr, x.dom, x.tag.text])).toEqual([
      ['단어', '수령자', 'RCPNT', '—', '등록 전'],
      ['용어', '고객수령자명', 'CUST_RCPNT_NM', '명V100', '바구니에 있음'],
      ['용어', '고객신청', 'CUST_APLY', '—', '신청 중 · REQ-1'],
      ['미등록 단어', '빙글', 'BNGL', '—', '후보 대기'],
    ]);
    expect(regSum(R, L)).toEqual({ word: 1, term: 2, unknown: 1, have: 1, blocked: 1 });
  });
  it('[BH-term-wizard-048] 같은 제안명에 테이블명이 하나라도 있으면 엔터티 용어', () => {
    const a = alt([part('고객', 'CUST')]);
    const L = regList([row('x', { alts: [a] }), row('E1', { kind: 'entity', key: 'entity:E1:E1', alts: [a] })], ctx);
    expect(L).toHaveLength(1);
    expect(L[0]).toMatchObject({ label: '엔터티 용어', where: '산출물.x, 산출물.테이블명' });
  });
  it('[BH-term-wizard-048] 묶음의 종류 · 이름 · 약어 · 조각은 같은 대표 행(테이블명 행)의 분해에서', () => {
    const a = alt([part('고객', 'CUST'), part('번호명', 'NONM')], { domainId: 'D1' });
    const e = alt([part('고객번호', 'CSNO'), part('명', 'NM')]);
    const L = regList([row('x', { alts: [a] }), row('E1', { kind: 'entity', key: 'entity:E1:E1', alts: [e] })], ctx);
    expect(L).toHaveLength(1);
    expect([L[0]!.kind, L[0]!.name, L[0]!.abbr, L[0]!.parts.map((p) => p.w)]).toEqual(['entity-term', '고객번호명', 'CSNO_NM', ['고객번호', '명']]);
  });
  it('[BH-term-wizard-049] 신청 중은 고를 수 없음 · 바구니 · 후보에 있으면 처음에 해제', () => {
    expect(regList(R, ctx).map((x) => [x.open, x.on])).toEqual([[false, true], [false, false], [true, false], [false, false]]);
  });
});

describe('⑤ 모델 반영', () => {
  const change = (itemId: string, action: StdAlignWizardChange['action'], fields: StdAlignWizardChange['fields'], o: Partial<StdAlignWizardChange> = {}): StdAlignWizardChange => ({ itemId, kind: 'attr', entityId: 'E1', action, fields, was: { name: itemId }, ...o });
  it('[BH-term-wizard-062] 바뀌는 행만 · 반영 뒤 상태 · 이름 · 물리명 · 타입 전후', () => {
    const picks = termPicks(R);
    const ch = new Map([
      change('c', 'apply_term', { phys: { before: '', after: 'CUST_NO' }, t: { before: 'V', after: 'C' }, len: { before: 20, after: 10 } }),
      change('d', 'wait_term', { doc: { before: null, after: 'REQ-1' } }),
      change('a', 'name_only', {}),
    ].map((c) => [itemKey(c), c]));
    const A = applyRows(R, picks, ch, new Map([[itemKey(R[2]!), { t: 'V', len: 20, scale: null }]]));
    expect(A.map((x) => [x.row.itemId, x.label, x.phys, x.type])).toEqual([
      ['c', '표준', { cur: '', next: 'CUST_NO' }, { cur: 'V(20)', next: 'C(10)' }],
      ['d', '신청 중 · REQ-1', { cur: '', next: '' }, { cur: '', next: '' }],
    ]);
  });
  it('[F-1212] 같은 속성 id의 두 엔터티 행 — 미리보기 변경 · 지금 타입은 (종류, 엔터티, 속성) 열쇠로 그 행 것만(TP6G7A2-02)', () => {
    const rs = ['E1', 'E2'].map((entityId) => row('x', { entityId, name: '고객번호', state: 'std', alts: [alt([part('고객', 'CUST'), part('번호', 'NO')], { termId: 'T-1' })] }));
    const picks = termPicks(rs);
    expect(picks.map((p) => p.pick.entityId)).toEqual(['E1', 'E2']);
    expect(itemKey(picks[0]!.pick)).not.toBe(itemKey(picks[1]!.pick));
    const ch = new Map([
      change('x', 'apply_term', { phys: { before: 'P1', after: 'CUST_NO' } }, { entityId: 'E1' }),
      change('x', 'apply_term', { phys: { before: 'P2', after: 'CUST_NO2' }, t: { before: 'N', after: 'C' } }, { entityId: 'E2' }),
    ].map((c) => [itemKey(c), c]));
    const types = new Map([[itemKey({ kind: 'attr', entityId: 'E1', itemId: 'x' }), { t: 'V', len: 20, scale: null }], [itemKey({ kind: 'attr', entityId: 'E2', itemId: 'x' }), { t: 'N', len: 5, scale: null }]]);
    const A = applyRows(rs, picks, ch, types);
    expect(A.map((x) => [x.row.entityId, x.phys.next, x.type.cur])).toEqual([['E1', 'CUST_NO', 'V(20)'], ['E2', 'CUST_NO2', 'N(5)']]);
  });
  it('[BH-term-wizard-063] ‘이름만 맞춤’은 처음 해제 · 요약 수', () => {
    const rs = [R[2]!, row('e', { alts: [alt([part('고객', 'CUST')])] }), row('n', { state: 'na', auto: true, rule: '*_TMP' })];
    const A = applyRows(rs, termPicks(rs), null, new Map());
    expect(A.map((x) => [x.label, x.on])).toEqual([['표준', true], ['조합 가능(신청 전)', false], ['비대상', true]]);
    expect(A[2]!.sub).toBe('자동분석 비대상 규칙 *_TMP');
    expect(modelSum(A, (x) => x.on, () => false)).toEqual({ on: 2, ok: 1, req: 0, name: 0, na: 1, skip: 1, kept: 0 });
  });
  it('[BH-term-wizard-084] 분석 때 값과 다르면 그사이 바뀜(쓰는 칸만) · 없어진 대상', () => {
    const base = baseOf([R[2]!], new Map([[itemKey(R[2]!), { t: 'V', len: 20, scale: null }]])).get(R[2]!.key)!;
    expect(staleOf(base, change('c', 'apply_term', {}, { was: { name: '고객번호', phys: '', t: 'V', len: 20, scale: null, s: 'comb' } }))).toBeNull();
    const d = staleOf(base, change('c', 'apply_term', {}, { was: { name: '거래처번호', phys: '', t: 'V', len: 30, scale: null, s: 'comb' } }))!;
    expect(d.fields.map((f) => [f.label, f.was, f.now])).toEqual([['논리명', '고객번호', '거래처번호'], ['길이', '20', '30']]);
    expect(staleOf(base, change('c', 'apply_term', {}, { skip: 'gone' }))).toMatchObject({ gone: true });
    // 분석 때 타입을 모르면(판정 목록 순번이 다름) 바뀐 것으로 본다
    const blind = baseOf([R[2]!], null).get(R[2]!.key)!;
    expect(staleOf(blind, change('c', 'apply_term', { t: { before: 'V', after: 'C' } }, { was: { name: '고객번호', phys: '', t: 'V', len: 20, scale: null } }))!.fields.map((f) => [f.label, f.was, f.now])).toEqual([['타입', '분석 때 값 모름', 'V(20)']]);
    expect(staleOf(blind, change('c', 'mark_na', {}, { was: { name: '고객번호' } }))).toBeNull();
    // 동료가 예외로 돌린 것도 바뀐 것
    expect(staleOf(base, change('c', 'apply_term', {}, { was: { name: '고객번호', s: 'ex' } }))!.fields.map((f) => f.now)).toEqual(['예외']);
  });
});

describe('저장한 분석', () => {
  it('[BH-term-wizard-070][BH-term-wizard-082] 저장 본문 — 행 종류 + id 열쇠만(이름 없음), 계약 검사를 지난다', () => {
    const rs = [...R, row('E1', { kind: 'entity', key: 'entity:E1:E1', name: '고객번호' })];
    const d = draftOf({ step: 3, maxStep: 4, ver: 4, options: optionsOf(formOf('_'), { 수령자: 'RCPNT' }), entities: ['E1'], rows: rs, inc: { 'attr:E1:b': false }, chosen: { 'attr:E1:a': ['고객', '수령자', '명'] }, apply: { 'entity:E1:E1': true }, requests: { 'term:attr:E1:a': false }, filter: null, listAll: true, current: 'attr:E1:a', docIds: ['REQ-1'] });
    expect(parseTermDraft(d).ok).toBe(true);
    expect(d.rows['attr:E1:b']).toEqual({ inc: false });
    expect(d.rows['attr:E1:a']).toEqual({ inc: true, words: ['고객', '수령자', '명'] });
    expect(d.rows['entity:E1:E1']).toEqual({ inc: true, apply: true });
    expect(JSON.stringify(d)).not.toContain('산출물');
    expect(JSON.stringify(d)).not.toContain('고객수령자명');
  });
});

describe('처음 표준화 띠', () => {
  const counts = { ok: 0, okapply: 0, comb: 2, req: 0, unreg: 0, rule: 0, ex: 0, na: 0, total: 2, done: 0, todo: 2, left: 2 };
  it('[BH-term-wizard-077] ③이 지금 단계면 ‘아래에서 용어를 만들어 신청합니다’ · ②면 [표준 맞추기]', () => {
    const base = { area: 'a1', state: 'edit' as const, ents: 1, attrs: 1, noRole: false, noSubmit: false, noPrimary: true };
    expect(wizBandSteps(bandSteps({ ...base, counts }), 'a1')[2]!.acts).toEqual([{ t: 'note', text: '아래에서 용어를 만들어 신청합니다' }]);
    expect(wizBandSteps(bandSteps({ ...base, counts: { ...counts, okapply: 1 } }), 'a1')[1]!.acts).toEqual([{ t: 'btn', href: '/standardize?area=a1&f=todo', label: '표준 맞추기', primary: false }]);
  });
});
