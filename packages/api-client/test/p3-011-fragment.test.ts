import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsMod from 'ajv-formats';
import {
  ERROR_CODES, GLOBAL_SEARCH_GROUPS, GLOBAL_SEARCH_LIMITS, TRASH_ITEM_KEY_MAX, TRASH_ITEM_KEY_RE, TRASH_KINDS, TRASH_PURGE_ACT, TRASH_PURGE_MAX_ITEMS, checkTrashPurgeBody, httpStatusOf, parseCollabPurgeReply, parseGlobalSearchQuery,
} from '@neodb/domain';
import { PERM_IDS, PERMS } from '@neodb/rules';
import { main as checkMain } from '../src/cli/check.js';
import { PACKAGE_ROOT } from '../src/cli/shared.js';

/** T-P3-011 — 모델 · 판정 보강(model-p3) · 전체 검색(search) 계약 조각. 서버 014 · collab 013 · 화면 015 · 708이 이어받는다 */
type Json = Record<string, unknown>;
type Media = { schema: Json; example?: unknown; examples?: Record<string, { value: Json }> };
type Op = {
  operationId: string; description: string; 'x-perm': string; 'x-errors': string[]; parameters: Array<{ $ref?: string; name?: string; schema?: Json }>;
  requestBody?: { content: Record<string, Media> }; responses: Record<string, { description: string; content: Record<string, Media> }>;
};
type Doc = { paths: Record<string, Record<string, Op>>; components: { schemas: Record<string, Json> } };
const file = (n: string) => resolve(PACKAGE_ROOT, `contract/fragments/${n}.openapi.json`);
const load = (n: string) => JSON.parse(readFileSync(file(n), 'utf8')) as Doc;
const DOCS = { 'model-p3': load('model-p3'), search: load('search') };
const opsOf = (d: Doc) => Object.entries(d.paths).flatMap(([path, o]) => Object.entries(o).map(([m, op]) => ({ path, m, op })));
const ALL = Object.values(DOCS).flatMap((d) => opsOf(d).map((x) => ({ ...x, d })));
const opOf = (id: string) => ALL.find((x) => x.op.operationId === id)!;

