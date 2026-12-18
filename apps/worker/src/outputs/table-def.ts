// 산출물 만들기(T-P2-702 테이블 정의서 → T-P3-502 DDL 밖 모든 종류 — generators.ts · erd-render.ts) — 작업 줄 = outputs.exports 행(kind <> ddl, queued → running → done | failed — exports_guard가 전이를 막아 준다).
// 작업 이름(outputs.table_def) · 임대 잠금 종류는 T-P2-702 그대로 둔다(이미 설치된 큐 · cron 이름). 파일 = FILES_DIR/exports/<id>.<형식>.
// 깨우기: api가 행을 넣은 트랜잭션의 pg_notify(EXPORT_QUEUE_CHANNEL) → LISTEN(table-def-wake.ts) → 이 작업을 넣는다. 1분 cron은 안전망.
// 한 번 돌 때 queued 행을 FOR UPDATE SKIP LOCKED로 하나씩 잡아 running → 사본 다시 읽기(행의 snapshot_id) → exceljs 스트리밍(WorkbookWriter)으로
// FILES_DIR/exports/<id>.xlsx → done(file_key · file_sha256 · bytes). 실패면 파일을 지우고 failed. 시트 구성은 목업 outputs.html 167줄(기관 양식 FB-9는 사람 자료 대기).
import { createHash, randomBytes } from 'node:crypto';
import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { and, asc, eq, sql } from 'drizzle-orm';
import type pg from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { readTypeRuleVer, schema, type Db } from '@neodb/db';
import type { Browser } from 'playwright-core';
import {
  ERD_RENDER_DEFAULTS, ERD_RENDER_NONCE_BYTES, EXPORT_FORMATS, EXPORT_PRIVACY_HEADERS, exportKindSpec, exportNeedsReason, type ErdRenderMeta, type ErdRenderOptions, type ExportFormat, type LogicalType,
} from '@neodb/domain';
import { attrPrivacy, domainSecurityLookup, logicalTypeOf, physType, privacyCells, privacyColumns, type DomainSecurityLookup } from '@neodb/rules';
import {
  addOutSheet, appendixOptions, appendixPages, appendixSheets, changeLogSheets, complianceSheets, liveEnts, modelReviewSheets, pickModel, piiSheets, reviewModelOf, sheetsHtml, termUsageSheets,
  writeSheetsXlsx, type GenCtx, type GenModel, type OutSheet,
} from './generators.js';
import { erdPrintUrl, htmlToPdf, issueErdRenderToken, launchChromium, renderErd, workerErdSecret } from './erd-render.js';
import { defineJob, type JobDefinition } from '../jobs/registry.js';
import { putJobDone } from '../notify/job-done.js';
import { keyPath } from '../intake/read-model-def.js';
import { systemTypeMap } from '../intake/plan-context.js';
import { loadCodeLookup } from '../judge/code-lookup.js';
import { checkPolicyAt } from '../judge/policy.js';

export const TABLE_DEF_JOB = 'outputs.table_def';
/** 안전망 — 알림을 놓쳐도 1분 안에 */
export const TABLE_DEF_CRON = '* * * * *';
/**
 * 작업 임대(TP2702-07) — 행을 잡는 트랜잭션 안에서 세션 advisory 잠금(TABLE_DEF_LEASE_CLASS, hashtext(id))을 걸고, 만드는 동안 그 연결을 쥔다.
 * worker가 죽으면 연결이 끊겨 잠금이 풀린다. 회수는 running 행 중 잠금을 잡을 수 있는 것(= 쥔 worker가 없음)만 failed로 — 큐 등록 시각(at)과 무관.
 * 시작 시각 칸이 없어도(마이그레이션 없음) 오래 대기한 뒤 막 시작한 행을 다른 worker가 failed로 만들지 않는다.
 */
export const TABLE_DEF_LEASE_CLASS = 7020;
export const TABLE_DEF_HEADERS = ['컬럼명', '논리명', '타입', 'PK', '필수', '기본값', '도메인', '정의', ...EXPORT_PRIVACY_HEADERS] as const;
export const TABLE_DEF_LIST_HEADERS = ['번호', '테이블명', '논리명', '컬럼 수', '설명'] as const;
export const TABLE_DEF_LIST_SHEET = '목록';

