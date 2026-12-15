/**
 * T-P5-211 실제 DBMS 컨테이너 시험 공용 — 추출 SQL(dbcatSql) 3문장 나누기 · 결과 → CSV(RFC 4180) · dbcatParse로 올리기 판정 ·
 * ALTER 초안(dbcatMatch → dbcatAlter) 실행문 뽑기 · 컨테이너 띄우기 전 여유 메모리 검사.
 * DBMS 클라이언트 라이브러리를 더하지 않는다(의존성 추가 금지) — PostgreSQL은 pg, Oracle · MySQL은 컨테이너 안 CLI(sqlplus · mysql --xml).
 */
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import { expect } from 'vitest';
import {
  DBCAT_FMT, DBCAT_KINDS, dbcatAlter, dbcatCsvRows, dbcatMatch, dbcatParse, dbcatSql,
  type DbcatData, type DbcatDbms, type DbcatKind, type DbcatModelInput, type DbcatParsed, type DbcatSourceInput,
} from '@neodb/domain';
import { dbcatMatchSchemas } from '../../src/dbcat/dbcat-schema-spelling.js';

/** 질의 결과 하나 — 열 이름(순서 그대로) · 행(NULL = null) */
export interface QResult { cols: string[]; rows: Array<Array<string | null>> }

const FILE: Record<DbcatKind, string> = { tables: 'tables.csv', columns: 'columns.csv', cons: 'constraints.csv' };

/** 추출 SQL 글 → 1) tables 2) columns 3) constraints 세 문장(주석 줄 뺌, 끝 ; 뺌) */
export function splitExtractSql(sql: string): Record<DbcatKind, string> {
  // 절 제목 줄(-- 1) tables.csv …) — 머리 안내 줄(-- 1) tables.csv  2) columns.csv …)은 절이 아니다
  const parts = sql.split(/^-- [123]\) (?=(?:tables|columns|constraints)\.csv(?![ \t]+\d\)))/m);
  expect(parts.length, '추출 SQL에 1) 2) 3) 절이 모두 있어야 한다').toBe(4);
  const body = (p: string) => p.split('\n').filter((l) => !/^\s*--/.test(l)).slice(1).join('\n').trim().replace(/;\s*$/, '');
  // 첫 줄(절 제목 나머지)을 버린 뒤 남은 SQL
  const one = (p: string) => body(p.replace(/^[^\n]*\n/, '\n'));
  return { tables: one(parts[1]!), columns: one(parts[2]!), cons: one(parts[3]!) };
}

/** RFC 4180 CSV — 첫 줄 = 열 이름, NULL = 빈칸, 글자는 필요할 때만 따옴표, BOM 없음(사용자가 도구로 저장한 결과 흉내) */
export function toCsv(r: QResult): string {
  const cell = (v: string | null) => (v == null ? '' : /[",\r\n]/.test(v) || /^\s|\s$/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return [r.cols.map(cell).join(','), ...r.rows.map((row) => row.map(cell).join(','))].join('\r\n') + '\r\n';
}

/** 세 결과 → 올리기 판정(dbcatParse — 서버 미리보기와 같은 순수 함수) */
export function parseExtract(res: Record<DbcatKind, QResult>, src: DbcatSourceInput): DbcatParsed {
  const files = DBCAT_KINDS.map((k) => { const text = toCsv(res[k]); return { name: FILE[k], size: Buffer.byteLength(text), text }; });
  return dbcatParse(files, src);
}

/** 출력 열 = 형식 v1(이름 · 순서) — 대소문자 그대로 대문자 */
export function expectFormatV1(res: Record<DbcatKind, QResult>): void {
  for (const k of DBCAT_KINDS) expect(res[k].cols, `${k} 출력 열 = 형식 v1`).toEqual([...DBCAT_FMT[k].cols]);
}

/** 추출 SQL 글 자체 — BOM 없음 · 형식 v1 머리 · 세 절 */
export function extractSqlOf(src: DbcatSourceInput): { text: string; parts: Record<DbcatKind, string> } {
  const text = dbcatSql(src);
  expect(text.charCodeAt(0), 'BOM 없음').not.toBe(0xfeff);
  expect(Buffer.from(text, 'utf8').subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf])), 'UTF-8 BOM 바이트 없음').toBe(false);
  expect(text).toContain('형식 v1');
  return { text, parts: splitExtractSql(text) };
}

