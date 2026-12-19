import { describe, expect, it } from 'vitest';
import { TERM_DRAFT_LIMITS, defaultTermOptions, parseTermDraft, parseTermOptions, type CheckDictEntry, type TermTarget } from '@neodb/domain';
import { alignActions, alignStale, analyzeTerms, stdJudge, termAlternatives, termDomainIndex, termLexicon, termPicks, termRequests, wizardActions, wizardChanges, type ModelCheckModel, type TermSource } from '@neodb/rules';

// T-P3-601 ① 용어 자동분석 — 분해 · 점수 · 도메인 · 상태 · ④ 신청 묶음 · ⑤ 표준 맞추기 고름
const E = (id: string, kind: CheckDictEntry['kind'], name: string, abbr: string, o: Record<string, unknown> = {}) => ({ id, kind, name, abbr, ver: 1, status: 'active', src: 'common', ...o }) as TermSource['dict'][number];
const DICT: TermSource['dict'] = [
  E('W1', 'word', '산출', 'OT'), E('W2', 'word', '산출물', 'OTPT', { src: 'org' }), E('W3', 'word', '물', 'MTR'), E('W4', 'word', '제출', 'SBMT'), E('W5', 'word', '일자', 'YMD', { isFormat: true }), E('W6', 'word', '명', 'NM'),
  E('W7', 'word', '자', 'PRSN'), E('W8', 'word', '옛말', 'OLD', { status: 'retired' }), E('W9', 'word', '기본', 'BASE'), E('W10', 'word', '보관', 'KEEP', { status: 'archived' }),
  E('D1', 'domain', '연월일C8', ''), E('D2', 'domain', '명V100', ''),
  E('T1', 'term', '제출일자', 'SBMT_YMD'), E('T2', 'term', '산출명', 'OT_NM'),
];
const SRC: TermSource = {
  dict: DICT, terms: [{ id: 'T1', kind: 'term', name: '제출일자', abbr: 'SBMT_YMD', domainId: 'D1' }, { id: 'T2', kind: 'term', name: '산출명', abbr: 'OT_NM', domainId: 'D2' }],
  domains: [{ id: 'D1', name: '연월일C8' }, { id: 'D2', name: '명V100' }],
  open: [{ doc: 'REQ-1', item: { kind: 'word', name: '검수', abbr: 'INSP', op: 'add' } }, { doc: 'REQ-2', item: { kind: 'term', name: '검수일자', abbr: 'INSP_YMD', op: 'add' } }],
};
const lex = termLexicon(SRC, {});
const opt = (o = {}) => ({ ...defaultTermOptions('_'), ...o });
const T = (name: string, o: Partial<TermTarget> = {}): TermTarget => ({ kind: 'attr', entityId: 'E1', itemId: `A-${name}`, entityName: '산출물', name, phys: '', st: 'unreg', code: 'W-UNREG', domainId: null, ...o });
const alts = (name: string, o: Partial<TermTarget> = {}, op = {}, l = lex) => termAlternatives(T(name, o), opt(op), l);
const best = (name: string, o: Partial<TermTarget> = {}, op = {}, l = lex) => alts(name, o, op, l)[0]!;

