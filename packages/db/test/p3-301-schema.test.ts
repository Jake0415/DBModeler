import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { DICT_KINDS, DOMAIN_GROUP_ACTS, DOMAIN_GROUP_LIMITS, POLICY_BASE_VER, POLICY_LIMITS, POLICY_PROPOSAL_STATES, POLICY_RULE_KINDS, POLICY_SCHEMA_VERSION } from '@neodb/domain';
import { APPR_ITEM_KINDS_DB } from '../src/schema-appr.js';
import { DOMAIN_GROUP_ACTS_DB, POLICY_BASE_VER_DB, POLICY_PROPOSAL_STATES_DB, POLICY_RULE_KINDS_DB, domainGroupLog, ruleImpacts, rulePolicies, ruleProposals } from '../src/schema-policy.js';

// T-P3-301 마이그레이션 0030 — 값 목록 · 표 자리 · 지우는 문장 없음. DB 동작은 integration/p3-301.integration.ts
const dir = new URL('../migrations/', import.meta.url);
const sql = readdirSync(dir).filter((f) => /^0030_.*\.sql$/.test(f)).map((f) => readFileSync(new URL(f, dir), 'utf8')).join('\n');

describe('0030 검수 기준 판 · 도메인 그룹', () => {
  it('값 목록 · 시작 판 · 글자 수가 domain과 같다', () => {
    expect(POLICY_BASE_VER_DB).toBe(POLICY_BASE_VER);
    expect(POLICY_PROPOSAL_STATES_DB).toEqual(POLICY_PROPOSAL_STATES);
    expect(POLICY_RULE_KINDS_DB).toEqual(POLICY_RULE_KINDS);
    expect(DOMAIN_GROUP_ACTS_DB).toEqual(DOMAIN_GROUP_ACTS);
    expect(APPR_ITEM_KINDS_DB).toEqual([...DICT_KINDS, 'class']);
    expect(sql).toContain(`"ver" > ${POLICY_BASE_VER}`);
    expect(sql).toContain(`coalesce(max(ver), ${POLICY_BASE_VER}) + 1`);
    expect(sql).toContain(`'schemaVersion' is not distinct from '${POLICY_SCHEMA_VERSION}'`);
    expect(sql).toContain(`"want")) between 1 and ${POLICY_LIMITS.want}`);
    expect(sql).toContain(`"domain_group_log"."why")) between 1 and ${DOMAIN_GROUP_LIMITS.why}`);
  });

  it('정책 표는 policy, 그룹 기록은 dict 스키마에 있다', () => {
    expect([rulePolicies, ruleImpacts, ruleProposals, domainGroupLog].map((t) => getTableConfig(t).schema)).toEqual(['policy', 'policy', 'policy', 'dict']);
  });

  it('지우는 문장이 없다 · 되돌리기를 머리에 적는다 · 시드하지 않는다', () => {
    const body = sql.split('\n').filter((l) => !l.startsWith('--')).join('\n');
    expect(body).not.toMatch(/\b(DELETE FROM|TRUNCATE|DROP TABLE|DROP COLUMN|DROP SCHEMA|INSERT INTO)\b/i);
    expect(sql).toMatch(/^-- 되돌리기/m);
  });
});
