import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsMod from 'ajv-formats';
import {
  DOMAIN_GROUP_ACTS, DOMAIN_GROUP_CONFLICTS, DOMAIN_GROUP_LIMITS, ERROR_CODES, POLICY_CONFLICTS, POLICY_PROPOSAL_STATES, POLICY_RULE_FIELDS, POLICY_RULE_KINDS, checkApprovalClassItem, checkDomainGroupBody,
  checkDomainGroupStatusBody, checkPolicyBody, checkPolicyDecideBody, checkPolicyImpactBody, checkPolicyProposalBody, checkPolicySaveBody, defaultPolicyBody, httpStatusOf, policyProposalNo,
} from '@neodb/domain';
import { PERM_IDS, PERMS, policyChanges, policyOf } from '@neodb/rules';
import { main as checkMain } from '../src/cli/check.js';
import { PACKAGE_ROOT } from '../src/cli/shared.js';

/** T-P3-301 — 검수 기준(rules) · 도메인 그룹(domain-groups) 계약 조각. 서버 302 · 화면 303 · 304가 이어받는다 */
type Json = Record<string, unknown>;
type Media = { schema: Json; example?: unknown; examples?: Record<string, { value: unknown }> };
type Op = {
  operationId: string; 'x-perm': string | string[]; 'x-errors': string[]; parameters?: Array<{ $ref?: string }>;
  requestBody?: { content: Record<string, Media> }; responses: Record<string, { content: Record<string, Media>; headers?: Json }>;
};
type Schema = Json & { properties?: Record<string, Schema>; enum?: unknown[]; items?: Schema };
type Doc = { paths: Record<string, Record<string, Op>>; components: { schemas: Record<string, Schema> } };
const file = (n: string) => resolve(PACKAGE_ROOT, `contract/fragments/${n}.openapi.json`);
const load = (n: string) => JSON.parse(readFileSync(file(n), 'utf8')) as Doc;
const DOCS = { rules: load('rules'), 'domain-groups': load('domain-groups') };
const ALL = Object.values(DOCS).flatMap((d) => Object.entries(d.paths).flatMap(([path, o]) => Object.entries(o).map(([m, op]) => ({ path, m, op, d }))));
const opOf = (id: string) => ALL.find((x) => x.op.operationId === id)!;
const json = (op: Op) => op.requestBody!.content['application/json']!;
const refs = (op: Op) => (op.parameters ?? []).map((p) => p.$ref?.split('/').pop()).filter(Boolean);
const bodies = (m: Media): unknown[] => [...(m.example !== undefined ? [m.example] : []), ...Object.values(m.examples ?? {}).map((x) => x.value)];