describe('[BH-term-wizard-026] 분해 대안 · 점수', () => {
  it('점수 순 — 1음절 의심은 15점 깎인다', () => {
    const a = alts('산출물제출');
    expect(a.map((x) => x.parts.map((p) => p.w).join('+')).slice(0, 2)).toEqual(['산출물+제출', '산출+물+제출']);
    expect(a.slice(0, 2).map((x) => [x.score, x.sus])).toEqual([[97, []], [79, ['물']]]); // 기본 우선순위 = 긴 단어(조각마다 3점)
    expect(a[0]!.why).toBe('단어 2개 모두 일치 · 분류어 없음 — 도메인 직접 지정');
  });
  it('명 · 단어 뒤 ‘자’는 1음절 의심이 아니다 · 맨 앞 ‘자’는 의심', () => {
    expect(best('제출자').sus).toEqual([]);
    expect(best('자제출').sus).toEqual(['자']);
  });
  it('미등록 조각 30점 + 글자마다 4점, 조각은 이어서 하나로', () => {
    const b = best('제출바나');
    expect([b.parts.map((p) => p.kind), b.unknown, b.score, b.phys]).toEqual([['word', 'unknown'], ['바나'], 63, 'SBMT_?']);
    expect(b.why).toContain('미등록 ‘바나’');
  });
  it('승인 대기 8 · 사용 불가 25 · 새 단어 5점', () => {
    expect([best('검수제출').score, best('옛말제출').score]).toEqual([89, 72]);
    expect(best('검수제출').why).toContain('승인 대기 ‘검수’ REQ-1');
    const l = termLexicon(SRC, { 바나: 'BNN' });
    expect([best('바나제출', {}, {}, l).score, best('바나제출', {}, {}, l).phys]).toEqual([92, 'BNN_SBMT']);
  });
  it('볼 수 없는 신청의 번호는 쓰지 않는다 · 삭제 보관 단어는 모르는 조각', () => {
    const l = termLexicon({ ...SRC, open: [{ doc: null, item: { kind: 'word', name: '검수', abbr: 'INSP', op: 'add' } }] }, {});
    expect(best('검수제출', {}, {}, l).why).toContain('승인 대기 ‘검수’ ·');
    expect(best('보관제출').unknown).toEqual(['보관']);
  });
  it('[BH-term-wizard-017] 우선순위 — 공통 · 기관 단어에 3점, 긴 단어는 조각 감점 3배', () => {
    expect(best('제출산출물', {}, { prio: 'org' }).score).toBe(100);
    expect(best('제출산출물', {}, { prio: 'common' }).score).toBe(100);
    expect(alts('제출산출물', {}, { prio: 'long' }).map((x) => x.score).slice(0, 2)).toEqual([97, 79]);
  });
  it('사전 용어면 그 용어의 약어 · 도메인 · +5', () => expect(best('제출일자')).toMatchObject({ termId: 'T1', phys: 'SBMT_YMD', domainId: 'D1', score: 100 }));
  it('신청 중 용어', () => expect(best('검수일자')).toMatchObject({ termId: null, openDoc: 'REQ-2' }));
  it('[BH-term-wizard-027] 끝 조각 보정 — ‘일’ → ‘일자’(−4)', () => {
    const b = best('제출일');
    expect([b.term, b.fix]).toEqual(['제출일자', ['일', '일자']]);
    expect(b.why).toContain('끝 ‘일’→분류어 ‘일자’ 보정');
  });
  it('[BH-term-wizard-019] 제외 문자를 지우고 나눈다', () => expect(best('제출 (일자)').term).toBe('제출일자'));
  it('[BH-term-wizard-014] 물리명 기준 — 약어 → 단어, 모르는 약어는 미등록, 물리명이 없으면 없음', () => {
    expect(best('x', { phys: 'SBMT_YMD' }, { basis: 'physical' }).term).toBe('제출일자');
    expect(best('x', { phys: 'SBMT_QQ' }, { basis: 'physical' }).unknown).toEqual(['QQ']);
    expect(alts('x', { phys: '' }, { basis: 'physical' })).toEqual([]);
  });
  it('[BH-term-wizard-020] 테이블명 행 — 끝 단어의 접미(사전 엔터티 용어가 없을 때)', () => {
    expect(best('산출물기본', { kind: 'entity' }, { suffix: { 기본: '_M' } }).phys).toBe('OTPT_M');
    expect(best('산출물기본', { kind: 'entity' }).domainId).toBeNull();
  });
  it('대안은 60개를 넘지 않는다', () => expect(alts('산출물'.repeat(12)).length).toBeLessThanOrEqual(60));
});

