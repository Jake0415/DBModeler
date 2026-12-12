import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ERROR_CODES, POLICY_NA_FIELD } from '@neodb/domain';
import { PERMS } from '@neodb/rules';
import { main as checkMain } from '../src/cli/check.js';
import { PACKAGE_ROOT } from '../src/cli/shared.js';

/** T-P3-056 — 사전 항목 한 버전 엑셀(dict-version 조각, BH-dictionary-086) · 검수 기준 제안의 표준 제외 규칙 칸(rules 조각, BH-standardize-035) */
type Json = Record<string, unknown>;
type Op = { operationId: string; 'x-perm': string; 'x-errors': string[]; parameters: Array<{ $ref: string }>; responses: Record<string, { content: Record<string, { schema: Json }>; headers?: Record<string, Json> }> };
type Doc = { paths: Record<string, Record<string, Op>>; components: { parameters: Record<string, Json>; schemas: Record<string, Json & { properties?: Record<string, Json> }> } };
const file = (n: string) => resolve(PACKAGE_ROOT, `contract/fragments/${n}.openapi.json`);
const load = (n: string) => JSON.parse(readFileSync(file(n), 'utf8')) as Doc;
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

describe('T-P3-056 계약 조각', () => {
  it('[BH-dictionary-086] dict-version 조각이 계약 검사를 통과한다 — operation 1개', async () => {
    const out: string[] = [];
    const l = vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const e = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const code = await checkMain([file('dict-version')], { openOperationsFile: resolve(PACKAGE_ROOT, 'test/fixtures/empty.open-operations.json') });
    l.mockRestore();
    e.mockRestore();
    expect(out.join('\n')).toContain('계약 검사 통과 — operation 1개');
    expect(code).toBe(0);
  });

  it('[BH-dictionary-086] 한 버전 엑셀 — GET …/{kind}/{id}/versions/{ver}/xlsx · dict.view(역할 전원) · 상세와 같은 404 · 감사 실패 500 · xlsx 본문 + 파일 이름', () => {
    const d = load('dict-version');
    const op = d.paths['/api/v1/dictionary/{kind}/{id}/versions/{ver}/xlsx']!.get!;
    expect(op.operationId).toBe('dictionaryExportVersion');
    expect(op['x-perm']).toBe('dict.view');
    expect(PERMS.find((p) => p.id === 'dict.view')!.roles).toEqual(['*']);
    expect(op['x-errors']).toEqual(expect.arrayContaining(['NOT_FOUND', 'VALIDATION_FORMAT', 'SERVER_AUDIT_FAILED']));
    for (const c of op['x-errors']) expect(ERROR_CODES).toContain(c);
    expect(op.parameters.map((p) => p.$ref.split('/').pop())).toEqual(['Kind', 'ItemId', 'Ver']);
    expect(d.components.parameters.Ver).toMatchObject({ name: 'ver', in: 'path', required: true, schema: { type: 'integer', minimum: 1 } });
    expect(Object.keys(op.responses).sort()).toEqual(['200', '400', '401', '403', '404', '500']);
    expect(op.responses['200']!.content[XLSX]!.schema).toEqual({ type: 'string', format: 'binary' });
    expect(op.responses['200']!.headers!['Content-Disposition']).toBeDefined();
  });

  it('[BH-standardize-035] 검수 기준 제안 — f 칸 설명에 표준 제외 규칙 이름 패턴(naPattern)', () => {
    const d = load('rules');
    const f = d.components.schemas.PolicyProposalRequest!.properties!.f as { description: string };
    expect(f.description).toContain(POLICY_NA_FIELD);
    const op = d.paths['/api/v1/rule-policy/proposals']!.post!;
    expect(op['x-perm']).toBe('dict.view');
  });
});
