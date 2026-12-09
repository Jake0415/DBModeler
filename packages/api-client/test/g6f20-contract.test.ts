import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsMod from 'ajv-formats';
import { MODELER_CANDIDATES_MAX } from '@neodb/domain';
import { PERM_IDS } from '@neodb/rules';
import { PACKAGE_ROOT } from '../src/cli/shared.js';

/**
 * T-P2-G6F20 계약 묶음 3(F-737 · F-741 · F-742 · F-748 · D-082) — 칸이 없거나 설명이 구현과 달라 넘긴 행의 모양.
 * 새 칸은 모두 선택 칸: 옛 응답(칸 없음)은 그대로 스키마를 지킨다. 새 권한 id · 새 오류 코드 없음.
 */
type Schema = {
  $ref?: string; type?: string | string[]; required?: string[]; properties?: Record<string, Schema>; additionalProperties?: unknown; items?: Schema;
  description?: string; maxItems?: number; format?: string;
};
type Resp = { content?: Record<string, { schema?: Schema; example?: unknown }> };
type Op = { operationId: string; summary?: string; description?: string; 'x-perm'?: string; 'x-errors': string[]; responses: Record<string, Resp>; parameters?: Array<{ $ref?: string }> };
type Doc = { paths: Record<string, Record<string, Op>>; components: { schemas: Record<string, Schema> } };
const load = (name: string) => JSON.parse(readFileSync(resolve(PACKAGE_ROOT, `contract/fragments/${name}.openapi.json`), 'utf8')) as Doc;
const cat = load('catalog');
const ver = load('model-versions');
const imp = load('model-imports');
const sa = load('std-align');
const addFormats = addFormatsMod as unknown as (a: Ajv2020) => void;
const ajv = new Ajv2020({ strict: false, allErrors: true });
addFormats(ajv);
ajv.addSchema({ $id: 'cat', components: cat.components });
ajv.addSchema({ $id: 'ver', components: ver.components });
ajv.addSchema({ $id: 'imp', components: imp.components });
const valid = (id: string, name: string, v: unknown): boolean => {
  const f = ajv.getSchema(`${id}#/components/schemas/${name}`);
  if (!f) throw new Error(`스키마 없음: ${name}`);
  return f(v) as boolean;
};
const opAt = (d: Doc, id: string): { path: string; method: string; op: Op } => {
  for (const [path, m] of Object.entries(d.paths)) for (const [method, o] of Object.entries(m)) if (o.operationId === id) return { path, method, op: o };
  throw new Error(`operation 없음: ${id}`);
};
const optional = (s: Schema, k: string) => Object.keys(s.properties ?? {}).includes(k) && !(s.required ?? []).includes(k);

describe('T-P2-G6F20 4 — 담당 모델러 후보(F-737)', () => {
  const at = () => opAt(cat, 'areasListModelerCandidates');
  it('[F-737] GET /api/v1/areas/{areaId}/modeler-candidates · x-perm area.info(기존 PERMS id) · 영역 열람 오류', () => {
    const { path, method, op } = at();
    expect([method, path]).toEqual(['get', '/api/v1/areas/{areaId}/modeler-candidates']);
    expect(op['x-perm']).toBe('area.info');
    expect(PERM_IDS).toContain(op['x-perm']);
    expect(op['x-errors']).toEqual(expect.arrayContaining(['FORBIDDEN', 'FORBIDDEN_SCOPE', 'NOT_FOUND', 'AUTH_REQUIRED']));
    const d = op.description ?? '';
    for (const w of ['system.html 196', 'model.edit', 'until', 'stopped', '500', 'truncated', 'cc-candidates']) expect(d, w).toContain(w);
    expect(op.responses['200']!.content!['application/json']!.schema!.$ref).toBe('#/components/schemas/ModelerCandidateList');
  });
  it('[F-737][R1-01] 403 · 404 판정은 areasGet · lookupDenyCode와 같고 area.info adminAll(Admin 전체 범위) 예외를 적는다', () => {
    const { op } = at();
    const d = op.description ?? '';
    for (const w of ['lookupDenyCode', 'adminAll', 'Admin', '403 FORBIDDEN_SCOPE', '404 NOT_FOUND']) expect(d, w).toContain(w);
    expect(d).not.toContain('열람 범위 밖에서 숨기는 영역은 404');
    expect(op.responses['404']!.description).toContain('Admin');
    expect(op.responses['403']!.description).toContain('Admin');
  });
  it('[F-737] 응답 { items: { id, name, org }[], truncated } — 최소 칸 · 상한 = domain MODELER_CANDIDATES_MAX', () => {
    const { op } = at();
    expect(MODELER_CANDIDATES_MAX).toBe(500);
    const L = cat.components.schemas.ModelerCandidateList!;
    expect(L.properties!.items!.maxItems).toBe(MODELER_CANDIDATES_MAX);
    const ex = op.responses['200']!.content!['application/json']!.example;
    expect(valid('cat', 'ModelerCandidateList', ex)).toBe(true);
    expect(valid('cat', 'ModelerCandidateList', { items: [], truncated: false })).toBe(true);
    expect(valid('cat', 'ModelerCandidateList', { items: [{ id: 'u1', name: '김모델', org: '' }], truncated: true })).toBe(true);
    expect(valid('cat', 'ModelerCandidateList', { items: [{ id: 'u1', name: '김모델', org: 'A', email: 'x@y' }], truncated: false })).toBe(false);
    expect(valid('cat', 'ModelerCandidateList', { items: [{ id: 'u1', name: '김모델', org: 'A', roles: ['modeler'] }], truncated: false })).toBe(false);
    expect(valid('cat', 'ModelerCandidateList', { items: [] })).toBe(false);
  });
});