describe('[BH-term-wizard-027] 도메인 고르기', () => {
  it('모델 표준 → 이 영역 관례 → 사전 용어 관례 순', () => {
    expect(best('산출물일자')).toMatchObject({ domainId: 'D1', domainBy: 'dict' });
    const area = termDomainIndex([{ name: '가일자', domainId: 'D9' }, { name: '나일자', domainId: 'D9' }, { name: '다일자', domainId: 'D1' }], lex);
    const l = termLexicon({ ...SRC, areaDomains: area }, {});
    expect(best('산출물일자', {}, {}, l)).toMatchObject({ domainId: 'D9', domainBy: 'area' });
    expect(best('산출물일자', { st: 'ok', code: 'OK', domainId: 'D2' }, {}, l)).toMatchObject({ domainId: 'D2', domainBy: 'model' });
    expect(best('산출물제출')).toMatchObject({ domainId: null, domainBy: null });
  });
});

describe('[BH-term-wizard-025] 상태', () => {
  const st = (t: TermTarget, o = {}) => analyzeTerms([t], opt({ range: 'all', ...o }), lex)[0]!;
  it('비대상 · 예외 · 표준 · 신청 중 · 조합 가능 · 미등록 · 1음절', () => {
    expect(st(T('가', { st: 'na', code: 'X-NA' }))).toMatchObject({ state: 'na', auto: false, actionable: false });
    expect(st(T('가', { st: 'ex', code: 'X-EX' }))).toMatchObject({ state: 'ex', actionable: false });
    expect(st(T('제출일자', { st: 'ok', code: 'OK' }))).toMatchObject({ state: 'std', actionable: false });
    expect(st(T('제출일자', { st: 'okapply', code: 'T-HAVE' }))).toMatchObject({ state: 'std', actionable: true });
    expect(st(T('검수일자', { st: 'req', code: 'T-WAIT' }))).toMatchObject({ state: 'req', actionable: true });
    expect(st(T('산출물제출', { st: 'comb', code: 'T-COMB' }))).toMatchObject({ state: 'comb', actionable: true });
    expect(st(T('산출바나'))).toMatchObject({ state: 'unknown' });
    expect(st(T('자제출'))).toMatchObject({ state: 'suspect' });
  });
  it('[BH-term-wizard-021] 비대상 규칙 — 자동 비대상(속성만), 표준 · 신청 중은 그대로', () => {
    expect(st(T('임시', { phys: 'X_TMP' }))).toMatchObject({ state: 'na', auto: true, rule: '*_TMP', actionable: true });
    expect(st(T('임시', { phys: 'X_TMP', st: 'ok', code: 'OK' })).state).toBe('std');
    expect(st(T('임시', { phys: 'X_TMP', kind: 'entity' })).state).not.toBe('na');
  });
  it('[BH-term-wizard-015] 미준수만 — 표준 · 예외 · 비대상을 빼고 신청 중 · 규칙에 맞는 것은 남긴다(목업 491줄 · F-1226) · [013] 테이블명 빼기', () => {
    const ts = [T('가', { st: 'ok', code: 'OK' }), T('나', { st: 'ex', code: 'X-EX' }), T('다', { st: 'req', code: 'T-WAIT' }), T('등록일시', { st: 'na', code: 'X-NA-RULE' }), T('라'), T('마', { kind: 'entity' })];
    expect(analyzeTerms(ts, opt(), lex).map((r) => r.name)).toEqual(['다', '등록일시', '라', '마']);
    expect(analyzeTerms(ts, opt({ entityRows: false }), lex).map((r) => r.name)).toEqual(['다', '등록일시', '라']);
  });
  it('[BH-term-wizard-016] 대안은 최대 결과 수까지 · 고른 분해가 먼저', () => {
    const r = analyzeTerms([T('산출물제출')], opt({ max: 3 }), lex, { 'attr:E1:A-산출물제출': ['산출', '물', '제출'] })[0]!;
    expect(r.alts).toHaveLength(3);
    expect(r.alts[0]!.parts.map((p) => p.w)).toEqual(['산출', '물', '제출']);
    expect([r.alts[0]!.edited, r.state, r.altTotal >= 3]).toEqual([false, 'suspect', true]);
    const e = analyzeTerms([T('산출물제출')], opt(), lex, { 'attr:E1:A-산출물제출': ['산출물', '제출', '명'] })[0]!;
    expect([e.alts[0]!.edited, e.alts[0]!.term]).toEqual([true, '산출물제출명']);
  });
});

