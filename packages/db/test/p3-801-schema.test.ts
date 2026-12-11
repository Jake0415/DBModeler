import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { PRIVACY_KINDS, PRIVACY_LIMITS } from '@neodb/domain';
import { DICT_AFTER_FIELDS } from '@neodb/rules';
import { PRIVACY_KINDS_DB, domains } from '../src/schema-dict.js';

// T-P3-801 마이그레이션 0032 — 값 목록 · 지우는 문장 없음. DB 동작은 integration/p3-801.integration.ts
const sql = readFileSync(new URL('../migrations/0032_p3_801_privacy.sql', import.meta.url), 'utf8');

describe('0032 도메인 개인정보 구분', () => {
  it('값 목록 · 글자 수가 domain과 같다', () => {
    expect(PRIVACY_KINDS_DB).toEqual(PRIVACY_KINDS);
    expect(sql).toContain(`in (${PRIVACY_KINDS.map((k) => `'${k}'`).join(', ')})`);
    expect(sql).toContain(`between 1 and ${PRIVACY_LIMITS.basis}`);
  });
  it('신청 값 칸은 모두 사전 표의 열이다(반영이 그대로 쓴다)', () => {
    for (const f of ['privacyKind', 'privacyBasis', 'personal', 'encrypted', 'encryptMethod']) {
      expect(Object.keys(DICT_AFTER_FIELDS.domain)).toContain(f);
      expect(Object.keys(domains)).toContain(f);
    }
    expect(getTableConfig(domains).checks.map((c) => c.name)).toEqual(expect.arrayContaining(['domains_privacy_ck', 'domains_privacy_basis_ck']));
  });
  it('지우는 문장이 없다 · 되돌리기를 머리에 적는다', () => {
    const body = sql.split('\n').filter((l) => !l.startsWith('--')).join('\n');
    expect(body).not.toMatch(/\b(DELETE FROM|TRUNCATE|DROP|INSERT INTO)\b/i);
    expect(sql).toMatch(/^-- 되돌리기/m);
  });
});