const X = schema.outputExports, SNAP = schema.snapshots, SYS = schema.systems, LT = schema.logicalTypes, DOM = schema.domains, MV = schema.modelVersions;

/* ---------- 시트 구성(순수) ---------- */

interface Attr { id: string; name: string; phys: string; type: string | null; len: number | null; scale: number | null; pk: boolean; nn: boolean; dom?: string | null; desc: string; del?: unknown; /** 기본값(SQL 식 — model-doc AttrSnap.defaultValue). 있으면 extra.attrs[id].def보다 먼저(F-1907) */ defaultValue?: string | null }
interface Entity { id: string; name: string; phys: string; desc: string; ref?: unknown; del?: unknown; attrs: Attr[] }
export interface TableDefModel { entities: Entity[]; extra?: { attrs?: Record<string, { def?: string }> } }
export interface TableDefCtx { dbms: string; systemCode: string; types: readonly LogicalType[]; typeMap: Record<string, unknown>; domainName: (dom: string) => string | null; /** 도메인 보안 값(개인정보 열 — T-P3-804) */ privacy: DomainSecurityLookup }
export interface TableSheet { name: string; entityId: string; phys: string; logical: string; desc: string; rows: string[][] }

/** 시트 이름 — ‘<물리명> <논리명>’, 엑셀 금지 글자([ ] : * ? / 역슬래시)는 _, 31자, 같은 이름은 (2) (3)… */
export function sheetName(phys: string, name: string, taken: Set<string>): string {
  const bad = new Set(['[', ']', ':', '*', '?', '/', String.fromCharCode(92)]);
  const base = [...`${phys || '—'} ${name}`.trim()].map((c) => (bad.has(c) ? '_' : c)).join('').replace(/^'+|'+$/g, '') || '테이블';
  let n = base.slice(0, 31), i = 2;
  while (taken.has(n.toLowerCase()) || n === TABLE_DEF_LIST_SHEET) { const suf = ` (${i++})`; n = base.slice(0, 31 - suf.length) + suf; }
  taken.add(n.toLowerCase());
  return n;
}

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** 사본 → 테이블마다 시트(참조 엔터티 · 지운 항목 제외, 물리명 순 — 물리명 없는 것은 뒤에 논리명 순) */
export function tableDefSheets(model: TableDefModel, c: TableDefCtx): TableSheet[] {
  const ents = (model.entities ?? []).filter((e) => !e.ref && !e.del)
    .sort((a, b) => (!!a.phys !== !!b.phys ? (a.phys ? -1 : 1) : cmp((a.phys || a.name).toUpperCase(), (b.phys || b.name).toUpperCase()) || cmp(a.id, b.id)));
  const taken = new Set<string>();
  const sys = { code: c.systemCode, rules: c.typeMap as never };
  return ents.map((e) => ({
    name: sheetName(e.phys, e.name, taken), entityId: e.id, phys: e.phys, logical: e.name, desc: e.desc ?? '',
    rows: (e.attrs ?? []).filter((a) => !a.del).map((a) => {
      const lt = a.type ? logicalTypeOf(c.types, a.type) : undefined; // 옮긴 축약명이면 새 타입(D-110)
      const ty = lt ? physType(lt, a.len, a.scale, c.dbms, sys).type : null;
      return [
        a.phys || '—', a.name, ty ?? (a.type ? `${a.type}${a.len != null ? `(${a.len}${a.scale != null ? `,${a.scale}` : ''})` : ''}` : '—'),
        a.pk ? 'Y' : '', a.nn || a.pk ? 'Y' : '', a.defaultValue ?? model.extra?.attrs?.[a.id]?.def ?? '', a.dom ? (c.domainName(a.dom) ?? a.dom) : '—', a.desc ?? '',
        ...privacyCells(attrPrivacy(a, c.privacy)),
      ];
    }),
  }));
}

