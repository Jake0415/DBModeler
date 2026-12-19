import { describe, expect, it, vi } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import ts from 'typescript';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { DICT_KINDS, SYSTEM_CODE_RE, TEST_ACCOUNTS, defaultCheckPolicy, type ErrorCode } from '@neodb/domain';
import { actorOf, checkItem, denyCodeOf, matrixCtx, openForKind, type CheckCtxInput, type PermId } from '@neodb/rules';
import { main as checkMain } from '../src/cli/check.js';
import { generateClient } from '../src/codegen.js';
import { PACKAGE_ROOT } from '../src/cli/shared.js';

/**
 * T-P2-G6F14 사전 검사 문맥 계약 조각(contract/fragments/dict-check-context.openapi.json, D-071).
 * 화면(G6F03 바구니 · G6F04 직접 등록 표)이 @neodb/rules dictCheck를 입력 중에 돌리도록 CheckCtxInput 모양을 그대로 내려준다 — BE 구현은 G6F11.
 * ① 조각 규칙(api:check C1 ~ C13) ② 스키마 ↔ CheckCtxInput: 조각에서 생성한 형이 CheckCtxInput에 대입되고, domain 원소 형이 생성 형에 대입된다(tsc)
 * ③ ajv로 실제 모양(defaultCheckPolicy 등) 통과 · batch · self 거부 ④ ETag · 304 ⑤ 권한 영향(dict.request).
 */
const FRAGMENT = resolve(PACKAGE_ROOT, 'contract/fragments/dict-check-context.openapi.json');
const EMPTY_OPEN = resolve(PACKAGE_ROOT, 'test/fixtures/empty.open-operations.json');
const REPO = resolve(PACKAGE_ROOT, '../..');
type Schema = { type?: string | string[]; enum?: unknown[]; required?: string[]; properties?: Record<string, Schema>; items?: Schema; pattern?: string; additionalProperties?: unknown; $ref?: string; description?: string };
type Resp = { description?: string; $ref?: string; headers?: Record<string, { description?: string; schema?: Schema }>; content?: Record<string, { schema?: Schema; examples?: Record<string, { value?: Record<string, unknown> }> }> };
type Op = { operationId: string; description: string; 'x-perm': string; 'x-errors': string[]; parameters?: Array<{ name: string; in: string; required?: boolean; schema: Schema; description?: string }>; requestBody?: unknown; responses: Record<string, Resp> };
const doc = JSON.parse(readFileSync(FRAGMENT, 'utf8')) as { info: { description: string }; paths: Record<string, Record<string, Op>>; components: { schemas: Record<string, Schema> } };
const S = doc.components.schemas;
const op = doc.paths['/api/v1/dictionary/check-context']!.get!;
const param = (n: string) => op.parameters!.find((p) => p.name === n)!;
const codesOf = (status: string) => Object.values(op.responses[status]?.content?.['application/json']?.examples ?? {}).map((e) => e.value?.code);

const ajv = new Ajv2020({ strict: false, allErrors: true });
ajv.addSchema({ $id: 'cc', components: doc.components });
const valid = (name: string, v: unknown) => {
  const f = ajv.getSchema(`cc#/components/schemas/${name}`)!;
  const ok = f(v) as boolean;
  return ok ? true : JSON.stringify(f.errors);
};

/** 화면이 받을 법한 실제 모양 — domain 기본 검수 기준 그대로 */
const sample = (): Required<Omit<CheckCtxInput, 'batch' | 'self' | 'orig'>> => ({
  dict: [
    { id: 'w1', kind: 'word', name: '고객', abbr: 'CUST', ver: 1, status: 'active', syn: ['손님'], forbid: ['고갱'], isFormat: false },
    { id: 'w2', kind: 'word', name: '번호', abbr: 'NO', ver: 2, status: 'active', syn: [], forbid: [], isFormat: true, cls: '번호' },
    { id: 'd1', kind: 'domain', name: '번호V20', abbr: 'NOV20', ver: 1, status: 'retired' },
  ],
  open: [
    { doc: 'REQ-2026-0001', item: { key: 'k1', kind: 'word', op: 'add', name: '회원', abbr: 'MBR' } },
    { doc: 'REQ-2026-0002', item: { key: 'k2', kind: 'code', op: 'add', name: '등급코드', abbr: 'GRD_CD', vals: [{ v: '01', nm: '일반' }], codeScope: 'system', sys: 'CRM' } },
    { doc: null, item: { kind: 'code', name: '상태코드' } },
    { doc: null, item: { kind: 'word', name: '계약', abbr: 'CNTR' } },
  ],
  policy: defaultCheckPolicy(),
  classes: [{ name: '번호', fw: '번호', group: 'G1', active: true }],
  groups: [{ id: 'G1', name: '식별', active: true }],
  types: [
    { ab: 'V', n: '문자(가변)', arg: 'n', active: true, scope: '공통' },
    { ab: 'TS', n: '일시', arg: 'f', active: false, scope: 'CRM' },
  ],
  sysName: { CRM: '고객관리' },
});

