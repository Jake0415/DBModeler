/**
 * DB 카탈로그(dbcat) C1 — 순수 함수 · 형식 · 검증(T-P5-202).
 * 기준: docs/ux/review/customer-feedback-1201/03-c1-contract.md §2 ~ §5(1 ~ 3회차 수정 포함) · 목업 docs/ux/mockups/assets/dbcat.js(동작 원본).
 * 화면(apps/web) · 서버(apps/api · apps/worker)가 같은 함수를 쓴다 — DB · DOM · 시각 없음. 구조 정보만 다룬다(데이터 값 없음).
 * 이름(스키마 · 테이블 · 컬럼 · 제약)은 **원래 철자 그대로**(R-05 · V1-03 — 대소문자 · 앞뒤 공백 보존). 모델과 맞출 때 쓰는 대문자 키는 dbcat-match.ts가 만든다.
 */

export const DBCAT_DBMS = ['Oracle', 'Tibero', 'PostgreSQL', 'MySQL'] as const;
export type DbcatDbms = (typeof DBCAT_DBMS)[number];

/** 환경(화면 글) · 원천 id 꼬리(영문) — 원천 id = SRC-<시스템>-<OP|QA|DV>(계약 §2) */
export const DBCAT_ENVS = ['운영', '검증', '개발'] as const;
export type DbcatEnv = (typeof DBCAT_ENVS)[number];
export const DBCAT_ENV_CODES = { 운영: 'OP', 검증: 'QA', 개발: 'DV' } as const satisfies Record<DbcatEnv, string>;
export type DbcatEnvCode = (typeof DBCAT_ENV_CODES)[DbcatEnv];

/** 원천 상태 — 사용 · 수집 중지(중지면 판 저장을 막는다, R-14) */
export const DBCAT_SOURCE_STATUSES = ['사용', '중지'] as const;
export type DbcatSourceStatus = (typeof DBCAT_SOURCE_STATUSES)[number];

/** 상한(CAT-5 · R-08): 파일 합계 100MB는 **읽기 전에** 크기로, 행 상한은 파일마다 원본 데이터 행 수(빼기 전) */
export const DBCAT_LIMIT = { bytes: 100 * 1024 * 1024, rows: 500_000 } as const;

export const DBCAT_KINDS = ['tables', 'columns', 'cons'] as const;
export type DbcatKind = (typeof DBCAT_KINDS)[number];

/** 형식 v1(계약 §3) — 열 순서 무관 · 대소문자 무관. R_SCHEMA_NAME은 1회차 선택 열 */
export const DBCAT_FMT: Readonly<Record<DbcatKind, { n: string; cols: readonly string[]; req: readonly string[] }>> = {
  tables: { n: '테이블', cols: ['SCHEMA_NAME', 'TABLE_NAME', 'TABLE_TYPE', 'COMMENTS', 'NUM_ROWS', 'LAST_ANALYZED', 'PARTITIONED'], req: ['SCHEMA_NAME', 'TABLE_NAME'] },
  columns: {
    n: '컬럼',
    cols: ['SCHEMA_NAME', 'TABLE_NAME', 'COLUMN_ID', 'COLUMN_NAME', 'DATA_TYPE', 'DATA_LENGTH', 'CHAR_USED', 'DATA_PRECISION', 'DATA_SCALE', 'NULLABLE', 'DATA_DEFAULT', 'COMMENTS'],
    req: ['SCHEMA_NAME', 'TABLE_NAME', 'COLUMN_NAME', 'DATA_TYPE'],
  },
  cons: {
    n: '제약',
    cols: ['SCHEMA_NAME', 'TABLE_NAME', 'CONSTRAINT_NAME', 'CONSTRAINT_TYPE', 'COLUMN_NAME', 'POSITION', 'R_SCHEMA_NAME', 'R_TABLE_NAME', 'R_COLUMN_NAME', 'DELETE_RULE'],
    req: ['SCHEMA_NAME', 'TABLE_NAME', 'CONSTRAINT_NAME', 'CONSTRAINT_TYPE', 'COLUMN_NAME'],
  },
};

/** 판 행 — 테이블 · 컬럼 · 제약(원래 철자). 저장 칸 이름은 목업과 같다(s · t · c …) */
export interface DbcatTable { s: string; t: string; ty: 'TABLE' | 'VIEW' | 'MVIEW'; cm: string; rows: number | null; an: string; pt: 'Y' | 'N' }
export interface DbcatColumn {
  s: string; t: string; i: number | null; c: string; dt: string; len: number | null; cu: string; p: number | null; sc: number | null; nl: 'Y' | 'N'; df: string; cm: string;
}
export type DbcatConsType = 'P' | 'U' | 'R' | 'C';
export interface DbcatCons { s: string; t: string; k: string; ty: DbcatConsType; c: string; pos: number; rs: string; rt: string; rc: string; dr: string }
export interface DbcatData { tables: DbcatTable[]; columns: DbcatColumn[]; cons: DbcatCons[] }
export interface DbcatCounts { t: number; c: number; k: number }

/** 원천 — 판정 함수가 읽는 칸만(서버 행 · 화면 상태 둘 다 이 모양으로 넘긴다) */
export interface DbcatSourceInput { id: string; dbms: DbcatDbms; schemas: readonly string[] }

// ───────────────────────── 원천 · 이름 규칙(R-05 · R-10) ─────────────────────────

export const DBCAT_SYS_SCHEMA: Readonly<Record<DbcatDbms, readonly string[]>> = {
  Oracle: ['SYS', 'SYSTEM', 'OUTLN', 'DBSNMP', 'XDB', 'MDSYS', 'CTXSYS', 'ORDSYS', 'ORDDATA', 'ORDPLUGINS', 'SI_INFORMTN_SCHEMA', 'WMSYS', 'OLAPSYS', 'LBACSYS', 'DVSYS', 'DVF', 'APPQOSSYS', 'AUDSYS', 'GSMADMIN_INTERNAL', 'GSMCATUSER', 'GSMUSER', 'OJVMSYS', 'DBSFWUSER', 'REMOTE_SCHEDULER_AGENT', 'ANONYMOUS', 'XS$NULL', 'PUBLIC', 'SYSBACKUP', 'SYSDG', 'SYSKM', 'SYSRAC', 'MDDATA', 'DIP', 'ORACLE_OCM', 'FLOWS_FILES', 'APEX_PUBLIC_USER'],
  Tibero: ['SYS', 'SYSCAT', 'SYSGIS', 'OUTLN', 'TIBERO', 'TIBERO1', 'PUBLIC'],
  PostgreSQL: ['pg_catalog', 'information_schema', 'pg_toast'],
  MySQL: ['mysql', 'information_schema', 'performance_schema', 'sys'],
};

