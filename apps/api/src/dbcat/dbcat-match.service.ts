/**
 * DB 카탈로그 C2(T-P5-204) — 모델 비교 · ALTER 초안 · DB 기준 표준 준수 · 결과 CSV · 시스템/영역 요약 · 산출물 2종.
 * 계약 dbcat.openapi.json(dbcatGetMatch · ExportMatch · ExportAlter · GetConform · ExportConform · GetSystemSummary · GetAreaSummary · ListOutputs).
 * 계산은 @neodb/domain(dbcatMatch · dbcatAlter · dbcatConform · dbcatMatchCsv · dbcatConformCsv) 하나 — 서버는 판 행 · 모델(dbcat-model) · 사전(dbcat-dict)을 읽어 넘긴다.
 * 권한: 가드 dbcat.view + 서비스가 대상 시스템 범위로 다시 판정(권한 없음 403 FORBIDDEN · 범위 밖 403 FORBIDDEN_SCOPE · 없음 404).
 * 내려받기(CSV · ALTER)는 실행자를 DB에서 다시 읽어 그 최신 계정으로 판정 · 계산(결재 중 사본 열람 포함)하고, 글을 만든 뒤 응답 직전에 한 번 더 판정
 * — dbcat.view + 계산에 쓴 결재 중 사본 각각의 열람(TP5204-01 — 그 사이 회수 = 403). 준수는 모델 사본을 쓰지 않아 dbcat.view만.
 * 실행 단위 기록(05-c2 §2): 비교 · 준수 실행마다 dbcat.match_runs + *_items — 같은 입력(재사용 키)이면 그 실행을 다시 쓴다(runId 같음, 행을 더 넣지 않음).
 * 재사용 키 = 원천 제외 규칙 rev · 모델 비교본 · 논리 타입 세대 · 타입 매핑 rev(TP5204-02) — 계산과 같은 스냅샷에서 읽는다.
 * 시스템 요약 · 산출물은 키로 기록된 실행의 집계(summary)를 다시 쓰고, 기록이 없을 때만 계산한다(TP5204-06 — 판 전체를 조회마다 읽지 않음).
 * 읽기는 한 스냅샷(REPEATABLE READ · 읽기 전용)에서, 기록은 따로(READ COMMITTED — 동시에 같은 키가 와도 유일 색인으로 한 행).
 */
import { Injectable } from '@nestjs/common';
import { and, desc, eq, sql } from 'drizzle-orm';
import { readJudgeGens, schema } from '@neodb/db';
import {
  dbcatAlter, dbcatConform, dbcatConformCsv, dbcatConformRunKey, dbcatFileName, dbcatMatch, dbcatMatchCsv, dbcatMatchRunKey, dbcatPickSource,
  type Actor, type DbcatBasis, type DbcatConformResult, type DbcatDbms, type DbcatEnv, type DbcatMatchResult, type DbcatSourceStatus,
} from '@neodb/domain';
import { isDbmsReserved } from '@neodb/rules';
import { InjectDb, type Db } from '../common/db.provider.js';
import { fail } from '../common/errors.js';
import { loadActorRow, systemTypeMap } from '../model-imports/plan-context.js';
import { areaFor, basisCtx } from '../outputs/basis.js';
import {
  SNAP, SOURCE_ID_RE, SRC, envOf, gateSystem, gateView, loadSource, notFound, orderSources, snapshotOwner, statusOf, sysState, type Q, type SourceRow,
} from './dbcat-access.js';
import { loadSnapData } from './dbcat-data.js';
import { dictGen, loadDict, typeGen } from './dbcat-dict.js';
import { loadModel, planModel, recheckReview, systemAreas, systemInfo, type ReviewCopy } from './dbcat-model.js';
import { systemCodeOf } from './dbcat-sources.service.js';
import { dbcatMatchSchemas } from './dbcat-schema-spelling.js';

const RUN = schema.dbcatMatchRuns, MI = schema.dbcatMatchItems, CI = schema.dbcatConformItems, MV = schema.modelVersions;
const CHUNK = 2000;
/** 수집이 이 일수를 넘으면 ‘수집 n일 지남’(05-c2 §7 · 목업 system.html days > 14) */
export const DBCAT_STALE_DAYS = 14;

