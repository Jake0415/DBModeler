import { describe, expect, it, vi } from 'vitest';
import { STD_NA_RULES, stdNaMatch, termLexicon, type ModelCheckModel, type StdJudgeRow } from '@neodb/rules';
import { TERM_DRAFT_LIMITS, TERM_LIMITS, defaultTermOptions, type TermTarget } from '@neodb/domain';
import { analyzeInChunks, judgeInChunks, naRuleOf, orderOpen, parseAnalysisRequest, parseDraftBody, shortNames, targetsOf, unknownNames, usedDomainIds } from '../../src/term-wizard/term-analysis-calc.js';

/* T-P3-602b — 용어 자동분석 서버의 순수 계산(요청 검사 · 대상 만들기 · 나눠 계산) */
const err = (fn: () => unknown) => { try { fn(); } catch (e) { return (e as { getResponse(): unknown }).getResponse(); } return null; };
const model = (over: object = {}) => ({
  entities: [
    { id: 'E1', name: '산출물', phys: 'TB_PROD', desc: '', attrs: [{ id: 'A1', name: '제출일', phys: 'SBMT_DD' }, { id: 'A2', name: '등록일시', phys: 'REG_DT' }] },
    { id: 'E2', name: '요청', phys: '', desc: '', attrs: [{ id: 'A1', name: '바나제출', phys: 'X' }] },
  ],
  relations: [], extra: { attrs: { A1: { domain: 'D-1' } } }, ...over,
}) as unknown as ModelCheckModel;
const jr = (e: string, ai: string | null, st = 'unreg'): StdJudgeRow => ({ e, ent: '', key: '', a: '', ai, ...(ai === null ? { entRow: true as const } : {}), st, code: 'W-UNREG', s: 'unreg' }) as StdJudgeRow;
const lex = termLexicon({ dict: [{ id: 'W1', kind: 'word', name: '제출', abbr: 'SBMT', ver: 1, status: 'active', src: 'common' }], terms: [], domains: [], open: [] }, {});
const t = (name: string, o: Partial<TermTarget> = {}): TermTarget => ({ kind: 'attr', entityId: 'E1', itemId: name.slice(0, 20), entityName: '산출물', name, phys: '', st: 'unreg', code: 'W-UNREG', domainId: null, ...o });
const opt = (o: object = {}) => ({ ...defaultTermOptions(), range: 'all' as const, ...o });

describe('요청 검사', () => {
  it('조건 · 고른 엔터티 · 행 · 분해를 읽고, 적지 않은 연결자는 검수 기준 값', () => {
    const p = parseAnalysisRequest({ options: { range: 'all' }, entities: ['E1'], rowKeys: ['attr:E1:A1'], chosen: { 'attr:E1:A1': ['제출', '일'] } });
    expect(p.optionsWith('-')).toMatchObject({ range: 'all', sep: '-' });
    expect(parseAnalysisRequest({ options: { sep: '' } }).optionsWith('-').sep).toBe('');
    expect([...p.entities!]).toEqual(['E1']);
    expect([...p.rowKeys!]).toEqual(['attr:E1:A1']);
    expect(p.chosen).toEqual({ 'attr:E1:A1': ['제출', '일'] });
  });
  it.each([
    [null, 'options'], [{}, 'options'], [{ options: { max: 4 } }, 'options.max'], [{ options: {}, x: 1 }, 'x'], [{ options: {}, entities: [] }, 'entities'], [{ options: {}, entities: ['x'.repeat(65)] }, 'entities'],
    [{ options: {}, rowKeys: ['이름'] }, 'rowKeys'], [{ options: {}, chosen: { 이름: ['가'] } }, 'chosen'], [{ options: {}, chosen: { 'attr:E1:A1': [''] } }, 'chosen'], [{ options: {}, chosen: { 'attr:E1:A1': ['a\0'] } }, 'chosen'],
    [{ options: {}, entities: Array.from({ length: TERM_LIMITS.entities + 1 }, (_, i) => `E${i}`) }, 'entities'], [{ options: { newWords: { 'a\0': 'AA' } } }, 'options'],
  ])('%j → 400 %s', (b, field) => {
    expect(err(() => parseAnalysisRequest(b))).toMatchObject({ code: 'VALIDATION_FORMAT', field });
  });
});

