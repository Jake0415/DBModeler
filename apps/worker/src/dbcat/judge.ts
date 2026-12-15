/**
 * DB 카탈로그 미리보기 판정(T-P5-203) — 읽은 파일(CSV 글 · 엑셀 행) → domain dbcatParseRows(CSV와 같은 막음/경고) + 정수 칸 검사(F-1555).
 * apps/api dbcat-collect.service judgeFiles · dbcat-data dbcatNumBlocks와 같은 규칙의 worker 사본이다(앱끼리 import하지 않는다 —
 * 두 사본이 같은 결과를 내는지는 apps/api/test/dbcat/dbcat-unit.test.ts가 같은 입력으로 대조한다). domain으로 옮기는 것은 후속(followups).
 */
import {
  DBCAT_FMT, DBCAT_LIMIT, dbcatCsvRows, dbcatKindOf, dbcatParseRows,
  type DbcatCounts, type DbcatCsvRow, type DbcatData, type DbcatDbms, type DbcatInputFile, type DbcatKind, type DbcatWarn,
} from '@neodb/domain';

export interface DbcatJudgeResult { ok: boolean; blocks: string[]; warns: DbcatWarn[]; counts: DbcatCounts; kinds: Partial<Record<DbcatKind, string>> }
/** over = 행을 상한 + 1행까지만 모은 경우의 실제 데이터 행 수(엑셀 — 메모리 상한) */
export interface DbcatReadFile { name: string; size: number; rows?: DbcatCsvRow[]; text?: string; err?: string; over?: number }

const INT4 = { min: -2147483648, max: 2147483647 };
const BIG = { min: Number.MIN_SAFE_INTEGER, max: Number.MAX_SAFE_INTEGER };
const INT_COLS: Readonly<Record<DbcatKind, Readonly<Record<string, { min: number; max: number }>>>> = {
  tables: { NUM_ROWS: BIG },
  columns: { COLUMN_ID: INT4, DATA_LENGTH: BIG, DATA_PRECISION: INT4, DATA_SCALE: INT4 },
  cons: { POSITION: INT4 },
};

/** 정수 칸에 소수 · 범위 밖 값 → 막는 글(파일 · 행 번호 · 열 · 값) */
export function numBlocks(files: ReadonlyArray<{ name: string; rows: readonly DbcatCsvRow[] }>): string[] {
  const out: string[] = [];
  for (const f of files) {
    const head = f.rows[0]?.v.map((x) => String(x ?? '').trim().toUpperCase());
    if (!head) continue;
    const kind = dbcatKindOf(head).kind;
    if (!kind) continue;
    const cols = Object.entries(INT_COLS[kind]).map(([n, r]) => ({ n, r, i: head.indexOf(n) })).filter((x) => x.i >= 0);
    if (!cols.length) continue;
    const bad: string[] = [];
    for (const row of f.rows.slice(1)) {
      for (const c of cols) {
        const raw = String(row.v[c.i] ?? '').trim();
        if (raw === '' || isNaN(+raw)) continue;
        const v = +raw;
        if (!Number.isInteger(v) || v < c.r.min || v > c.r.max) bad.push(`${row.n}행 ${c.n}=${raw}`);
      }
    }
    if (bad.length) out.push(`${f.name}(${DBCAT_FMT[kind].n}): 정수가 아니거나 범위를 벗어난 값 ${bad.length}건 — ${bad.slice(0, 5).join(', ')}${bad.length > 5 ? ` 외 ${bad.length - 5}` : ''}`);
  }
  return out;
}

/** 행 상한 넘음 글(R-08 — 원본 데이터 행 수) */
export const rowsOverText = (max: number, n: number) => `데이터 행이 상한(${max.toLocaleString('en-US')}행)을 넘습니다 — ${n.toLocaleString('en-US')}행`;

/** 읽은 파일 → 미리보기 결과 · 판 행(막음이 있으면 판 행은 비움 — 저장되지 않는다) */
export function judgeFiles(files: readonly DbcatReadFile[], src: { id: string; dbms: DbcatDbms; schemas: readonly string[] }, rowsMax: number = DBCAT_LIMIT.rows): { result: DbcatJudgeResult; data: DbcatData } {
  const over: string[] = [];
  const overKinds = new Set<string>();
  const input: DbcatInputFile[] = [];
  for (const f of files) {
    if (f.err) { input.push({ name: f.name, size: f.size, err: f.err }); continue; }
    let rows = f.rows ?? null;
    if (!rows && f.text !== undefined) { const r = dbcatCsvRows(f.text); rows = r.err ? null : r.rows; }
    if (!rows) { input.push({ name: f.name, size: f.size, text: f.text ?? '' }); continue; }
    const n = f.over ?? rows.slice(1).filter((r) => !(r.v.length === 1 && !r.q && (r.v[0] ?? '').trim() === '')).length;
    if (n > rowsMax) {
      // 상한 넘음(R-08) — domain과 같은 글 모양(파일(종류): …). 종류를 알면 그 종류 ‘파일이 없습니다’ 막음은 빼 둔다(같은 원인 두 번)
      const kind = dbcatKindOf((rows[0]?.v ?? []).map((x) => String(x ?? '').trim().toUpperCase())).kind;
      if (kind) { overKinds.add(DBCAT_FMT[kind].n); over.push(`${f.name}(${DBCAT_FMT[kind].n}): ${rowsOverText(rowsMax, n)}`); continue; }
      input.push({ name: f.name, size: f.size, err: rowsOverText(rowsMax, n) });
      continue;
    }
    input.push({ name: f.name, size: f.size, rows });
  }
  const p = dbcatParseRows(input, src);
  const kept = p.blocks.filter((b) => !(over.length && b === '파일을 고르세요') && ![...overKinds].some((k) => b.startsWith(`${k} 파일이 없습니다`)));
  const num = numBlocks(input.filter((f) => f.rows).map((f) => ({ name: f.name, rows: f.rows! })));
  const blocks = [...over, ...kept, ...num];
  return { result: { ok: blocks.length === 0, blocks, warns: p.warns, counts: p.counts, kinds: p.kinds }, data: p.data };
}