/** 스트리밍으로 xlsx 쓰기 — 행마다 commit(메모리에 시트를 쌓지 않는다) */
export async function writeTableDefXlsx(file: string, o: {
  title: string; sheets: readonly TableSheet[]; /** 테이블 시트마다 첫 줄 뒤에 붙일 표시(검토용 — 승인 전) */ mark?: string;
  /** 끝에 붙일 부록 시트(T-P5-301 · OUT-R05 — appendixSheets) */ appendix?: readonly OutSheet[];
}): Promise<void> {
  const wb = new ExcelJS.stream.xlsx.WorkbookWriter({ filename: file, useStyles: true, useSharedStrings: false });
  wb.creator = 'NeoDB';
  const list = wb.addWorksheet(TABLE_DEF_LIST_SHEET);
  list.addRow([o.title]).commit();
  list.addRow([...TABLE_DEF_LIST_HEADERS]).commit();
  o.sheets.forEach((s, i) => list.addRow([i + 1, s.phys || '—', s.logical, s.rows.length, s.desc]).commit());
  list.commit();
  for (const s of o.sheets) {
    const ws = wb.addWorksheet(s.name);
    ws.addRow([`${s.phys || '—'} ${s.logical}${o.mark ? ` · ${o.mark}` : ''}`]).commit();
    const h = ws.addRow([...TABLE_DEF_HEADERS]);
    h.font = { bold: true };
    h.commit();
    for (const r of s.rows) ws.addRow(r).commit();
    ws.commit();
  }
  for (const s of o.appendix ?? []) addOutSheet(wb, o.title, s);
  await wb.commit();
}

/* ---------- 작업 ---------- */

export interface TableDefDeps {
  db: Db;
  filesDir: string;
  log?: { info(m: string, f?: Record<string, unknown>): void; warn(m: string, f?: Record<string, unknown>): void };
  /** 임대 연결을 꺼낼 풀 — 없으면 db의 $client(drizzle node-postgres) */
  pool?: pg.Pool;
  /** 환경(CHROMIUM_PATH · ERD_PRINT_ORIGIN · ERD_RENDER_SECRET · WEB_PORT) — 없으면 process.env */
  env?: Record<string, string | undefined>;
  /** Chromium(ERD · PDF) — 없으면 runTableDefQueue가 필요할 때 한 번 띄우고 끝에 닫는다 */
  browser?: () => Promise<Browser>;
  /** 인쇄 화면 주소(시험용 — 없으면 erdPrintUrl) */
  erdUrl?: (exportId: string, rt: string) => string;
}

const poolOf = (d: TableDefDeps): pg.Pool => {
  const p = d.pool ?? (d.db as unknown as { $client?: pg.Pool }).$client;
  if (!p) throw new Error('테이블 정의서 작업에 DB 풀이 없습니다');
  return p;
};

async function logicalTypes(db: Db): Promise<LogicalType[]> {
  return (await db.select().from(LT).orderBy(asc(LT.ab))).map((r) => ({
    ab: r.ab, name: r.name, arg: r.arg, kind: r.kind, scope: r.scope, status: r.status, ...(r.dbms ? { dbms: r.dbms } : {}),
    ...(r.phys ? { phys: r.phys as LogicalType['phys'] } : {}), description: r.description, ...(r.movedTo ? { movedTo: r.movedTo } : {}),
  })) as LogicalType[];
}

const sha256File = (file: string) => new Promise<string>((res, rej) => {
  const h = createHash('sha256');
  createReadStream(file).on('data', (b) => h.update(b)).on('error', rej).on('end', () => res(h.digest('hex')));
});

/**
 * 작업 연결 하나(TP2702R1-01 · 02) — 한 번 도는 동안 회수 · 잡기 · 임대 잠금 · 만들기의 조회 · 갱신을 모두 이 연결 하나로 한다.
 * 동시 작업 n개는 연결 n개만 쓰므로 풀이 작아도 서로 기다리다 막히지 않는다(남는 작업은 연결이 날 때까지 기다릴 뿐).
 * 빌린 직후 error 리스너를 단다 — 연결이 끊기면(쉬는 중 · XLSX 쓰는 중) 처리되지 않은 이벤트로 프로세스가 죽지 않고 그 작업만 멈춘다.
 * 반환은 finally 한 곳에서 정확히 한 번: 문제가 없으면 release(), 연결 장애 · 잠금 해제 실패 · 예외면 release(err)로 버린다(세션 잠금도 함께 풀린다).
 */