// ───────────────────────── 입력 · 응답 모양 ─────────────────────────

const fmt = (field: string) => fail('VALIDATION_FORMAT', { label: field === 'basis' ? '기준 모델' : '원천' }, { field });
/** 기준 모델 쿼리 — 없으면 def, 배열이면 400 VALIDATION_MALFORMED, 그 밖 값은 400 VALIDATION_FORMAT(field basis) */
export function basisOf(v: unknown, def: DbcatBasis | null = 'conf'): DbcatBasis | null {
  if (v === undefined || v === '') return def;
  if (typeof v !== 'string') throw fail('VALIDATION_MALFORMED', undefined, { field: 'basis' });
  if (v !== 'conf' && v !== 'work') throw fmt('basis');
  return v;
}
/** 원천 쿼리(영역 요약) — 없으면 null, 형식이 틀리면 400 VALIDATION_FORMAT(field sourceId) */
export function sourceIdOf(v: unknown): string | null {
  if (v === undefined || v === '') return null;
  if (typeof v !== 'string') throw fail('VALIDATION_MALFORMED', undefined, { field: 'sourceId' });
  if (!SOURCE_ID_RE.test(v)) throw fmt('sourceId');
  return v;
}

/** 비교 행 → 계약 DbcatMatchRow(모델 · DB 쪽 원본 칸 m · d는 내보내지 않음) */
const rowDto = (r: DbcatMatchResult['rows'][number]) => ({
  area: r.area, areaName: r.areaName, t: r.t, s: r.s, c: r.c, kind: r.kind, mt: r.mt, dt: r.dt, items: [...r.items], ...(r.why ? { why: r.why } : {}),
});
export function matchDto(res: DbcatMatchResult, runId: string) {
  return {
    runId, snapshotId: res.snap, sourceId: res.src, dbms: res.dbms, basis: res.basis,
    used: res.used.map((u) => ({ area: u.area, name: u.name ?? '', ver: u.ver, label: u.label ?? '', basis: u.basis, seq: u.seq })),
    noConf: res.noConf, dup: res.dup, dbDup: res.dbDup, sys: res.sys, counts: res.counts, ex: res.ex,
    areas: res.areas.map((a) => ({ area: a.area, name: a.name, ...(a.ver !== undefined ? { ver: a.ver } : {}), ...(a.label !== undefined ? { label: a.label } : {}), tables: a.tables, same: a.same, total: a.total, rate: a.rate })),
    tables: res.tables.map((t) => ({ area: t.area, areaName: t.areaName, t: t.t, s: t.s, dbt: t.dbt, side: t.side, same: t.same, total: t.total, ex: t.ex, rate: t.rate })),
    rows: res.rows.map(rowDto),
  };
}
export function conformDto(res: DbcatConformResult, x: { runId: string; snapshotId: string; sourceId: string; dictGen: string }) {
  return { runId: x.runId, snapshotId: x.snapshotId, sourceId: x.sourceId, dictGen: x.dictGen, counts: res.counts, judged: res.judged, okCommon: res.okCommon, rate: res.rate, tables: res.tables, rules: res.rules, rows: res.rows };
}

