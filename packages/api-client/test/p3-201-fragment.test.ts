import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsMod from 'ajv-formats';
import {
  CAND_CONFLICTS, CAND_KINDS, CAND_LIMITS, CAND_STATES, DICT_LIFES, DICT_PUBLISH_CONFLICTS, DICT_PURGE_BLOCKS, ERROR_CODES, checkCandGuideBody, checkCandLinkBody, checkCandRegisterBody, checkCandWhyBody,
  checkDictPublishBody, checkDictPurgeBody, httpStatusOf,
} from '@neodb/domain';
import { DICT_RELATED_MAX, PERM_IDS, PERMS } from '@neodb/rules';
import { main as checkMain } from '../src/cli/check.js';
import { PACKAGE_ROOT } from '../src/cli/shared.js';

/** T-P3-201 — 후보 큐(candidates) · 공표 · 영구 삭제 · 재진단(dict-publish) 계약 조각. 서버 202 · 화면 203 · 204가 이어받는다 */
type Json = Record<string, unknown>;
type Media = { schema: Json; example?: unknown; examples?: Record<string, { value: unknown }> };
type Op = {
  operationId: string; 'x-perm': string | string[]; 'x-errors': string[]; parameters?: Array<{ $ref?: string; name?: string; schema?: Json }>;
  requestBody?: { content: Record<string, Media> }; responses: Record<string, { content: Record<string, Media>; headers?: Json }>;
};
type Doc = { paths: Record<string, Record<string, Op>>; components: { schemas: Record<string, Json & { properties?: Record<string, Json> }> } };
const file = (n: string) => resolve(PACKAGE_ROOT, `contract/fragments/${n}.openapi.json`);
const load = (n: string) => JSON.parse(readFileSync(file(n), 'utf8')) as Doc;
const DOCS = { candidates: load('candidates'), 'dict-publish': load('dict-publish') };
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