/** ALTER 초안 글 → 실행문(주석 · 빈 줄 뺌, 여러 줄 CREATE TABLE은 ; 까지 한 문장) */
export function alterStatements(text: string): string[] {
  const out: string[] = [];
  let cur: string[] = [];
  for (const line of text.split('\n')) {
    if (!line.trim() || /^\s*--/.test(line)) continue;
    cur.push(line);
    if (/;\s*$/.test(line)) { out.push(cur.join('\n').trim().replace(/;\s*$/, '')); cur = []; }
  }
  expect(cur, 'ALTER 초안에 ; 로 끝나지 않은 문장이 없어야 한다').toEqual([]);
  return out;
}

/** 판 데이터 + 모델 → ALTER 초안 글(서버 runMatch → exportAlter와 같은 길: 스키마 철자 맞춤 → dbcatMatch → dbcatAlter · 예약어 판정은 호출 쪽) */
export function alterOf(data: DbcatData, src: DbcatSourceInput, model: DbcatModelInput, isReserved?: (u: string) => boolean): string {
  const schemas = dbcatMatchSchemas(src.dbms, src.schemas, data);
  const res = dbcatMatch({ id: `${src.id}-001`, data }, { ...src, schemas, ex: { tables: [], cols: [], views: true } }, model);
  return dbcatAlter(res, { now: '2026-12-15T00:00:00.000Z', isReserved });
}

/** 업무 영역 하나짜리 모델 입력 */
export function modelOf(tables: DbcatModelInput['areas'][number]['tables']): DbcatModelInput {
  return { areas: [{ area: 'A-IT', name: '시험 영역', ver: 1, label: 'v1 확정본', basis: 'conf', seq: null, tables }], noConf: [] };
}

/**
 * 컨테이너가 쓸 수 있는 여유 메모리(GB) — Windows의 Docker Desktop은 컨테이너가 WSL VM(docker-desktop) 안에서 돌므로 VM 안 `free`의 available,
 * 그 밖(리눅스 직접 · 읽기 실패)은 호스트 os.freemem.
 */
export function containerFreeGb(): { gb: number; from: string } {
  if (process.platform === 'win32') {
    try {
      const out = execFileSync('wsl', ['-d', 'docker-desktop', '-e', 'free', '-m'], { encoding: 'utf8', timeout: 15_000 });
      const m = /^Mem:\s+(\d+)\s+\d+\s+\d+\s+\d+\s+\d+\s+(\d+)/m.exec(out);
      if (m) return { gb: Number(m[2]) / 1024, from: 'docker-desktop VM available' };
    } catch { /* 아래 호스트 값 */ }
  }
  return { gb: os.freemem() / 1024 ** 3, from: 'host freemem' };
}
/** 컨테이너 띄우기 전 — 여유 메모리 기준(GB). 모자라면 시험을 실패로(건너뛰지 않음) */
export function expectFreeMemory(minGb = 5): void {
  const { gb, from } = containerFreeGb();
  expect(gb, `여유 메모리 ${gb.toFixed(1)}GB(${from}) — DBMS 컨테이너는 ${minGb}GB 이상일 때만 띄운다`).toBeGreaterThanOrEqual(minGb);
}

/** CSV 글(sqlplus MARKUP CSV 출력 등) → QResult. 첫 레코드 = 열 이름 */
export function fromCsv(text: string): QResult {
  const { rows, err } = dbcatCsvRows(text.trim() + '\n');
  if (err) throw new Error(`CSV 출력 읽기 실패: ${err}\n${JSON.stringify(text.slice(0, 2500))}`);
  const [h, ...b] = rows;
  return { cols: (h?.v ?? []).map((x) => x.trim()), rows: b.map((r) => r.v.map((x) => (x === '' ? null : x))) };
}

/** 결과에서 열 이름으로 값 꺼내기 */
export const col = (r: QResult, name: string) => { const i = r.cols.indexOf(name); expect(i, `열 ${name}`).toBeGreaterThanOrEqual(0); return (row: Array<string | null>) => row[i] ?? null; };

export type { DbcatDbms };
