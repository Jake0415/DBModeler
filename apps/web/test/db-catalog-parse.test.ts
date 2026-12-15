// DB 카탈로그(T-P5-205) — E2E 시험 CSV를 실제 파서(domain dbcatParse)에 넣어 E2E가 기대하는 건수를 서버 없이 증명한다(TP5205-06).
import { describe, expect, it } from 'vitest';
import { dbcatParse } from '@neodb/domain';
import { BH034_WARN, dbcatBaseCsv, dbcatBh034Csv } from '../../../e2e/behaviors/p5-205-db-catalog-csv';

const SRC = { id: 'SRC-ERP-OP', dbms: 'Oracle' as const, schemas: ['ERP'] };
const parse = (files: { name: string; text: string }[]) => dbcatParse(files.map((f) => ({ name: f.name, size: Buffer.byteLength(f.text), text: f.text })), SRC);

describe('BH-db-catalog-034 시험 CSV — 실제 파서 건수', () => {
  it('[BH-db-catalog-034] 기본 세 파일은 대소문자 경고가 없다', () => {
    const r = parse(dbcatBaseCsv('ERP'));
    expect(r.blocks).toEqual([]);
    expect(r.warns.filter((w) => w.k === BH034_WARN.k)).toEqual([]);
  });

  it('[BH-db-catalog-034] CI_T · ci_t — 막음 없음, 대소문자 경고는 테이블 묶음 · 컬럼 묶음 각 1(모두 2 — 목업 dbcat.js와 같음)', () => {
    const r = parse(dbcatBh034Csv('ERP'));
    expect(r.ok).toBe(true);
    expect(r.blocks).toEqual([]);
    const w = r.warns.filter((x) => x.k === BH034_WARN.k);
    expect(w).toHaveLength(1);
    expect(w[0]!.n).toBe(BH034_WARN.n);
    expect(BH034_WARN.n).toBe(2);
    for (const s of BH034_WARN.samples) expect(w[0]!.sample).toContain(s);
    expect(r.counts.t).toBe(4);
    // 따로 저장 — 이름은 원래 철자 그대로
    expect(r.data.tables.map((x) => x.t)).toEqual(expect.arrayContaining(['CI_T', 'ci_t']));
  });
});