const ORA_RULE = { norm: (x: string) => x.toUpperCase(), re: /^[A-Z][A-Z0-9_$#]{0,127}$/, why: '영문으로 시작하고 영문 · 숫자 · _ $ #만 씁니다(128자까지, 대문자로 저장)' };
export const DBCAT_NAME_RULE: Readonly<Record<DbcatDbms, { norm: (x: string) => string; re: RegExp; why: string }>> = {
  Oracle: ORA_RULE,
  Tibero: ORA_RULE,
  PostgreSQL: { norm: (x) => x, re: /^[A-Za-z_][A-Za-z0-9_$-]{0,62}$/, why: '영문 또는 _로 시작하고 영문 · 숫자 · _ $ -만 씁니다(63자까지, 대소문자 그대로)' },
  MySQL: { norm: (x) => x, re: /^(?!\d+$)[A-Za-z0-9_$-]{1,64}$/, why: '영문 · 숫자 · _ $ -만 씁니다(64자까지, 숫자로만은 안 됨)' },
};

export function dbcatIsSysSchema(dbms: DbcatDbms, x: string): boolean {
  const L = DBCAT_SYS_SCHEMA[dbms];
  if (dbms === 'PostgreSQL') return L.includes(x) || /^pg_/i.test(x);
  if (dbms === 'MySQL') return L.includes(x.toLowerCase());
  return L.includes(x.toUpperCase());
}

/** 스키마 비교 키 — MySQL만 대소문자 무시(lower_case_table_names가 서버마다 다름), 나머지는 원래 철자. 공백은 자르지 않는다(V1-03) */
export const dbcatSchemaKey = (dbms: DbcatDbms, x: string): string => (dbms === 'MySQL' ? String(x).toLowerCase() : String(x));

export function dbcatSourceId(sys: string, env: DbcatEnv): string {
  return `SRC-${sys}-${DBCAT_ENV_CODES[env]}`;
}
export function dbcatSnapshotId(sourceId: string, seq: number): string {
  return `CAT-${sourceId.replace(/^SRC-/, '')}-${seq}`;
}

export type DbcatSchemaCheck = { ok: true; schemas: string[] } | { ok: false; why: string; field: 'schemas' };
/** 원천 스키마 입력 검사(계약 §2 · dbcatSourceSave) — 앞뒤 공백 자름 · DBMS 규칙 · 시스템 스키마 막음 · MySQL 대소문자만 다른 둘 막음 */
export function dbcatCheckSchemas(dbms: DbcatDbms, input: readonly unknown[]): DbcatSchemaCheck {
  const R = DBCAT_NAME_RULE[dbms];
  const sch = [...new Set(input.map((x) => R.norm(String(x ?? '').trim())).filter(Boolean))];
  if (!sch.length) return { ok: false, why: '대상 스키마를 하나 이상 입력하세요', field: 'schemas' };
  const bad = sch.filter((x) => !R.re.test(x));
  if (bad.length) return { ok: false, why: `스키마 이름 규칙(${dbms})에 맞지 않습니다 — ${bad.join(', ')}: ${R.why}`, field: 'schemas' };
  const sysS = sch.filter((x) => dbcatIsSysSchema(dbms, x));
  if (sysS.length) return { ok: false, why: `시스템 스키마는 수집 대상이 될 수 없습니다 — ${sysS.join(', ')}`, field: 'schemas' };
  if (new Set(sch.map((x) => dbcatSchemaKey(dbms, x))).size !== sch.length) return { ok: false, why: '대소문자만 다른 스키마를 함께 넣을 수 없습니다(MySQL)', field: 'schemas' };
  return { ok: true, schemas: sch };
}

/** 미리보기 묶음 지문(R-04) — 원천 id + 스키마 순서. 저장 때 지금 원천과 다르면 409 DBCAT_PREVIEW_CHANGED */
export function dbcatFingerprint(src: Pick<DbcatSourceInput, 'id' | 'schemas'>): string {
  return `${src.id}|${src.schemas.join('|')}`;
}

// ───────────────────────── 쓰기 판정(R-13 · R-14 · SYS_REDIRECT) ─────────────────────────

/** 시스템 상태 입력 — 서버는 catalog.systems 행(off · deleted_at), 화면은 시스템 목록에서 같은 모양으로 넘긴다. null = 찾지 못함 */
export interface DbcatSysState { code: string; off: boolean; deleted: boolean }
export type DbcatWriteAction = 'collect' | 'source';
export type DbcatWriteLockReason = 'sys_missing' | 'sys_deleted' | 'sys_off' | 'redirect' | 'src_stopped';
export type DbcatWriteGate =
  | { ok: true }
  | { ok: false; reason: 'forbidden'; why: string }
  | { ok: false; reason: DbcatWriteLockReason; why: string };

export const DBCAT_COLLECT_DENY_WHY = 'Admin · 이 시스템 담당 DA · 담당 모델러만 수집할 수 있습니다';
export const DBCAT_LIVE_NO = '권한이 바뀌어 이 작업을 할 수 없습니다 — 화면을 새로 고치세요';

/**
 * 쓰기(수집 · 원천 변경) 판정 하나 — 화면은 흐리게 + 이유, 서버는 403(forbidden) · 409 DBCAT_WRITE_LOCKED(detail.reason)로 쓴다.
 * 순서: 권한(can = dbcat.collect · dbcat.source를 그 시스템 범위로 판정한 값) → 대체 시스템(SYS_REDIRECT — 요청한 시스템이 아님) → 시스템 없음 · 삭제 · 중지 → (수집만) 원천 수집 중지.
 */
export function dbcatWriteGate(input: { action: DbcatWriteAction; can: boolean; sys: DbcatSysState | null; redirected?: boolean; sourceStatus?: DbcatSourceStatus | null }): DbcatWriteGate {
  if (!input.can) return { ok: false, reason: 'forbidden', why: input.action === 'collect' ? DBCAT_COLLECT_DENY_WHY : 'Admin만 수집 원천을 관리할 수 있습니다' };
  if (input.redirected) return { ok: false, reason: 'redirect', why: '요청한 시스템이 사용 중지 · 삭제되어 다른 시스템을 열었습니다 — 이 화면에서는 수집 · 원천 변경을 할 수 없습니다' };
  const s = input.sys;
  if (!s) return { ok: false, reason: 'sys_missing', why: '시스템을 찾지 못했습니다 — 삭제되었을 수 있습니다. 화면을 새로 고치세요' };
  if (s.deleted) return { ok: false, reason: 'sys_deleted', why: '삭제한 시스템(30일 보관)입니다 — 수집 · 원천 변경을 할 수 없습니다' };
  if (s.off) return { ok: false, reason: 'sys_off', why: '사용 중지한 시스템입니다 — 수집 · 원천 변경을 할 수 없습니다' };
  if (input.action === 'collect' && input.sourceStatus === '중지') return { ok: false, reason: 'src_stopped', why: '이 원천은 수집 중지 상태입니다 — 저장하지 않았습니다' };
  return { ok: true };
}

/** 원천 고르기 하나(C2X-12) — 판이 있는 운영 사용 → 판이 있는 사용 → 판이 있는 것 → 사용 → 첫 원천. 카탈로그 기본값 · 시스템 홈 · ddl 패널 · 산출물이 같은 규칙 */
export function dbcatPickSource<T extends { env: DbcatEnv; st: DbcatSourceStatus; snaps: number }>(list: readonly T[]): T | null {
  const has = (x: T) => x.snaps > 0;
  return list.find((x) => x.env === '운영' && x.st === '사용' && has(x)) ?? list.find((x) => x.st === '사용' && has(x)) ?? list.find(has) ?? list.find((x) => x.st === '사용') ?? list[0] ?? null;
}

// ───────────────────────── 파일 읽기 ─────────────────────────

/** 상한 검사(R-08) — 바이트를 읽기 전에 크기로. 넘으면 막는 글 */
export function dbcatSizeBlock(totalBytes: number): string | null {
  return totalBytes > DBCAT_LIMIT.bytes ? `파일 합계가 상한(100MB)을 넘어 읽지 않았습니다 — ${(totalBytes / 1048576).toFixed(1)}MB` : null;
}

/** lib에 DOM을 넣지 않아(sha256.ts) 전역 TextDecoder를 좁은 모양으로 읽는다 — Node 18+ · 브라우저 모두 있음 */
const TD = (globalThis as unknown as { TextDecoder: new (label: string, opt: { fatal: boolean }) => { decode(b: Uint8Array): string } }).TextDecoder;
/**
 * 엄격한 CP949(windows-949 = WHATWG euc-kr) 두 바이트 표 — 의존성 · 큰 표 없이(T-P5-211 수정 1, TP5211-01 · C1 계약 §3).
 * Node(ICU)의 euc-kr 디코더는 KS X 1001만 알고 UHC 확장 글자(예: 똠 = 8C 63)를 C1 제어 글자로 넘긴다.
 * UHC 확장 영역 = KS X 1001에 없는 현대 한글 음절 8822자를 유니코드 순서대로: 앞 0x81 ~ 0xA0 × 뒤(41 ~ 5A · 61 ~ 7A · 81 ~ FE) → 앞 0xA1 ~ 0xC6 × 뒤(41 ~ 5A · 61 ~ 7A · 81 ~ A0, C6은 52까지).
 * 그 밖의 두 바이트는 런타임 euc-kr 디코더가 아는 글자(KS X 1001) + 나중에 더해진 기호 3개. 표 위치 = (앞 − 0x81) × 190 + (뒤 − 0x41).
 * 같은 사본: apps/api/src/dbcat/cp949.ts · apps/worker/src/dbcat/cp949.ts — 바꾸면 함께(동치 시험 api dbcat-unit).
 */
let cp949T: Uint16Array | undefined;
function cp949Table(): Uint16Array {
  if (cp949T) return cp949T;
  const W = 190, t = new Uint16Array(126 * W), dec = new TD('euc-kr', { fatal: false });
  for (let lead = 0x81; lead <= 0xfe; lead++) {
    for (let tr = 0x41; tr <= 0xfe; tr++) {
      const s = dec.decode(Uint8Array.of(lead, tr));
      const c = s.length === 1 ? s.charCodeAt(0) : 0;
      if (c >= 0xa0 && c !== 0xfffd) t[(lead - 0x81) * W + tr - 0x41] = c;
    }
  }
  for (const [tr, c] of [[0xe6, 0x20ac], [0xe7, 0xae], [0xe8, 0x327e]] as const) if (!t[(0xa2 - 0x81) * W + tr - 0x41]) t[(0xa2 - 0x81) * W + tr - 0x41] = c; // € · ® · ㉾
  const ks = new Set<number>();
  for (let lead = 0xb0; lead <= 0xc8; lead++) for (let tr = 0xa1; tr <= 0xfe; tr++) ks.add(t[(lead - 0x81) * W + tr - 0x41]!);
  let u = 0xac00;
  for (let lead = 0x81; lead <= 0xc6 && u <= 0xd7a3; lead++) {
    for (let tr = 0x41; tr <= 0xfe && u <= 0xd7a3; tr++) {
      if (!((tr >= 0x41 && tr <= 0x5a) || (tr >= 0x61 && tr <= 0x7a) || (tr >= 0x81 && tr <= (lead <= 0xa0 ? 0xfe : 0xa0)))) continue;
      while (u <= 0xd7a3 && ks.has(u)) u++;
      if (u <= 0xd7a3) t[(lead - 0x81) * W + tr - 0x41] = u++;
    }
  }
  return (cp949T = t);
}
/** 엄격한 CP949 디코딩 — 0x80 · 0xFF · 정의 없는 두 바이트 · 끝에 남은 앞 바이트면 Error */
function cp949Decode(b: Uint8Array): string {
  const t = cp949Table(), out = new Uint16Array(b.length);
  let n = 0;
  for (let i = 0; i < b.length; i++) {
    const c = b[i]!;
    if (c < 0x80) { out[n++] = c; continue; }
    const tr = i + 1 < b.length ? b[i + 1]! : 0;
    const u = c >= 0x81 && c <= 0xfe && tr >= 0x41 && tr <= 0xfe ? t[(c - 0x81) * 190 + tr - 0x41]! : 0;
    if (!u) throw new Error(`cp949: ${i}`);
    out[n++] = u;
    i++;
  }
  let s = '';
  for (let i = 0; i < n; i += 8192) s += String.fromCharCode(...out.subarray(i, Math.min(n, i + 8192)));
  return s;
}
/** 인코딩(R-12) — 엄격한 UTF-8(BOM 허용, 떼어 냄) → 안 되면 엄격한 CP949(UHC 확장 포함 — cp949Decode). 둘 다 안 되면 err */
export function dbcatDecode(bytes: Uint8Array): { text: string; enc: 'utf-8' | 'cp949' } | { err: string } {
  try {
    return { text: new TD('utf-8', { fatal: true }).decode(bytes), enc: 'utf-8' };
  } catch {
    try {
      return { text: cp949Decode(bytes), enc: 'cp949' };
    } catch {
      return { err: 'UTF-8로도 CP949(EUC-KR)로도 풀 수 없는 글자가 있습니다' };
    }
  }
}

export interface DbcatCsvRow { n: number; v: string[]; q: boolean }
/**
 * CSV(RFC 4180, R-01) → 행 목록. n = 레코드가 시작하는 줄 번호, q = 따옴표 칸이 있었나.
 * 따옴표는 칸 첫 글자일 때만 묶음 · 칸 중간 " 는 글자 · "" = " · 닫는 따옴표 뒤에는 쉼표 · 줄바꿈만 · 안 닫힌 따옴표 = 오류.
 * 건너뛰는 줄 = 칸이 하나뿐인 빈 줄만(V1-01) — `,` 레코드와 `""`만 있는 레코드는 남긴다.
 */
export function dbcatCsvRows(text: string): { rows: DbcatCsvRow[]; err: string | null } {
  const s = String(text ?? '').replace(/^\uFEFF/, '');
  const rows: DbcatCsvRow[] = [];
  let row: string[] = [], cur = '', q = false, after = false, start = true, line = 1, rowLine = 1, qLine = 0, quoted = false;
  const endField = () => { row.push(cur); cur = ''; start = true; after = false; };
  const endRow = () => {
    endField();
    if (!(row.length === 1 && row[0] === '' && !quoted)) rows.push({ n: rowLine, v: row, q: quoted });
    row = [];
    quoted = false;
  };
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    if (q) {
      if (ch === '"') {
        if (s[i + 1] === '"') { cur += '"'; i++; } else { q = false; after = true; }
      } else {
        cur += ch;
        if (ch === '\n' || (ch === '\r' && s[i + 1] !== '\n')) line++;
      }
      continue;
    }
    if (ch === ',') { endField(); continue; }
    if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      endRow();
      line++;
      rowLine = line;
      continue;
    }
    if (after) return { rows, err: `${line}행: 닫는 따옴표 뒤에 다른 글자가 있습니다` };
    if (ch === '"' && start) { q = true; qLine = line; start = false; quoted = true; continue; }
    cur += ch;
    start = false;
  }
  if (q) return { rows, err: `${qLine}행에서 연 따옴표가 파일 끝까지 닫히지 않았습니다` };
  if (cur !== '' || row.length || after) endRow();
  return { rows, err: null };
}