export async function withJobConnection<T>(d: TableDefDeps, fn: (db: Db, c: pg.PoolClient, broken: () => Error | null) => Promise<T>): Promise<T> {
  const c = await poolOf(d).connect();
  let broken: Error | null = null;
  const onError = (err: Error) => {
    broken ??= err;
    d.log?.warn('테이블 정의서 작업 연결이 끊겼습니다 — 이 작업을 멈춥니다', { err: err.message });
  };
  c.on('error', onError);
  let thrown: Error | null = null;
  try {
    const db = drizzle(c, { schema }) as unknown as Db;
    return await fn(db, c, () => broken);
  } catch (err) {
    thrown = err instanceof Error ? err : new Error(String(err));
    throw err;
  } finally {
    c.off('error', onError);
    const bad: Error | null = broken ?? thrown;
    c.release(bad ?? undefined);
  }
}

const lockSql = 'select pg_advisory_lock($1, hashtext($2::text))';
const unlockSql = 'select pg_advisory_unlock($1, hashtext($2::text))';

/** queued 행 하나를 잡아 running으로 + 같은 트랜잭션에서 임대 잠금(이 연결의 세션) — 없으면 null. 행 조회도 같은 연결 */
async function claimOn(c: pg.PoolClient, db: Db): Promise<typeof X.$inferSelect | null> {
  let id: string | undefined;
  await c.query('begin');
  try {
    // T-P3-502 — DDL(요청에 바로 파일) 밖의 모든 종류. ERD는 같은 UPDATE에서 일회 렌더 nonce를 넣는다(D-095 ③ — 발급 = running으로 바꿀 때)
    const nonce = randomBytes(ERD_RENDER_NONCE_BYTES).toString('base64url');
    const r = await c.query<{ id: string }>(`
      update outputs.exports set status = 'running', render_nonce = case when kind = 'erd' then $1 else null end
      where id = (select id from outputs.exports where status = 'queued' and kind <> 'ddl' order by at, id for update skip locked limit 1)
      returning id`, [nonce]);
    id = r.rows[0]?.id;
    if (id) await c.query(lockSql, [TABLE_DEF_LEASE_CLASS, id]);
    await c.query('commit');
  } catch (err) {
    await c.query('rollback').catch(() => {});
    throw err;
  }
  if (!id) return null;
  const [row] = await db.select().from(X).where(eq(X.id, id));
  if (!row) { await c.query(unlockSql, [TABLE_DEF_LEASE_CLASS, id]); return null; }
  return row;
}

/** 회수에 성공한 행의 파일 — 쓰던 .part와 이름을 바꾼 .xlsx 둘 다(TP2702R1-04: 이름을 바꾼 뒤 done 전에 죽은 경우) */
const EXPORT_FAILED_TEXT = '산출물을 만들지 못했습니다. 산출물 화면에서 다시 만드세요';
/** 접수 뒤 개인정보 컬럼이 생겼는데 사유가 없음(R-14) */
const EXPORT_REASON_TEXT = '산출물을 만들지 않았습니다. 요청한 뒤 개인정보 컬럼이 생겼습니다. 산출물 화면에서 사유를 적어 다시 요청하세요';
/** 알림에 글을 그대로 보여 줄 실패(그 밖의 오류는 EXPORT_FAILED_TEXT) */
class ExportUserError extends Error {}

/** running → failed + 끝남 알림 outbox — 한 트랜잭션(T-P3-702). 이미 running이 아니면 false(알림도 없음) */
const markExportFailed = (db: Db, id: string, text = EXPORT_FAILED_TEXT): Promise<boolean> => db.transaction(async (tx) => {
  const [r] = await tx.update(X).set({ status: 'failed', renderNonce: null }).where(and(eq(X.id, id), eq(X.status, 'running'))).returning({ by: X.by, name: X.fileName });
  if (r) await putJobDone(tx, { job: 'export', id, by: r.by, ok: false, name: r.name, run: 1, error: text });
  return !!r;
});

