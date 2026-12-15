/**
 * T-P5-208 DB 카탈로그 C3 계약 — DDL 파일 수집 · DB에만 있는 테이블 → 업무 영역 가져오기 · 삭제한 시스템 보관
 * (docs/ux/review/customer-feedback-1201/12-c3-contract.md · 목업 assets/dbcat.js C3 절 · db-catalog.html).
 * - 수집 방식 · 올린 파일 형식 판정(CSV · 엑셀 · DDL — 섞으면 막음, §2-1)
 * - DDL 읽기 결과 모양(DbcatDdlParsed — 읽기 함수는 @neodb/rules dbcatDdlParse, 101 파서를 부른다)
 * - 가져오기 후보(§3-1 dbcatImportCands) · 계획 서명(§3-4 dbcatImportSig) · 막는 이유 문구
 * - 보관(§4) 사본 모양 · 문구
 * 순수 계산(DOM · DB 없음). 화면(210) · 서버(209)가 같은 함수를 쓴다.
 */
import { sha256Hex } from './sha256.js';
import { dbcatExMatcher, dbcatExRules, type DbcatExRules } from './dbcat-match.js';
import { dbcatSchemaKey, type DbcatCounts, type DbcatData, type DbcatDbms, type DbcatWarn } from './dbcat.js';

// ───────────────────────── 수집 방식 · 파일 형식(§2-1) ─────────────────────────

/** 수집 방식 — 파일(C1 CSV · 엑셀) · DDL 파일(C3) · 접속(C4). DB dbcat.snapshots.method · sources.method와 같다 */
export const DBCAT_METHODS = ['file', 'ddl', 'conn'] as const;
export type DbcatMethod = (typeof DBCAT_METHODS)[number];
/** 수집 이력 ‘방식’ 칸 — 목업 dbcatMethodText */
export const DBCAT_METHOD_TEXT: Readonly<Record<DbcatMethod, string>> = { file: '파일', ddl: 'DDL 파일', conn: '접속' };
/** 판 형식(§2-3 · TP5208-03) — CSV · 엑셀 · 접속 판 = 형식 v1, DDL 판 = 'ddl'. DB dbcat.snapshots.fmt(snapshots_fmt_ck: method ddl ⇔ fmt ddl) · OpenAPI DbcatSnapshot.fmt와 같다 */
export const DBCAT_SNAPSHOT_FMTS = ['v1', 'ddl'] as const;
export type DbcatSnapshotFmt = (typeof DBCAT_SNAPSHOT_FMTS)[number];
/** 수집 방식 → 판 형식 — 판을 저장할 때 서버(209)가 쓴다 */
export const dbcatSnapshotFmt = (method: DbcatMethod): DbcatSnapshotFmt => (method === 'ddl' ? 'ddl' : 'v1');

/** DDL로 읽는 파일 꼬리(대소문자 무시) — 목업 dbcatIsDdl */
export const DBCAT_DDL_EXTS = ['.sql', '.ddl'] as const;
export type DbcatFileFormat = 'csv' | 'xlsx' | 'ddl';

export function dbcatFileFormat(name: string): DbcatFileFormat | null {
  const n = String(name ?? '').trim().toLowerCase();
  if (n.endsWith('.csv')) return 'csv';
  if (n.endsWith('.xlsx')) return 'xlsx';
  if (DBCAT_DDL_EXTS.some((x) => n.endsWith(x))) return 'ddl';
  return null;
}

/** CSV(· 엑셀)와 DDL을 함께 고름 — 토스트(목업 db-catalog.html 360줄) · 서버 422 DBCAT_MIXED_FORMAT */
export const DBCAT_MIXED_FORMAT_WHY = 'CSV와 DDL 파일을 함께 올릴 수 없습니다 — 한 가지 방식만 고르세요';

export type DbcatUploadKind =
  | { ok: true; method: 'file' | 'ddl' }
  | { ok: false; code: 'DBCAT_FILE_TYPE'; file: string }
  | { ok: false; code: 'DBCAT_MIXED_FORMAT'; why: string };

/**
 * 올린 파일 이름들 → 읽을 방식. 모르는 꼬리가 하나라도 있으면 DBCAT_FILE_TYPE(그 파일), DDL과 CSV · 엑셀이 섞이면 DBCAT_MIXED_FORMAT —
 * 한 판은 한 방식(§2-1). 이름이 없으면 file(빈 목록 판정은 읽기 함수가 ‘파일을 고르세요’로 막는다).
 */