describe('dict-check-context 계약 조각 — operation · 쿼리 · 응답', () => {
  it('operation 1개 — GET /api/v1/dictionary/check-context · dictionaryGetCheckContext · dict.request · 본문 없음 · 새 오류 코드 없음', () => {
    const ids = Object.entries(doc.paths).flatMap(([p, item]) => Object.entries(item).map(([m, o]) => `${m.toUpperCase()} ${p} ${o.operationId} ${o['x-perm']}`));
    expect(ids).toEqual(['GET /api/v1/dictionary/check-context dictionaryGetCheckContext dict.request']);
    expect(op.requestBody).toBeUndefined();
    expect(doc.info.description).toMatch(/새 오류 코드 없음/);
    expect(doc.info.description).toMatch(/PERMS 변경 없음/);
  });

  it('쿼리 system(선택, 시스템 코드 형식) · If-None-Match 머리글 — 그 밖의 매개변수 없음', () => {
    expect(op.parameters!.map((p) => `${p.in}:${p.name}:${p.required ?? false}`)).toEqual(['query:system:false', 'header:If-None-Match:false']);
    expect(param('system').schema.pattern).toBe(SYSTEM_CODE_RE.source);
    expect(param('system').description).toMatch(/공통/);
  });

  it('응답 본문 = CheckCtxInput에서 batch · self를 뺀 모양 — 칸 7개 모두 필수 · 그 밖의 칸 거부(결재선 미리보기 linePreview만 선택 칸 — T-P2-G6F15)', () => {
    const c = S.DictCheckContext!;
    expect(c.required).toEqual(['dict', 'open', 'policy', 'classes', 'groups', 'types', 'sysName']);
    expect(Object.keys(c.properties!)).toEqual([...c.required!, 'linePreview']);
    expect(c.additionalProperties).toBe(false);
    expect(op.responses['200']!.content!['application/json']!.schema!.$ref).toBe('#/components/schemas/DictCheckContext');
    expect(S.DictCheckDictEntry!.properties!.kind!.$ref ?? S.DictCheckDictEntry!.properties!.kind!.enum).toBeTruthy();
    expect(S.DictKind!.enum).toEqual([...DICT_KINDS]);
    expect(S.DictCheckDictEntry!.properties!.status!.enum).toEqual(['active', 'retired', 'archived']);
    expect(op.description).toMatch(/batch · self/);
    expect(op.description).toMatch(/반영된/);
    expect(op.description).toMatch(/canUserSeeDoc/);
  });

  it('ajv — 실제 모양(defaultCheckPolicy 포함) 통과 · 200 예시 통과 · batch · self · 모르는 칸 거부', () => {
    expect(valid('DictCheckContext', sample())).toBe(true);
    const ex = op.responses['200']!.content!['application/json']!.examples!;
    for (const e of Object.values(ex)) expect(valid('DictCheckContext', e.value)).toBe(true);
    expect(valid('DictCheckContext', { ...sample(), batch: [] })).not.toBe(true);
    expect(valid('DictCheckContext', { ...sample(), self: 'w1' })).not.toBe(true);
    const bad = sample();
    (bad.dict[0] as unknown as Record<string, unknown>).scopeRaw = {};
    expect(valid('DictCheckContext', bad)).not.toBe(true);
    const noPolicy: Partial<ReturnType<typeof sample>> = sample();
    delete noPolicy.policy;
    expect(valid('DictCheckContext', noPolicy)).not.toBe(true);
  });

  it('200 예시를 checkItem(rules)에 그대로 넣으면 판정이 돈다(화면이 쓰는 방식)', () => {
    const ex = Object.values(op.responses['200']!.content!['application/json']!.examples!)[0]!.value as unknown as CheckCtxInput;
    const r = checkItem({ kind: 'word', name: '고객', abbr: 'CUST' }, ex);
    expect(Array.isArray(r)).toBe(true);
  });

  /* ---------- 수정 1 — TPG6F14-01 · 02 · 03 ---------- */
  type OpenEx = { doc: string | null; item: Record<string, unknown> & { kind: string; name: string } };
  const exOpen = () => Object.values(op.responses['200']!.content!['application/json']!.examples!).flatMap((e) => (e.value as { open: OpenEx[] }).open);
  const HIDDEN_KEYS = ['kind', 'name', 'abbr'];
  /** 볼 수 없는 문서 항목에 실리면 안 되는 칸 — 결재 원문(설명 · 코드값 · 의미 · 대상 시스템 …)과 서버 내부 칸 */
  const HIDDEN_BANNED: Record<string, unknown> = {
    key: 'i1', op: 'add', id: 'W00001', eng: 'Member', desc: '신청 설명', dom: '번호V20', isFormat: true, cls: '번호', syn: ['손님'], forbid: ['고갱'],
    scope: 'CRM', dg: '식별', fw: '번호', group: 'G1', vals: [{ v: '01', nm: '사용' }], codeScope: 'system', sys: 'CRM', scopeRaw: 'CRM', chg: { name: '회원' }, requester: 'tmod', step: 'da',
  };

  it('TPG6F14-01 — open 항목은 볼 수 있는 문서 · 볼 수 없는 문서(doc null) 두 스키마로 갈린다. 볼 수 없는 문서는 kind · name · abbr만(허용 목록)', () => {
    const o = S.DictCheckOpenItem as Schema & { oneOf?: Schema[] };
    expect(o.oneOf!.map((x) => x.$ref)).toEqual(['#/components/schemas/DictCheckOpenVisible', '#/components/schemas/DictCheckOpenHidden']);
    const vis = S.DictCheckOpenVisible!;
    const hid = S.DictCheckOpenHidden!;
    expect(vis.additionalProperties).toBe(false);
    expect(vis.required).toEqual(['doc', 'item']);
    expect(vis.properties!.doc!.type).toBe('string');
    expect(vis.properties!.item!.$ref).toBe('#/components/schemas/DictCheckCtxItem');
    expect(hid.additionalProperties).toBe(false);
    expect(hid.required).toEqual(['doc', 'item']);
    expect(hid.properties!.doc!.type).toBe('null');
    expect(hid.properties!.item!.$ref).toBe('#/components/schemas/DictCheckHiddenItem');
    // 수정 2(TPG6F14-R1-01) — 종류별 두 모양: 단어 = kind · name · abbr?, 그 밖 = kind · name만
    const hi = S.DictCheckHiddenItem as Schema & { oneOf?: Schema[] };
    expect(hi.oneOf!.map((x) => x.$ref)).toEqual(['#/components/schemas/DictCheckHiddenWord', '#/components/schemas/DictCheckHiddenOther']);
    const hw = S.DictCheckHiddenWord!;
    const ho = S.DictCheckHiddenOther!;
    expect(hw.additionalProperties).toBe(false);
    expect(Object.keys(hw.properties!)).toEqual(HIDDEN_KEYS);
    expect(hw.required).toEqual(['kind', 'name']);
    expect(hw.properties!.kind!.enum).toEqual(['word']);
    expect(ho.additionalProperties).toBe(false);
    expect(Object.keys(ho.properties!)).toEqual(['kind', 'name']);
    expect(ho.required).toEqual(['kind', 'name']);
    expect(ho.properties!.kind!.enum).toEqual((S.DictCheckKind!.enum as string[]).filter((k) => k !== 'word'));
    expect(op.description).toMatch(/단어가 아닌 종류는 kind · name만/);
    expect(hi.description).toMatch(/dict-check\.ts/); // 근거 줄(충돌 · 분해)
    expect(hi.description).toMatch(/§13\.2/);
    expect(op.description).toMatch(/kind · name · abbr/);
  });

  it('TPG6F14-01 — 볼 수 없는 문서 항목에 금지 칸(설명 · 코드값 · 의미 · 대상 시스템 · scopeRaw …)이 하나라도 들면 실패', () => {
    const hidden = (item: Record<string, unknown>) => ({ ...sample(), open: [{ doc: null, item }] });
    expect(valid('DictCheckContext', hidden({ kind: 'word', name: '계약', abbr: 'CNTR' }))).toBe(true);
    expect(valid('DictCheckContext', hidden({ kind: 'code', name: '상태코드' }))).toBe(true);
    for (const [k, v] of Object.entries(HIDDEN_BANNED)) {
      expect(valid('DictCheckContext', hidden({ kind: 'code', name: '상태코드', [k]: v })), `doc null 항목의 ${k}`).not.toBe(true);
    }
    expect(valid('DictCheckContext', hidden({ name: '상태코드' }))).not.toBe(true);
    // 수정 2(TPG6F14-R1-01) — abbr는 신규 단어만. 단어가 아닌 종류의 숨긴 항목에 abbr가 있으면 거부, 단어의 다른 금지 칸도 거부
    for (const kind of ['term', 'entity-term', 'domain', 'code', 'class']) {
      expect(valid('DictCheckContext', hidden({ kind, name: '상태코드' })), `doc null ${kind}`).toBe(true);
      expect(valid('DictCheckContext', hidden({ kind, name: '상태코드', abbr: 'STAT_CD' })), `doc null ${kind}의 abbr`).not.toBe(true);
    }
    expect(valid('DictCheckContext', hidden({ kind: 'word', name: '계약' }))).toBe(true);
    for (const [k, v] of Object.entries(HIDDEN_BANNED)) {
      expect(valid('DictCheckContext', hidden({ kind: 'word', name: '계약', abbr: 'CNTR', [k]: v })), `doc null 단어의 ${k}`).not.toBe(true);
    }
    expect(valid('DictCheckContext', hidden({ kind: 'nope', name: '계약' }))).not.toBe(true);
    // 볼 수 없는 문서인데 볼 수 있는 문서의 항목 모양(신청 값 전체)을 실으면 실패
    expect(valid('DictCheckContext', hidden({ key: 'k2', kind: 'code', op: 'add', name: '등급코드', vals: [{ v: '01', nm: '일반' }], codeScope: 'system', sys: 'CRM' }))).not.toBe(true);
    expect(valid('DictCheckOpenItem', { doc: null, item: { kind: 'word', name: '계약' }, requester: 'tmod' })).not.toBe(true);
  });

  it('TPG6F14-01 — 볼 수 있는 문서 항목도 서버 내부 칸(scopeRaw · chg) · 문서 정보(신청자 · 단계)는 금지', () => {
    const visible = (item: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({ ...sample(), open: [{ doc: 'REQ-2026-0001', item, ...extra }] });
    const full = { key: 'k2', kind: 'code', op: 'add', name: '등급코드', abbr: 'GRD_CD', desc: '등급', vals: [{ v: '01', nm: '일반' }], codeScope: 'system', sys: 'CRM' };
    expect(valid('DictCheckContext', visible(full))).toBe(true);
    expect(S.DictCheckCtxItem!.additionalProperties).toBe(false);
    for (const k of ['scopeRaw', 'chg', 'requester', 'step']) {
      expect(Object.keys(S.DictCheckCtxItem!.properties!)).not.toContain(k);
      expect(valid('DictCheckContext', visible({ ...full, [k]: 'x' })), `항목의 ${k}`).not.toBe(true);
    }
    expect(valid('DictCheckContext', visible(full, { requester: 'tmod' }))).not.toBe(true);
    expect(valid('DictCheckContext', visible(full, { step: 'da' }))).not.toBe(true);
  });

  it('TPG6F14-01 — 200 예시의 볼 수 없는 문서 항목은 허용 목록 칸만 싣는다', () => {
    const hidden = exOpen().filter((o) => o.doc === null);
    expect(hidden.length).toBeGreaterThan(0);
    for (const o of hidden) expect(Object.keys(o.item).filter((k) => !HIDDEN_KEYS.includes(k))).toEqual([]);
    for (const o of hidden.filter((x) => x.item.kind !== 'word')) expect(Object.keys(o.item).sort()).toEqual(['kind', 'name']);
    expect(hidden.some((o) => o.item.kind === 'word' && 'abbr' in o.item)).toBe(true);
    expect(hidden.some((o) => o.item.kind !== 'word')).toBe(true);
  });

  it('TPG6F14-02 — GET은 이름 입력이 없으므로 결재 중 모든 종류의 추가 항목을 싣는다(단어만으로 줄이지 않는다) — 설명 · 예시로 고정', () => {
    expect(op.description).toMatch(/모든 종류/);
    expect(op.description).toMatch(/단어 · 용어 · 엔터티 용어 · 도메인 · 코드/);
    expect(op.description).toMatch(/kind = 'word'/); // 기존 빌더의 이름 없는 경로 제한을 GET에는 쓰지 않는다
    expect(S.DictCheckContext!.properties!.open!.description).toMatch(/모든 종류/);
    const kinds = new Set(exOpen().map((o) => o.item.kind));
    for (const k of ['word', 'term', 'entity-term', 'domain', 'code']) expect([...kinds], `예시 open의 ${k}`).toContain(k);
    expect(exOpen().every((o) => o.item.op === undefined || o.item.op === 'add')).toBe(true);
    // 단어 외 항목이 실제로 판정에 쓰인다 — 결재 중 도메인과 같은 이름의 도메인 추가는 충돌
    const ex = Object.values(op.responses['200']!.content!['application/json']!.examples!)[0]!.value as unknown as CheckCtxInput;
    const dom = exOpen().find((o) => o.item.kind === 'domain')!;
    const msgs = checkItem({ kind: 'domain', name: dom.item.name, abbr: 'X' }, { ...ex, open: openForKind(ex.open!, 'domain') }).filter((p) => /신청/.test(p.msg)).map((p) => p.msg);
    expect(msgs).toEqual([dom.doc ? `${dom.doc}에서 같은 이름을 신청 중` : '같은 이름으로 다른 신청이 진행 중입니다']);
  });

  it('TPG6F14-03 — 화면은 open을 검사 항목과 같은 종류만 골라(openForKind) checkItem에 넘긴다 — 같은 이름 두 종류가 섞인 예시에서 신청 번호 · 문구', () => {
    expect(op.description).toMatch(/openForKind/);
    expect(op.description).toMatch(/같은 종류/);
    expect(S.DictCheckContext!.properties!.open!.description).toMatch(/openForKind/);
    const ex = Object.values(op.responses['200']!.content!['application/json']!.examples!)[0]!.value as unknown as CheckCtxInput;
    const open = ex.open!;
    const names = open.map((o) => `${o.item.kind}:${o.item.name}`);
    expect(names).toContain('term:회원');
    expect(names).toContain('word:회원');
    const docOf = (kind: string) => open.find((o) => o.item.kind === kind && o.item.name === '회원')!.doc;
    expect(docOf('term')).not.toBe(docOf('word'));
    const msg = (kind: 'word' | 'term' | 'code', o: CheckCtxInput['open']) => checkItem({ kind, name: '회원', abbr: 'MBR' }, { ...ex, open: o }).filter((p) => /신청/.test(p.msg)).map((p) => p.msg);
    // 전체 open을 그대로 넘기면 다른 종류(먼저 실린 용어) 문서의 번호가 나온다 — 그래서 골라 넘긴다
    expect(msg('word', open)).toEqual([`${docOf('term')}에서 같은 이름을 신청 중`]);
    expect(msg('word', openForKind(open, 'word'))).toEqual([`${docOf('word')}에서 같은 이름을 신청 중`]);
    expect(msg('term', openForKind(open, 'term'))).toEqual([`${docOf('term')}에서 같은 이름을 신청 중`]);
    expect(msg('code', openForKind(open, 'code'))).toEqual([]);
    // 볼 수 없는 문서의 같은 종류 — 번호 없는 문구
    const hid = open.find((o) => o.doc === null && o.item.kind === 'code')!;
    expect(checkItem({ kind: 'code', name: hid.item.name, abbr: 'X' }, { ...ex, open: openForKind(open, 'code') }).filter((p) => /신청/.test(p.msg)).map((p) => p.msg)).toEqual(['같은 이름으로 다른 신청이 진행 중입니다']);
  });

  it('ETag · 304 — 200 · 304에 ETag, 304는 본문 없음, Cache-Control private · no-cache', () => {
    const h200 = op.responses['200']!.headers!;
    expect(Object.keys(h200).sort()).toEqual(['Cache-Control', 'ETag']);
    expect(h200.ETag!.description).toMatch(/If-None-Match/);
    expect(h200['Cache-Control']!.description).toMatch(/private/);
    expect(h200['Cache-Control']!.description).toMatch(/no-cache/);
    const r304 = op.responses['304']!;
    expect(r304.content).toBeUndefined();
    expect(Object.keys(r304.headers!)).toEqual(['ETag']);
    expect(param('If-None-Match').schema.type).toBe('string');
  });

  it('오류 — 403 FORBIDDEN(dict.request 없음) · FORBIDDEN_SCOPE(범위 밖 · 없는 시스템) · 400 VALIDATION_FORMAT(system 형식)', () => {
    expect(op['x-errors']).toEqual(expect.arrayContaining(['FORBIDDEN', 'FORBIDDEN_SCOPE', 'VALIDATION_FORMAT', 'AUTH_REQUIRED', 'SERVER_INTERNAL']));
    expect(op['x-errors']).not.toContain('NOT_FOUND');
    expect(codesOf('403').sort()).toEqual(['FORBIDDEN', 'FORBIDDEN_SCOPE']);
    expect(codesOf('400')).toEqual(['VALIDATION_FORMAT']);
  });

  it('조각이 계약 검사(api:check 규칙 C1 ~ C13)를 통과한다', async () => {
    const out: string[] = [];
    const lg = vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const er = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const code = await checkMain([FRAGMENT], { openOperationsFile: EMPTY_OPEN });
    lg.mockRestore();
    er.mockRestore();
    expect(out.join('\n')).toContain('계약 검사 통과 — operation 1개');
    expect(code).toBe(0);
  });
});

/* ---------- 조각 → 생성 형 ↔ domain · rules 형(tsc) ---------- */
describe('생성 형 ↔ CheckCtxInput — 조각과 domain 형이 같은 모양', () => {
  it('생성 응답 형이 CheckCtxInput에 대입되고, domain 원소 형(CheckDictEntry · CheckOpenItem · CheckPolicy · CheckClass · CheckGroup · CheckType)이 생성 형에 대입된다', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'neodb-g6f14-'));
    try {
      await generateClient(doc, dir);
      const assert = [
        "import type { DictionaryGetCheckContextResponses, DictCheckContext, DictCheckOpenVisible, DictCheckOpenHidden } from './types.gen.js';",
        "import type { CheckCtxInput } from '@neodb/rules';",
        "import type { CheckDictEntry, CheckItem, CheckOpenItem, CheckPolicy, CheckClass, CheckGroup, CheckType } from '@neodb/domain';",
        'type Body = DictionaryGetCheckContextResponses[200];',
        'type Eq<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;',
        'const isCtx = (b: Body): CheckCtxInput => b;',
        'type El<A> = A extends ReadonlyArray<infer T> ? T : never;',
        'const e1 = (x: CheckDictEntry): El<DictCheckContext["dict"]> => x;',
        // open 항목 = 볼 수 있는 문서 | 볼 수 없는 문서(TPG6F14-01) — 둘 다 CheckOpenItem에 대입되고(isCtx), 볼 수 없는 문서 항목은 kind · name · abbr뿐
        'const e2 = (x: { doc: string; item: CheckItem }): DictCheckOpenVisible => x;',
        'const e2h = (x: { doc: null; item: { kind: "word"; name: string; abbr?: string } }): DictCheckOpenHidden => x;',
        'const e2o = (x: { doc: null; item: { kind: Exclude<CheckItem["kind"], "word">; name: string } }): DictCheckOpenHidden => x;',
        'export { e2o };',
        'const e2u = (x: El<DictCheckContext["open"]>): CheckOpenItem => x;',
        // 수정 2(TPG6F14-R1-01) — 숨긴 항목 = 단어(kind · name · abbr?) | 그 밖(kind · name만, abbr 칸 없음)
        'type HW = Extract<DictCheckOpenHidden["item"], { kind: "word" }>;',
        'type HO = Exclude<DictCheckOpenHidden["item"], { kind: "word" }>;',
        'const hk: Eq<keyof HW, "kind" | "name" | "abbr"> = true;',
        'const hko: Eq<keyof HO, "kind" | "name"> = true;',
        'const hkk: Eq<HO["kind"], Exclude<CheckItem["kind"], "word">> = true;',
        'const hwk: Eq<HW["kind"], "word"> = true;',
        'const hdw: DictCheckOpenHidden = { doc: null, item: { kind: "word", name: "a", abbr: "A" } };',
        '// @ts-expect-error 단어가 아닌 종류의 숨긴 항목에는 abbr를 실을 수 없다',
        'const hdo: DictCheckOpenHidden = { doc: null, item: { kind: "code", name: "a", abbr: "A" } };',
        'export { hko, hkk, hwk, hdw, hdo };',
        'const hd: Eq<DictCheckOpenHidden["doc"], null> = true;',
        'const vd: Eq<DictCheckOpenVisible["doc"], string> = true;',
        'const e3 = (x: CheckPolicy): DictCheckContext["policy"] => x;',
        'const e4 = (x: CheckClass): El<DictCheckContext["classes"]> => x;',
        'const e5 = (x: CheckGroup): El<DictCheckContext["groups"]> => x;',
        'const e6 = (x: CheckType): El<DictCheckContext["types"]> => x;',
        // T-P2-G6F15 — 결재선 미리보기(linePreview)만 CheckCtxInput 밖의 선택 칸(수 · 여부만). 그 밖의 칸은 그대로 CheckCtxInput
        // F-1205 · TP6G7C1-RR1-01 — groupRef는 엑셀 검사와 재검사 때 호출자가 넣는 서버 내부 문맥이므로 응답 키 비교에서 뺀다.
        'const k: Eq<Exclude<keyof Body, "linePreview">, Exclude<keyof CheckCtxInput, "batch" | "self" | "orig" | "common" | "groupRef">> = true;',
        'const lp: Eq<Body["linePreview"], { da: number; final: boolean; finalN: number } | undefined> = true;',
        'export { isCtx, e1, e2, e2h, e2u, hk, hd, vd, e3, e4, e5, e6, k, lp };',
        '',
      ].join('\n');
      writeFileSync(join(dir, 'assert.ts'), assert);
      const program = ts.createProgram([join(dir, 'assert.ts')], {
        strict: true,
        noEmit: true,
        skipLibCheck: true,
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
        paths: { '@neodb/rules': [join(REPO, 'packages/rules/src/index.ts')], '@neodb/domain': [join(REPO, 'packages/domain/src/index.ts')] },
      });
      const diags = ts.getPreEmitDiagnostics(program).map((d) => `${d.file ? d.file.fileName.split(/[\\/]/).pop() : ''}: ${ts.flattenDiagnosticMessageText(d.messageText, '\n')}`);
      expect(diags).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);
});

/* ---------- 권한 영향 — 가드(x-perm) 역할별 기대(시험 계정 전체) ---------- */
type Want = null | ErrorCode;
const F = 'FORBIDDEN' as const;
const actors = TEST_ACCOUNTS.map((a) => actorOf(a));
const ctx = matrixCtx(actors);
const all = (v: Want) => Object.fromEntries(TEST_ACCOUNTS.map((a) => [a.id, v]));
describe('권한 영향 — 역할별 기대', () => {
  it('검사 문맥(dict.request) — 모델러 · 업무 담당자 · DA 200, Admin · 기관 담당자 · 감리 · 조회만 · 중지 · 기한 403(POST /dictionary/check와 같음)', () => {
    const got = Object.fromEntries(actors.map((u) => [u.id, denyCodeOf(ctx, u, op['x-perm'] as PermId) ?? null]));
    expect(got).toEqual({ ...all(F), tda: null, tda2: null, tmod: null, tmodin: null, tdatmp: null, tmulti: null, tbiz: null });
  });
});
