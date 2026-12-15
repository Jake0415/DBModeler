/**
 * DB 카탈로그 C2(T-P5-204) — 모델 비교 · ALTER 초안 · DB 기준 표준 준수 · 결과 CSV · 시스템/영역 요약 · 산출물 2종.
 * 계약 dbcat.openapi.json(dbcatGetMatch · ExportMatch · ExportAlter · GetConform · ExportConform · GetSystemSummary · GetAreaSummary · ListOutputs).
 * 계산은 @neodb/domain(dbcatMatch · dbcatAlter · dbcatConform · dbcatMatchCsv · dbcatConformCsv) 하나 — 서버는 판 행 · 모델(dbcat-model) · 사전(dbcat-dict)을 읽어 넘긴다.
 * 권한: 가드 dbcat.view + 서비스가 대상 시스템 범위로 다시 판정(권한 없음 403 FORBIDDEN · 범위 밖 403 FORBIDDEN_SCOPE · 없음 404).
 * 내려받기(CSV · ALTER)는 실행자를 DB에서 다시 읽어 한 번 더 판정(회수 = 403 FORBIDDEN_STALE_PERMISSION).
 * 실행 단위 기록(05-c2 §2): 비교 · 준수 실행마다 dbcat.match_runs + *_items — 같은 입력(재사용 키)이면 그 실행을 다시 쓴다(runId 같음, 행을 더 넣지 않음).
 * 읽기는 한 스냅샷(REPEATABLE READ · 읽기 전용)에서, 기록은 따로(READ COMMITTED — 동시에 같은 키가 와도 유일 색인으로 한 행).
 */
import { Injectable } from '@nestjs/common';
import { and, desc, eq, sql } from 'drizzle-orm';
import { schema } from '@neodb/db';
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
  SNAP, SOURCE_ID_RE, SRC, envOf, gateSystem, gateView, loadSource, notFound, snapshotOwner, statusOf, sysState, type Q, type SourceRow,
} from './dbcat-access.js';
import { loadSnapData } from './dbcat-data.js';
import { loadDict } from './dbcat-dict.js';
import { loadModel, planModel, systemAreas, systemInfo } from './dbcat-model.js';
import { systemCodeOf } from './dbcat-sources.service.js';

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
export const NO_SNAP_TEXT = '아직 수집한 판이 없습니다 — DB 카탈로그에서 판을 저장하면 만들 수 있습니다';

type Owner = { snapshotId: string; sourceId: string; systemCode: string };
interface MatchRun { res: DbcatMatchResult; runId: string }
interface ConformRun { res: DbcatConformResult; runId: string; dictGen: string; snapshotId: string; sourceId: string }

@Injectable()
export class DbcatMatchService {
  constructor(@InjectDb() private readonly db: Db) {}

  // ───────────────────────── 판정 ─────────────────────────

  private async viewSnapshot(actor: Actor, snapshotId: string, action: string): Promise<Owner> {
    const o = await snapshotOwner(this.db, snapshotId);
    await gateView(this.db, actor, 'dbcat.view', o.systemCode, action);
    return { snapshotId: o.id, sourceId: o.sourceId, systemCode: o.systemCode };
  }

  /** 내려받기 직전 — 실행자를 DB에서 다시 읽어 같은 판정(가드를 지난 뒤 회수 · 범위 변경 = 계약 오류 403 FORBIDDEN · FORBIDDEN_SCOPE) */
  private async freshView(actor: Actor, code: string, action: string): Promise<void> {
    const fresh = await loadActorRow(this.db, actor.id);
    if (!fresh) throw fail('FORBIDDEN');
    gateSystem(fresh, 'dbcat.view', code, true, action);
  }

  // ───────────────────────── 계산 · 기록 ─────────────────────────