describe('[BH-term-wizard-048] ④ 신청 묶음', () => {
  it('새 단어 · 용어 · 미등록 — 테이블명이 하나라도 있으면 엔터티 용어, 사전 · 신청 중은 뺀다', () => {
    const l = termLexicon(SRC, { 바나: 'BNN' });
    const rows = analyzeTerms([T('바나제출'), T('바나제출', { kind: 'entity', itemId: 'E1' }), T('제출일자', { st: 'okapply', code: 'T-HAVE' }), T('검수일자', { st: 'req', code: 'T-WAIT' }), T('쿠키제출')], opt({ range: 'all' }), l);
    const g = termRequests(rows);
    expect([g.words[0]!.key, ...g.terms.map((x) => x.key), g.unknown[0]!.key]).toEqual(['word:attr:E1:A-바나제출:0', 'term:attr:E1:A-바나제출', 'term:attr:E1:A-검수일자', 'unknown:attr:E1:A-쿠키제출:0']);
    expect(g.words).toEqual([{ key: expect.any(String), name: '바나', abbr: 'BNN', at: ['attr:E1:A-바나제출', 'entity:E1:E1'] }]);
    expect(g.terms).toEqual([expect.objectContaining({ kind: 'entity-term', name: '바나제출', abbr: 'BNN_SBMT', domainId: null, parts: ['바나', '제출'], openDoc: null }), expect.objectContaining({ kind: 'term', name: '검수일자', openDoc: 'REQ-2' })]);
    expect(g.unknown).toEqual([{ key: expect.any(String), name: '쿠키', at: ['attr:E1:A-쿠키제출'] }]);
  });
});

describe('[BH-term-wizard-062][BH-term-wizard-063] ⑤ 표준 맞추기 고름', () => {
  it('용어 적용 · 신청 중 · 이름만 맞춤 · 비대상 — 기본 체크는 이름만 맞춤을 뺀다', () => {
    const rows = analyzeTerms([T('제출일', { st: 'comb', code: 'T-COMB' }), T('검수일'), T('산출물제출', { phys: 'X', st: 'comb', code: 'T-COMB' }), T('쿠키 제출'), T('임시', { phys: 'X_TMP' }), T('제출일자', { st: 'ok', code: 'OK' })], opt({ range: 'all' }), lex);
    const p = termPicks(rows);
    expect(p.map((x) => [x.pick.action, x.on])).toEqual([['apply_term', true], ['wait_term', true], ['name_only', false], ['name_only', false], ['mark_na', true]]);
    // [F-1212] 고름에는 늘 entityId(행의 엔터티) — 서버는 (entityId, itemId) 쌍으로 대상을 찾는다
    expect(p[0]!.pick).toEqual({ itemId: 'A-제출일', kind: 'attr', entityId: 'E1', action: 'apply_term', termId: 'T1' });
    expect(p.every((x) => x.pick.entityId === 'E1')).toBe(true);
    expect(p[1]!.pick).toMatchObject({ docId: 'REQ-2', proposal: { name: '검수일자', phys: 'INSP_YMD', domainId: 'D1' } });
    expect(p[3]!.pick.proposal).toEqual({ name: '쿠키제출' });
    expect(p[4]!.pick.why).toBe('비대상 규칙 *_TMP 일치');
  });
});