const SIG: Readonly<Record<'columns' | 'cons', readonly string[]>> = {
  columns: ['COLUMN_ID', 'DATA_TYPE', 'DATA_LENGTH', 'CHAR_USED', 'DATA_PRECISION', 'DATA_SCALE', 'NULLABLE', 'DATA_DEFAULT'],
  cons: ['CONSTRAINT_NAME', 'CONSTRAINT_TYPE', 'POSITION', 'R_SCHEMA_NAME', 'R_TABLE_NAME', 'R_COLUMN_NAME', 'DELETE_RULE'],
};
/** 종류 판별(R-06) — 필수 열 조합. 컬럼 · 제약 필수 열이 둘 다면 막음, 근접 종류(그 종류에만 있는 열)는 ‘필수 열 없음’ */
export function dbcatKindOf(head: readonly string[]): { kind?: DbcatKind; err?: string } {
  const has = (k: DbcatKind) => DBCAT_FMT[k].req.every((c) => head.includes(c));
  const miss = (k: DbcatKind) => DBCAT_FMT[k].req.filter((c) => !head.includes(c)).join(', ');
  const full = (['columns', 'cons'] as const).filter(has);
  if (full.length > 1) return { err: '컬럼 파일과 제약 파일의 필수 열이 함께 있어 어떤 파일인지 정할 수 없습니다 — 추출 SQL 결과를 하나씩 따로 저장하세요' };
  if (full.length) return { kind: full[0] };
  const near = (['columns', 'cons'] as const).filter((k) => SIG[k].some((c) => head.includes(c)));
  if (near.length === 1) return { kind: near[0], err: `${DBCAT_FMT[near[0]!].n} 파일로 보이지만 필수 열이 없습니다 — ${miss(near[0]!)}` };
  if (near.length > 1) return { err: '컬럼 열과 제약 열이 섞여 있어 어떤 파일인지 정할 수 없습니다 — 추출 SQL 결과를 하나씩 따로 저장하세요' };
  if (has('tables')) return { kind: 'tables' };
  return { err: '어떤 파일인지 알 수 없습니다 — 첫 줄(열 이름)에 테이블: SCHEMA_NAME · TABLE_NAME, 컬럼: + COLUMN_NAME · DATA_TYPE, 제약: + CONSTRAINT_NAME · CONSTRAINT_TYPE · COLUMN_NAME이 있어야 합니다' };
}