function validator(d: Doc) {
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  (addFormatsMod as unknown as (a: Ajv2020) => void)(ajv);
  ajv.addSchema({ $id: 'f', components: d.components });
  return (schema: Json, v: unknown): true | string => {
    const fn = ajv.compile(JSON.parse(JSON.stringify(schema).replace(/"#\/components/g, '"f#/components')) as Json);
    return (fn(v) as boolean) ? true : JSON.stringify(fn.errors);
  };
}

describe('T-P3-301 계약 조각', () => {
  it.each([['rules', 9], ['domain-groups', 6]] as const)('%s 조각이 계약 검사를 통과한다 — 공개 · 세션 전용 operation 없음', async (name, n) => {
    const out: string[] = [];
    const l = vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const e = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const code = await checkMain([file(name)], { openOperationsFile: resolve(PACKAGE_ROOT, 'test/fixtures/empty.open-operations.json') });
    l.mockRestore();
    e.mockRestore();
    expect(out.join('\n')).toContain(`계약 검사 통과 — operation ${n}개`);
    expect(code).toBe(0);
  });

  it('권한 — 보기 · 제안은 로그인한 모두(dict.view), 기준은 rules.edit(DA · Admin), 그룹은 dict.group(DA)', () => {
    expect(Object.fromEntries(ALL.map((x) => [x.op.operationId, x.op['x-perm']]))).toEqual({
      rulePolicyGet: 'dict.view', rulePolicySave: 'rules.edit', rulePolicyListVersions: 'dict.view', rulePolicyGetVersion: 'dict.view', rulePolicyStartImpact: 'rules.edit', rulePolicyGetImpact: 'rules.edit',
      rulePolicyListProposals: 'dict.view', rulePolicyPropose: 'dict.view', rulePolicyDecideProposal: 'rules.edit',
      domainGroupsList: 'dict.view', domainGroupsCreate: 'dict.group', domainGroupsGet: 'dict.view', domainGroupsUpdate: 'dict.group', domainGroupsSetStatus: 'dict.group', domainClassesGet: 'dict.view',
    });
    for (const x of ALL) expect(PERM_IDS as readonly string[]).toContain(x.op['x-perm']);
    const roles = (id: string) => PERMS.find((p) => p.id === id)!.roles;
    expect([roles('dict.view'), roles('rules.edit'), roles('dict.group')]).toEqual([['*'], ['da', 'admin'], ['da']]);
  });

  it('모든 예시가 자기 스키마에 맞고, 오류 예시는 x-errors의 코드 · 그 상태이며 x-errors마다 예시가 있다', () => {
    for (const { op, d } of ALL) {
      const valid = validator(d);
      for (const m of Object.values(op.requestBody?.content ?? {})) for (const b of bodies(m)) expect(valid(m.schema, b), `${op.operationId} 요청`).toBe(true);
      const seen = new Set<string>();
      for (const [st, r] of Object.entries(op.responses)) {
        const m = Object.values(r.content)[0]!;
        expect(bodies(m).length, `${op.operationId} ${st}`).toBeGreaterThan(0);
        for (const b of bodies(m)) {
          expect(valid(m.schema, b), `${op.operationId} ${st} ${JSON.stringify(b)}`).toBe(true);
          if (st.startsWith('2')) continue;
          const code = (b as Json).code as (typeof ERROR_CODES)[number];
          seen.add(code);
          expect(httpStatusOf(code), `${op.operationId} ${code}`).toBe(Number(st));
        }
      }
      expect([...seen].sort(), op.operationId).toEqual([...op['x-errors']].sort());
    }
  });

  it('잠금 · 멱등 — 있는 것을 바꾸면 If-Match, 새로 만들면 Idempotency-Key, 쓰기는 모두 행위자 확인', () => {
    const need = Object.fromEntries(ALL.filter((x) => x.m !== 'get').map((x) => [x.op.operationId, refs(x.op).filter((r) => ['IfMatch', 'IdempotencyKey', 'ActorId'].includes(r!)).sort()]));
    const lock = ['ActorId', 'IfMatch'], make = ['ActorId', 'IdempotencyKey'];
    expect(need).toEqual({
      rulePolicySave: lock, rulePolicyStartImpact: make, rulePolicyPropose: make, rulePolicyDecideProposal: lock, domainGroupsCreate: make, domainGroupsUpdate: lock, domainGroupsSetStatus: lock,
    });
    for (const id of ['rulePolicyGet', 'domainGroupsGet']) expect(Object.keys(opOf(id).op.responses['200']!.headers ?? {}), id).toEqual(['ETag']);
    for (const x of ALL) if (refs(x.op).includes('IfMatch')) expect(x.op['x-errors'], x.op.operationId).toEqual(expect.arrayContaining(['CONFLICT_STALE_REVISION', 'VALIDATION_REQUIRED_INPUT']));
  });

  it('요청 본문이 domain 파서와 같다 — 예시는 받고, 빈 본문 · 모르는 칸은 둘 다 거절', () => {
    const parse = {
      rulePolicySave: checkPolicySaveBody, rulePolicyStartImpact: checkPolicyImpactBody, rulePolicyPropose: checkPolicyProposalBody, rulePolicyDecideProposal: checkPolicyDecideBody,
      domainGroupsCreate: checkDomainGroupBody, domainGroupsUpdate: checkDomainGroupBody, domainGroupsSetStatus: checkDomainGroupStatusBody,
    };
    for (const [id, f] of Object.entries(parse)) {
      const { op, d } = opOf(id), m = json(op), valid = validator(d);
      for (const b of bodies(m)) expect(f(b).ok, id).toBe(true);
      for (const bad of [{}, null, { ...(bodies(m)[0] as Json), zz: 1 }]) {
        expect(valid(m.schema, bad), id).not.toBe(true);
        expect(f(bad).ok, id).toBe(false);
      }
    }
  });

  it('저장 본문 — 영향 id · 확인 · 사유의 모양, 제안의 칸은 그 종류의 것만', () => {
    const base = { body: defaultPolicyBody(), impactId: '2f6c1d1e-7b1a-4f0e-8d55-6a0f4f7a0c11' };
    expect(checkPolicySaveBody({ ...base, why: ' 정비 ' })).toEqual({ ok: true, value: { ...base, ack: false, why: '정비' } });
    for (const [o, field] of [[{ impactId: 'x' }, 'impactId'], [{ ack: 1 }, 'ack'], [{ why: 'x'.repeat(1001) }, 'why'], [{ body: {} }, 'schemaVersion']] as const) expect(checkPolicySaveBody({ ...base, ...o })).toEqual({ ok: false, field });
    expect(checkPolicyImpactBody({ body: 1 })).toEqual({ ok: false, field: 'body' });
    const p = { k: 'term', f: 'abbr', want: ' 8자 ', why: '연계' };
    expect(checkPolicyProposalBody(p)).toEqual({ ok: true, value: { ...p, want: '8자' } });
    for (const [o, field] of [[{ k: 'naming' }, 'k'], [{ f: 'eng' }, 'f'], [{ want: ' ' }, 'want'], [{ why: '' }, 'why']] as const) expect(checkPolicyProposalBody({ ...p, ...o })).toEqual({ ok: false, field });
    expect(checkPolicyDecideBody({ state: 'open' })).toEqual({ ok: false, field: 'state' });
    expect([policyProposalNo(1), policyProposalNo(1234)]).toEqual(['PP-001', 'PP-1234']);
  });

  it('정책 본문 스키마가 domain 검증과 같은 답을 낸다 — null · [] · all · 범위 밖 · 빠진 칸', () => {
    const valid = validator(DOCS.rules), schema = { $ref: '#/components/schemas/PolicyBody' };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const cases: Array<[boolean, (b: any) => void]> = [
      [true, () => undefined], [true, (b) => { Object.assign(b.fields.word.abbr, { max: null, chars: [], special: 'all' }); }], [true, (b) => { b.naming.sep = ''; }],
      [false, (b) => { b.fields.word.abbr.max = 0; }], [false, (b) => { b.fields.word.abbr.chars = ['x']; }], [false, (b) => { b.naming.sep = '/'; }], [false, (b) => { delete b.model.attr; }],
      [false, (b) => { b.modelInput.minLen = 0; }], [false, (b) => { b.props = []; }], [false, (b) => { b.model.entitySuffix = [{ w: '', a: 'M' }]; }],
    ];
    for (const [ok, f] of cases) {
      const b = structuredClone(defaultPolicyBody());
      f(b);
      expect([valid(schema, b) === true, checkPolicyBody(b).ok], f.toString()).toEqual([ok, ok]);
    }
  });

  it('예시 — 저장한 적이 없는 기준은 기본값이고, 저장 응답의 차이는 rules가 계산한 것과 같다', () => {
    const ex = (id: string, st: string) => opOf(id).op.responses[st]!.content['application/json']!.example as Json;
    expect(ex('rulePolicyGet', '200')).toEqual(policyOf(null));
    const saved = ex('rulePolicySave', '200') as { policy: { body: ReturnType<typeof defaultPolicyBody> }; changes: unknown };
    expect(policyChanges(defaultPolicyBody(), saved.policy.body)).toEqual(saved.changes);
  });

  it('값 목록이 domain과 같다', () => {
    const P = DOCS.rules.components.schemas, G = DOCS['domain-groups'].components.schemas;
    const reasons = (s: Schema) => s.properties!.detail!.properties!.reason!.enum;
    expect(P.PolicyRuleKind!.enum).toEqual(POLICY_RULE_KINDS);
    for (const [k, fs] of Object.entries(POLICY_RULE_FIELDS)) {
      const at = k === 'entity' || k === 'attr' ? P.PolicyBody!.properties!.model! : P.PolicyBody!.properties!.fields!;
      expect(Object.keys(at.properties![k]!.properties!), k).toEqual([...fs]);
    }
    expect(P.PolicyProposal!.properties!.state!.enum).toEqual([...POLICY_PROPOSAL_STATES]);
    expect(reasons(P.PolicyStateConflict!)).toEqual([...POLICY_CONFLICTS]);
    expect(reasons(G.DomainGroupStateConflict!)).toEqual([...DOMAIN_GROUP_CONFLICTS]);
    expect(G.DomainGroupLogRow!.properties!.act!.enum).toEqual([...DOMAIN_GROUP_ACTS]);
    expect([G.DomainGroupRequest!.properties!.name!.maxLength, G.DomainGroupRequest!.properties!.description!.maxLength]).toEqual([DOMAIN_GROUP_LIMITS.name, DOMAIN_GROUP_LIMITS.description]);
  });

  it('분류 신청 — 추가 · 변경 · 사용 중지마다 필수 칸이 다르고, 스키마와 domain 파서가 같은 답을 낸다', () => {
    const valid = validator(DOCS['domain-groups']), schema = { $ref: '#/components/schemas/ApprovalClassItem' };
    const add = { kind: 'class', op: 'add', name: '순번', after: { name: '순번', fw: '순번', groupId: 'G1', description: '' } };
    const chg = { kind: 'class', op: 'change', id: 'C1', ver: 1, name: '번호', after: { fw: '순번' } };
    const ret = { kind: 'class', op: 'retire', id: 'C1', ver: 1, name: '번호', why: '쓰지 않는 분류 정리' };
    const without = (o: Json, k: string) => Object.fromEntries(Object.entries(o).filter(([x]) => x !== k));
    const cases: Array<[boolean, string, unknown]> = [
      [true, '추가', add], [true, '변경', chg], [true, '사용 중지', ret],
      [false, '추가에 id', { ...add, id: 'C1' }], [false, '추가에 after 없음', without(add, 'after')], [false, '추가에 형식단어 없음', { ...add, after: without(add.after, 'fw') }],
      [false, '변경에 id 없음', without(chg, 'id')], [false, '변경에 ver 없음', without(chg, 'ver')], [false, '변경에 바뀐 칸 없음', { ...chg, after: {} }], [false, '변경에 사유', { ...chg, why: 'x' }],
      [false, '사용 중지에 사유 없음', without(ret, 'why')], [false, '사용 중지에 빈 사유', { ...ret, why: '' }], [false, '공백 사유', { ...ret, why: '  ' }], [false, '사유 1,001자', { ...ret, why: 'x'.repeat(1001) }], [false, '사용 중지에 after', { ...ret, after: { name: 'x' } }],
      [false, '삭제', { ...ret, op: 'delete' }], [false, '다른 종류', { ...add, kind: 'word' }], [false, '이름 21자', { ...add, name: 'x'.repeat(21) }], [false, '모르는 칸', { ...add, zz: 1 }], [false, '버전 0', { ...ret, ver: 0 }], [false, '빈 값', null],
    ];
    for (const [ok, n, b] of cases) expect([valid(schema, b) === true, checkApprovalClassItem(b).ok], n).toEqual([ok, ok]);
    expect(Object.keys(DOCS['domain-groups'].components.schemas.DomainClassHistoryRow!.properties!)).toContain('why');
  });

  it('이미 있는 사전 · 결재 조각과 operation · 경로가 겹치지 않는다', () => {
    const others = ['dict', 'dict-batch', 'dict-changes', 'dict-check-context', 'dict-publish', 'candidates', 'approvals', 'catalog', 'std-align', 'model-p3', 'search'].map(load);
    const ids = others.flatMap((d) => Object.values(d.paths).flatMap((o) => Object.values(o).map((op) => op.operationId)));
    const paths = others.flatMap((d) => Object.keys(d.paths));
    for (const x of ALL) {
      expect(ids).not.toContain(x.op.operationId);
      expect(paths).not.toContain(x.path);
    }
  });
});