/** 회수에 성공한 행의 파일 — 쓰던 .part와 이름을 바꾼 .xlsx 둘 다(TP2702R1-04: 이름을 바꾼 뒤 done 전에 죽은 경우) */
async function removeFiles(d: TableDefDeps, id: string): Promise<void> {
  for (const f of EXPORT_FORMATS) for (const k of [`exports/${id}.${f}.part`, `exports/${id}.${f}`]) await fs.rm(keyPath(d.filesDir, k), { force: true }).catch(() => {});
}

/** 쥔 worker가 없는 running 행 회수 → failed(파일 지움 · 렌더 nonce 비움). 임대 잠금을 잡을 수 있으면 쥔 쪽이 없다 */
async function reclaimOn(d: TableDefDeps, c: pg.PoolClient, db: Db): Promise<number> {
  const rows = (await c.query<{ id: string }>("select id from outputs.exports where kind <> 'ddl' and status = 'running'")).rows;
  let n = 0;
  for (const { id } of rows) {
    const got = (await c.query<{ ok: boolean }>('select pg_try_advisory_lock($1, hashtext($2::text)) as ok', [TABLE_DEF_LEASE_CLASS, id])).rows[0]?.ok;
    if (!got) continue;
    try {
      if (await markExportFailed(db, id)) {
        n++;
        await removeFiles(d, id);
        d.log?.warn('테이블 정의서 작업을 회수했습니다 — 쥔 worker가 없음', { exportId: id });
      }
    } finally {
      await c.query(unlockSql, [TABLE_DEF_LEASE_CLASS, id]);
    }
  }
  return n;
}

/** 회수만(작업 연결 하나) */
export const reclaimStale = (d: TableDefDeps): Promise<number> => withJobConnection(d, (db, c) => reclaimOn(d, c, db));

/** 표지 줄 — 산출물 · 시스템 · 버전(확정본 | 제출 사본 — 검토용 · 승인 전) · 스냅숏(목업: 검토용은 모든 시트에 ‘검토용 — 승인 전’) */
export const REVIEW_MARK = '검토용 — 승인 전';

export function exportTitle(row: Pick<typeof X.$inferSelect, 'kind' | 'ver' | 'basisKind' | 'docId' | 'snapshotHash' | 'systemCode'>, system: string | undefined): string {
  const v = row.basisKind === 'review' ? `v${row.ver} 제출 사본 · 결재 ${row.docId ?? ''} — ${REVIEW_MARK}` : `v${row.ver} 확정본`;
  return `${exportKindSpec(row.kind).title} · ${system ?? row.systemCode} · ${v} · 스냅숏 sha256:${row.snapshotHash}`;
}

const genModelOf = (body: Record<string, unknown>): GenModel => ({
  entities: Array.isArray(body.entities) ? (body.entities as GenModel['entities']) : [],
  relations: Array.isArray(body.relations) ? (body.relations as GenModel['relations']) : [],
  ...(body.extra && typeof body.extra === 'object' ? { extra: body.extra as Record<string, unknown> } : {}),
});

/** 테이블 정의서 시트 → PDF용 표(목록 + 테이블마다) */
const tableDefOutSheets = (sheets: readonly TableSheet[]): OutSheet[] => [
  { name: TABLE_DEF_LIST_SHEET, headers: TABLE_DEF_LIST_HEADERS, rows: sheets.map((s, i) => [String(i + 1), s.phys || '—', s.logical, String(s.rows.length), s.desc]) },
  ...sheets.map((s) => ({ name: s.name, headers: TABLE_DEF_HEADERS, rows: s.rows })),
];