function validator(d: Doc) {
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  (addFormatsMod as unknown as (a: Ajv2020) => void)(ajv);
  ajv.addSchema({ $id: 'f', components: d.components });
  return (schema: Json, v: unknown): true | string => {
    const fn = ajv.compile(JSON.parse(JSON.stringify(schema).replace(/"#\/components/g, '"f#/components')) as Json);
    return (fn(v) as boolean) ? true : JSON.stringify(fn.errors);
  };
}
const bodies = (m: Media): unknown[] => [...(m.example !== undefined ? [m.example] : []), ...Object.values(m.examples ?? {}).map((x) => x.value)];

describe('T-P3-011 계약 조각', () => {
  it.each([['model-p3', 5], ['search', 1]] as const)('[BH-model-516][BH-_shell-022] %s 조각이 계약 검사를 통과한다 — 공개 · 세션 전용 operation 없음', async (name, n) => {
    const out: string[] = [];
    const l = vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const e = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const code = await checkMain([file(name)], { openOperationsFile: resolve(PACKAGE_ROOT, 'test/fixtures/empty.open-operations.json') });
    l.mockRestore();
    e.mockRestore();
    expect(out.join('\n')).toContain(`계약 검사 통과 — operation ${n}개`);
    expect(code).toBe(0);
  });

  it('[BH-model-516] 권한 — 고치는 것은 model.edit, 읽는 것은 model.view(이미 있는 id)', () => {
    expect(Object.fromEntries(ALL.map((x) => [x.op.operationId, x.op['x-perm']]))).toEqual({
      modelVersionsPurgeTrash: 'model.edit', modelVersionsReflectPhys: 'model.edit', modelVersionsGetPhysBasis: 'model.view', modelVersionsGetDictLinks: 'model.view', modelVersionsListPeople: 'model.view', searchGlobal: 'model.view',
    });
    for (const x of ALL) expect(PERM_IDS as readonly string[]).toContain(x.op['x-perm']);
    // 전체 검색은 모든 역할이 쓴다 — 결재 문서는 열람 필터로 거른다
    expect(PERMS.find((p) => p.id === 'model.view')!.roles).toEqual(['*']);
  });

  it('[BH-model-516][BH-_shell-022] 모든 예시가 자기 스키마에 맞고, 오류 예시는 x-errors의 코드 · 그 상태이며 x-errors마다 예시가 있다', () => {
    for (const { op, d } of ALL) {
      const valid = validator(d);
      for (const m of Object.values(op.requestBody?.content ?? {})) for (const b of bodies(m)) expect(valid(m.schema, b), `${op.operationId} 요청`).toBe(true);
      const seen = new Set<string>();
      for (const [st, r] of Object.entries(op.responses)) {
        const m = r.content['application/json']!;
        expect(bodies(m).length, `${op.operationId} ${st}`).toBeGreaterThan(0);
        for (const b of bodies(m)) {
          expect(valid(m.schema, b), `${op.operationId} ${st} ${JSON.stringify(b)}`).toBe(true);
          if (st === '200') continue;
          const code = (b as Json).code as (typeof ERROR_CODES)[number];
          seen.add(code);
          expect(httpStatusOf(code), `${op.operationId} ${code}`).toBe(Number(st));
        }
      }
      expect([...seen].sort(), op.operationId).toEqual([...op['x-errors']].sort());
    }
  });

  it('[BH-model-516] 완전히 지우기 요청 · 응답이 domain 파서와 같은 모양 · 상한, 설명에 감사 act', () => {
    const { op, d } = opOf('modelVersionsPurgeTrash');
    const req = op.requestBody!.content['application/json']!;
    expect(checkTrashPurgeBody(req.example)).toMatchObject({ ok: true });
    const valid = validator(d);
    for (const bad of [{ grp: 'g', itemKeys: [] }, { grp: 'g', itemKeys: ['E:a', 'E:a'] }, { grp: 'g', itemKeys: ['E:a'], x: 1 }, { grp: '', itemKeys: ['E:a'] }, { grp: 'g', itemKeys: ['a'] }, { grp: 'g', itemKeys: ['A:a'] }, { grp: 'g', itemIds: ['a'] }]) {
      expect(valid(req.schema, bad)).not.toBe(true);
      expect(checkTrashPurgeBody(bad).ok).toBe(false);
    }
    const S = d.components.schemas as Record<string, { properties: Record<string, Json> }>;
    expect(S.TrashPurgeRequest!.properties.itemKeys).toMatchObject({ maxItems: TRASH_PURGE_MAX_ITEMS, items: { maxLength: TRASH_ITEM_KEY_MAX, pattern: TRASH_ITEM_KEY_RE.source } });
    // 지움 응답은 항목 키가 없는 묶음(재응답도 같은 모양), 409 changed만 지금 묶음의 항목 키를 준다
    expect(S.TrashPurgeResult!.properties.group).toEqual({ $ref: '#/components/schemas/TrashPurgedGroup' });
    expect(Object.keys(S.TrashPurgedGroup!.properties)).toEqual(['grp', 'label', 'at', 'by', 'n']);
    expect(Object.keys(S.TrashGroup!.properties)).toEqual(['grp', 'label', 'at', 'by', 'n', 'itemKeys']);
    expect(Object.keys(S.TrashGroup!.properties.n!.properties as Json)).toEqual([...TRASH_KINDS]);
    // [F-1160] 409 바뀜 · 없음 detail에 판정한 저장 순번(seq — 선택 칸, 필수 칸은 그대로)
    const stale = S.TrashStaleConflict!.properties.detail as unknown as { required: string[]; properties: Record<string, Json> };
    expect(stale.required).toEqual(['reason', 'group']);
    expect(stale.properties.seq).toMatchObject({ type: 'integer', minimum: 0 });
    const conflict = { code: 'CONFLICT_STALE_REVISION', message: 'x', detail: { reason: 'changed', group: null, seq: 7 } };
    expect(valid({ $ref: '#/components/schemas/TrashStaleConflict' }, conflict)).toBe(true);
    expect(valid({ $ref: '#/components/schemas/TrashStaleConflict' }, { ...conflict, detail: { ...conflict.detail, seq: -1 } })).not.toBe(true);
    const ok = op.responses['200']!.content['application/json']!.example as Json;
    expect(parseCollabPurgeReply({ ok: true, ...ok, changeBatchId: '0b0f6a52-3c2b-4b5e-9d55-0c3a0f4f7a01', replayed: false })).not.toBeNull();
    expect(op.description).toContain(TRASH_PURGE_ACT);
    expect(op.parameters.map((p) => p.$ref?.split('/').pop())).toEqual(['AreaId', 'Ver', 'ActorId', 'IdempotencyKey']);
  });

  it('[BH-_shell-022] 전체 검색 매개변수가 domain 파서와 같은 묶음 · 상한', () => {
    const { op } = opOf('searchGlobal');
    const P = Object.fromEntries(op.parameters.map((p) => [p.name, p.schema!]));
    expect(P.group!.enum).toEqual([...GLOBAL_SEARCH_GROUPS]);
    expect([P.q!.maxLength, P.limit!.maximum, P.cursor!.maxLength]).toEqual([GLOBAL_SEARCH_LIMITS.q, GLOBAL_SEARCH_LIMITS.max, GLOBAL_SEARCH_LIMITS.cursor]);
    expect(op.description).toContain('쪽 제한 · nextCursor 계산 **전에**'); // TP3011-05
    expect(parseGlobalSearchQuery({ q: '고객', group: 'doc', limit: String(P.limit!.maximum) }).ok).toBe(true);
  });

  it('[BH-system-014] 이미 있는 응답에 더할 칸(x-adds-to)은 실제 조각의 스키마를 가리키고, 더한 칸은 같은 형 · 필수로 있으며 아직 안 더한 칸은 없는 이름이다', () => {
    const ADDED = ['SystemEditorFields', 'StdAlignRowExtraFields', 'StdAlignHeadExtraFields']; // 014a · 014b
    const adds = Object.entries(DOCS['model-p3'].components.schemas).filter(([, s]) => Array.isArray(s['x-adds-to']));
    expect(adds.map(([n]) => n)).toEqual(['StdAlignRowExtraFields', 'StdAlignHeadExtraFields', 'SystemEditorFields']);
    for (const [n, s] of adds) for (const t of s['x-adds-to'] as string[]) {
      const [f, p] = t.split('#/components/schemas/') as [string, string];
      const target = load(f.replace('.openapi.json', '')).components.schemas[p] as { properties?: Json; required?: string[] } | undefined;
      expect(target, `${n} → ${t}`).toBeDefined();
      for (const [k, v] of Object.entries(s.properties as Json)) {
        if (ADDED.includes(n)) {
          expect(target!.properties?.[k], `${t}.${k}`).toEqual(v);
          expect(target!.required, `${t}.${k}`).toContain(k);
        } else expect(Object.keys(target!.properties ?? {}), `${t}.${k}`).not.toContain(k);
      }
    }
  });
});