describe('표준 맞추기 적용 경로 다시 쓰기', () => {
  const attr = (id: string, name: string, phys = '') => ({ id, name, phys, type: 'V', len: 10, scale: null });
  const model = { entities: [{ id: 'E1', name: '산출물', phys: 'TB_A', attrs: [attr('A1', '제출일', 'SBMT_DD'), attr('A2', '쿠키 제출', 'CK')] }], relations: [] } as unknown as ModelCheckModel;
  const rows = stdJudge(model, { entries: DICT, open: [] }, {} as Parameters<typeof stdJudge>[2]);
  const D = { terms: [{ id: 'T1', kind: 'term' as const, name: '제출일자', abbr: 'SBMT_YMD', domainId: 'D1', ver: 1, status: 'active' as const }], domainTypes: { D1: { t: 'C', len: 8, scale: null } } };
  it('표준 맞추기 화면의 처리 목록은 그대로다', () => {
    const r = rows.find((x) => x.ai === 'A1')!;
    expect(alignActions(r, model)).not.toContain('apply_term');
    expect(wizardActions(r, model)).toEqual(expect.arrayContaining(['apply_term', 'wait_term', 'name_only', 'mark_na']));
  });
  it('고른 사전 용어로 맞춘다 · 이름만 맞춤은 이름 · 물리명 · 타입만 쓴다', () => {
    const [a, b] = wizardChanges(rows, model, D, [{ itemId: 'A1', kind: 'attr', action: 'apply_term', termId: 'T1' }, { itemId: 'A2', kind: 'attr', action: 'name_only', proposal: { name: '쿠키제출' } }]);
    expect(a!.fields).toMatchObject({ name: { before: '제출일', after: '제출일자' }, phys: { after: 'SBMT_YMD' }, len: { before: 10, after: 8 }, s: { after: 'ok' } });
    expect(b!.fields).toEqual({ name: { before: '쿠키 제출', after: '쿠키제출' } });
    expect(Object.keys(b!.was)).toEqual(['name', 'phys', 't', 'len', 'scale', 'domain', 's']);
    expect(alignStale(b!, { ...b!.was, phys: 'ZZ' })).toBe('changed');
    expect(alignStale({ ...b!, was: { name: '쿠키 제출' } }, b!.was)).toBe('changed');
  });
  it('[07] 이름만 맞춤 — 있던 도메인 연결을 덮지 않고, 타입을 그 도메인과 어긋나게 하지 않는다', () => {
    const run = (domain: string | undefined, domainId: string) =>
      wizardChanges(rows, { ...model, extra: { attrs: { A2: domain ? { domain } : {} } } } as unknown as ModelCheckModel, D, [{ itemId: 'A2', kind: 'attr', action: 'name_only', proposal: { name: '쿠키제출', phys: 'CK2', domainId } }])[0]!;
    expect(Object.keys(run('D9', 'D1').fields)).toEqual(['name', 'phys']);
    expect(Object.keys(run('D1', 'D1').fields)).toEqual(['name', 'phys', 't', 'len']);
    expect(Object.keys(run(undefined, 'D1').fields)).toEqual(['name', 'phys', 't', 'len']);
    expect(run('D9', 'D1').was.domain).toBe('D9'); // 그사이 도메인이 이어지면 재검토로
  });
  it('용어를 고르지 않은 적용 · 제안 없는 이름만 맞춤 · 문서 없는 신청 중은 하지 않는다', () => {
    const c = wizardChanges(rows, model, D, [{ itemId: 'A1', kind: 'attr', action: 'apply_term' }, { itemId: 'A1', kind: 'attr', action: 'name_only' }, { itemId: 'A1', kind: 'attr', action: 'wait_term', proposal: { name: 'x' } }, { itemId: 'NO', kind: 'attr', action: 'name_only' }, { itemId: 'A1', kind: 'attr', action: 'cand_register' }]);
    expect(c.map((x) => x.skip)).toEqual(['no_term', 'no_term', 'no_doc', 'gone', 'not_allowed']);
  });
  it('규칙으로만 비대상인 행은 다룰 수 있고, 직접 지정한 비대상 · 예외는 안 된다 · 승인 완료 행은 용어 적용만', () => {
    const r = rows.find((x) => x.ai === 'A1')!;
    const of = (st: string, code: string) => wizardActions({ ...r, st, code } as typeof r, model);
    expect(of('na', 'X-NA-RULE')).toEqual(['apply_term', 'wait_term', 'name_only', 'mark_na']);
    expect([of('na', 'X-NA'), of('ex', 'X-EX'), of('ok', 'T-DONE')]).toEqual([[], [], ['apply_term']]);
  });
  it('이미 표준인 행은 바꾸지 않는다', () => {
    const ok = rows.map((r) => (r.ai === 'A1' ? { ...r, st: 'ok' as const, code: 'OK' as never } : r));
    expect(wizardChanges(ok, model, D, [{ itemId: 'A1', kind: 'attr', action: 'apply_term', termId: 'T1' }])[0]!.skip).toBe('not_allowed');
  });
});

