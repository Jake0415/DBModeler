import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsMod from 'ajv-formats';
import {
  DICT_KINDS, COMMON_APPLY_STATES, COMMON_BATCH_STATUSES, COMMON_CHANGES, COMMON_ISSUES, COMMON_KINDS, COMMON_LIMITS, STD_ALIGN_ACTIONS, STD_JUDGE_STATES, TERM_DRAFT_LIMITS, TERM_LIMITS, TERM_MAX_CHOICES, TERM_ROW_KEY_RE, TERM_STATES,
  alignWatch, defaultTermOptions, emptyCommonCounts, parseTermDraft, type TermTarget,
} from '@neodb/domain';
import { analyzeTerms, termLexicon } from '@neodb/rules';
import { main as checkMain } from '../src/cli/check.js';
import { PACKAGE_ROOT } from '../src/cli/shared.js';

/** T-P3-601 — 공통표준 새 판 · 용어 자동분석 조각. 602가 앱 문서로 옮긴다 */
type Json = Record<string, unknown>;
type Media = { schema: Json; example?: unknown };
type Op = { operationId: string; 'x-perm': string; 'x-errors': string[]; parameters: Array<{ $ref?: string }>; requestBody?: { content: Record<string, Media> }; responses: Record<string, { content?: Record<string, Media> }> };
type Schema = Json & { properties?: Record<string, Schema>; required?: string[]; enum?: unknown[]; items?: Schema; maxItems?: number; maxProperties?: number };
type Doc = { paths: Record<string, Record<string, Op>>; components: { schemas: Record<string, Schema> } };
const file = (n: string) => resolve(PACKAGE_ROOT, `contract/fragments/${n}.openapi.json`);
const load = (n: string) => JSON.parse(readFileSync(file(n), 'utf8')) as Doc;
const NAMES = ['common-editions', 'term-analysis'] as const;
const docs = Object.fromEntries(NAMES.map((n) => [n, load(n)])) as Record<(typeof NAMES)[number], Doc>;
const opsOf = (d: Doc) => Object.entries(d.paths).flatMap(([path, o]) => Object.entries(o).map(([m, op]) => ({ ...op, at: `${m.toUpperCase()} ${path}` })));
const validator = (d: Doc) => {
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  (addFormatsMod as unknown as (a: Ajv2020) => void)(ajv);
  ajv.addSchema({ $id: 'f', components: d.components });
  return (schema: Json, v: unknown): unknown => {
    const fn = ajv.compile(JSON.parse(JSON.stringify(schema).replace(/"#\/components/g, '"f#/components')) as Json);
    return (fn(v) as boolean) ? null : fn.errors;
  };
};
const C = docs['common-editions'].components.schemas, T = docs['term-analysis'].components.schemas;
const ref = (n: string) => ({ $ref: `#/components/schemas/${n}` });

describe('T-P3-601 계약 조각', () => {
  it.each([['common-editions', 11], ['term-analysis', 4]] as const)('%s — 계약 검사 통과 · 공개 operation 없음', async (n, count) => {
    const out: string[] = [];
    const l = vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const e = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const code = await checkMain([file(n)], { openOperationsFile: resolve(PACKAGE_ROOT, 'test/fixtures/empty.open-operations.json') });
    l.mockRestore();
    e.mockRestore();
    expect(out.join('\n')).toContain(`계약 검사 통과 — operation ${count}개`);
    expect(code).toBe(0);
  });
  it('[BH-std-common-030] 권한 — 보기 · 올리기는 사전 보기, 고르기 · 보완 · 신청만 공통표준 올리기. 분석은 모델 보기', () => {
    expect(Object.fromEntries(opsOf(docs['common-editions']).map((o) => [o.operationId, o['x-perm']]))).toEqual({
      commonBatchesUpload: 'dict.view', commonBatchesList: 'dict.view', commonBatchesGet: 'dict.view', commonBatchesListRows: 'dict.view', commonBatchesPick: 'dict.common', commonBatchesSetSupplement: 'dict.common',
      commonBatchesSubmit: 'dict.common', commonBatchesDiscard: 'dict.view', commonBatchesExportConflicts: 'dict.view', commonEditionsListItems: 'dict.view', commonEditionsCompare: 'dict.view',
    });
    expect(opsOf(docs['term-analysis']).map((o) => [o.at, o['x-perm']])).toEqual([
      ['POST /api/v1/areas/{areaId}/versions/{ver}/term-analysis', 'model.view'], ['GET /api/v1/areas/{areaId}/term-draft', 'model.view'], ['PUT /api/v1/areas/{areaId}/term-draft', 'model.view'], ['DELETE /api/v1/areas/{areaId}/term-draft', 'model.view'],
    ]);
  });
  it('쓰기는 행위자 확인 · 낙관 잠금 · 멱등 키', () => {
    const has = (id: string) => opsOf(docs['common-editions']).concat(opsOf(docs['term-analysis'])).find((o) => o.operationId === id)!.parameters.map((p) => p.$ref?.split('/').pop()).filter(Boolean);
    for (const id of ['commonBatchesPick', 'commonBatchesSetSupplement', 'commonBatchesSubmit', 'commonBatchesDiscard', 'termDraftSave']) expect(has(id), id).toEqual(expect.arrayContaining(['IfMatch', 'ActorId']));
    for (const id of ['commonBatchesUpload', 'commonBatchesSubmit']) expect(has(id), id).toEqual(expect.arrayContaining(['IdempotencyKey', 'ActorId']));
  });
  it('예시가 스키마에 맞는다', () => {
    let n = 0;
    for (const d of Object.values(docs)) {
      const check = validator(d);
      for (const o of opsOf(d)) for (const m of [...Object.values(o.requestBody?.content ?? {}), ...Object.values(o.responses).flatMap((r) => Object.values(r.content ?? {}))])
        if (m.example !== undefined) { n++; expect(check(m.schema, m.example), o.operationId).toBeNull(); }
    }
    expect(n).toBe(8);
  });
  it('값 목록 · 상한이 domain과 같다', () => {
    const p = (s: Record<string, Schema>, n: string) => s[n]!.properties!;
    expect([C.CommonKind!.enum, C.CommonChange!.enum, p(C, 'CommonBatch').status!.enum, p(C, 'CommonApply').state!.enum, p(C, 'CommonIssue').code!.enum]).toEqual([COMMON_KINDS, COMMON_CHANGES, COMMON_BATCH_STATUSES, COMMON_APPLY_STATES, Object.keys(COMMON_ISSUES)]);
    expect(Object.keys(p(C, 'CommonCounts')).sort()).toEqual(Object.keys(emptyCommonCounts()).sort());
    expect([p(C, 'CommonPickRequest').keys!.maxItems, p(C, 'CommonSupplementRequest').values!.maxItems, p(C, 'CommonIssue').items!.maxItems]).toEqual([COMMON_LIMITS.pickKeys, COMMON_LIMITS.supplementValues, COMMON_LIMITS.issueItems]);
    for (const f of ['approvals', 'dict-changes']) expect([...load(f).components.schemas.ApprovalItemKind!.enum!].sort(), f).toEqual([...DICT_KINDS, 'class'].sort()); // T-P3-602a가 조각으로 옮김
    expect([p(T, 'TermRow').state!.enum, p(T, 'TermOptions').max!.enum, [...(p(T, 'TermRow').st!.enum as string[])].sort()]).toEqual([TERM_STATES, TERM_MAX_CHOICES, [...STD_JUDGE_STATES].sort()]);
    expect(Object.keys(p(T, 'TermOptions'))).toEqual(Object.keys(defaultTermOptions()));
    expect([p(T, 'TermAnalysisRequest').entities!.maxItems, p(T, 'TermAnalysis').rows!.maxItems, p(T, 'TermDraft').entities!.maxItems, p(T, 'TermDraft').docIds!.maxItems]).toEqual([TERM_LIMITS.entities, TERM_LIMITS.rows, TERM_DRAFT_LIMITS.rows, TERM_DRAFT_LIMITS.docs]);
    expect((p(T, 'TermAnalysisRequest').rowKeys!.items as Json).pattern).toBe(TERM_ROW_KEY_RE.source);
    expect(T.StdAlignWizardAction!.enum).toEqual([...STD_ALIGN_ACTIONS, 'name_only']);
    for (const k of alignWatch('attr', 'name_only')) expect(T.StdAlignWizardAction!.description).toContain(k);
  });
  it('rules가 낸 분석 결과가 응답 스키마에 맞는다', () => {
    const lex = termLexicon({ dict: [{ id: 'W1', kind: 'word', name: '제출', abbr: 'SBMT', ver: 1, status: 'active', src: 'common' }], terms: [], domains: [], open: [] }, { 바나: 'BNN' });
    const t = (name: string, kind: 'attr' | 'entity' = 'attr'): TermTarget => ({ kind, entityId: 'E1', itemId: name, entityName: '가', name, phys: '', st: 'unreg', code: 'W-UNREG', domainId: null });
    const rows = analyzeTerms([t('제출일'), t('바나제출'), t('모름'), t('', 'entity')], { ...defaultTermOptions(), range: 'all' }, lex);
    expect(rows).toHaveLength(4);
    for (const r of rows) expect(validator(docs['term-analysis'])(ref('TermRow'), r), r.name).toBeNull();
  });
  it('[BH-term-wizard-070] 저장 본문 — 계약과 domain이 같은 것을 받고 거절한다(이름 칸 없음)', () => {
    const check = validator(docs['term-analysis']);
    const ok = { v: 2, step: 3, maxStep: 4, ver: 4, options: {}, entities: ['E1'], rows: { 'attr:E1:A1': { inc: true, words: ['제출'] } }, requests: { 'word:attr:E1:A1:0': true }, filter: 'comb', listAll: false, current: 'attr:E1:A1', docIds: ['REQ-1'] };
    const no = [{ ...ok, name: '산출물' }, { ...ok, v: 1 }, { ...ok, step: 6 }, { ...ok, rows: { '산출물.제출': {} } }, { ...ok, rows: { 'attr:E1:A1': { name: 'x' } } }, { ...ok, options: { max: 4 } }, { ...ok, options: { strip: ['가나'] } }, { ...ok, options: { newWords: { 가: '1' } } }];
    for (const v of [ok, { ...ok, options: { naRules: null, newWords: { 가: 'GA' } } }]) { expect(check(ref('TermDraft'), v)).toBeNull(); expect(parseTermDraft(v).ok).toBe(true); }
    for (const v of no) { expect(check(ref('TermDraft'), v), JSON.stringify(v)).not.toBeNull(); expect(parseTermDraft(v).ok).toBe(false); }
  });
  it('[06] 이름만 맞춤 적용 — was에 비교 필드가 다 있어야 한다(domain alignWatch와 같은 열쇠)', () => {
    const check = validator(docs['term-analysis']);
    for (const kind of ['attr', 'entity'] as const) {
      const keys = alignWatch(kind, 'name_only');
      const pick = (ks: readonly string[], action = 'name_only') => ({ itemId: 'A1', kind, action, was: Object.fromEntries(ks.map((k) => [k, null])) });
      expect(check(ref('StdAlignWizardApplyPick'), pick(keys))).toBeNull();
      for (const k of keys) expect(check(ref('StdAlignWizardApplyPick'), pick(keys.filter((x) => x !== k))), `${kind} ${k}`).not.toBeNull();
      expect(check(ref('StdAlignWizardApplyPick'), pick([], 'mark_na'))).toBeNull();
    }
    expect(T.StdAlignWizardAction!['x-adds-to']).toContain('std-align.openapi.json#/components/schemas/StdAlignApplyPick/properties/action');
  });
  it('[10] 저장 본문의 빠진 칸 · 틀린 칸', () => {
    const check = validator(docs['term-analysis']);
    const ok: Json = { v: 2, step: 3, maxStep: 3, ver: 4, options: {}, entities: [], rows: {}, requests: {}, filter: null, listAll: false, current: null, docIds: [] };
    expect(check(ref('TermDraft'), ok)).toBeNull();
    for (const k of Object.keys(ok)) { const v = { ...ok }; delete v[k]; expect(check(ref('TermDraft'), v), k).not.toBeNull(); expect(parseTermDraft(v).ok, k).toBe(false); }
    for (const o of [{ maxStep: 6 }, { filter: '전체' }, { requests: { '산출물': true } }, { current: '산출물' }, { rows: { 'attr:E1:A1': { request: true } } }]) { expect(check(ref('TermDraft'), { ...ok, ...o }), JSON.stringify(o)).not.toBeNull(); expect(parseTermDraft({ ...ok, ...o }).ok).toBe(false); }
  });
  it('고르기 — 열쇠 목록이나 전체 중 하나만', () => {
    const check = validator(docs['common-editions']);
    for (const v of [{ picked: true, keys: ['a'] }, { picked: false, all: {} }, { picked: true, all: { kind: 'word' } }]) expect(check(ref('CommonPickRequest'), v)).toBeNull();
    for (const v of [{ picked: true }, { keys: ['a'] }, { picked: true, keys: ['a'], all: {} }, { picked: true, keys: [] }]) expect(check(ref('CommonPickRequest'), v), JSON.stringify(v)).not.toBeNull();
  });
  it('더하는 칸은 실제 조각의 자리를 가리킨다 — 결재 종류에 분류 세 곳', () => {
    const adds = Object.values(docs).flatMap((d) => Object.entries(d.components.schemas)).filter(([, s]) => Array.isArray(s['x-adds-to']));
    expect(adds.map(([n]) => n)).toEqual(['ApprovalCreateClassItem', 'StdAlignSourceFields', 'StdAlignWizardAction', 'StdAlignWizardApplyPick']);
    for (const [n, s] of adds) for (const t of s['x-adds-to'] as string[]) {
      const [f, p] = t.split('.openapi.json#/components/schemas/') as [string, string];
      expect(p.split('/').reduce<Json | undefined>((o, k) => o?.[k] as Json | undefined, load(f).components.schemas), `${n} → ${t}`).toBeDefined();
    }
  });
});