export function dbcatUploadKind(names: readonly string[]): DbcatUploadKind {
  const fmts = names.map((n) => ({ n, f: dbcatFileFormat(n) }));
  const bad = fmts.find((x) => !x.f);
  if (bad) return { ok: false, code: 'DBCAT_FILE_TYPE', file: bad.n };
  const ddl = fmts.filter((x) => x.f === 'ddl').length;
  if (ddl && ddl < fmts.length) return { ok: false, code: 'DBCAT_MIXED_FORMAT', why: DBCAT_MIXED_FORMAT_WHY };
  return { ok: true, method: ddl ? 'ddl' : 'file' };
}

/**
 * DDL 읽기 결과(@neodb/rules dbcatDdlParse) — CSV 읽기(DbcatParsed)와 같은 모양 + method 'ddl'. kinds.ddl = 읽은 파일 이름(‘, ’로 이음).
 * 판 형식은 v1 그대로(행 수 · 통계 칸만 빈다) — 방식(method)으로 CSV 판과 구분한다.
 */
export interface DbcatDdlParsed {
  ok: boolean;
  blocks: string[];
  warns: DbcatWarn[];
  data: DbcatData;
  counts: DbcatCounts;
  kinds: { ddl: string };
  bind: { src: string; sch: string; fingerprint: string };
  method: 'ddl';
}

// ───────────────────────── 가져오기(§1 · §3) ─────────────────────────

/** 화면 · 서버 막는 이유 — 목업 db-catalog.html 224 · 225 · 235줄, dbcat.js 796 · 827 ~ 863줄 글자 그대로 */
export const DBCAT_IMPORT_WHY = {
  /** dbcat.import 역할 없음 — 고르기 칸 · [모델로 가져오기] 숨김 + 이 안내(§1) */
  role: '모델로 가져오기는 이 시스템 업무 영역의 편집 권한이 있는 사람(모델러 · 업무 담당자)이 합니다',
  /** 역할은 있으나 담당 밖 시스템 — 흐리게 + 이유 */
  scope: '담당 시스템이 아니어서 가져올 수 없습니다 — 모델로 가져오기는 담당 시스템의 업무 영역에서만 합니다',
  notLatest: '최신 판에서만 가져올 수 있습니다 — 판을 최신으로 바꾸세요',
  noArea: '가져올 수 있는 업무 영역이 없습니다 — 모두 결재 중이거나 편집 권한이 없습니다',
  empty: '가져올 테이블을 고르세요',
  areaNoEdit: '이 업무 영역의 편집 권한이 없습니다',
  areaMismatch: '대상 업무 영역이 판의 시스템에 없습니다 — 같은 시스템의 업무 영역을 고르세요',
  stale: '그사이 모델이나 판이 바뀌어 가져올 대상이 달라졌습니다 — 다시 확인한 뒤 누르세요',
  live: '권한이 바뀌어 이 작업을 할 수 없습니다 — 화면을 새로 고치세요',
  /** 같은 물리명이 열람 밖 영역에 있어 건너뜀 — 영역 이름 대신 */
  hiddenArea: '열람 권한 밖의 업무 영역',
} as const;

/** 테이블 판정 — 추가 · 건너뜀(같은 시스템 어느 영역에 같은 물리명) · 뺌(뷰 · 구체화 뷰 · 제외 규칙) */
export const DBCAT_IMPORT_VERDICTS = ['add', 'skip', 'out'] as const;
export type DbcatImportVerdict = (typeof DBCAT_IMPORT_VERDICTS)[number];

/** 후보 한 줄(§3-1) — dup이 있으면 흐린 줄(앞 스키마의 같은 이름만 가져옴) */
export interface DbcatImportCand { key: string; s: string; t: string; cm: string; total: number; dup: string }

/**
 * DB에만 있는 테이블(§3-1) — 판 전체에서(기준 모델 선택과 상관없이): 종류 TABLE · 제외 규칙(테이블)에 안 걸림 · 같은 시스템 어느 영역의
 * 작업본 · 확정본에도 같은 물리명(대소문자 무시)이 없음. 순서 = 원천 스키마 순서(앞이 먼저) → 이름. 같은 물리명이 여러 스키마에 있으면 앞 스키마
 * 하나만 후보이고 나머지는 dup 문구(목업 dbcatImportCands).
 * sysPhysUpper = 같은 시스템 모든 영역(작업본 · 확정본)의 엔터티 물리명 대문자 집합.
 */
