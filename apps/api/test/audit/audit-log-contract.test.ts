import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildOpenApiDocument } from '../../src/openapi/document.js';
import { APPR_STEPS, DICT_KINDS, ENCRYPT_KINDS, PRIVACY_KINDS } from '@neodb/domain';
import { AUDIT_EXPORT_ANCHOR_PARAM, AUDIT_LOG_OPS, AUDIT_LOG_SCHEMAS } from '../../src/audit/audit-log-contract.js';
import { AUDIT_LIST_KINDS } from '../../src/audit/kinds.js';

/*
 * T-P6-102(F-1412 · F-1698) — 계약 조각(audit-log.openapi.json) ↔ 앱이 만든 OpenAPI 문서(client-audit-contract.test.ts와 같은 방식).
 * operationId · x-perm · x-errors · 매개변수 · 성공 응답 · summary · description · 스키마(AuditListItem 그대로, AuditEventPage는 iam-me AuditViewScope scope 칸을 더한 것).
 */
type Json = Record<string, unknown>;
const read = (f: string) => JSON.parse(readFileSync(fileURLToPath(new URL(`../../../../packages/api-client/contract/fragments/${f}`, import.meta.url)), 'utf8')) as Json;
const fragment = read('audit-log.openapi.json');
const iamMe = read('iam-me.openapi.json');
let doc: Json;
beforeAll(async () => { doc = (await buildOpenApiDocument()) as Json; }, 60_000);

const paths = (d: Json) => d.paths as Record<string, Record<string, Json>>;
const comps = (d: Json) => d.components as { schemas: Record<string, Json>; parameters?: Record<string, Json> };
const params = (op: Json) =>
  ((op.parameters as Json[] | undefined) ?? []).map((p) => ({ name: p.name, in: p.in, required: p.required ?? false, schema: p.schema, description: p.description }))
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));
const OPS = Object.entries(paths(fragment)).flatMap(([path, item]) => Object.entries(item).map(([method, op]) => ({ path, method, op })));
const got = (o: { path: string; method: string }) => paths(doc)[o.path]?.[o.method];
/** F-1421(T-P6-201) — 조각의 계약 자리(components.parameters.AuditExportPart · 422 AUDIT_EXPORT_TOO_MANY · parts 밖 400 VALIDATION_FORMAT)를 앱이 내보내기에 붙였다 */
const F1421_ERRORS = ['AUDIT_EXPORT_TOO_MANY', 'VALIDATION_FORMAT'];
const wantErrors = (op: Json) => [...(op['x-errors'] as string[]), ...(op.operationId === 'auditLogExportEvents' ? F1421_ERRORS : [])].sort();
// TP6201-01 — 나눠 받기 기준점(anchor)은 앱이 더한 자리(계약 조각에 옮길 것 — followups). 앱 사본 그대로인지 본다
const wantParams = (op: Json) => params(op.operationId === 'auditLogExportEvents'
  ? { parameters: [...(op.parameters as Json[]), comps(fragment).parameters!.AuditExportPart, AUDIT_EXPORT_ANCHOR_PARAM as unknown as Json] } : op);

describe('[F-1412][F-1698] audit-log 계약 조각 ↔ 앱 OpenAPI 문서', () => {
  it('[F-1412] 조각의 operation 2개가 같은 경로 · 메서드 · operationId · x-perm · x-errors로 있다', () => {
    expect(OPS.map((o) => o.op.operationId)).toEqual(['auditLogListEvents', 'auditLogExportEvents']);
    for (const o of OPS) {
      const g = got(o)!;
      expect(g, `${o.method} ${o.path}`).toBeDefined();
      expect(g.operationId).toBe(o.op.operationId);
      expect(g['x-perm']).toEqual(o.op['x-perm']);
      expect([...(g['x-errors'] as string[])].sort(), String(o.op.operationId)).toEqual(wantErrors(o.op));
    }
  });

  it('[F-1421] 내보내기에 part 매개변수(조각 AuditExportPart 그대로) · 422(detail AuditExportTooManyDetail) · 400 — 앱 사본에 detail 스키마', () => {
    const ex = paths(doc)['/api/v1/audit/events/export']!.get!;
    const part = (ex.parameters as Json[]).find((p) => p.name === 'part');
    expect(part).toEqual(comps(fragment).parameters!.AuditExportPart);
    expect(Object.keys(ex.responses as Json)).toEqual(expect.arrayContaining(['400', '422']));
    expect(comps(doc).schemas.AuditExportTooManyDetail).toEqual(comps(fragment).schemas.AuditExportTooManyDetail);
    expect((AUDIT_LOG_SCHEMAS as Record<string, unknown>).AuditExportTooManyDetail).toEqual(comps(fragment).schemas.AuditExportTooManyDetail);
  });

  it('[F-1412] 매개변수 · 성공 응답 · summary · description이 같고, 앱 사본(audit-log-contract.ts)이 조각 글 그대로다', () => {
    for (const o of OPS) {
      const g = got(o)!;
      const id = String(o.op.operationId) as keyof typeof AUDIT_LOG_OPS;
      expect(params(g), id).toEqual(wantParams(o.op));
      expect((g.responses as Json)['200'], id).toEqual((o.op.responses as Json)['200']);
      expect(g.summary, id).toBe(o.op.summary);
      expect(g.description, id).toBe(o.op.description);
      expect(AUDIT_LOG_OPS[id]).toEqual({ summary: o.op.summary, description: o.op.description });
    }
  });

  it('[F-1698] AuditListItem은 조각 그대로(required에 sec) · AuditEventPage는 조각 + iam-me AuditViewScope scope 칸', () => {
    const fs = comps(fragment).schemas;
    expect(AUDIT_LOG_SCHEMAS.AuditListItem).toEqual(fs.AuditListItem);
    expect(AUDIT_LOG_SCHEMAS.AuditEventPage).toEqual(fs.AuditEventPage);
    expect(comps(doc).schemas.AuditListItem).toEqual(fs.AuditListItem);
    expect((comps(doc).schemas.AuditListItem!.required as string[])).toContain('sec');
    const page = fs.AuditEventPage as { properties: Json };
    expect(comps(doc).schemas.AuditEventPage).toEqual({ ...page, properties: { ...page.properties, scope: { $ref: '#/components/schemas/AuditViewScope' } } });
    expect((comps(iamMe).schemas.AuditViewScope!['x-adds-to'] as string[])).toContain('AuditEventPage');
  });

  it('[F-1698] 사본의 값 목록이 앱 · domain 상수와 같다(조각으로 옮기며 글자로 굳힌 목록 — 상수가 바뀌면 여기서 잡힌다)', () => {
    const p = AUDIT_LOG_SCHEMAS.AuditListItem.properties;
    expect(p.kind.enum).toEqual([...AUDIT_LIST_KINDS, null]);
    expect(p.kinds.items.enum).toEqual([...AUDIT_LIST_KINDS]);
    expect(p.doc.properties.step.enum).toEqual([...APPR_STEPS]);
    expect(p.purge.properties.itemKind.enum).toEqual([...DICT_KINDS, null]);
    expect(p.sec.properties.before.properties.kind.enum).toEqual([...PRIVACY_KINDS.filter((k) => k !== 'none'), null]);
    expect(p.sec.properties.after.properties.enc.enum).toEqual([...ENCRYPT_KINDS.filter((k) => k !== 'none'), null]);
  });
});