/** 한국 시각 날짜(YYYY-MM-DD) · 두 날짜 사이 일수(수집 경과일) */
export const kstDay = (d: Date): string => new Date(d.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
export const daysBetween = (from: Date, now: Date): number => Math.round((Date.parse(kstDay(now)) - Date.parse(kstDay(from))) / 86_400_000);
const pctText = (v: number | null | undefined) => (v == null ? '—' : `${Number(v).toFixed(1)}%`);
const DL = 'DB 카탈로그 결과 내려받기';
export const NO_SNAP_TEXT ='아직 수집한 판이 없습니다 — DB 카탈로그에서 판을 저장하면 만들 수 있습니다';

type Owner = { snapshotId: string; sourceId: string; systemCode: string };
/** review = 계산에 쓴 결재 문서와 제출 사본(응답 직전 재판정 — TP5204-01) */
interface MatchRun { res: DbcatMatchResult; runId: string; review: ReviewCopy[] }
interface ConformRun { res: DbcatConformResult; runId: string; dictGen: string; snapshotId: string; sourceId: string }
/** 요약 · 산출물이 쓰는 집계(기록된 실행 summary 또는 방금 계산한 결과) */
export interface DbcatFigures {
  match: { rate: number | null; same: number; total: number } | null;
  conform: { org: number | null; common: number | null; ok: number; judged: number } | null;
}
const numOrNull = (v: unknown): number | null | undefined => (v === null ? null : typeof v === 'number' && Number.isFinite(v) ? v : undefined);
/** 기록된 비교 실행 summary → 집계(모양이 틀리면 null — 다시 계산) */
export function matchFigures(s: unknown): DbcatFigures['match'] {
  if (!s || typeof s !== 'object') return null;
  const x = s as Record<string, unknown>, rate = numOrNull(x.rate), same = numOrNull(x.same), total = numOrNull(x.total);
  return rate === undefined || same == null || total == null ? null : { rate, same, total };
}
/** 기록된 준수 실행 summary → 집계(모양이 틀리면 null — 다시 계산) */
export function conformFigures(s: unknown): DbcatFigures['conform'] {
  if (!s || typeof s !== 'object') return null;
  const x = s as Record<string, unknown>, r = (x.rate && typeof x.rate === 'object' ? x.rate : {}) as Record<string, unknown>;
  const org = numOrNull(r.org), common = numOrNull(r.common), ok = numOrNull(x.ok), judged = numOrNull(x.judged);
  return org === undefined || common === undefined || ok == null || judged == null ? null : { org, common, ok, judged };
}

@Injectable()
export class DbcatMatchService {
  constructor(@InjectDb() private readonly db: Db) {}

  // ───────────────────────── 판정 ─────────────────────────

  private async viewSnapshot(actor: Actor, snapshotId: string, action: string): Promise<Owner> {
    const o = await snapshotOwner(this.db, snapshotId);
    await gateView(this.db, actor, 'dbcat.view', o.systemCode, action);
    return { snapshotId: o.id, sourceId: o.sourceId, systemCode: o.systemCode };
  }

  /**
   * 내려받기 — 실행자를 DB에서 다시 읽어 같은 판정(가드를 지난 뒤 회수 · 범위 변경 = 계약 오류 403 FORBIDDEN · FORBIDDEN_SCOPE).
   * 그 최신 계정을 돌려준다 — 계산(결재 중 사본 열람 판정)은 이 계정으로(TP5204-01). 글을 만든 뒤 응답 직전에 한 번 더 부른다.
   */
  private async freshView(actor: Actor, code: string, action: string): Promise<Actor> {
    const fresh = await loadActorRow(this.db, actor.id);
    if (!fresh) throw fail('FORBIDDEN');
    gateSystem(fresh, 'dbcat.view', code, true, action);
    return fresh;
  }

  // ───────────────────────── 계산 · 기록 ─────────────────────────

  /** 비교 입력(판 데이터 빼고) + 재사용 키 — 키 재료(원천 rev · 실제 비교본 · 논리 타입 세대 · 타입 매핑 rev)를 계산과 같은 스냅샷에서(TP5204-02) */
  private async matchPrep(tx: Q, actor: Actor, o: Owner, basis: DbcatBasis) {
    const src = await loadSource(tx, o.sourceId);
    const sys = await systemInfo(tx, o.systemCode);
    if (!sys) throw notFound();
    const plan = await planModel(tx, await basisCtx(tx, actor), sys, await systemAreas(tx, o.systemCode), basis);
    const tm = await systemTypeMap(tx, o.systemCode, sys.dbms);
    const gens = await readJudgeGens(tx);
    const key = dbcatMatchRunKey({ basis, exRev: Number(src.rev), used: plan.areas.map((p) => p.ref), types: typeGen(gens, tm.rev) });
    return { src, sys, plan, tm, key };
  }

  /** 준수 입력(판 데이터 빼고) + 재사용 키(원천 rev · 사전 세대 — loadDict gen과 같은 글) */
  private async conformPrep(tx: Q, o: Owner) {
    const src = await loadSource(tx, o.sourceId);
    const sys = await systemInfo(tx, o.systemCode);
    if (!sys) throw notFound();
    const tm = await systemTypeMap(tx, o.systemCode, sys.dbms);
    const key = dbcatConformRunKey({ exRev: Number(src.rev), dict: dictGen(await readJudgeGens(tx), tm.rev) });
    return { src, sys, tm, key };
  }

  /** 모델 비교 한 번(읽기는 한 스냅샷) + 실행 기록 */
  private async runMatch(actor: Actor, o: Owner, basis: DbcatBasis): Promise<MatchRun> {
    const { res, key, ex, review } = await this.db.transaction(async (tx) => {
      const { src, sys, plan, tm, key } = await this.matchPrep(tx, actor, o, basis);
      const model = await loadModel(plan, { dbms: sys.dbms as DbcatDbms, code: sys.code, map: tm.map, types: tm.types });
      const data = await loadSnapData(tx, o.snapshotId);
      // MySQL은 원천 스키마 철자를 판의 실제 철자로(T-P5-211 — 모델에만 있는 테이블 ALTER가 DB에 없는 철자로 나오던 버그)
      const schemas = dbcatMatchSchemas(src.dbms as DbcatDbms, src.schemas, data);
      const res = dbcatMatch({ id: o.snapshotId, data }, { id: src.id, dbms: src.dbms as DbcatDbms, schemas, ex: src.ex as never }, model, basis);
      const review = plan.areas.flatMap((p) => p.review ?? []);
      return { res, key, ex: res.ex.rules, review };
    }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
    const runId = await this.record(actor, {
      snapshotId: o.snapshotId, kind: 'match', basis, ex, key,
      basisDetail: { used: res.used }, summary: { rate: res.sys.rate, same: res.sys.same, total: res.sys.total, counts: res.counts },
    }, async (tx, id) => {
      for (let i = 0; i < res.rows.length; i += CHUNK) {
        await tx.insert(MI).values(res.rows.slice(i, i + CHUNK).map((r, j) => ({
          runId: id, seq: i + j + 1, areaId: r.area, schemaName: r.s, tableName: r.t, columnName: r.c, kind: r.kind, items: [...r.items], why: r.why ?? '',
        })));
      }
    });
    return { res, runId, review };
  }

  /**
   * 내려받기 응답 직전 재판정(TP5204-01 · C2X-01) — dbcat.view(freshView) + 계산에 쓴 결재 중 사본 각각의 열람을 최신 계정으로.
   * 하나라도 회수됐으면 403(회수된 사본을 빼고 다시 계산해 돌려주지 않는다).
   */
  private async freshDownload(actor: Actor, code: string, review: readonly ReviewCopy[]): Promise<void> {
    const fresh = await this.freshView(actor, code, DL);
    if (!review.length) return;
    await this.db.transaction(async (tx) => {
      const sys = await systemInfo(tx, code);
      if (!sys) throw notFound();
      await recheckReview(tx, await basisCtx(tx, fresh), sys, review);
    }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
  }

  /** 표준 준수 한 번 + 실행 기록 */
  private async runConform(actor: Actor, o: Owner): Promise<ConformRun> {
    const { res, key, gen, termIds } = await this.db.transaction(async (tx) => {
      const { src, sys, tm, key } = await this.conformPrep(tx, o);
      const data = await loadSnapData(tx, o.snapshotId);
      const d = await loadDict(tx, data, { dbms: sys.dbms as DbcatDbms, code: sys.code, map: tm.map, types: tm.types, mapRev: tm.rev });
      return { res: dbcatConform({ data }, src.ex as never, d.dict), key, gen: d.gen, termIds: d.termIds };
    }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
    const runId = await this.record(actor, {
      snapshotId: o.snapshotId, kind: 'conform', basis: null, ex: res.rules, key,
      basisDetail: { dict: gen }, summary: { rate: res.rate, ok: res.counts.ok, judged: res.judged, okCommon: res.okCommon, counts: res.counts },
    }, async (tx, id) => {
      for (let i = 0; i < res.rows.length; i += CHUNK) {
        await tx.insert(CI).values(res.rows.slice(i, i + CHUNK).map((r) => ({
          runId: id, schemaName: r.s, tableName: r.t, columnName: r.c, status: r.st,
          termId: r.term ? termIds.get(r.term.abbr.toUpperCase()) ?? null : null, termAbbr: r.term?.abbr ?? null, termSrc: r.term?.src ?? null,
          domType: r.term && !r.nomap ? r.termType ?? null : null, miss: r.miss ?? [], cmHit: r.cmHit ? 'Y' : 'N', why: r.why ?? '',
        })));
      }
    });
    return { res, runId, dictGen: gen, snapshotId: o.snapshotId, sourceId: o.sourceId };
  }

  /** 실행 한 행 — 같은 (판, 종류, 키)가 있으면 그 행(항목을 다시 넣지 않음), 없으면 넣고 항목도 같은 트랜잭션에 */
  private async record(
    actor: Actor,
    r: { snapshotId: string; kind: 'match' | 'conform'; basis: DbcatBasis | null; ex: unknown; key: string; basisDetail: unknown; summary: unknown },
    items: (tx: Parameters<Parameters<Db['transaction']>[0]>[0], runId: string) => Promise<void>,
  ): Promise<string> {
    return this.db.transaction(async (tx) => {
      const [ins] = await tx.insert(RUN).values({
        snapshotId: r.snapshotId, kind: r.kind, basis: r.basis, ex: r.ex as object, basisDetail: r.basisDetail as object, inputKey: r.key, summary: r.summary as object, createdBy: actor.id,
      }).onConflictDoNothing().returning({ id: RUN.id });
      if (ins) {
        await items(tx, ins.id);
        return ins.id;
      }
      const [had] = await tx.select({ id: RUN.id }).from(RUN).where(and(eq(RUN.snapshotId, r.snapshotId), eq(RUN.kind, r.kind), eq(RUN.inputKey, r.key))).limit(1);
      if (!had) throw new Error(`dbcat 실행 기록을 찾지 못했습니다(${r.snapshotId} · ${r.kind})`);
      return had.id;
    });
  }

  /** 지금 입력의 재사용 키 둘(확정본 비교 · 준수) — 판 데이터 · 모델 본문을 읽지 않는다(한 스냅샷) */
  private runKeys(actor: Actor, o: Owner): Promise<{ match: string; conform: string }> {
    return this.db.transaction(async (tx) => ({ match: (await this.matchPrep(tx, actor, o, 'conf')).key, conform: (await this.conformPrep(tx, o)).key }), { isolationLevel: 'repeatable read', accessMode: 'read only' });
  }

  /** 같은 (판, 종류, 키)로 기록된 실행의 집계 — 없으면 null */
  private async findRun(snapshotId: string, kind: 'match' | 'conform', key: string): Promise<unknown> {
    const [r] = await this.db.select({ summary: RUN.summary }).from(RUN).where(and(eq(RUN.snapshotId, snapshotId), eq(RUN.kind, kind), eq(RUN.inputKey, key))).limit(1);
    return r ? r.summary : null;
  }

  /** 요약 · 산출물 집계 — 기록된 실행을 다시 쓰고, 없을 때(또는 모양이 틀리면)만 계산해 기록(TP5204-06) */
  private async latestFigures(actor: Actor, o: Owner): Promise<DbcatFigures> {
    const keys = await this.runKeys(actor, o);
    let match = matchFigures(await this.findRun(o.snapshotId, 'match', keys.match));
    if (!match) { const { sys } = (await this.runMatch(actor, o, 'conf')).res; match = { rate: sys.rate, same: sys.same, total: sys.total }; }
    let conform = conformFigures(await this.findRun(o.snapshotId, 'conform', keys.conform));
    if (!conform) { const { res } = await this.runConform(actor, o); conform = { org: res.rate.org, common: res.rate.common, ok: res.counts.ok, judged: res.judged }; }
    return { match, conform };
  }

  // ───────────────────────── 엔드포인트 ─────────────────────────

  /** 모델 비교(dbcatGetMatch) */
  async match(actor: Actor, snapshotId: string, rawBasis: unknown) {
    const o = await this.viewSnapshot(actor, snapshotId, '모델 비교 보기');
    const basis = basisOf(rawBasis)!;
    const r = await this.runMatch(actor, o, basis);
    return matchDto(r.res, r.runId);
  }

  /** 비교 결과 CSV(dbcatExportMatch · BOM · 수식 주입 무력화) */
  async exportMatch(actor: Actor, snapshotId: string, rawBasis: unknown): Promise<{ text: string; fileName: string }> {
    const o = await this.viewSnapshot(actor, snapshotId, '모델 비교 결과 내려받기');
    const basis = basisOf(rawBasis)!;
    const fresh = await this.freshView(actor, o.systemCode, DL);
    const r = await this.runMatch(fresh, o, basis);
    const text = dbcatMatchCsv(r.res);
    await this.freshDownload(actor, o.systemCode, r.review); // 응답 직전 — 계산하는 동안 dbcat.view · 결재 중 사본 열람이 회수되면 403(TP5204-01)
    return { text, fileName: dbcatFileName('match', o.snapshotId, basis) };
  }

  /** ALTER 초안(dbcatExportAlter) — 모델 기준 · DROP은 주석만 · BOM 없음 · 예약어는 rules DDL 예약어 */
  async exportAlter(actor: Actor, snapshotId: string, rawBasis: unknown, now = new Date()): Promise<{ text: string; fileName: string }> {
    const o = await this.viewSnapshot(actor, snapshotId, 'ALTER 초안 내려받기');
    const basis = basisOf(rawBasis)!;
    const fresh = await this.freshView(actor, o.systemCode, DL);
    const { res, review } = await this.runMatch(fresh, o, basis);
    const text = dbcatAlter(res, { now: now.toISOString(), isReserved: (u) => isDbmsReserved(u, res.dbms) });
    await this.freshDownload(actor, o.systemCode, review);
    return { text, fileName: dbcatFileName('alter', o.snapshotId) };
  }

  /** 표준 준수(dbcatGetConform) */
  async conform(actor: Actor, snapshotId: string) {
    const o = await this.viewSnapshot(actor, snapshotId, '표준 준수 보기');
    const r = await this.runConform(actor, o);
    return conformDto(r.res, r);
  }

  /** 준수 결과 CSV(dbcatExportConform) */
  async exportConform(actor: Actor, snapshotId: string): Promise<{ text: string; fileName: string }> {
    const o = await this.viewSnapshot(actor, snapshotId, '표준 준수 결과 내려받기');
    await this.freshView(actor, o.systemCode, DL);
    const text = dbcatConformCsv((await this.runConform(actor, o)).res);
    await this.freshView(actor, o.systemCode, DL);
    return { text, fileName: dbcatFileName('conform', o.snapshotId) };
  }

  // ───────────────────────── 요약 · 산출물 ─────────────────────────

  /** 원천들 + 판 수 · 최신 판 — 순서는 원천 목록과 같은 orderSources(TP5204-03 · C2X-12) */
  private async sourcesWithSnaps(db: Q, code: string): Promise<Array<{ row: SourceRow; id: string; env: DbcatEnv; st: DbcatSourceStatus; snaps: number; last: { id: string; seq: number; at: Date } | null }>> {
    const rows = orderSources(await db.select().from(SRC).where(eq(SRC.systemCode, code)));
    const out = [];
    for (const row of rows) {
      const [c] = await db.select({ n: sql<number>`count(*)::int` }).from(SNAP).where(eq(SNAP.sourceId, row.id));
      const [last] = await db.select({ id: SNAP.id, seq: SNAP.seq, at: SNAP.collectedAt }).from(SNAP).where(eq(SNAP.sourceId, row.id)).orderBy(desc(SNAP.seq)).limit(1);
      out.push({ row, id: row.id, env: envOf(row.env), st: statusOf(row.status), snaps: c?.n ?? 0, last: last ?? null });
    }
    return out;
  }

  /** 시스템 단위 최신 판 집계(시스템 홈 · 산출물 — 확정본 비교 · 준수). 기록된 실행이 있으면 그 집계(TP5204-06) */
  private async systemLatest(actor: Actor, rawCode: string, action: string) {
    const code = systemCodeOf(rawCode);
    const s = await sysState(this.db, code);
    gateSystem(actor, 'dbcat.view', code, !!s, action);
    if (!s) throw notFound();
    const list = await this.sourcesWithSnaps(this.db, code);
    const pick = dbcatPickSource(list);
    if (!pick?.last) return { pick, snap: null, match: null, conform: null };
    const f = await this.latestFigures(actor, { snapshotId: pick.last.id, sourceId: pick.id, systemCode: code });
    return { pick, snap: pick.last, ...f };
  }

  /** 시스템 홈 요약(dbcatGetSystemSummary) */
  async systemSummary(actor: Actor, rawCode: string, now = new Date()) {
    const x = await this.systemLatest(actor, rawCode, 'DB 카탈로그 요약 보기');
    const days = x.snap ? daysBetween(x.snap.at, now) : null;
    return {
      source: x.pick ? { id: x.pick.id, env: x.pick.env, status: x.pick.st } : null,
      snapshot: x.snap ? { id: x.snap.id, seq: x.snap.seq, collectedAt: x.snap.at.toISOString() } : null,
      days, stale: days != null && days > DBCAT_STALE_DAYS,
      match: x.match ? { rate: x.match.rate, same: x.match.same, total: x.match.total } : null,
      conform: x.conform ? { rate: x.conform.org, ok: x.conform.ok, judged: x.conform.judged } : null,
    };
  }

  /** 산출물 2종(dbcatListOutputs) — ‘모델-DB 일치 검증 결과’ · ‘DB 표준 준수 진단’ */
  async outputs(actor: Actor, rawCode: string) {
    const x = await this.systemLatest(actor, rawCode, 'DB 카탈로그 산출물 보기');
    const sourceId = x.pick?.id ?? null, snapshotId = x.snap?.id ?? null, at = x.snap ? `판 ${x.snap.id}(${kstDay(x.snap.at)})` : '';
    return {
      items: [
        {
          kind: 'dbcat-match' as const, title: '모델-DB 일치 검증 결과', sourceId, snapshotId, rate: x.match?.rate ?? null,
          summary: x.snap ? `${at} · 일치율 ${pctText(x.match?.rate)}(확정본) · 업무 영역별 · 다름/모델에만/DB에만 목록, ALTER 초안` : NO_SNAP_TEXT,
        },
        {
          kind: 'dbcat-conform' as const, title: 'DB 표준 준수 진단', sourceId, snapshotId, rate: x.conform?.org ?? null,
          summary: x.snap ? `${at} · 전체 사전(공통 + 기관) 기준 ${pctText(x.conform?.org)} · 그중 공통표준 ${pctText(x.conform?.common)} · 미등록 단어 목록` : NO_SNAP_TEXT,
        },
      ],
    };
  }

  /** 업무 영역 요약 — ddl.html ‘DBMS 비교’ 패널(dbcatGetAreaSummary · C2U-02 · C2X-12) */
  async areaSummary(actor: Actor, areaId: string, q: Record<string, unknown>) {
    const want = basisOf(q.basis, null), srcId = sourceIdOf(q.sourceId);
    const b = await basisCtx(this.db, actor);
    const { area, system } = await areaFor(this.db, b, String(areaId ?? ''), 'dbcat.view', 'DB 카탈로그 비교 보기');
    const [conf] = await this.db.select({ ver: MV.ver }).from(MV).where(and(eq(MV.areaId, area.id), eq(MV.state, 'confirmed'))).limit(1);
    const basis: DbcatBasis = want ?? (conf ? 'conf' : 'work');
    const list = (await this.sourcesWithSnaps(this.db, system.code)).filter((x) => x.snaps > 0);
    let src: (typeof list)[number] | null;
    if (srcId) {
      src = list.find((x) => x.id === srcId) ?? null;
      if (!src) throw notFound();
    } else src = dbcatPickSource(list);
    const empty = { sourceId: src?.id ?? null, snapshotId: null, basis, used: null, counts: null, rate: null, rows: [] as never[] };
    if (!src?.last) return empty;
    const { res } = await this.runMatch(actor, { snapshotId: src.last.id, sourceId: src.id, systemCode: system.code }, basis);
    const used = res.used.find((u) => u.area === area.id) ?? null;
    if (!used) return { ...empty, snapshotId: src.last.id };
    const mine = res.rows.filter((r) => r.area === area.id && r.kind !== 'ex');
    const n = (k: string) => mine.filter((r) => r.kind === k).length;
    return {
      sourceId: src.id, snapshotId: src.last.id, basis,
      used: { area: used.area, name: used.name ?? area.name, ver: used.ver, label: used.label ?? '', basis: used.basis, seq: used.seq },
      counts: { model: n('model'), db: n('db'), diff: n('diff') },
      rate: res.areas.find((a) => a.area === area.id)?.rate ?? null,
      rows: mine.filter((r) => r.kind !== 'same').slice(0, 6).map(rowDto),
    };
  }
}