describe('입력 검사 · 저장한 분석', () => {
  it('조건 — 모르는 칸 · 범위 밖은 그 칸을 알린다', () => {
    expect(parseTermOptions({})).toEqual({ ok: true, value: defaultTermOptions() });
    for (const [o, f] of [[{ basis: 'x' }, 'basis'], [{ max: 4 }, 'max'], [{ sep: '___' }, 'sep'], [{ zz: 1 }, 'zz'], [{ strip: ['가나'] }, 'strip'], [{ suffix: { 가: 1 } }, 'suffix'], [{ newWords: { 가: '' } }, 'newWords'], [{ naRules: 'x' }, 'naRules']] as const)
      expect(parseTermOptions(o), JSON.stringify(o)).toEqual({ ok: false, field: f });
  });
  it('[BH-term-wizard-070][BH-term-wizard-082] 저장 — id로만, 이름 칸은 받지 않는다(R-28)', () => {
    const ok = { v: 2, step: 3, maxStep: 4, ver: 4, options: {}, entities: ['E1'], rows: { 'attr:E1:A1': { inc: true, words: ['산출', '제출'], apply: false } }, requests: { 'term:attr:E1:A1': true, 'word:entity:E1:E1:0': false }, filter: 'comb', listAll: false, current: 'attr:E1:A1', docIds: ['REQ-1'] };
    expect(parseTermDraft(ok).ok).toBe(true);
    expect(parseTermDraft({ ...ok, filter: null, current: null }).ok).toBe(true);
    for (const [o, f] of [[{ ...ok, maxStep: 2 }, 'maxStep'], [{ ...ok, filter: '전체' }, 'filter'], [{ ...ok, filter: undefined }, 'filter'], [{ ...ok, current: '산출물' }, 'current'], [{ ...ok, listAll: 1 }, 'listAll'], [{ ...ok, requests: { 'term:산출물': true } }, 'requests'], [{ ...ok, requests: { 'term:attr:E1:A1': 'x' } }, 'requests'], [{ ...ok, rows: { 'attr:E1:A1': { request: true } } }, 'rows']] as const)
      expect(parseTermDraft(o), f).toEqual({ ok: false, field: f });
    for (const [o, f] of [[{ ...ok, v: 1 }, 'v'], [{ ...ok, step: 6 }, 'step'], [{ ...ok, name: 'x' }, 'name'], [{ ...ok, rows: { '산출물.제출': {} } }, 'rows'], [{ ...ok, rows: { 'attr:E1:A1': { name: 'x' } } }, 'rows'], [{ ...ok, entities: [1] }, 'entities'], [{ ...ok, docIds: 'x' }, 'docIds'], [{ ...ok, options: { max: 1 } }, 'options.max']] as const)
      expect(parseTermDraft(o), f).toEqual({ ok: false, field: f });
    expect(parseTermDraft({ ...ok, entities: Array.from({ length: TERM_DRAFT_LIMITS.rows + 1 }, (_x, i) => `E${i}`) })).toEqual({ ok: false, field: 'entities' });
  });
});