const num = (v: unknown): number | null => { const x = String(v ?? '').trim(); return x === '' || isNaN(+x) ? null : +x; };
const yn = (v: unknown): 'Y' | 'N' => (/^(Y|YES|TRUE|1)$/i.test(String(v ?? '').trim()) ? 'Y' : 'N');
const up = (v: unknown) => String(v ?? '').trim().toUpperCase();
const tx = (v: unknown) => String(v ?? '').trim();
const raw0 = (v: unknown) => String(v ?? '');
const CTY: Readonly<Record<string, DbcatConsType>> = { P: 'P', U: 'U', R: 'R', F: 'R', C: 'C', 'PRIMARY KEY': 'P', UNIQUE: 'U', 'FOREIGN KEY': 'R', CHECK: 'C' };
const tyOf = (v: unknown): DbcatConsType | '' | '?' => { const x = up(v); return x === '' ? '' : Object.hasOwn(CTY, x) ? CTY[x]! : '?'; };
const SEP = '\u0001';

type Getter = (c: string) => string;
const MAP = {
  tables: (g: Getter): DbcatTable => ({
    s: raw0(g('SCHEMA_NAME')), t: raw0(g('TABLE_NAME')),
    ty: /VIEW/i.test(g('TABLE_TYPE')) ? (/MAT|MVIEW/i.test(g('TABLE_TYPE')) ? 'MVIEW' : 'VIEW') : 'TABLE',
    cm: tx(g('COMMENTS')), rows: num(g('NUM_ROWS')), an: tx(g('LAST_ANALYZED')).slice(0, 10), pt: /^Y/i.test(tx(g('PARTITIONED'))) ? 'Y' : 'N',
  }),
  columns: (g: Getter): DbcatColumn => ({
    s: raw0(g('SCHEMA_NAME')), t: raw0(g('TABLE_NAME')), i: num(g('COLUMN_ID')), c: raw0(g('COLUMN_NAME')), dt: up(g('DATA_TYPE')), len: num(g('DATA_LENGTH')),
    cu: up(g('CHAR_USED')).slice(0, 1), p: num(g('DATA_PRECISION')), sc: num(g('DATA_SCALE')), nl: tx(g('NULLABLE')) === '' ? 'Y' : yn(g('NULLABLE')), df: tx(g('DATA_DEFAULT')), cm: tx(g('COMMENTS')),
  }),
  cons: (g: Getter) => ({
    s: raw0(g('SCHEMA_NAME')), t: raw0(g('TABLE_NAME')), k: raw0(g('CONSTRAINT_NAME')), ty: tyOf(g('CONSTRAINT_TYPE')), c: raw0(g('COLUMN_NAME')), pos: num(g('POSITION')) || 1,
    rs: raw0(g('R_SCHEMA_NAME')), rt: raw0(g('R_TABLE_NAME')), rc: raw0(g('R_COLUMN_NAME')), dr: tx(g('DELETE_RULE')),
  }),
};
type Raw = Record<string, unknown>;
const KEY: Readonly<Record<DbcatKind, (o: Raw) => unknown[]>> = { tables: (o) => [o.s, o.t], columns: (o) => [o.s, o.t, o.c], cons: (o) => [o.s, o.t, o.k, o.c] };
const REQF: Readonly<Record<DbcatKind, readonly string[]>> = { tables: ['s', 't'], columns: ['s', 't', 'c', 'dt'], cons: ['s', 't', 'k', 'ty', 'c'] };
const KEYN: Readonly<Record<DbcatKind, string>> = { tables: '테이블', columns: '컬럼', cons: '제약 · 컬럼' };

export function dbcatCounts(d: DbcatData): DbcatCounts {
  return { t: d.tables.length, c: d.columns.length, k: new Set(d.cons.map((x) => [x.s, x.t, x.k].join(SEP))).size };
}

/** 읽을 파일 하나 — CSV면 text, 엑셀(worker가 시트를 읽음)이면 rows(첫 행 = 열 이름). err = 읽지 못한 이유(인코딩 · 읽기 오류 · 중단) */
export interface DbcatInputFile { name: string; size: number; text?: string; rows?: DbcatCsvRow[]; err?: string }
export interface DbcatWarn { k: string; n: number | null; sample: string }
export interface DbcatParsed {
  ok: boolean;
  blocks: string[];
  warns: DbcatWarn[];
  data: DbcatData;
  counts: DbcatCounts;
  /** 종류 → 파일 이름 */
  kinds: Partial<Record<DbcatKind, string>>;
  /** 미리보기 묶음(R-04) — 원천 id · 스키마 지문(dbcatFingerprint와 같음) */
  bind: { src: string; sch: string; fingerprint: string };
}

/**
 * 파일 읽기 · 검증(계약 §3 · §4) — 저장하지 않는다. 막음(blocks)이 있으면 ok=false.
 * CSV는 text, 엑셀은 rows로 넘긴다(dbcatParseRows와 같은 함수 — 엑셀 · CSV가 같은 막음/경고를 낸다).
 */