/**
 * 한 행 만들기(T-P3-502 — 종류별) — done이면 파일 키, 실패면 failed(파일 지움).
 * entity_ids가 있으면 그 테이블만(pickModel — 시트 · 행). ERD는 이 행의 render_nonce로 일회 토큰을 만들어 인쇄 화면을 열고 render_meta를 채운다.
 * broken = 작업 연결의 장애(withJobConnection) — 파일을 쓰는 동안 임대를 잃었으면 해시 · 이름 바꾸기 전에 멈추고 .part를 지운다(F-477).
 * 끊긴 연결로는 행을 갱신할 수 없으므로 행은 running으로 남고, 세션 잠금이 풀린 뒤 다른 worker가 회수한다.
 */
export async function buildOne(d: TableDefDeps, row: typeof X.$inferSelect, broken: () => Error | null = () => null): Promise<'done' | 'failed'> {
  const alive = () => { const err = broken(); if (err) throw err; };
  const spec = exportKindSpec(row.kind);
  const format = (row.format ?? spec.formats[0]) as ExportFormat;
  const key = `exports/${row.id}.${format}`;
  const file = keyPath(d.filesDir, key);
  const tmp = `${file}.part`;
  try {
    const [s] = await d.db.select({ body: SNAP.body, hash: SNAP.hash, checkVer: SNAP.checkVer }).from(SNAP).where(eq(SNAP.id, row.snapshotId));
    if (!s || s.hash !== row.snapshotHash) throw new Error('산출물의 스냅샷을 읽을 수 없습니다');
    const [sys] = await d.db.select({ name: SYS.name }).from(SYS).where(eq(SYS.code, row.systemCode));
    const [types, tm, doms] = await Promise.all([
      logicalTypes(d.db), systemTypeMap(d.db, row.systemCode, row.dbms),
      d.db.select({
        id: DOM.id, name: DOM.name, scope: DOM.scope, targetSystem: DOM.targetSystem, personal: DOM.personal, protectLevel: DOM.protectLevel,
        encrypted: DOM.encrypted, encryptMethod: DOM.encryptMethod, privacyKind: DOM.privacyKind, privacyBasis: DOM.privacyBasis,
      }).from(DOM).orderBy(sql`${DOM.id} collate "C"`), // 같은 이름 동률 — API loadDomainSecurity와 같은 순서
    ]);
    // TP2702-06 — 타입이 들어가는 산출물(입력 dbms): 행에 적힌 판 = 지금 기관의 타입 규칙 판(D-110 3)이어야 그 판으로 만든 것이다. 그사이 바뀌었으면 failed(다시 만들기)
    // 규칙을 읽은 뒤에 본다 — 판은 오르기만 하므로 지금도 같으면 읽은 규칙이 그 판의 것이다
    const applied = await readTypeRuleVer(d.db);
    if (spec.inputs.includes('dbms') && applied !== row.typeRulesVer) throw new Error(`타입 규칙 판이 바뀌었습니다(행 ${row.typeRulesVer} · 지금 ${applied}) — 다시 만드세요`);
    const full = genModelOf(s.body as Record<string, unknown>);
    const domName = new Map(doms.flatMap((x) => [[x.id, x.name] as const, [x.name, x.name] as const]));
    const ctx: GenCtx = { dbms: row.dbms, domainName: (x) => domName.get(x) ?? null,
      // R-28 — 남의 시스템 전용 도메인의 보안 값은 싣지 않는다(API dict/domain-security loadDomainSecurity와 같은 범위)
      privacy: domainSecurityLookup(doms.filter((x) => (x.personal || x.encrypted) && (x.scope === 'common' || x.targetSystem === row.systemCode))),
      policy: await checkPolicyAt(d.db, s?.checkVer),
      ...(row.kind === 'model_review' ? { codes: await loadCodeLookup(d.db, row.systemCode, reviewModelOf(full)) } : {}) };
    const ids = row.entityIds.length ? row.entityIds : null;
    const model = pickModel(full, ids);
    const title = exportTitle(row, sys?.name);
    const erdOpts = { ...ERD_RENDER_DEFAULTS, ...((row.options as { erd?: Partial<ErdRenderOptions> }).erd ?? {}) };
    // R-14 — 접수 뒤 도메인이 개인정보로 바뀌었으면 사유 없이 내지 않는다(접수 때와 같은 판정 exportNeedsReason · privacyColumns)
    if (!row.reason?.trim() && exportNeedsReason(row.kind, privacyColumns(liveEnts(model), ctx.privacy).length, erdOpts)) throw new ExportUserError(EXPORT_REASON_TEXT);
    await fs.mkdir(path.dirname(file), { recursive: true });
    let meta: ErdRenderMeta | null = null;
    let count = 0;
    // 부록(T-P5-301 · OUT-R05) — API가 정해 남긴 실제 부록(options.appendix)만. 본문 시트 뒤에 붙인다(ERD PDF는 인쇄 화면 끝에 쪽으로)
    const apx = appendixSheets(model, ctx, appendixOptions(row.options), full); // TP5301-03 — 판정은 전체 사본, 집계는 선택
    const out = async (body: OutSheet[]) => {
      const sheets = [...body, ...apx];
      count = sheets.length;
      if (format === 'xlsx') await writeSheetsXlsx(tmp, { title, sheets });
      else if (format === 'html') await fs.writeFile(tmp, sheetsHtml({ title, sheets }), 'utf8');
      else if (format === 'pdf') await fs.writeFile(tmp, await htmlToPdf(await browserOf(d), sheetsHtml({ title, sheets }), { landscape: true }));
      else throw new Error(`${spec.title}은(는) ${format} 형식을 만들 수 없습니다`);
    };
    switch (row.kind) {
      case 'table_def': {
        const sheets = tableDefSheets(model as unknown as TableDefModel, { dbms: row.dbms, systemCode: row.systemCode, types, typeMap: tm.map, domainName: ctx.domainName, privacy: ctx.privacy });
        if (format === 'pdf') await out(tableDefOutSheets(sheets));
        else {
          await writeTableDefXlsx(tmp, { title, sheets, ...(row.basisKind === 'review' ? { mark: REVIEW_MARK } : {}), appendix: apx });
          count = sheets.length + apx.length;
        }
        break;
      }
      case 'compliance': await out(complianceSheets(model, ctx, full)); break;
      case 'term_usage': await out(termUsageSheets(model, ctx)); break;
      case 'pii_cols': await out(piiSheets(model, ctx)); break;
      case 'model_review': await out(modelReviewSheets(full, ctx, ids)); break; // TP3502-03 — 전체 사본으로 검토 → 결과 행을 선택으로 거른다
      case 'change_log': {
        const fromVer = (row.options as { fromVer?: number | null }).fromVer ?? null;
        let prev: GenModel | null = null;
        if (fromVer) {
          const [p] = await d.db.select({ body: SNAP.body }).from(MV).innerJoin(SNAP, eq(SNAP.id, MV.snapshotId))
            .where(and(eq(MV.areaId, row.areaId), eq(MV.ver, fromVer), eq(MV.state, 'confirmed')));
          if (!p) throw new Error(`비교 기준 확정본 v${fromVer}을(를) 읽을 수 없습니다`);
          prev = pickModel(genModelOf(p.body as Record<string, unknown>), ids);
        }
        await out(changeLogSheets(prev, model, fromVer));
        break;
      }
      case 'erd': {
        if (!row.renderNonce) throw new Error('ERD 렌더 nonce가 없습니다');
        const secret = workerErdSecret(d.env ?? process.env);
        if (!secret) throw new Error('ERD_RENDER_SECRET이 없습니다 — 공식 ERD를 그릴 수 없습니다');
        const rt = issueErdRenderToken(row.id, row.renderNonce, secret);
        const url = d.erdUrl ? d.erdUrl(row.id, rt) : erdPrintUrl(d.env ?? process.env, row.id, rt);
        // 부록은 PDF에만(png · svg는 API가 image로 뺀다) — 인쇄 화면 끝에 새 쪽으로 붙인다
        const appendix = format === 'pdf' && apx.length ? appendixPages(title, apx) : undefined;
        const r = await renderErd(await browserOf(d), { url, format: format as 'pdf' | 'png' | 'svg', options: erdOpts, ...(appendix ? { appendix } : {}) });
        await fs.writeFile(tmp, r.bytes);
        meta = r.meta;
        count = r.meta.pages;
        break;
      }
      default: throw new Error(`worker가 만들지 않는 산출물입니다(${row.kind})`);
    }
    alive();
    const [hash, st] = await Promise.all([sha256File(tmp), fs.stat(tmp)]);
    alive();
    await fs.rename(tmp, file);
    const done = await d.db.transaction(async (tx) => {
      const r = await tx.update(X).set({ status: 'done', fileKey: key, fileSha256: hash, bytes: st.size, ...(row.kind === 'erd' ? { renderMeta: meta as unknown as Record<string, unknown>, renderNonce: null } : {}) })
        .where(and(eq(X.id, row.id), eq(X.status, 'running'))).returning({ id: X.id });
      if (r.length) await putJobDone(tx, { job: 'export', id: row.id, by: row.by, ok: true, name: row.fileName, run: 1 });
      return r;
    });
    if (!done.length) throw new Error('작업 행이 running이 아닙니다');
    d.log?.info(`${spec.title}을(를) 만들었습니다`, { exportId: row.id, format, parts: count, bytes: st.size });
    return 'done';
  } catch (e) {
    await fs.rm(tmp, { force: true }).catch(() => {});
    await fs.rm(file, { force: true }).catch(() => {});
    await markExportFailed(d.db, row.id, e instanceof ExportUserError ? e.message : undefined).catch(() => {});
    d.log?.warn(`${spec.title}을(를) 만들지 못했습니다`, { exportId: row.id, err: e instanceof Error ? e.message : String(e) });
    return 'failed';
  }
}