describe('T-P3-201 계약 조각', () => {
  it.each([['candidates', 7], ['dict-publish', 10]] as const)('%s 조각이 계약 검사를 통과한다 — 공개 · 세션 전용 operation 없음', async (name, n) => {
    const out: string[] = [];
    const l = vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const e = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const code = await checkMain([file(name)], { openOperationsFile: resolve(PACKAGE_ROOT, 'test/fixtures/empty.open-operations.json') });
    l.mockRestore();
    e.mockRestore();
    expect(out.join('\n')).toContain(`계약 검사 통과 — operation ${n}개`);
    expect(code).toBe(0);
  });

  it('[MD-42][MD-43] 권한 — 보기는 dict.view, 등록은 dict.request, 처리는 cand.decide, 공표 · 영구 삭제는 DA 권한(이미 있는 id)', () => {
    expect(Object.fromEntries(ALL.map((x) => [x.op.operationId, x.op['x-perm']]))).toEqual({
      candidatesList: 'dict.view', candidatesGet: 'dict.view', candidatesRegister: 'dict.request', candidatesLink: 'cand.decide', candidatesReject: 'cand.decide', candidatesGuide: 'cand.decide', candidatesReopen: 'cand.decide',
      publicationsGetState: 'dict.view', publicationsList: 'dict.view', publicationsGet: 'dict.view', publicationsCreate: 'dict.publish', dictionaryExportChanges: 'dict.view', dictionaryListPurged: ['dict.purge', 'audit.view'],
      dictionaryCheckPurge: 'dict.purge', dictionaryPurge: 'dict.purge', dictionaryGetRelated: 'dict.view', dictionaryRediagnose: 'dict.view',
    });
    for (const x of ALL) for (const p of [x.op['x-perm']].flat()) expect(PERM_IDS as readonly string[]).toContain(p);
    for (const id of ['cand.decide', 'dict.publish', 'dict.purge']) expect(PERMS.find((p) => p.id === id)!.roles).toEqual(['da']);
  });

  it('[MD-24][MD-43] 모든 예시가 자기 스키마에 맞고, 오류 예시는 x-errors의 코드 · 그 상태이며 x-errors마다 예시가 있다', () => {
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

  it('[MD-43] 잠금 · 멱등 — 있는 것을 바꾸면 If-Match, 새로 만들면 Idempotency-Key, 쓰기는 모두 행위자 확인', () => {
    const need = Object.fromEntries(ALL.filter((x) => x.m !== 'get').map((x) => [x.op.operationId, refs(x.op).filter((r) => ['IfMatch', 'IdempotencyKey', 'ActorId'].includes(r!)).sort()]));
    const lock = ['ActorId', 'IfMatch'];
    expect(need).toEqual({
      candidatesRegister: ['ActorId', 'IdempotencyKey'], candidatesLink: lock, candidatesReject: lock, candidatesGuide: lock, candidatesReopen: lock,
      publicationsCreate: ['ActorId', 'IdempotencyKey', 'IfMatch'], dictionaryPurge: lock, dictionaryRediagnose: ['ActorId'],
    });
    for (const [id, st] of [['candidatesGet', '200'], ['publicationsGetState', '200'], ['dictionaryCheckPurge', '200']] as const) expect(Object.keys(opOf(id).op.responses[st]!.headers ?? {}), id).toEqual(['ETag']);
    for (const x of ALL) if (refs(x.op).includes('IfMatch')) expect(x.op['x-errors'], x.op.operationId).toEqual(expect.arrayContaining(['CONFLICT_STALE_REVISION', 'VALIDATION_REQUIRED_INPUT']));
  });

  it('[MD-42][MD-43] 요청 본문 · 값 목록이 domain 파서와 같다', () => {
    const parse = { candidatesRegister: checkCandRegisterBody, candidatesLink: checkCandLinkBody, candidatesReject: checkCandWhyBody, candidatesGuide: checkCandGuideBody, publicationsCreate: checkDictPublishBody, dictionaryPurge: checkDictPurgeBody };
    for (const [id, f] of Object.entries(parse)) {
      const { op, d } = opOf(id), m = json(op), valid = validator(d);
      for (const b of bodies(m)) expect(f(b).ok, id).toBe(true);
      for (const bad of [{}, { ...(bodies(m)[0] as Json), zz: 1 }]) {
        expect(valid(m.schema, bad), id).not.toBe(true);
        expect(f(bad).ok, id).toBe(false);
      }
    }
    const C = DOCS.candidates.components.schemas, P = DOCS['dict-publish'].components.schemas;
    expect(C.CandKind!.enum).toEqual([...CAND_KINDS]);
    expect(C.CandState!.enum).toEqual([...CAND_STATES]);
    expect(C.CandRegisterRequest!.properties!.items!.maxItems).toBe(CAND_LIMITS.items);
    expect((C.CandRegisterItem!.properties!.places as Json).maxItems).toBe(CAND_LIMITS.places);
    const reasons = (s: Json & { properties?: Record<string, Json> }) => ((s.properties!.detail as { properties: Record<string, Json> }).properties.reason as Json).enum;
    expect(reasons(C.CandStateConflict!)).toEqual([...CAND_CONFLICTS]);
    expect([...(reasons(P.PublishStaleConflict!) as string[]), ...(reasons(P.PublishEmptyConflict!) as string[])]).toEqual([...DICT_PUBLISH_CONFLICTS]);
    expect(reasons(P.PurgeBlockedConflict!)).toEqual([...DICT_PURGE_BLOCKS]);
    expect(P.DictLife!.enum).toEqual([...DICT_LIFES]);
    expect(P.DictRelated!.properties!.items!.maxItems).toBe(DICT_RELATED_MAX);
  });

  it('[MD-43] D-109 — candLinks는 cand.decide를 다시 검사하고(403), 범위 밖 위치 · 볼 수 없는 신청은 식별자를 싣지 않는다', () => {
    const S = DOCS.candidates.components.schemas, valid = validator(DOCS.candidates);
    const links = S.ApprovalCreateCandFields!.properties!.candLinks as Json & { description: string };
    expect(links['x-perm']).toBe('cand.decide');
    expect(links['x-errors']).toEqual(['FORBIDDEN', 'CONFLICT_STATE', 'VALIDATION_FORMAT']);
    for (const t of ['403 FORBIDDEN', 'candLinksAllowed', '연결 없이']) expect(links.description).toContain(t);
    const create = Object.values(load('approvals').paths).flatMap((o) => Object.values(o)).find((o) => o.operationId === 'approvalsCreate')!;
    expect(create['x-errors']).toEqual(expect.arrayContaining(links['x-errors'] as string[]));
    const place = { areaId: null, areaName: null, systemName: null, ver: null, entId: null, entName: '산출물', attrId: null, attrName: '수령자명', by: { id: 'kim', name: null }, at: '2026-12-11T00:00:00Z' };
    expect(valid(S.CandPlace!, place)).toBe(true);
    const req = S.CandidateDetail!.properties!.openRequest as Json;
    expect(valid(req, null)).toBe(true);
    expect(valid(req, { docId: 'REQ-2026-0012', itemKey: 'i1' })).toBe(true);
    expect(valid(req, { docId: null, itemKey: 'i1' })).not.toBe(true);
    const ex = bodies(opOf('candidatesGet').op.responses['200']!.content['application/json']!) as Array<{ places: Json[] }>;
    for (const p of ex.flatMap((x) => x.places)) if (p.areaId === null) expect([p.areaName, p.systemName, p.ver, p.entId, p.attrId]).toEqual([null, null, null, null, null]);
  });

  it('[MD-42] 이미 있는 응답 · 요청에 더할 칸(x-adds-to)은 실제 조각의 스키마를 가리키고, 아직 없는 이름이다', () => {
    const adds = Object.values(DOCS).flatMap((d) => Object.entries(d.components.schemas).filter(([, s]) => Array.isArray(s['x-adds-to'])));
    expect(adds.map(([n]) => n).sort()).toEqual(['ApprovalCreateCandFields', 'DictChangeExtraFields', 'DictChangePageExtraFields', 'DictDetailLifeFields', 'DictSearchLifeFields']);
    for (const [n, s] of adds) for (const t of s['x-adds-to'] as string[]) {
      const [f, p] = t.split('#/components/schemas/') as [string, string];
      const target = load(f.replace('.openapi.json', '')).components.schemas[p];
      expect(target, `${n} → ${t}`).toBeDefined();
      for (const k of Object.keys(s.properties!)) expect(Object.keys(target!.properties ?? {}), `${t}.${k}`).not.toContain(k);
    }
  });
});
