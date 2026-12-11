import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { EXPORT_PRIVACY_HEADERS, POLICY_LEVELS, PRIVACY_KINDS, PRIVACY_LIMITS } from '@neodb/domain';
import { securityAfter } from '@neodb/rules';
import { PACKAGE_ROOT } from '../src/cli/shared.js';

/** T-P3-801 — 개인정보 보호조치가 이미 있는 조각에 더할 칸(x-adds-to). 804가 그 조각 · 앱 문서로 옮긴다 */
type Json = Record<string, unknown>;
const file = (n: string) => resolve(PACKAGE_ROOT, `contract/fragments/${n}.openapi.json`);
const schemas = (n: string) => (JSON.parse(readFileSync(file(n), 'utf8')) as { components: { schemas: Record<string, Json> } }).components.schemas;
const NAMES = ['PrivacyKind', 'DictSecurityPrivacyFields', 'DictAfterDomainPrivacyFields', 'DictCheckItemPrivacyFields', 'ModelInputPrivacyFields', 'ModelCheckPrivacyCode', 'ExportPrivacyColumn'];
const P = Object.fromEntries(NAMES.map((n) => [n, schemas('rules')[n]!]));
const props = (n: string) => P[n]!.properties as Record<string, Json>;

describe('T-P3-801 개인정보 보호조치 계약 조각', () => {
  it('값 · 상한이 domain과 같다', () => {
    expect(P.PrivacyKind!.enum).toEqual(PRIVACY_KINDS);
    expect(props('DictAfterDomainPrivacyFields').privacyBasis!.maxLength).toBe(PRIVACY_LIMITS.basis);
    expect([...(props('ModelInputPrivacyFields').privacyEnc!.enum as string[])].sort()).toEqual([...POLICY_LEVELS].sort());
    expect(P.ExportPrivacyColumn!.enum).toEqual(EXPORT_PRIVACY_HEADERS);
  });
  it('더하는 칸은 모두 선택이고, 실제 조각의 스키마를 가리킨다', () => {
    const adds = Object.entries(P).filter(([, s]) => Array.isArray(s['x-adds-to']));
    expect(adds).toHaveLength(6);
    for (const [n, s] of adds) {
      expect(s.required, n).toBeUndefined();
      for (const t of s['x-adds-to'] as string[]) {
        const [f, p] = t.split('.openapi.json#/components/schemas/') as [string, string];
        const target = p.split('/').reduce<Json | undefined>((o, k) => o?.[k] as Json | undefined, schemas(f));
        expect(target, `${n} → ${t}`).toBeDefined();
      }
    }
  });
  it('rules securityAfter가 만든 신청 값을 받고, 모르는 구분은 거절한다', () => {
    const ajv = new Ajv2020({ strict: false });
    ajv.addSchema({ $id: 'f', components: { schemas: P } });
    const ok = ajv.compile({ $ref: 'f#/components/schemas/DictAfterDomainPrivacyFields' });
    expect(ok(securityAfter({ kind: 'unique', enc: 'one' }, '개인정보 보호법 제24조'))).toBe(true);
    expect(ok({ privacyKind: '민감정보' })).toBe(false);
  });
});