describe('T-P2-G6F20 5 — 버전 목록 docId(F-741)', () => {
  const S = ver.components.schemas.ModelVersionSummary!;
  it('[F-741] docId는 이미 있는 칸(string | null) — 설명에 열람 판정(canUserSeeDoc · §13.2)과 볼 수 없으면 null', () => {
    expect(S.properties!.docId!.type).toEqual(['string', 'null']);
    const d = S.properties!.docId!.description ?? '';
    expect(d).toContain('canUserSeeDoc');
    expect(d).toContain('§13.2');
    expect(d).toContain('null');
  });
  it('[F-741][R1-02] confirmed docId는 지금 반환 규칙(D-063 — 확정을 만든 완료 문서, 열람권 무관) · 열람 필터는 F-741 BE 후속 · 그 전까지 FE는 approvalsGet 확인 유지', () => {
    const d = S.properties!.docId!.description ?? '';
    for (const w of ['D-063', 'confirmingDocOf', '열람권과 상관없이', 'F-741', 'approvalsGet', '유지']) expect(d, w).toContain(w);
    expect(d).not.toContain('approvalsGet(200/404)으로 따로 판정하지 않는다');
    expect(d).not.toContain('연결 문서 가운데 볼 수 있는 가장 최근 것');
  });
});

describe('T-P2-G6F20 6 — 가져오기 취소 entityId(F-742)', () => {
  const base = { dryRun: true, seq: 3, remove: 2, relations: 0, areaDeleted: false, changeBatchId: null };
  const row = { itemId: 'a1', name: '고객.고객번호', by: 'u2', byName: '박모델', at: '2026-12-09T01:00:00Z', removed: false };
  it('[F-742] edited[] 항목에 선택 칸 entityId — 옛 응답(칸 없음)도 통과 · 설명에 목업 734 근거', () => {
    const it0 = (imp.components.schemas.ModelImportUndoResult!.properties!.edited!.items)!;
    expect(optional(it0, 'entityId')).toBe(true);
    expect(it0.properties!.entityId!.description).toContain('import-excel.html 734');
    expect(valid('imp', 'ModelImportUndoResult', { ...base, edited: [row] })).toBe(true);
    expect(valid('imp', 'ModelImportUndoResult', { ...base, edited: [{ ...row, entityId: 'e1' }] })).toBe(true);
    expect(valid('imp', 'ModelImportUndoResult', { ...base, edited: [{ ...row, entityId: 7 }] })).toBe(false);
  });
});

describe('T-P2-G6F20 7 — 사본 변경 행 전 값(F-748)', () => {
  const row = { entityId: 'e1', entity: '고객', table: 'TB_CUST', attrId: 'a1', attr: '고객명', column: 'CUST_NM', type: 'V', len: 100, scale: null, desc: '', change: 'change' };
  it('[BH-model-468][F-748] change 행에 선택 칸 was(바뀐 칸만 — 이름 · 물리명 함께 바꿔도 한 행) · 옛 응답 통과', () => {
    const S = ver.components.schemas.SnapshotItemRow!;
    expect(optional(S, 'was')).toBe(true);
    expect(S.properties!.was!.description).toContain('approvals.html 588');
    for (const w of ['엔터티명', '테이블명', '속성 칸', '엔터티 설명', '지원하지 않는다']) expect(S.properties!.was!.description, w).toContain(w);
    expect(valid('ver', 'SnapshotItemRow', row)).toBe(true);
    expect(valid('ver', 'SnapshotItemRow', { ...row, was: { attr: '고객이름', column: 'CUST_NAME' } })).toBe(true);
    expect(valid('ver', 'SnapshotItemRow', { ...row, was: { len: 50, scale: null, type: null } })).toBe(true);
  });
  it('[BH-model-468][F-748] was는 change 행에만 · 빈 객체 · 모르는 칸 · 꼴 틀림은 거부', () => {
    expect(valid('ver', 'SnapshotItemRow', { ...row, change: 'add', was: { attr: 'x' } })).toBe(false);
    expect(valid('ver', 'SnapshotItemRow', { ...row, change: 'same', was: { attr: 'x' } })).toBe(false);
    expect(valid('ver', 'SnapshotItemRow', { ...row, was: {} })).toBe(false);
    expect(valid('ver', 'SnapshotItemRow', { ...row, was: { attrId: 'a0' } })).toBe(false);
    expect(valid('ver', 'SnapshotItemRow', { ...row, was: { len: '50' } })).toBe(false);
  });
});

describe('T-P2-G6F20 8 — std-align 행 doc 설명(G6F19 · D-082)', () => {
  it('[F-740][D-082] doc 설명이 구현 두 경로 · D-057 §2 연결 판정 · 볼 수 있는 문서만 · T-DONE apply_term 뒤 연결 지움을 적는다', () => {
    const d = sa.components.schemas.StdAlignRow!.properties!.doc!.description ?? '';
    for (const w of ['wait_term', 'D-057 §2', 'canUserSeeDoc', 'T-DONE', 'apply_term', 'D-082', 'reqDoc']) expect(d, w).toContain(w);
  });
  it('[F-740][R1-03] pick.docId 안내는 ① wait_term 행에만 — ② 이미 연결된 행의 doc은 표시용', () => {
    const d = sa.components.schemas.StdAlignRow!.properties!.doc!.description ?? '';
    expect(d).toContain('① 경로의 doc만 미리보기 · 적용 pick.docId로 보낸다');
    expect(d).toContain('표시용');
    expect(d).not.toContain('미리보기 · 적용 pick.docId로 그대로 보낸다');
  });
});