export function dbcatParse(files: readonly DbcatInputFile[], src: DbcatSourceInput): DbcatParsed {
  const blocks: string[] = [];
  const W = new Map<string, { n: number | null; s: string[]; tot: number }>();
  const warn = (k: string, n: number | null, samples: readonly string[]) => {
    let w = W.get(k);
    if (!w) { w = { n: 0, s: [], tot: 0 }; W.set(k, w); }
    w.n = n == null ? null : (w.n ?? 0) + n;
    for (const x of samples) { w.tot++; if (w.s.length < 5) w.s.push(x); }
  };
  const dbms = src.dbms;
  const schSet = new Set(src.schemas.map((x) => dbcatSchemaKey(dbms, x)));
  const bind = { src: src.id, sch: src.schemas.join('|'), fingerprint: dbcatFingerprint(src) };
  const empty: DbcatData = { tables: [], columns: [], cons: [] };
  const done = (data: DbcatData, kinds: Partial<Record<DbcatKind, string>> = {}): DbcatParsed => ({
    ok: !blocks.length, blocks,
    warns: [...W.entries()].map(([k, w]) => ({ k, n: w.n, sample: w.s.join(', ') + (w.tot > 5 ? ` 외 ${w.tot - 5}` : '') })),
    data, counts: dbcatCounts(data), kinds, bind,
  });
  if (!files.length) { blocks.push('파일을 고르세요'); return done(empty); }
  const sizeBlock = dbcatSizeBlock(files.reduce((n, f) => n + (f.size || 0), 0));
  if (sizeBlock) { blocks.push(sizeBlock); return done(empty); }
  const raw: Partial<Record<DbcatKind, { name: string; head: string[]; body: DbcatCsvRow[] }>> = {};
  const met = new Set<DbcatKind>();
  for (const f of files) {
    if (f.err) { blocks.push(`${f.name}: 읽지 못했습니다 — ${f.err}`); continue; }
    const P = f.rows ? { rows: f.rows, err: null } : dbcatCsvRows(f.text ?? '');
    if (P.err) {
      const h0 = P.rows[0] && P.rows[0].n === 1 ? dbcatKindOf(P.rows[0].v.map(up)) : {};
      if (h0.kind) met.add(h0.kind);
      blocks.push(`${f.name}: CSV 형식 오류 — ${P.err}`);
      continue;
    }
    if (!P.rows.length) { blocks.push(`${f.name}: 내용이 없습니다`); continue; }
    const head = P.rows[0]!.v.map(up);
    const dupH = [...new Set(head.filter((c, i) => c && head.indexOf(c) !== i))];
    if (dupH.length) { blocks.push(`${f.name}: 첫 줄에 같은 열 이름이 두 번 이상 있습니다 — ${dupH.join(', ')}`); continue; }
    const K = dbcatKindOf(head);
    if (K.kind) met.add(K.kind);
    if (K.err || !K.kind) { blocks.push(`${f.name}: ${K.err}`); continue; }
    const kind = K.kind;
    const prev = raw[kind];
    if (prev) { blocks.push(`${DBCAT_FMT[kind].n} 파일이 둘입니다 — ${prev.name} · ${f.name}`); continue; }
    const body = P.rows.slice(1).filter((r) => !(r.v.length === 1 && !r.q && r.v[0]!.trim() === ''));
    if (body.length > DBCAT_LIMIT.rows) { blocks.push(`${f.name}(${DBCAT_FMT[kind].n}): 데이터 행이 상한(50만 행)을 넘습니다 — ${body.length.toLocaleString('en-US')}행`); continue; }
    const bad = body.filter((r) => r.v.length !== head.length);
    if (bad.length) {
      blocks.push(`${f.name}: 칸 수가 첫 줄(${head.length}칸)과 다른 행 ${bad.length}개 — ${bad.slice(0, 5).map((r) => `${r.n}행(${r.v.length}칸)`).join(', ')}${bad.length > 5 ? ' 외' : ''}`);
      continue;
    }
    if (!body.length && kind !== 'cons') { blocks.push(`${f.name}(${DBCAT_FMT[kind].n}): 데이터 행이 없습니다`); continue; }
    const unk = head.filter((c) => c && !DBCAT_FMT[kind].cols.includes(c));
    if (unk.length) warn('모르는 열(무시)', unk.length, [`${f.name}: ${unk.join(' · ')}`]);
    raw[kind] = { name: f.name, head, body };
  }
  for (const k of DBCAT_KINDS) if (!raw[k] && !met.has(k)) blocks.push(`${DBCAT_FMT[k].n} 파일이 없습니다 — 추출 SQL의 ${k === 'tables' ? '1)' : k === 'columns' ? '2)' : '3)'} 결과를 함께 올리세요`);

  const pick = <T>(k: DbcatKind): T[] => {
    const R = raw[k];
    if (!R) return [];
    const { head, body, name } = R;
    const ix = new Map<string, number>();
    head.forEach((c, i) => ix.set(c, i));
    const out: T[] = [], seen = new Map<string, { n: number; js: string }>(), E: number[] = [], U: number[] = [], O: number[] = [], D: number[] = [], X: string[] = [];
    for (const r of body) {
      const g: Getter = (c) => { const i = ix.get(c); return i == null ? '' : r.v[i]!; };
      const o = MAP[k](g) as unknown as Raw;
      if (REQF[k].some((f) => o[f] == null || String(o[f]).trim() === '')) { E.push(r.n); continue; }
      if (!schSet.has(dbcatSchemaKey(dbms, o.s as string))) { O.push(r.n); continue; }
      const key = KEY[k](o).join(SEP);
      const js = JSON.stringify(DBCAT_FMT[k].cols.map((c) => { const i = ix.get(c); return i == null ? null : r.v[i]; }));
      const p = seen.get(key);
      if (p) { if (p.js === js) D.push(r.n); else X.push(`${p.n}행 ↔ ${r.n}행`); continue; }
      seen.set(key, { n: r.n, js });
      if (k === 'cons' && o.ty === '?') { U.push(r.n); continue; }
      out.push(o as unknown as T);
    }
    const ln = (L: number[]) => L.map((x) => `${name} ${x}행`);
    if (E.length) warn('필수 값이 빈 행(빼고 저장)', E.length, ln(E));
    if (U.length) warn('모르는 제약 종류 행(빼고 저장 — P · U · R · C만)', U.length, ln(U));
    if (O.length) warn('원천 스키마 밖 행(빼고 저장)', O.length, ln(O));
    if (D.length) warn('똑같은 행 중복(하나만 저장)', D.length, ln(D));
    if (X.length) blocks.push(`${name}: 같은 ${KEYN[k]}에 내용이 다른 행 ${X.length}쌍 — ${X.slice(0, 5).join(', ')}${X.length > 5 ? ' 외' : ''} · 어느 쪽이 맞는지 정할 수 없어 저장하지 않습니다`);
    if (body.length && !out.length) {
      blocks.push(`${name}: 저장할 행이 없습니다 — ${O.length && O.length === body.length ? `모든 행이 원천 스키마(${src.schemas.join(', ')}) 밖입니다. 원천 또는 추출 SQL의 스키마를 확인하세요` : '모든 행을 뺐습니다(경고 참고)'}`);
    }
    return out;
  };
  const tables = pick<DbcatTable>('tables');
  let columns = pick<DbcatColumn>('columns');
  let cons = pick<DbcatCons>('cons');
  if (dbms === 'MySQL') {
    const sp = new Map<string, Set<string>>();
    for (const x of [...tables, ...columns, ...cons]) { const k = x.s.toLowerCase(); if (!sp.has(k)) sp.set(k, new Set()); sp.get(k)!.add(x.s); }
    const mix = [...sp.values()].filter((v) => v.size > 1).map((v) => [...v].join(' · '));
    if (mix.length) {
      blocks.push(`대소문자만 다른 스키마가 함께 들어왔습니다 — ${mix.join(', ')} · 서버가 대소문자를 구분하면(lower_case_table_names = 0) 서로 다른 스키마입니다. 원천에 맞는 스키마만 남겨 다시 추출하세요`);
    } else {
      const exact = new Set(src.schemas);
      const odd = [...sp.values()].map((v) => [...v][0]!).filter((x) => !exact.has(x));
      if (odd.length) warn('원천과 대소문자가 다른 스키마(서버가 대소문자를 구분하지 않을 때만 같은 스키마 — 확인 필요)', odd.length, odd.map((x) => `${x} ↔ 원천 ${src.schemas.find((y) => y.toLowerCase() === x.toLowerCase())}`));
    }
  }
  const tk = new Set(tables.map((x) => x.s + SEP + x.t));
  if (raw.tables && tables.length) {
    const some = (L: string[]) => `${L.slice(0, 5).join(', ')}${L.length > 5 ? ` 외 ${L.length - 5}개 테이블` : ''}`;
    const oc = columns.filter((x) => !tk.has(x.s + SEP + x.t)), ok = cons.filter((x) => !tk.has(x.s + SEP + x.t));
    if (oc.length) { warn('테이블 목록에 없는 테이블의 컬럼(빼고 저장)', oc.length, [some([...new Set(oc.map((x) => x.t))])]); columns = columns.filter((x) => tk.has(x.s + SEP + x.t)); }
    if (ok.length) { warn('테이블 목록에 없는 테이블의 제약(빼고 저장)', ok.length, [some([...new Set(ok.map((x) => x.t))])]); cons = cons.filter((x) => tk.has(x.s + SEP + x.t)); }
    const cn = raw.columns?.name;
    if (cn !== undefined && !columns.length && !blocks.some((b) => b.startsWith(cn + ':'))) blocks.push(`${cn}: 남은 컬럼이 없습니다 — 모든 컬럼이 테이블 파일에 없는 테이블의 것입니다. 두 파일이 같은 추출에서 나왔는지 확인하세요`);
  }
  if (raw.cons && !raw.cons.body.length) warn('제약이 하나도 없음 — PK · UK · FK가 없는 DB이거나 추출 계정이 제약을 보지 못했습니다(저장은 됩니다)', null, [raw.cons.name]);
  const ci = new Map<string, Set<string>>();
  const ciAdd = (k: string, v: string) => { if (!ci.has(k)) ci.set(k, new Set()); ci.get(k)!.add(v); };
  for (const x of tables) ciAdd('T' + up(x.s) + SEP + up(x.t), x.s + '.' + x.t);
  for (const x of columns) ciAdd('C' + up(x.s) + SEP + up(x.t) + SEP + up(x.c), x.t + '.' + x.c);
  const ciL = [...ci.values()].filter((s) => s.size > 1).map((s) => [...s].join(' / '));
  if (ciL.length) warn('대소문자만 다른 이름(따로 저장 — 모델 비교에서는 구분되지 않을 수 있음)', ciL.length, ciL);
  const pkT = new Set(cons.filter((x) => x.ty === 'P').map((x) => x.s + SEP + x.t));
  const noPk = tables.filter((x) => x.ty === 'TABLE' && !pkT.has(x.s + SEP + x.t)).map((x) => x.t);
  if (noPk.length) warn('PK 없는 테이블', noPk.length, noPk);
  const fks = cons.filter((x) => x.ty === 'R');
  const outS = (x: DbcatCons) => !!x.rs && !schSet.has(dbcatSchemaKey(dbms, x.rs));
  const fkNoT = [...new Set(fks.filter((x) => !x.rt).map((x) => x.k))];
  if (fkNoT.length) warn('참조 테이블 이름이 빈 FK', fkNoT.length, fkNoT);
  const fkOut = [...new Set(fks.filter((x) => x.rt && outS(x)).map((x) => `${x.k} → ${x.rs}.${x.rt}`))];
  if (fkOut.length) warn('다른 스키마를 참조하는 FK(확인만)', fkOut.length, fkOut);
  const fkBad = [...new Set(fks.filter((x) => x.rt && !outS(x) && !tk.has((x.rs || x.s) + SEP + x.rt)).map((x) => `${x.k} → ${x.rt}`))];
  if (fkBad.length) warn('참조 테이블이 테이블 목록에 없는 FK', fkBad.length, fkBad);
  const noCm = tables.filter((x) => !x.cm).map((x) => x.t);
  if (noCm.length) warn('코멘트 없는 테이블', noCm.length, noCm);
  const kinds: Partial<Record<DbcatKind, string>> = {};
  for (const k of DBCAT_KINDS) { const r = raw[k]; if (r) kinds[k] = r.name; }
  return done({ tables, columns, cons }, kinds);
}
/** 엑셀(worker가 시트를 행 배열로 바꿈)용 이름 — dbcatParse와 같은 함수(조정자 답 2026-12-15 (가)) */
export const dbcatParseRows = dbcatParse;