export function dbcatImportCands(
  data: DbcatData,
  src: { dbms: DbcatDbms; schemas: readonly string[]; ex?: Partial<DbcatExRules> | null },
  sysPhysUpper: ReadonlySet<string>,
): DbcatImportCand[] {
  const X = dbcatExMatcher(dbcatExRules(src.ex ?? null));
  const order = src.schemas.map((x) => dbcatSchemaKey(src.dbms, x));
  const rank = (s: string) => { const i = order.indexOf(dbcatSchemaKey(src.dbms, s)); return i < 0 ? order.length : i; };
  const cols = new Map<string, number>();
  for (const c of data.columns) { const k = `${c.s}\u0000${c.t}`; cols.set(k, (cols.get(k) ?? 0) + 1); }
  const first = new Map<string, string>();
  return data.tables
    .filter((t) => t.ty === 'TABLE' && !X.table(t.t) && !sysPhysUpper.has(String(t.t).toUpperCase()))
    .sort((a, b) => rank(a.s) - rank(b.s) || String(a.t).localeCompare(String(b.t)))
    .map((t) => {
      const u = String(t.t).toUpperCase();
      const d = first.get(u);
      if (!d) first.set(u, t.s);
      return { key: `${t.s}.${t.t}`, s: t.s, t: t.t, cm: t.cm || '', total: cols.get(`${t.s}\u0000${t.t}`) ?? 0, dup: d ? `같은 이름이 앞 스키마 ${d}에 있어 그 테이블만 가져옵니다` : '' };
    });
}

/** 관계 부모 — 함께 가져오는 테이블(스키마.테이블) 또는 그 영역의 기존 엔터티(id) */
export type DbcatImportParent = { kind: 'table'; key: string } | { kind: 'entity'; id: string };

/** 계획 서명에 넣는 값(§3-4) — 미리보기 때와 실행 직전이 같아야 쓴다(다르면 409 DBCAT_IMPORT_STALE) */
export interface DbcatImportSigInput {
  src: string;
  snap: string;
  sys: string;
  area: string;
  ver: number;
  rev: number;
  tables: ReadonlyArray<{ key: string; verdict: DbcatImportVerdict }>;
  rels: ReadonlyArray<{ child: string; k: string; parent: DbcatImportParent }>;
}

/** 서명 본문 — 테이블 · 관계 순서와 상관없이 같은 값(정렬한 JSON) */
export function dbcatImportSigBody(i: DbcatImportSigInput): string {
  const tables = [...i.tables].map((x) => [x.key, x.verdict] as const).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const rels = [...i.rels]
    .map((r) => [r.child, r.k, r.parent.kind === 'table' ? `T:${r.parent.key}` : `E:${r.parent.id}`] as const)
    .sort((a, b) => (a.join('\u0000') < b.join('\u0000') ? -1 : a.join('\u0000') > b.join('\u0000') ? 1 : 0));
  return JSON.stringify({ v: 1, src: i.src, snap: i.snap, sys: i.sys, area: i.area, ver: i.ver, rev: i.rev, tables, rels });
}

/** 계획 서명(sha256 hex) — 가져오기 미리보기 응답의 sig, 실행 요청에 그대로 보낸다 */
export const dbcatImportSig = (i: DbcatImportSigInput): string => sha256Hex(dbcatImportSigBody(i));

/** 가져오기 이력 · 보기 이름 — 파일 칸 ‘DB 카탈로그 <판>’ · 보기 ‘가져온 테이블 (DB 카탈로그 <판>)’(§3-3 · C3-5) */
export const dbcatImportFileName = (snapId: string): string => `DB 카탈로그 ${snapId}`;
export const dbcatImportViewName = (snapId: string): string => `가져온 테이블 (DB 카탈로그 ${snapId})`;

// ───────────────────────── 보관(§4 · F-036 · CAT-9) ─────────────────────────

/** 영구 삭제 때 원천에 남기는 시스템 사본 — DB dbcat.sources.sys_name_snapshot · archived_at(0044) */
export interface DbcatArchive { name: string; at: string }

export const DBCAT_ARCHIVE_WHY = {
  /** 보관 권한 없음(dbcat.archive) — 화면 대신 이 안내 + [DB 카탈로그로], 서버 403(원천 조회보다 먼저) */
  deny: '삭제한 시스템의 카탈로그 보관은 Admin · 감리만 봅니다',
  empty: '보관된 카탈로그가 없습니다',
  held: '이 원천이 남아 있어 그 시스템 코드는 다시 쓸 수 없습니다(CAT-9)',
} as const;

/** 보관 원천 고르기 글 — ‘<시스템 이름>(<코드>) · 환경 · 스키마’ */
export const dbcatArchiveLabel = (s: { arch: DbcatArchive; systemCode: string; env: string; schemas: readonly string[] }): string =>
  `${s.arch.name}(${s.systemCode}) · ${s.env} · ${s.schemas.join(', ')}`;
