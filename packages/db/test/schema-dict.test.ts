import { describe, expect, it } from 'vitest';
import { getTableConfig, type PgTable } from 'drizzle-orm/pg-core';
import { codes, codeValues, commonEditions, domainClasses, domainGroups, domains, entityTerms, terms, words } from '../src/schema-dict.js';
import { documents } from '../src/schema-appr.js';

// T-P2-101 dict 스키마 계약(drizzle 정의) — 마이그레이션 SQL(0003)은 이 정의에서 생성된다. DB 동작은 integration/dict.integration.ts.
const cfg = (t: PgTable) => getTableConfig(t);
const SEARCH = { words, domains, terms, entity_terms: entityTerms, codes } as const;

describe('dict 스키마 정의', () => {
  it('모든 표가 dict 스키마에 있다', () => {
    for (const t of [commonEditions, domainGroups, domainClasses, words, domains, terms, entityTerms, codes, codeValues]) expect(cfg(t).schema).toBe('dict');
  });

  it('검색 대상 표마다 name · abbr · chosung trigram(gin) 3개 + 앞부분 일치(btree) 3개 + 정렬 색인', () => {
    for (const [p, t] of Object.entries(SEARCH)) {
      const names = cfg(t).indexes.map((i) => i.config.name);
      for (const c of ['name', 'abbr', 'chosung']) {
        expect(names, p).toContain(`${p}_${c}_trgm`);
        expect(names, p).toContain(`${p}_${c}_prefix`);
      }
      expect(names, p).toContain(`${p}_sort`);
      const trgm = cfg(t).indexes.filter((i) => i.config.name?.endsWith('_trgm'));
      for (const i of trgm) expect(i.config.method, i.config.name).toBe('gin');
    }
  });

  it('[ST-R10] 항목 공통 칸(출처 · 판 · 상태 · 버전 · 이음동의어 · 금칙어 · 제정차수 · 초성)과 공통 제약(판 · 출처 · 상태 · 버전)', () => {
    for (const [p, t] of Object.entries(SEARCH)) {
      const cols = cfg(t).columns.map((c) => c.name);
      for (const c of ['src', 'edition_ver', 'status', 'ver', 'synonyms', 'forbidden', 'enact_round', 'chosung']) expect(cols, p).toContain(c);
      const checks = cfg(t).checks.map((c) => c.name);
      for (const c of ['src_edition_ck', 'ver_ck', 'src_ck', 'status_ck']) expect(checks, p).toContain(`${p}_${c}`);
    }
    const dcols = cfg(domains).columns.map((c) => c.name);
    for (const c of ['personal', 'protect_level', 'encrypted', 'encrypt_method']) expect(dcols).toContain(c);
  });

  it('[ST-R06] 속성 용어는 도메인 NOT NULL · 엔터티 용어는 도메인 칸이 없다', () => {
    expect(cfg(terms).columns.find((c) => c.name === 'domain_id')).toMatchObject({ notNull: true });
    expect(cfg(entityTerms).columns.some((c) => c.name.includes('domain'))).toBe(false);
  });

  it('[ST-R01] 사용자 · 프로젝트 연결 칸이 없다', () => {
    for (const t of [commonEditions, domainGroups, domainClasses, words, domains, terms, entityTerms, codes, codeValues]) {
      for (const c of cfg(t).columns) expect(c.name).not.toMatch(/user|project|owner/);
    }
  });

  it('부가 제약 — 판 건수 · 도메인 길이 · 암호화 · 코드 범위 · 구조 · 그룹 · 분류 · 코드값', () => {
    expect(cfg(commonEditions).checks.map((c) => c.name)).toEqual(['common_editions_counts_ck']);
    expect(cfg(domains).checks.map((c) => c.name)).toEqual(expect.arrayContaining(['domains_len_ck', 'domains_encrypt_ck']));
    expect(cfg(codes).checks.map((c) => c.name)).toEqual(expect.arrayContaining(['codes_scope_ck', 'codes_structure_ck']));
    expect(cfg(domainGroups).checks.map((c) => c.name)).toEqual(['domain_groups_rev_ck', 'domain_groups_src_ck', 'domain_groups_status_ck']);
    expect(cfg(domainClasses).checks.map((c) => c.name)).toEqual(['domain_classes_ver_ck', 'domain_classes_src_ck', 'domain_classes_status_ck']);
    expect(cfg(codeValues).checks.map((c) => c.name)).toEqual(['code_values_status_ck']);
    expect(cfg(codeValues).primaryKeys[0]!.columns.map((c) => c.name)).toEqual(['code_id', 'value']);
  });

  it('외래 키 — 분류 → 그룹, 단어 → 분류, 도메인 → 그룹 · 분류, 코드 → 도메인, 용어 → 도메인 · 코드, 코드값 → 코드(삭제 연쇄)', () => {
    const fk = (t: PgTable) => cfg(t).foreignKeys.map((f) => f.reference().foreignTable).map((x) => getTableConfig(x).name).sort();
    expect(fk(domainClasses)).toEqual(['domain_groups']);
    expect(fk(words)).toEqual(['common_editions', 'domain_classes']);
    expect(fk(domains)).toEqual(['common_editions', 'domain_classes', 'domain_groups']);
    expect(fk(codes)).toEqual(['common_editions', 'domains']);
    expect(fk(terms)).toEqual(['codes', 'common_editions', 'domains']);
    expect(fk(entityTerms)).toEqual(['common_editions']);
    expect(cfg(codeValues).foreignKeys[0]!.onDelete).toBe('cascade');
  });

  it('[F-693] 적용 범위 칸 — 단어 · 도메인 · 용어 · 엔터티 용어도 코드와 같은 scope(기본 common · 필수) · target_system(선택) · 짝 제약', () => {
    for (const [t, p] of [[words, 'words'], [domains, 'domains'], [terms, 'terms'], [entityTerms, 'entity_terms'], [codes, 'codes']] as const) {
      const col = (n: string) => cfg(t).columns.find((c) => c.name === n);
      expect(col('scope')?.notNull, p).toBe(true);
      expect(col('scope')?.default, p).toBe('common');
      expect(col('target_system')?.notNull, p).toBe(false);
      expect(cfg(t).checks.map((c) => c.name), p).toContain(`${p}_scope_ck`);
    }
  });

  it('[F-693] 사전 문서의 신청 시점 검수 기준 판 — appr.documents.check_ver(선택 정수, 모델 문서는 null)', () => {
    const c = cfg(documents).columns.find((x) => x.name === 'check_ver');
    expect(c?.notNull).toBe(false);
    expect(c?.columnType).toBe('PgInteger');
  });
});