export const dbcatWarnText = (w: DbcatWarn): string => `${w.k}${w.n != null ? ` ${w.n}건` : ''} — ${w.sample}`;

/** 표시용 타입 글 — VARCHAR2(100 BYTE) · NUMBER(15,2) · NUMBER(*,2) · FLOAT(126) */
export function dbcatTypeText(c: Pick<DbcatColumn, 'dt' | 'len' | 'cu' | 'p' | 'sc'>): string {
  const dt = c.dt || '';
  if (/NUMBER|NUMERIC|DECIMAL/.test(dt)) {
    if (c.p != null) return `${dt}(${c.p}${c.sc ? ',' + c.sc : ''})`;
    if (c.sc != null) return `${dt}(*,${c.sc})`;
    return dt;
  }
  if (/FLOAT/.test(dt) && c.p != null) return `${dt}(${c.p})`;
  if (c.len != null && /CHAR|BINARY|RAW|BIT/.test(dt)) return `${dt}(${c.len}${/^(VARCHAR2|CHAR|NVARCHAR2|NCHAR)$/.test(dt) ? (c.cu === 'C' ? ' CHAR' : c.cu === 'B' ? ' BYTE' : '') : ''})`;
  return dt;
}

export interface DbcatDiff {
  tAdd: string[]; tDel: string[]; cAdd: string[]; cDel: string[];
  cChg: Array<{ key: string; from: string; to: string; fields: string[] }>;
  total: number;
}
const CF: ReadonlyArray<readonly [keyof DbcatColumn, string]> = [['dt', '타입'], ['len', '길이'], ['cu', '단위'], ['p', '정밀도'], ['sc', '소수점'], ['nl', 'NULL']];
/** 판 a → b(R-11) — 비교 키 = 스키마 · 테이블 · 컬럼 원래 철자. 변경은 필드별, 표시 글이 같으면 바뀐 필드 값을 덧붙인다 */
export function dbcatDiff(a: DbcatData, b: DbcatData): DbcatDiff {
  const K = (...x: string[]) => x.join(SEP), show = (k: string) => k.split(SEP).join('.'), tOf = (k: string) => k.split(SEP).slice(0, 2).join(SEP);
  const v = (x: unknown) => (x == null ? '' : String(x));
  const ta = new Map(a.tables.map((x) => [K(x.s, x.t), x])), tb = new Map(b.tables.map((x) => [K(x.s, x.t), x]));
  const ca = new Map(a.columns.map((x) => [K(x.s, x.t, x.c), x])), cb = new Map(b.columns.map((x) => [K(x.s, x.t, x.c), x]));
  const tAdd = [...tb.keys()].filter((k) => !ta.has(k)), tDel = [...ta.keys()].filter((k) => !tb.has(k)), tA = new Set(tAdd), tD = new Set(tDel);
  const cAdd = [...cb.keys()].filter((k) => !ca.has(k) && !tA.has(tOf(k))), cDel = [...ca.keys()].filter((k) => !cb.has(k) && !tD.has(tOf(k)));
  const sig = (c: DbcatColumn) => `${dbcatTypeText(c)} ${c.nl === 'N' ? 'NOT NULL' : 'NULL'}`;
  const cChg: DbcatDiff['cChg'] = [];
  for (const k of cb.keys()) {
    const x = ca.get(k), y = cb.get(k)!;
    if (!x) continue;
    const fs = CF.filter(([f]) => v(x[f]) !== v(y[f]));
    if (!fs.length) continue;
    let from = sig(x), to = sig(y);
    if (from === to) { const det = (c: DbcatColumn) => fs.map(([f, l]) => `${l} ${v(c[f]) || '없음'}`).join(' · '); from += ` (${det(x)})`; to += ` (${det(y)})`; }
    cChg.push({ key: show(k), from, to, fields: fs.map((f) => f[1]) });
  }
  return { tAdd: tAdd.map(show), tDel: tDel.map(show), cAdd: cAdd.map(show), cDel: cDel.map(show), cChg, total: tAdd.length + tDel.length + cAdd.length + cDel.length + cChg.length };
}
export function dbcatDiffText(d: DbcatDiff | null): string {
  if (!d) return '';
  if (!d.total) return '바뀐 것 없음';
  return [d.tAdd.length && `테이블 +${d.tAdd.length}`, d.tDel.length && `테이블 −${d.tDel.length}`, d.cAdd.length && `컬럼 +${d.cAdd.length}`, d.cDel.length && `컬럼 −${d.cDel.length}`, d.cChg.length && `컬럼 변경 ${d.cChg.length}`].filter(Boolean).join(' · ');
}