  /** 모델 비교 한 번(읽기는 한 스냅샷) + 실행 기록 */
  private async runMatch(actor: Actor, o: Owner, basis: DbcatBasis): Promise<MatchRun> {
    const { res, key, ex } = await this.db.transaction(async (tx) => {
      const src = await loadSource(tx, o.sourceId);
      const sys = await systemInfo(tx, o.systemCode);
      if (!sys) throw notFound();
      const b = await basisCtx(tx, actor);
      const plan = await planModel(tx, b, sys, await systemAreas(tx, o.systemCode), basis);
      const key = dbcatMatchRunKey({ basis, exRev: Number(src.rev), used: plan.areas.map((p) => p.ref) });
      const tm = await systemTypeMap(tx, o.systemCode, sys.dbms);
      const model = await loadModel(plan, { dbms: sys.dbms as DbcatDbms, code: sys.code, map: tm.map, types: tm.types });
      const data = await loadSnapData(tx, o.snapshotId);
      const res = dbcatMatch({ id: o.snapshotId, data }, { id: src.id, dbms: src.dbms as DbcatDbms, schemas: src.schemas, ex: src.ex as never }, model, basis);
      return { res, key, ex: res.ex.rules };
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
    return { res, runId };
  }

  /** 표준 준수 한 번 + 실행 기록 */
  private async runConform(actor: Actor, o: Owner): Promise<ConformRun> {
    const { res, key, gen, termIds } = await this.db.transaction(async (tx) => {
      const src = await loadSource(tx, o.sourceId);
      const sys = await systemInfo(tx, o.systemCode);
      if (!sys) throw notFound();
      const data = await loadSnapData(tx, o.snapshotId);
      const tm = await systemTypeMap(tx, o.systemCode, sys.dbms);
      const d = await loadDict(tx, data, { dbms: sys.dbms as DbcatDbms, code: sys.code, map: tm.map, types: tm.types, mapRev: tm.rev });
      const key = dbcatConformRunKey({ exRev: Number(src.rev), dict: d.gen });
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
    await this.freshView(actor, o.systemCode, 'DB 카탈로그 결과 내려받기');
    const r = await this.runMatch(actor, o, basis);
    return { text: dbcatMatchCsv(r.res), fileName: dbcatFileName('match', o.snapshotId, basis) };
  }

  /** ALTER 초안(dbcatExportAlter) — 모델 기준 · DROP은 주석만 · BOM 없음 · 예약어는 rules DDL 예약어 */
  async exportAlter(actor: Actor, snapshotId: string, rawBasis: unknown, now = new Date()): Promise<{ text: string; fileName: string }> {
    const o = await this.viewSnapshot(actor, snapshotId, 'ALTER 초안 내려받기');
    const basis = basisOf(rawBasis)!;
    await this.freshView(actor, o.systemCode, 'DB 카탈로그 결과 내려받기');
    const { res } = await this.runMatch(actor, o, basis);
    return { text: dbcatAlter(res, { now: now.toISOString(), isReserved: (u) => isDbmsReserved(u, res.dbms) }), fileName: dbcatFileName('alter', o.snapshotId) };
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
    await this.freshView(actor, o.systemCode, 'DB 카탈로그 결과 내려받기');
    const r = await this.runConform(actor, o);
    return { text: dbcatConformCsv(r.res), fileName: dbcatFileName('conform', o.snapshotId) };
  }

  // ───────────────────────── 요약 · 산출물 ─────────────────────────

  /** 원천들 + 판 수 · 최신 판 */
  private async sourcesWithSnaps(db: Q, code: string): Promise<Array<{ row: SourceRow; id: string; env: DbcatEnv; st: DbcatSourceStatus; snaps: number; last: { id: string; seq: number; at: Date } | null }>> {
    const rows = await db.select().from(SRC).where(eq(SRC.systemCode, code)).orderBy(SRC.id);
    const out = [];
    for (const row of rows) {
      const [c] = await db.select({ n: sql<number>`count(*)::int` }).from(SNAP).where(eq(SNAP.sourceId, row.id));
      const [last] = await db.select({ id: SNAP.id, seq: SNAP.seq, at: SNAP.collectedAt }).from(SNAP).where(eq(SNAP.sourceId, row.id)).orderBy(desc(SNAP.seq)).limit(1);
      out.push({ row, id: row.id, env: envOf(row.env), st: statusOf(row.status), snaps: c?.n ?? 0, last: last ?? null });
    }
    return out;
  }

  /** 시스템 단위 최신 판 계산(시스템 홈 · 산출물 — 확정본 비교 · 준수) */
  private async systemLatest(actor: Actor, rawCode: string, action: string) {
    const code = systemCodeOf(rawCode);
    const s = await sysState(this.db, code);
    gateSystem(actor, 'dbcat.view', code, !!s, action);
    if (!s) throw notFound();
    const list = await this.sourcesWithSnaps(this.db, code);
    const pick = dbcatPickSource(list);
    if (!pick?.last) return { pick, snap: null, match: null, conform: null };
    const o: Owner = { snapshotId: pick.last.id, sourceId: pick.id, systemCode: code };
    const match = await this.runMatch(actor, o, 'conf');
    const conform = await this.runConform(actor, o);
    return { pick, snap: pick.last, match: match.res, conform: conform.res };
  }

  /** 시스템 홈 요약(dbcatGetSystemSummary) */
  async systemSummary(actor: Actor, rawCode: string, now = new Date()) {
    const x = await this.systemLatest(actor, rawCode, 'DB 카탈로그 요약 보기');
    const days = x.snap ? daysBetween(x.snap.at, now) : null;
    return {
      source: x.pick ? { id: x.pick.id, env: x.pick.env, status: x.pick.st } : null,
      snapshot: x.snap ? { id: x.snap.id, seq: x.snap.seq, collectedAt: x.snap.at.toISOString() } : null,
      days, stale: days != null && days > DBCAT_STALE_DAYS,
      match: x.match ? { rate: x.match.sys.rate, same: x.match.sys.same, total: x.match.sys.total } : null,
      conform: x.conform ? { rate: x.conform.rate.org, ok: x.conform.counts.ok, judged: x.conform.judged } : null,
    };
  }

  /** 산출물 2종(dbcatListOutputs) — ‘모델-DB 일치 검증 결과’ · ‘DB 표준 준수 진단’ */
  async outputs(actor: Actor, rawCode: string) {
    const x = await this.systemLatest(actor, rawCode, 'DB 카탈로그 산출물 보기');
    const sourceId = x.pick?.id ?? null, snapshotId = x.snap?.id ?? null, at = x.snap ? `판 ${x.snap.id}(${kstDay(x.snap.at)})` : '';
    return {
      items: [
        {
          kind: 'dbcat-match' as const, title: '모델-DB 일치 검증 결과', sourceId, snapshotId, rate: x.match?.sys.rate ?? null,
          summary: x.snap ? `${at} · 일치율 ${pctText(x.match?.sys.rate)}(확정본) · 업무 영역별 · 다름/모델에만/DB에만 목록, ALTER 초안` : NO_SNAP_TEXT,
        },
        {
          kind: 'dbcat-conform' as const, title: 'DB 표준 준수 진단', sourceId, snapshotId, rate: x.conform?.rate.org ?? null,
          summary: x.snap ? `${at} · 전체 사전(공통 + 기관) 기준 ${pctText(x.conform?.rate.org)} · 그중 공통표준 ${pctText(x.conform?.rate.common)} · 미등록 단어 목록` : NO_SNAP_TEXT,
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