/** Chromium — 주입(d.browser)이 있으면 그것, 없으면 이 실행에서 한 번 띄운다(runTableDefQueue가 끝에 닫는다) */
async function browserOf(d: TableDefDeps): Promise<Browser> {
  if (!d.browser) throw new Error('Chromium 준비 함수가 없습니다');
  return d.browser();
}

/** 한 번 돌기 — 작업 연결 하나로 회수 → queued가 없을 때까지 하나씩(만드는 동안 그 연결이 임대를 쥔다). Chromium은 필요할 때 한 번 띄우고 끝에 닫는다 */
export async function runTableDefQueue(d: TableDefDeps, o: { signal?: AbortSignal; max?: number } = {}): Promise<{ done: number; failed: number; stale: number }> {
  let launched: Promise<Browser> | null = null;
  const browser = d.browser ?? (() => (launched ??= launchChromium(d.env ?? process.env)));
  try {
    return await withJobConnection(d, async (db, c, broken) => {
      const jd: TableDefDeps = { ...d, db, browser };
      const stale = await reclaimOn(d, c, db);
      let done = 0, failed = 0;
      for (let i = 0; i < (o.max ?? 1000) && !o.signal?.aborted; i++) {
        const row = await claimOn(c, db);
        if (!row) break;
        // buildOne은 실패를 failed로 바꿔 돌려준다. 그래도 예외가 나면 withJobConnection이 연결을 버려 잠금이 함께 풀린다
        if ((await buildOne(jd, row, broken)) === 'done') done++; else failed++;
        const err = broken();
        // 연결이 끊겼으면 잠금 해제를 보내지 않는다 — 연결을 버리면 세션 잠금이 풀리고, 남은 running 행은 다른 worker가 회수한다
        if (err) throw err;
        await c.query(unlockSql, [TABLE_DEF_LEASE_CLASS, row.id]);
      }
      return { done, failed, stale };
    });
  } finally {
    if (launched) await (await (launched as Promise<Browser>).catch(() => null))?.close().catch(() => {});
  }
}


export function createTableDefJob(getDeps: () => TableDefDeps): JobDefinition<Record<string, never>> {
  return defineJob<Record<string, never>>({
    name: TABLE_DEF_JOB,
    timeoutSec: 900,
    retry: { limit: 0, delaySec: 0, backoff: false },
    cron: TABLE_DEF_CRON,
    handler: async (_data, ctx) => {
      await runTableDefQueue(getDeps(), { signal: ctx.signal });
    },
  });
}