describe('저장 본문', () => {
  const ok = { v: 2, step: 3, maxStep: 4, ver: 4, options: { max: 5 }, entities: ['E1'], rows: { 'attr:E1:A1': { words: ['제출'] } }, requests: {}, filter: null, listAll: false, current: null, docIds: [] };
  it('[BH-term-wizard-070] 받은 그대로(적지 않은 조건을 채우지 않는다)', () => expect(parseDraftBody(ok)).toEqual(ok));
  it.each([[{ ...ok, name: '산출물' }, 'name'], [{ ...ok, maxStep: 2 }, 'maxStep'], [{ ...ok, options: { max: 4 } }, 'options.max'], [{ ...ok, rows: { 'attr:E1:A1': { words: ['\0'] } } }, 'body'], [{ ...ok, docIds: ['\ud800'] }, 'body'], [null, 'body']])('%# → 400', (b, field) => {
    expect(err(() => parseDraftBody(b))).toMatchObject({ code: 'VALIDATION_FORMAT', field });
  });
  it('1MB를 넘으면 400', () => {
    const rows = Object.fromEntries(Array.from({ length: 5000 }, (_, i) => [`attr:E1:A${i}`, { words: ['가'.repeat(80)] }]));
    expect(JSON.stringify(rows).length).toBeLessThan(TERM_DRAFT_LIMITS.bytes); // 글자 수로는 안 넘고 바이트로 넘는다
    expect(err(() => parseDraftBody({ ...ok, rows }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'body' });
  });
});

describe('대상', () => {
  const rows = [jr('E1', 'A1'), jr('E1', 'A2', 'na'), jr('E2', null), jr('E2', 'A1')];
  it('판정 행마다 하나 — 같은 속성 id는 그 엔터티 것', () => {
    const got = targetsOf(model(), rows, { entities: null, rowKeys: null, entityRows: true }, new Set(['D-1']));
    expect(got.map((x) => [x.kind, x.entityId, x.itemId, x.name, x.entityName, x.phys])).toEqual([
      ['attr', 'E1', 'A1', '제출일', '산출물', 'SBMT_DD'], ['attr', 'E1', 'A2', '등록일시', '산출물', 'REG_DT'], ['entity', 'E2', 'E2', '요청', '요청', ''], ['attr', 'E2', 'A1', '바나제출', '요청', 'X'],
    ]);
  });
  it('엔터티 · 행 · 테이블명 거르기', () => {
    const f = (o: object) => targetsOf(model(), rows, { entities: null, rowKeys: null, entityRows: true, ...o }, new Set()).map((x) => `${x.kind}:${x.entityId}:${x.itemId}`);
    expect(f({ entities: new Set(['E2']) })).toEqual(['entity:E2:E2', 'attr:E2:A1']);
    expect(f({ rowKeys: new Set(['attr:E2:A1']) })).toEqual(['attr:E2:A1']);
    expect(f({ entityRows: false })).not.toContain('entity:E2:E2');
  });
  it('[R-28] 볼 수 없는 도메인 id는 싣지 않는다', () => {
    const one = model({ entities: [model().entities[0]] });
    expect(targetsOf(one, rows, { entities: null, rowKeys: null, entityRows: true }, new Set(['D-1']))[0]!.domainId).toBe('D-1');
    expect(targetsOf(one, rows, { entities: null, rowKeys: null, entityRows: true }, new Set())[0]!.domainId).toBeNull();
  });
  it('판정에 넘길 모델은 긴 이름을 자르고 원본은 그대로', () => {
    const m = model({ entities: [{ id: 'E1', name: '가'.repeat(500), phys: '', attrs: [{ id: 'A1', name: '나'.repeat(500), phys: 'P' }] }] });
    const s = shortNames(m);
    expect([s.entities[0]!.name.length, s.entities[0]!.attrs[0]!.name.length, m.entities[0]!.name.length]).toEqual([TERM_LIMITS.name, TERM_LIMITS.name, 500]);
  });
});

describe('나눠 계산', () => {
  it('비대상 규칙은 rules stdNaMatch와 같은 답', () => {
    const rules = [...STD_NA_RULES, ' *a*b* ', '', 'X.Y', '*'];
    for (const r of rules) for (const v of ['ABC_TMP', 'TMP', 'FILLER1', 'filler', 'REG_DT', '등록일시', 'xaybz', 'ba', 'X.Y', 'XaY', '', ' REG_ID '])
      expect(naRuleOf({ name: '', phys: v }, [r]), `${r} / ${v}`).toBe(stdNaMatch({ name: '', phys: v }, [r]));
    expect(naRuleOf({ name: '등록일시', phys: 'A_TMP' }, STD_NA_RULES)).toBe('*_TMP');
  });
  it('행의 순서 · 규칙 이름을 지킨다', async () => {
    const r = await analyzeInChunks([t('제출'), t('등록일시'), t('바나제출')], opt(), lex, {});
    expect(r.map((x) => [x.name, x.state, x.rule])).toEqual([['제출', 'comb', null], ['등록일시', 'na', '등록일시'], ['바나제출', 'unknown', null]]);
  });
  it('미준수만이면 규칙에 맞는 비대상만 남는다(BH-term-wizard-015)', async () => {
    const r = await analyzeInChunks([t('제출', { st: 'na', code: 'X-NA' }), t('등록일시', { st: 'na', code: 'X-NA-RULE' })], opt({ range: 'todo' }), lex, {});
    expect(r.map((x) => x.name)).toEqual(['등록일시']);
  });
  it('미준수만이어도 신청 중인 항목은 남는다 — ④에서 신청한 것을 ⑤에서 ‘신청 중’으로 반영한다(목업 term-wizard.html 491줄)', async () => {
    const r = await analyzeInChunks([t('제출', { st: 'req', code: 'T-WAIT' }), t('바나제출', { st: 'ok', code: 'OK' })], opt({ range: 'todo' }), lex, {});
    expect(r.map((x) => [x.name, x.state, x.actionable])).toEqual([['제출', 'req', true]]);
  });
  it('아주 긴 이름 · 별표가 많은 규칙에서 멈추지 않는다', async () => {
    const long = '가'.repeat(100_000);
    const at = performance.now();
    const r = await analyzeInChunks([t(long), t('제출', { phys: 'A'.repeat(199) })], opt({ naRules: [`${'*A'.repeat(31)}*B`] }), lex, {});
    expect(performance.now() - at).toBeLessThan(2000);
    expect(r.map((x) => [x.name.length, x.alts.length > 0])).toEqual([[100_000, false], [2, true]]);
  });
  it('계산 중에도 다른 일이 돈다', async () => {
    // 기계 속도와 상관없게 — 시계를 볼 때마다 1초가 지난 것으로 한다(대상마다 양보)
    let now = 0, ticks = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => (now += 1000));
    try {
      setImmediate(() => ticks++);
      await analyzeInChunks([t('바나제출'), t('바나'), t('제출')], opt(), lex, {});
    } finally { clock.mockRestore(); }
    expect(ticks).toBe(1);
  });
  it('판정도 나눠 부른다 — 큰 엔터티는 따로, 결과 · 순서는 한 번에 부른 것과 같다', async () => {
    const m = model({ entities: [3, 400, 2, 1].map((n, i) => ({ id: `E${i}`, name: `엔터티${i}`, phys: 'P', attrs: Array.from({ length: n }, (_, k) => ({ id: `A${i}_${k}`, name: '가', phys: 'A' })) })) });
    const sizes: number[] = [];
    const judge = (x: ModelCheckModel) => { sizes.push(x.entities.length); return x.entities.flatMap((e) => e.attrs.map((a) => jr(e.id, a.id))); };
    expect(await judgeInChunks(m, judge)).toEqual(m.entities.flatMap((e) => e.attrs.map((a) => jr(e.id, a.id))));
    expect(sizes).toEqual([2, 2]);
  });
  it('쓰는 도메인 · 미등록 조각을 모은다', async () => {
    const r = await analyzeInChunks([t('바나제출', { domainId: 'D-9' })], opt(), lex, {});
    expect(usedDomainIds(r)).toEqual(['D-9']);
    expect(unknownNames(r)).toContain('바나');
  });
  it('진행 중 신청 — 볼 수 있는 가장 먼저 올린 문서가 남는다', () => {
    const o = (doc: string, seen: boolean) => ({ doc, seen });
    expect(orderOpen([o('A', false), o('B', true), o('C', true)], (x) => x.seen).map((x) => x.doc)).toEqual(['A', 'C', 'B']);
  });
});