// ───────────────────────── 추출 SQL(계약 §5 dbcatSql) ─────────────────────────

/** 추출 SQL 글(BH-db-catalog-009) — 원천 DBMS · 스키마가 들어감, 출력 열 = 형식 v1 별칭, BOM 없음. 파일 이름 = dbcatSqlFileName */
export function dbcatSql(src: DbcatSourceInput): string {
  const d = src.dbms;
  const lit = (L: readonly string[]) => L.map((x) => `'${String(x).replace(/'/g, "''")}'`).join(', ');
  const sch = lit(src.schemas), sysL = lit(DBCAT_SYS_SCHEMA[d]);
  const oneLine = (x: string) => x.replace(/[\r\n]+/g, ' ');
  const head = `-- NeoDB DB 카탈로그 추출 SQL (형식 v1) — 원천 ${oneLine(src.id)} · ${d} · 스키마 ${oneLine(src.schemas.join(', '))}\n-- 구조 정보만 읽습니다(데이터 값 없음). 결과 세 개를 각각 CSV(UTF-8, 첫 줄 = 열 이름)로 저장해 NeoDB에 올리세요.\n-- 1) tables.csv  2) columns.csv  3) constraints.csv   · 시스템 스키마는 조건에서 뺍니다.\n`;
  if (d === 'PostgreSQL') return head + PG_SQL(sch, sysL);
  if (d === 'MySQL') return head + MY_SQL(lit(src.schemas.map((x) => String(x).toLowerCase())), sysL);
  return head + ORA_SQL(d, sch, sysL);
}
export function dbcatSqlFileName(src: Pick<DbcatSourceInput, 'id' | 'dbms'>): string {
  return `neodb-catalog-${src.id}-${src.dbms.toLowerCase()}.sql`;
}

const PG_SQL = (sch: string, sysL: string) => `-- PostgreSQL 10 이상. 시스템 카탈로그(pg_catalog)를 읽어 조회 권한이 없는 객체의 구조도 나옵니다. 파티션 자식 테이블은 부모 하나로 셉니다.

-- 1) tables.csv
SELECT n.nspname AS "SCHEMA_NAME", c.relname AS "TABLE_NAME",
       CASE c.relkind WHEN 'v' THEN 'VIEW' WHEN 'm' THEN 'MVIEW' ELSE 'TABLE' END AS "TABLE_TYPE",
       obj_description(c.oid, 'pg_class') AS "COMMENTS",
       CASE WHEN c.reltuples < 0 THEN NULL ELSE c.reltuples::bigint END AS "NUM_ROWS",
       to_char(greatest(s.last_analyze, s.last_autoanalyze), 'YYYY-MM-DD') AS "LAST_ANALYZED",
       CASE WHEN c.relkind = 'p' THEN 'Y' ELSE 'N' END AS "PARTITIONED"
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  LEFT JOIN pg_catalog.pg_stat_all_tables s ON s.relid = c.oid
 WHERE n.nspname IN (${sch}) AND n.nspname NOT IN (${sysL}) AND n.nspname NOT LIKE 'pg\\_%'
   AND c.relkind IN ('r', 'p', 'v', 'm', 'f') AND NOT c.relispartition
 ORDER BY 1, 2;

-- 2) columns.csv
SELECT n.nspname AS "SCHEMA_NAME", c.relname AS "TABLE_NAME", a.attnum AS "COLUMN_ID", a.attname AS "COLUMN_NAME",
       upper(format_type(a.atttypid, a.atttypmod)) AS "DATA_TYPE",
       CASE WHEN a.atttypid IN (1042, 1043) AND a.atttypmod > 0 THEN a.atttypmod - 4 END AS "DATA_LENGTH",
       CASE WHEN a.atttypid IN (1042, 1043) THEN 'C' END AS "CHAR_USED",
       CASE WHEN a.atttypid = 1700 AND a.atttypmod > 0 THEN ((a.atttypmod - 4) >> 16) & 65535 END AS "DATA_PRECISION",
       CASE WHEN a.atttypid = 1700 AND a.atttypmod > 0 THEN (((a.atttypmod - 4) & 2047) # 1024) - 1024 END AS "DATA_SCALE",
       CASE WHEN a.attnotnull THEN 'N' ELSE 'Y' END AS "NULLABLE",
       pg_get_expr(ad.adbin, ad.adrelid) AS "DATA_DEFAULT", col_description(c.oid, a.attnum) AS "COMMENTS"
  FROM pg_catalog.pg_attribute a
  JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  LEFT JOIN pg_catalog.pg_attrdef ad ON ad.adrelid = a.attrelid AND ad.adnum = a.attnum
 WHERE n.nspname IN (${sch}) AND n.nspname NOT IN (${sysL}) AND n.nspname NOT LIKE 'pg\\_%'
   AND c.relkind IN ('r', 'p', 'v', 'm', 'f') AND NOT c.relispartition AND a.attnum > 0 AND NOT a.attisdropped
 ORDER BY 1, 2, 3;

-- 3) constraints.csv  (제약은 테이블 oid로 잇는다 — 이름이 같은 FK가 두 테이블에 있어도 섞이지 않음)
SELECT n.nspname AS "SCHEMA_NAME", c.relname AS "TABLE_NAME", k.conname AS "CONSTRAINT_NAME",
       CASE k.contype WHEN 'p' THEN 'P' WHEN 'u' THEN 'U' WHEN 'f' THEN 'R' END AS "CONSTRAINT_TYPE",
       a.attname AS "COLUMN_NAME", u.ord AS "POSITION",
       rn.nspname AS "R_SCHEMA_NAME", rc.relname AS "R_TABLE_NAME", ra.attname AS "R_COLUMN_NAME",
       CASE WHEN k.contype = 'f' THEN CASE k.confdeltype WHEN 'a' THEN 'NO ACTION' WHEN 'r' THEN 'RESTRICT' WHEN 'c' THEN 'CASCADE' WHEN 'n' THEN 'SET NULL' WHEN 'd' THEN 'SET DEFAULT' END END AS "DELETE_RULE"
  FROM pg_catalog.pg_constraint k
  JOIN pg_catalog.pg_class c ON c.oid = k.conrelid
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  CROSS JOIN LATERAL unnest(k.conkey) WITH ORDINALITY AS u(attnum, ord)
  JOIN pg_catalog.pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = u.attnum
  LEFT JOIN pg_catalog.pg_class rc ON rc.oid = k.confrelid
  LEFT JOIN pg_catalog.pg_namespace rn ON rn.oid = rc.relnamespace
  LEFT JOIN pg_catalog.pg_attribute ra ON ra.attrelid = k.confrelid AND ra.attnum = k.confkey[u.ord]
 WHERE n.nspname IN (${sch}) AND n.nspname NOT IN (${sysL}) AND n.nspname NOT LIKE 'pg\\_%'
   AND k.contype IN ('p', 'u', 'f') AND NOT c.relispartition
 ORDER BY 1, 2, 3, 6;
`;

