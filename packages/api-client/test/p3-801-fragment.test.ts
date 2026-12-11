import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { EXPORT_PRIVACY_HEADERS, POLICY_LEVELS, PRIVACY_KINDS, PRIVACY_LIMITS } from '@neodb/domain';
import { securityAfter } from '@neodb/rules';
import { PACKAGE_ROOT } from '../src/cli/shared.js';

/** T-P3-801 · 804 — 개인정보 보호조치 칸이 실제 조각에 있다(804가 rules 조각의 x-adds-to에서 옮겼다) */
interface Schema { required?: string[]; properties: Record<string, Schema>; type?: unknown; enum?: string[]; maxLength?: number; description?: string; items?: Schema }
const schemas = (n: string) =>
  (JSON.parse(readFileSync(resolve(PACKAGE_ROOT, `contract/fragments/${n}.openapi.json`), 'utf8')) as { components: { schemas: Record<string, Schema> } }).components.schemas;
const security = schemas('dict').DictSecurity!;
const after = schemas('approvals').DictAfterDomain!;
const checkItem = schemas('dict-changes').DictCheckItem!;
const inputs = [schemas('rules').PolicyBody!.properties.modelInput!, schemas('dict-check-context').DictCheckPolicy!.properties.modelInput!];

describe('T-P3-801 개인정보 보호조치 계약 조각', () => {
  it('구분 값 · 근거 상한 · 정책 등급이 domain과 같다', () => {
    for (const s of [security, after, checkItem]) expect(s.properties.privacyKind!.enum).toEqual(PRIVACY_KINDS);
    for (const s of [security, after]) expect(s.properties.privacyBasis!.type).toEqual(['string', 'null']);
    expect(after.properties.privacyBasis!.maxLength).toBe(PRIVACY_LIMITS.basis);
    expect(checkItem.properties.encrypted!.type).toBe('boolean');
    for (const s of inputs) expect([...s.properties.privacyEnc!.enum!].sort()).toEqual([...POLICY_LEVELS].sort());
  });
  it('더한 칸은 모두 선택이다(옛 화면 · 판 3 본문 그대로)', () => {
    for (const s of [security, after, checkItem, ...inputs]) for (const k of ['privacyKind', 'privacyBasis', 'encrypted', 'privacyEnc']) {
      if (s === security && k === 'encrypted') continue; // 옛 칸
      expect(s.required ?? []).not.toContain(k);
    }
  });
  it('모델 검증 code · 산출물 열 설명이 실제 자리에 있다', () => {
    const code = schemas('model-versions').ModelCheckItem!.description!;
    for (const c of ['privEnc', 'privDirect']) expect(code).toContain(c);
    expect(schemas('outputs').ExportKind!.description).toContain(EXPORT_PRIVACY_HEADERS.join(' · '));
  });
  it('옮긴 뒤 rules 조각에 개인정보 x-adds-to가 남지 않는다', () => {
    expect(Object.keys(schemas('rules')).filter((n) => /Privacy/.test(n))).toEqual([]);
  });
  it('rules securityAfter가 만든 신청 값을 받고, 모르는 구분은 거절한다', () => {
    const ok = new Ajv2020({ strict: false }).compile({ type: 'object', properties: { privacyKind: after.properties.privacyKind, privacyBasis: after.properties.privacyBasis } });
    expect(ok(securityAfter({ kind: 'unique', enc: 'one' }, '개인정보 보호법 제24조'))).toBe(true);
    expect(ok({ privacyKind: '민감정보' })).toBe(false);
  });
});
