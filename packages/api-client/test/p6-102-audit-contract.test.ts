import { describe, expect, it, vi } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsMod from 'ajv-formats';
import { AUDIT_EXPORT_MAX, ERRORS, auditExportParts } from '@neodb/domain';
import { main as checkMain } from '../src/cli/check.js';
import { PACKAGE_ROOT } from '../src/cli/shared.js';

/**
 * T-P6-102 — 감사 로그 목록 · 내보내기를 계약 조각(contract/fragments/audit-log.openapi.json)으로 옮김(F-1412 · D-150).
 * F-1698: AuditListItem required에 sec. F-1421: 내보내기 1만 행 상한 · 나눠 받기는 **계약 자리만**(components의 AuditExportPart · AuditExportTooManyDetail — 201이 operation에 붙인다).
 */
const FILE = resolve(PACKAGE_ROOT, 'contract/fragments/audit-log.openapi.json');
const EMPTY_OPEN = resolve(PACKAGE_ROOT, 'test/fixtures/empty.open-operations.json');
type Op = { operationId: string; summary: string; description: string; 'x-perm': string; 'x-errors': string[]; parameters: Array<{ name: string; in: string }>; responses: Record<string, { content?: Record<string, unknown> }> };
type Doc = { paths: Record<string, Record<string, Op>>; components: { schemas: Record<string, { required?: string[]; properties?: Record<string, unknown>; description?: string }>; parameters: Record<string, { name: string; in: string; description: string; schema: Record<string, unknown> }> } };
const doc = (existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : { paths: {}, components: { schemas: {}, parameters: {} } }) as Doc;
const ops = Object.entries(doc.paths).flatMap(([path, item]) => Object.entries(item).map(([m, o]) => ({ ...o, method: m.toUpperCase(), path })));
const opOf = (id: string) => ops.find((o) => o.operationId === id)!;

const ajv = new Ajv2020({ strict: false, allErrors: true });
(addFormatsMod as unknown as (a: Ajv2020) => void)(ajv);
if (existsSync(FILE)) ajv.addSchema({ $id: 'au', components: doc.components });
const valid = (name: string, v: unknown): true | string => {
  const f = ajv.getSchema(`au#/components/schemas/${name}`);
  if (!f) return `스키마 없음 ${name}`;
  return (f(v) as boolean) ? true : JSON.stringify(f.errors);
};

const ROW = {
  id: '1', at: '2026-12-18T03:00:00.123456Z', actor: { id: 'tadm', name: '관리자' }, act: '보안 속성 직접 지정', target: 'CUST_NO', why: '법 개정', kind: null, category: 'work', result: 'ok',
  for: null, sysCode: 'ERP', ip: null, changed: [], kinds: [], doc: null, docCompletes: false, purge: null,
  sec: { before: null, after: { kind: 'unique', enc: 'two', basis: '개인정보 보호법', why: '법 개정' } },
};

describe('[F-1412] 감사 로그 조각 — 목록 · 내보내기', () => {
  it('조각이 있고 계약 검사(05 §3)를 통과한다', async () => {
    expect(existsSync(FILE)).toBe(true);
    const out: string[] = [];
    const l = vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const e = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const code = await checkMain([FILE], { openOperationsFile: EMPTY_OPEN });
    l.mockRestore();
    e.mockRestore();
    expect(out.join('\n')).toContain('계약 검사 통과');
    expect(code).toBe(0);
  });

  it('operation 2개 — 앱과 같은 경로 · operationId · 권한 audit.view · 매개변수', () => {
    expect(ops.map((o) => `${o.method} ${o.path} ${o.operationId} ${o['x-perm']}`)).toEqual([
      'GET /api/v1/audit/events auditLogListEvents audit.view',
      'GET /api/v1/audit/events/export auditLogExportEvents audit.view',
    ]);
    expect(opOf('auditLogListEvents').parameters.map((p) => p.name).sort()).toEqual(['act', 'cursor', 'kind', 'limit', 'period', 'q', 'target']);
    expect(opOf('auditLogExportEvents').parameters.map((p) => p.name).sort()).toEqual(['act', 'kind', 'period', 'q', 'target']);
    expect(opOf('auditLogExportEvents')['x-errors']).toContain('SERVER_AUDIT_FAILED');
    expect(Object.keys(opOf('auditLogExportEvents').responses['200']!.content!)).toEqual(['text/csv; charset=utf-8']);
    for (const o of ops) expect(o.summary.length, o.operationId).toBeGreaterThan(0);
  });

  it('[F-1698] AuditListItem required에 sec — 보안 속성 행 · 그 밖의 행(null) 모두 통과, sec 빠지면 거절', () => {
    expect(doc.components.schemas.AuditListItem!.required).toContain('sec');
    expect(valid('AuditListItem', ROW)).toBe(true);
    expect(valid('AuditListItem', { ...ROW, sec: null })).toBe(true);
    const { sec: _s, ...noSec } = ROW;
    expect(valid('AuditListItem', noSec)).not.toBe(true);
    expect(valid('AuditEventPage', { items: [ROW], nextCursor: null, counts: { inPeriod: 1, matched: 1, older: 0 } })).toBe(true);
    // 범위(scope)는 iam-me 조각 AuditViewScope가 x-adds-to로 더한다(T-P4-202) — 이 조각에는 없다
    expect(doc.components.schemas.AuditEventPage!.properties).not.toHaveProperty('scope');
    expect(doc.components.schemas.AuditEventPage!.description).toContain('AuditViewScope');
  });

  it('[F-1421] 계약 자리 — 나눠 받기 매개변수 part · 상한 넘음 detail(오류 코드 AUDIT_EXPORT_TOO_MANY 422), operation에는 아직 붙이지 않음(201)', () => {
    const part = doc.components.parameters.AuditExportPart!;
    expect(part).toMatchObject({ name: 'part', in: 'query', schema: { type: 'integer', minimum: 1 } });
    expect(part.description).toContain('T-P6-201');
    expect(doc.components.schemas.AuditExportTooManyDetail!.required).toEqual(['total', 'max', 'parts']);
    expect(valid('AuditExportTooManyDetail', { total: 23456, max: AUDIT_EXPORT_MAX, parts: auditExportParts(23456) })).toBe(true);
    expect(ERRORS.AUDIT_EXPORT_TOO_MANY.status).toBe(422);
    expect(opOf('auditLogExportEvents').parameters.map((p) => p.name)).not.toContain('part');
    expect(opOf('auditLogExportEvents').description).toContain(`${AUDIT_EXPORT_MAX}행`);
    expect(opOf('auditLogExportEvents').description).toContain('F-1421');
  });
});