const MY_SQL = (lo: string, sysL: string) => `-- MySQL 5.7 이상. 스키마는 대소문자 구분 없이 찾습니다. 통계 수집 일자는 information_schema로 알 수 없어 비웁니다(UPDATE_TIME은 데이터 변경 시각이라 쓰지 않음).

-- 1) tables.csv
SELECT TABLE_SCHEMA AS SCHEMA_NAME, TABLE_NAME, IF(TABLE_TYPE = 'VIEW', 'VIEW', 'TABLE') AS TABLE_TYPE,
       TABLE_COMMENT AS COMMENTS, TABLE_ROWS AS NUM_ROWS, NULL AS LAST_ANALYZED,
       IF(CREATE_OPTIONS LIKE '%partitioned%', 'Y', 'N') AS PARTITIONED
  FROM information_schema.TABLES
 WHERE LOWER(TABLE_SCHEMA) IN (${lo}) AND LOWER(TABLE_SCHEMA) NOT IN (${sysL}) AND TABLE_TYPE IN ('BASE TABLE', 'VIEW')
 ORDER BY 1, 2;

-- 2) columns.csv
SELECT TABLE_SCHEMA AS SCHEMA_NAME, TABLE_NAME, ORDINAL_POSITION AS COLUMN_ID, COLUMN_NAME, UPPER(DATA_TYPE) AS DATA_TYPE,
       CHARACTER_MAXIMUM_LENGTH AS DATA_LENGTH, IF(CHARACTER_MAXIMUM_LENGTH IS NULL, NULL, 'C') AS CHAR_USED,
       NUMERIC_PRECISION AS DATA_PRECISION, NUMERIC_SCALE AS DATA_SCALE,
       IF(IS_NULLABLE = 'YES', 'Y', 'N') AS NULLABLE, COLUMN_DEFAULT AS DATA_DEFAULT, COLUMN_COMMENT AS COMMENTS
  FROM information_schema.COLUMNS
 WHERE LOWER(TABLE_SCHEMA) IN (${lo}) AND LOWER(TABLE_SCHEMA) NOT IN (${sysL})
 ORDER BY 1, 2, 3;

-- 3) constraints.csv
SELECT k.TABLE_SCHEMA AS SCHEMA_NAME, k.TABLE_NAME, k.CONSTRAINT_NAME,
       CASE tc.CONSTRAINT_TYPE WHEN 'PRIMARY KEY' THEN 'P' WHEN 'UNIQUE' THEN 'U' WHEN 'FOREIGN KEY' THEN 'R' END AS CONSTRAINT_TYPE,
       k.COLUMN_NAME, k.ORDINAL_POSITION AS POSITION, k.REFERENCED_TABLE_SCHEMA AS R_SCHEMA_NAME,
       k.REFERENCED_TABLE_NAME AS R_TABLE_NAME, k.REFERENCED_COLUMN_NAME AS R_COLUMN_NAME, rc.DELETE_RULE
  FROM information_schema.KEY_COLUMN_USAGE k
  JOIN information_schema.TABLE_CONSTRAINTS tc ON tc.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA AND tc.TABLE_NAME = k.TABLE_NAME AND tc.CONSTRAINT_NAME = k.CONSTRAINT_NAME
  LEFT JOIN information_schema.REFERENTIAL_CONSTRAINTS rc ON rc.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA AND rc.TABLE_NAME = k.TABLE_NAME AND rc.CONSTRAINT_NAME = k.CONSTRAINT_NAME
 WHERE LOWER(k.TABLE_SCHEMA) IN (${lo}) AND LOWER(k.TABLE_SCHEMA) NOT IN (${sysL})
   AND tc.CONSTRAINT_TYPE IN ('PRIMARY KEY', 'UNIQUE', 'FOREIGN KEY')
 ORDER BY 1, 2, 3, 6;
`;

const ORA_SQL = (d: DbcatDbms, sch: string, sysL: string) => `-- ${d === 'Tibero' ? 'Tibero는 Oracle 호환 딕셔너리 뷰(ALL_*)를 씁니다.' : 'ALL_* 뷰 — 이 계정이 볼 수 있는 객체만 나옵니다(DBA 계정이 아니어도 됨).'} 구체화 뷰는 같은 이름의 저장 테이블과 겹치지 않게 한 번만 나옵니다.

-- 1) tables.csv
SELECT o.OWNER AS SCHEMA_NAME, o.OBJECT_NAME AS TABLE_NAME,
       CASE WHEN o.OBJECT_TYPE = 'VIEW' THEN 'VIEW' WHEN o.OBJECT_TYPE = 'MATERIALIZED VIEW' OR mv.MVIEW_NAME IS NOT NULL THEN 'MVIEW' ELSE 'TABLE' END AS TABLE_TYPE,
       c.COMMENTS, t.NUM_ROWS, TO_CHAR(t.LAST_ANALYZED, 'YYYY-MM-DD') AS LAST_ANALYZED,
       CASE WHEN t.PARTITIONED = 'YES' THEN 'Y' ELSE 'N' END AS PARTITIONED
  FROM ALL_OBJECTS o
  LEFT JOIN ALL_TABLES t ON t.OWNER = o.OWNER AND t.TABLE_NAME = o.OBJECT_NAME
  LEFT JOIN ALL_TAB_COMMENTS c ON c.OWNER = o.OWNER AND c.TABLE_NAME = o.OBJECT_NAME
  LEFT JOIN ALL_MVIEWS mv ON mv.OWNER = o.OWNER AND mv.MVIEW_NAME = o.OBJECT_NAME
 WHERE o.OWNER IN (${sch}) AND o.OWNER NOT IN (${sysL})
   AND o.OBJECT_TYPE IN ('TABLE', 'VIEW', 'MATERIALIZED VIEW') AND o.OBJECT_NAME NOT LIKE 'BIN$%'
   AND NOT (o.OBJECT_TYPE = 'TABLE' AND EXISTS (SELECT 1 FROM ALL_OBJECTS m WHERE m.OWNER = o.OWNER AND m.OBJECT_NAME = o.OBJECT_NAME AND m.OBJECT_TYPE = 'MATERIALIZED VIEW'))
 ORDER BY 1, 2;

-- 2) columns.csv  (DATA_DEFAULT는 LONG이라 도구에 따라 빈칸일 수 있음 — 선택 열)
SELECT c.OWNER AS SCHEMA_NAME, c.TABLE_NAME, c.COLUMN_ID, c.COLUMN_NAME, c.DATA_TYPE,
       DECODE(c.CHAR_USED, 'C', c.CHAR_LENGTH, c.DATA_LENGTH) AS DATA_LENGTH, c.CHAR_USED,
       c.DATA_PRECISION, c.DATA_SCALE, c.NULLABLE, c.DATA_DEFAULT, m.COMMENTS
  FROM ALL_TAB_COLUMNS c
  LEFT JOIN ALL_COL_COMMENTS m ON m.OWNER = c.OWNER AND m.TABLE_NAME = c.TABLE_NAME AND m.COLUMN_NAME = c.COLUMN_NAME
 WHERE c.OWNER IN (${sch}) AND c.OWNER NOT IN (${sysL}) AND c.TABLE_NAME NOT LIKE 'BIN$%'
 ORDER BY 1, 2, 3;

-- 3) constraints.csv
SELECT k.OWNER AS SCHEMA_NAME, k.TABLE_NAME, k.CONSTRAINT_NAME, k.CONSTRAINT_TYPE,
       cc.COLUMN_NAME, cc.POSITION, rcc.OWNER AS R_SCHEMA_NAME, rcc.TABLE_NAME AS R_TABLE_NAME, rcc.COLUMN_NAME AS R_COLUMN_NAME,
       CASE WHEN k.CONSTRAINT_TYPE = 'R' THEN k.DELETE_RULE END AS DELETE_RULE
  FROM ALL_CONSTRAINTS k
  JOIN ALL_CONS_COLUMNS cc ON cc.OWNER = k.OWNER AND cc.CONSTRAINT_NAME = k.CONSTRAINT_NAME AND cc.TABLE_NAME = k.TABLE_NAME
  LEFT JOIN ALL_CONS_COLUMNS rcc ON rcc.OWNER = k.R_OWNER AND rcc.CONSTRAINT_NAME = k.R_CONSTRAINT_NAME AND rcc.POSITION = cc.POSITION
 WHERE k.OWNER IN (${sch}) AND k.OWNER NOT IN (${sysL}) AND k.CONSTRAINT_TYPE IN ('P', 'U', 'R') AND k.TABLE_NAME NOT LIKE 'BIN$%'
 ORDER BY 1, 2, 3, 6;
`;
