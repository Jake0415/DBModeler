import { Injectable, Logger } from '@nestjs/common';
import { and, asc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { insertAudit, schema, type DbTx } from '@neodb/db';
import {
  ENTITY_TYPE_NAME, HOLD_DAYS_DEFAULT, HOLD_DAYS_ENV, SYSCOL_AUDIT, SYSCOL_CAND_LIMIT, holdDays, holdExpired, holdPurgeAt, holdPurgeDate, type Actor, type SyscolExcludable, type SystemColumnDef } from '@neodb/domain';
import { canUser, denyCodeOf, visibleSystems } from '@neodb/rules';
import { InjectDb, type Db } from '../common/db.provider.js';
import { AppError, fail } from '../common/errors.js';
import { loadRulesCtx } from '../approvals/approvals.sql.js';
import { staleSystemPolicyRequests } from '../org/org-store.js';
import { loadLogicalTypes } from '../types/type-rows.js';
import { parseIfMatch, systemCodeOrNull } from './catalog-input.js';
import { CatalogService, editorCounter, toSystem, type SysRow, type SystemDto, type WriteOrigin } from './catalog.service.js';
import { exclOf, parseAddBody, parseCandQuery, parseColName, parseExcl, planAdd, planRemove, planRestore, removedFrom, syscolLine, syscolsOf, syscolTypeOf, syscolWriteGate, termUsable } from './system-columns.js';

/** CAT-9 트리거 거절(0041 dbcat.code_held — restrict_violation 23001 · 제약 dbcat_code_held)인가 — drizzle이 감싼 원인까지 본다 */
export function codeHeld(e: unknown): boolean {
  let c: unknown = e;
  for (let i = 0; i < 4 && c && typeof c === 'object'; i++) {
    const o = c as { code?: unknown; constraint?: unknown; cause?: unknown };
    if (o.code === '23001' && o.constraint === 'dbcat_code_held') return true;
    c = o.cause;
  }
  return false;
}

/**
 * 시스템 정리 · 삭제(30일 보관) · 되살리기 · 영구 삭제 · 자동 영구 삭제 · 코드 예약 · 시스템 컬럼(T-P4-105b · F-1428).
 * 목업 settings.html 277 ~ 400줄(시스템 정리 — WC-11 확인 창) · app.js 368 ~ 460줄(sysPurge · purgeExpiredSystems · sysCodeRelease — W-6 · F-032).
 * - 권한: 가드(@Can settings) + 서비스 안 실행 직전 재검사(CatalogService.write — 잠근 뒤 실행자를 DB에서 다시 읽어 판정 · 세션 rev).
 * - 잠금: 시스템 등록 · 정보 수정과 같은 권고 잠금(catalog.systems) → 대상 시스템 행 FOR UPDATE. 감사는 같은 트랜잭션(실패하면 전체 되돌림).
 * - 영구 삭제는 한 트랜잭션(목업의 ‘할 일 기록 · 되돌리기’ 단계가 필요 없다): 코드 예약 → 담당 배정(iam.user_systems) · 사업 대상 시스템(org.projects.systems) 정리 →
 *   시스템 행 삭제(타입 매핑 · 판정 색인은 cascade) → 감사. 영역 · 가져오기 기록이 남아 있으면(외래 키) 409 in_use로 아무것도 바꾸지 않는다.
 * - 보관 기간: 삭제한 KST 날짜 + 30일이 예정일(purgeAt). 예정일이 **지난 날**부터 되살릴 수 없고 자동 영구 삭제 대상(목업 String(purgeAt) < isoToday()).
 */
const SYS = schema.systems, AREA = schema.areas, RSV = schema.reservedSystemCodes, COLS = schema.systemColumns;
const US = schema.userSystems, PJ = schema.projects, U = schema.users, BATCH = schema.intakeBatches;

/** 보관 기간 문구의 일수(목업 HOLD = 30 — 운영 값. 시험 설정 NEODB_HOLD_DAYS는 예정일만 바꾼다) */
export const HOLD_DAYS = HOLD_DAYS_DEFAULT;
export type SystemState = 'active' | 'off' | 'deleted';
export interface SystemAdminDto {
  system: SystemDto; state: SystemState; deletedAt: string | null; deletedByName: string | null; purgeAt: string | null;
  areas: { live: string[]; total: number };
}
export interface SystemPurgedDto { code: string; name: string; refs: { users: number; projects: number } }
/** 시스템 컬럼 세트(T-P5-404 — termId · excl을 더한 W2 모양, 계약 SystemColumns + SystemColumnsExtraFields = SystemColumnsW2) */
export interface SystemColumnsDto { cols: SystemColumnDef[]; hideInLogical: boolean; codeTableRegOnly: boolean; excl: SyscolExcludable[]; rev: number }
export interface SystemColumnCandidateDto { termId: string; term: string; name: string; domain: string; type: string; dup: boolean }
const SYSCOL_TARGET = '시스템 컬럼(모든 시스템 공통)';
const TERM = schema.terms, DOM = schema.domains;

const KO = new Intl.Collator('ko');
/** 예정일 KST 날짜 — purge_at은 그 날 00:00 KST로 저장한다(domain holdPurgeDate) */
const purgeDateOf = holdPurgeDate;
/** 예정일이 지났나(오늘 KST > 예정일 — domain holdExpired) */
const expired = (at: Date | null, now = new Date()): boolean => holdExpired(at, now);
/**
 * 오늘(KST) + 보관 일수의 00:00 KST(domain holdPurgeAt — 업무 영역 삭제와 같은 식, T-P6-202).
 * 보관 일수는 domain holdDays: 개발 · 시험만 NEODB_HOLD_DAYS(F-903 — -1이면 어제 = 삭제 즉시 만료), 운영(NODE_ENV=production)은 늘 30일
 */
const purgeAtFromNow = (now = new Date()): Date => holdPurgeAt(now, holdDays(process.env[HOLD_DAYS_ENV], process.env.NODE_ENV === 'production'));

const conflict = (message: string, reason: string, extra: Record<string, unknown> = {}) => new AppError(409, 'CONFLICT_STATE', message, undefined, { reason, ...extra });
const stale = () => fail('CONFLICT_STALE_REVISION');
const target = (name: string, code: string) => `${name} (${code})`;

/** 외래 키 위반(23503) — 드라이버 오류를 몇 겹 풀어 찾는다 */
function fkViolation(e: unknown): boolean {
  let c: unknown = e;
  for (let i = 0; i < 4 && c && typeof c === 'object'; i++) {
    if ((c as { code?: unknown }).code === '23503') return true;
    c = (c as { cause?: unknown }).cause;
  }
  return false;
}

type LockedSys = { code: string; name: string; off: boolean; rev: number; deletedAt: Date | null; purgeAt: Date | null };

@Injectable()
export class SystemLifeService {
  private readonly log = new Logger('SystemLifeService');
  constructor(@InjectDb() private readonly db: Db, private readonly catalog: CatalogService) {}

  private gate(actor: Actor, action: string): void {
    const d = denyCodeOf(this.catalog.ctx(), actor, 'settings');
    if (d) throw this.catalog.deny(d, action, 'settings');
  }

  /** 시스템 행 잠금(등록 · 정보 수정과 같은 권고 잠금 → 행 FOR UPDATE). 없으면 404 */
  private async lock(tx: DbTx, code: string): Promise<LockedSys> {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('catalog.systems'))`);
    const [r] = await tx.select({ code: SYS.code, name: SYS.name, off: SYS.off, rev: SYS.rev, deletedAt: SYS.deletedAt, purgeAt: SYS.purgeAt }).from(SYS).where(eq(SYS.code, code)).for('update');
    if (!r) throw fail('NOT_FOUND');
    return r;
  }

  private async areasOf(db: Db | DbTx, codes: readonly string[]): Promise<Map<string, { live: string[]; total: number }>> {
    const out = new Map<string, { live: string[]; total: number }>(codes.map((c) => [c, { live: [], total: 0 }]));
    if (!codes.length) return out;
    const rows = await db.select({ s: AREA.systemCode, name: AREA.name, off: AREA.off, del: AREA.deletedAt }).from(AREA).where(inArray(AREA.systemCode, [...codes]));
    for (const r of rows) {
      const x = out.get(r.s)!;
      x.total++;
      if (!r.off && !r.del) x.live.push(r.name);
    }
    for (const x of out.values()) x.live.sort((a, b) => KO.compare(a, b));
    return out;
  }

  private async adminRows(db: Db | DbTx, only?: string): Promise<SystemAdminDto[]> {
    const rows = await this.catalog.sysQuery(db).where(only ? eq(SYS.code, only) : undefined);
    const extra = await db.select({ code: SYS.code, off: SYS.off, deletedAt: SYS.deletedAt, deletedBy: SYS.deletedBy, purgeAt: SYS.purgeAt, byName: U.name })
      .from(SYS).leftJoin(U, eq(U.id, SYS.deletedBy)).where(only ? eq(SYS.code, only) : undefined);
    const ex = new Map(extra.map((e) => [e.code, e]));
    const editors = await editorCounter(db);
    const areas = await this.areasOf(db, rows.map((r) => r.code));
    return rows.map((r) => {
      const e = ex.get(r.code)!;
      const state: SystemState = e.deletedAt ? 'deleted' : e.off ? 'off' : 'active';
      return {
        system: toSystem(r as SysRow, editors(r.code)), state,
        deletedAt: e.deletedAt ? e.deletedAt.toISOString() : null, deletedByName: e.deletedAt ? (e.byName ?? e.deletedBy) : null, purgeAt: e.deletedAt ? purgeDateOf(e.purgeAt) : null,
        areas: areas.get(r.code)!,
      };
    }).sort((a, b) => KO.compare(a.system.name, b.system.name) || (a.system.code < b.system.code ? -1 : 1));
  }

  private async one(db: Db | DbTx, code: string): Promise<SystemAdminDto> {
    const [r] = await this.adminRows(db, code);
    if (!r) throw fail('NOT_FOUND');
    return r;
  }

  /** 설정 › 시스템 고르기 상자 — 모든 시스템(사용 중지 · 삭제됨 포함) */
  async list(actor: Actor): Promise<{ items: SystemAdminDto[] }> {
    this.gate(actor, '시스템 목록');
    return { items: await this.adminRows(this.db) };
  }

  /** 상태 바꾸기 공통 — 형식 · 권한 → 잠금 → 실행자 재검사 → rev → fn(상태 판정 · 쓰기 · 감사) → 지금 값 */
  private async change(actor: Actor, rawCode: string, ifMatch: string | undefined, origin: WriteOrigin, action: string, fn: (tx: DbTx, s: LockedSys) => Promise<void>): Promise<SystemAdminDto> {
    this.gate(actor, action);
    const code = systemCodeOrNull(rawCode);
    if (!code) throw fail('NOT_FOUND');
    const rev = parseIfMatch(ifMatch);
    return this.catalog.write(actor, origin, 'settings', async (tx) => ({ system: code, locked: await this.lock(tx, code) }), async (tx, s) => {
      if (s.rev !== rev) throw stale();
      await fn(tx, s);
      return this.one(tx, code);
    }, () => fail('CONFLICT_DUPLICATE', { label: '이름' }, { field: 'name' }));
  }

  /** 사용 중지(BH-settings-072) — 사용 중인 영역이 없을 때(목업 판정 all.some(!m.off) 아님과 같음 — 화면은 영역이 없으면 삭제(30일 보관)를 권한다) */
  stop(actor: Actor, rawCode: string, ifMatch: string | undefined, origin: WriteOrigin): Promise<SystemAdminDto> {
    return this.change(actor, rawCode, ifMatch, origin, '시스템 사용 중지', async (tx, s) => {
      if (s.deletedAt || s.off) throw conflict('이미 사용 중지했거나 삭제한 시스템입니다 — 새로고침하세요', 'state');
      const a = (await this.areasOf(tx, [s.code])).get(s.code)!;
      if (a.live.length) throw conflict(`그사이 사용 중인 업무 영역이 생겨 사용 중지할 수 없습니다 — 업무 영역 ${a.live.length}개(${a.live.join(', ')})`, 'areas_live', { areas: a.live });
      await tx.update(SYS).set({ off: true, rev: s.rev + 1 }).where(eq(SYS.code, s.code));
      await this.catalog.audit(tx, actor, origin, { act: '시스템 사용 중지', target: target(s.name, s.code), why: '남은 업무 영역 모두 사용 중지 · 삭제', sysCode: s.code, before: { state: 'active' }, after: { state: 'off' } }, '사용 중지하');
    });
  }

  /** 다시 사용(BH-settings-074) */
  resume(actor: Actor, rawCode: string, ifMatch: string | undefined, origin: WriteOrigin): Promise<SystemAdminDto> {
    return this.change(actor, rawCode, ifMatch, origin, '시스템 다시 사용', async (tx, s) => {
      if (s.deletedAt || !s.off) throw conflict('사용 중지한 시스템이 아닙니다 — 새로고침하세요', 'state');
      await tx.update(SYS).set({ off: false, rev: s.rev + 1 }).where(eq(SYS.code, s.code));
      await this.catalog.audit(tx, actor, origin, { act: '시스템 다시 사용', target: target(s.name, s.code), why: '사용 중지에서 다시 사용 — 상단 시스템 목록에 다시 나타남', sysCode: s.code, before: { state: 'off' }, after: { state: 'active' } }, '다시 사용하');
    });
  }

  /** 삭제(30일 보관)(BH-settings-144 · 073) — 업무 영역이 하나도 없을 때 */
  remove(actor: Actor, rawCode: string, ifMatch: string | undefined, origin: WriteOrigin): Promise<SystemAdminDto> {
    return this.change(actor, rawCode, ifMatch, origin, '시스템 삭제', async (tx, s) => {
      if (s.deletedAt || s.off) throw conflict('삭제하지 못했습니다 — 상태가 바뀌었습니다', 'state');
      const a = (await this.areasOf(tx, [s.code])).get(s.code)!;
      if (a.total) throw conflict('그사이 업무 영역이 생겨 삭제할 수 없습니다 — 다시 열어 확인하세요', 'has_areas', { areas: a.total });
      const purgeAt = purgeAtFromNow();
      await tx.update(SYS).set({ off: true, deletedAt: sql`now()`, deletedBy: actor.id, purgeAt, rev: s.rev + 1 }).where(eq(SYS.code, s.code));
      await this.catalog.audit(tx, actor, origin, {
        act: '시스템 삭제(30일 보관)', target: target(s.name, s.code), why: `업무 영역 없음 · ${purgeDateOf(purgeAt)} 자동 영구 삭제`, sysCode: s.code,
        before: { state: 'active' }, after: { state: 'deleted', purgeAt: purgeDateOf(purgeAt) },
      }, '삭제하');
    });
  }

  /** 되살리기(BH-settings-145) — 실행 직전 계정 재확인(write) · 삭제 상태 · 보관 기간 · 같은 이름 */
  restore(actor: Actor, rawCode: string, ifMatch: string | undefined, origin: WriteOrigin): Promise<SystemAdminDto> {
    return this.change(actor, rawCode, ifMatch, origin, '시스템 되살리기', async (tx, s) => {
      if (!s.deletedAt) throw conflict('이미 되살렸거나 영구 삭제한 시스템입니다 — 새로고침하세요', 'state');
      const pd = purgeDateOf(s.purgeAt);
      if (expired(s.purgeAt)) throw conflict(`보관 기간(${HOLD_DAYS}일)이 ${pd}에 끝나 되살릴 수 없습니다 — 자동 영구 삭제 대상입니다`, 'expired', { purgeAt: pd });
      const [same] = await tx.select({ c: SYS.code }).from(SYS).where(and(eq(SYS.name, s.name), isNull(SYS.deletedAt)));
      if (same) throw new AppError(409, 'CONFLICT_DUPLICATE', `사용 중인 시스템에 같은 이름 ‘${s.name}’이(가) 있어 되살릴 수 없습니다 — 그 시스템 이름을 먼저 바꾸세요`, 'name');
      await tx.update(SYS).set({ off: false, deletedAt: null, deletedBy: null, purgeAt: null, rev: s.rev + 1 }).where(eq(SYS.code, s.code));
      await this.catalog.audit(tx, actor, origin, { act: '시스템 되살리기', target: target(s.name, s.code), why: '삭제(30일 보관)에서 되살림', sysCode: s.code, before: { state: 'deleted', purgeAt: pd }, after: { state: 'active' } }, '되살리');
    });
  }

  /**
   * 영구 삭제 한 건(수동 · 자동 공통 — 목업 sysPurge 한 절차). 부르는 쪽이 잠근 트랜잭션 안에서.
   * 코드 예약 → 담당 배정 · 사업 대상 시스템 정리 → 행 삭제 → 감사(actor null = ‘시스템’). 외래 키(영역 · 가져오기 기록)면 409 in_use
   */
  private async purgeIn(tx: DbTx, s: LockedSys, by: { actor: Actor; origin: WriteOrigin } | null): Promise<SystemPurgedDto> {
    const a = (await this.areasOf(tx, [s.code])).get(s.code)!;
    if (a.total) throw conflict(`영구 삭제하지 못했습니다 — 그사이 이 시스템에 업무 영역 ${a.total}개가 생겼습니다. 영역을 먼저 정리한 뒤 영구 삭제하세요`, 'in_use', { areas: a.total });
    const pd = purgeDateOf(s.purgeAt);
    await tx.insert(RSV).values({ code: s.code, name: s.name, purgedBy: by?.actor.id ?? null }).onConflictDoNothing();
    const users = await tx.delete(US).where(eq(US.systemCode, s.code)).returning({ u: US.userId });
    const projects = await tx.update(PJ).set({ systems: sql`array_remove(${PJ.systems}, ${s.code})`, rev: sql`${PJ.rev} + 1` })
      .where(sql`${s.code} = any(${PJ.systems})`).returning({ id: PJ.id });
    try {
      await tx.transaction(async (sp) => { await sp.delete(SYS).where(eq(SYS.code, s.code)); });
    } catch (e) {
      if (fkViolation(e)) throw conflict('영구 삭제하지 못했습니다 — 이 시스템을 가리키는 가져오기 · 작업 기록이 남아 있습니다. 아무것도 바꾸지 않았습니다', 'in_use');
      throw e;
    }
    // 그 시스템을 대상으로 한 대기 중 결재 정책 요청은 같은 트랜잭션에서 무효화(TP4105b-R01 — 같은 코드로 다시 등록돼도 옛 요청이 걸리지 않게)
    await staleSystemPolicyRequests(tx, (await loadRulesCtx(tx)).ctx, s.code);
    const refs = { users: new Set(users.map((x) => x.u)).size, projects: projects.length };
    const refsText = `담당 배정 ${refs.users}명 · 사업 대상 ${refs.projects}건 정리 · 코드 ${s.code} 예약`;
    const row = {
      kind: 'admin' as const, target: target(s.name, s.code), sysCode: s.code, before: { state: 'deleted', purgeAt: pd }, after: null,
      ...(by
        ? { act: '시스템 영구 삭제', why: `삭제(30일 보관) 중 즉시 영구 삭제 · 예정일 ${pd} · ${refsText}` }
        : { act: '시스템 자동 영구 삭제', why: `삭제(30일 보관) 기간 만료 · 예정일 ${pd} · 시스템 정보 영구 삭제(자동) · ${refsText}` }),
    };
    if (by) await this.catalog.audit(tx, by.actor, by.origin, row, '영구 삭제하');
    else {
      try {
        await insertAudit(tx, { ...row, actor: null, ip: null });
      } catch {
        throw fail('SERVER_AUDIT_FAILED', { verb: '영구 삭제하' });
      }
    }
    return { code: s.code, name: s.name, refs };
  }

  /** 수동 영구 삭제(BH-settings-146) — 두 번째 확인(confirm: true) */
  async purge(actor: Actor, rawCode: string, ifMatch: string | undefined, body: unknown, origin: WriteOrigin): Promise<SystemPurgedDto> {
    this.gate(actor, '시스템 영구 삭제');
    const code = systemCodeOrNull(rawCode);
    if (!code) throw fail('NOT_FOUND');
    const rev = parseIfMatch(ifMatch);
    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some((k) => k !== 'confirm')) throw fail('VALIDATION_MALFORMED');
    if ((body as { confirm?: unknown }).confirm !== true) throw new AppError(400, 'VALIDATION_REQUIRED_SELECT', '되돌릴 수 없다는 것을 확인해 주세요', 'confirm');
    return this.catalog.write(actor, origin, 'settings', async (tx) => ({ system: code, locked: await this.lock(tx, code) }), async (tx, s) => {
      if (s.rev !== rev) throw stale();
      if (!s.deletedAt) throw conflict('삭제(30일 보관)한 시스템이 아닙니다 — 이미 되살렸거나 영구 삭제했습니다', 'state');
      return this.purgeIn(tx, s, { actor, origin });
    });
  }

  /**
   * 자동 영구 삭제(BH-settings-147 · W-6) — 예정일이 지난 삭제 시스템을 하나씩(각자 트랜잭션 — 하나가 막혀도 나머지는 한다).
   * 영역 · 기록이 남은 시스템은 건드리지 않는다(Admin이 처리). 여러 곳이 동시에 불러도 같은 잠금 · 다시 읽기로 한 번만 지운다
   */
  async purgeExpired(viewer?: Actor): Promise<{ purged: SystemPurgedDto[] }> {
    const cand = await this.db.select({ code: SYS.code, purgeAt: SYS.purgeAt }).from(SYS).where(isNotNull(SYS.deletedAt)).orderBy(asc(SYS.code));
    const purged: SystemPurgedDto[] = [];
    for (const c of cand.filter((x) => expired(x.purgeAt))) {
      try {
        const r = await this.db.transaction(async (tx) => {
          const s = await this.lock(tx, c.code).catch(() => null);
          if (!s || !s.deletedAt || !expired(s.purgeAt)) return null;
          return this.purgeIn(tx, s, null);
        });
        if (r) purged.push(r);
      } catch (e) {
        this.log.warn(`자동 영구 삭제 건너뜀 ${c.code}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    return { purged: viewer === undefined ? purged : this.shownTo(viewer, purged) };
  }

  /**
   * 자동 영구 삭제 응답에 싣는 세부(TP4105b-01 · D-123 ⑤ 존재 숨김) — 지운 시스템의 이름 · 코드 · 정리 건수는 설정(settings) 권한이 있고
   * 그 시스템이 조회 범위(model.view) 안인 호출자에게만. 그 밖의 호출자(역할 무관 — 페이지를 열 때 부름)는 빈 목록(정리는 그대로 한다)
   */
  private shownTo(viewer: Actor, purged: SystemPurgedDto[]): SystemPurgedDto[] {
    const ctx = this.catalog.ctx();
    if (!canUser(ctx, viewer, 'settings')) return [];
    const vis = new Set(visibleSystems(ctx, viewer, 'model.view', purged.map((p) => p.code)));
    return purged.filter((p) => vis.has(p.code));
  }

  async listReservedCodes(actor: Actor): Promise<{ items: Array<{ code: string; name: string; purgedAt: string }> }> {
    this.gate(actor, '영구 삭제한 시스템 코드 조회');
    const rows = await this.db.select().from(RSV).orderBy(asc(RSV.code));
    return { items: rows.map((r) => ({ code: r.code, name: r.name, purgedAt: r.purgedAt.toISOString() })) };
  }

  /** 예약 풀기(BH-settings-151 · 152) — 실행 직전 권한 · 상태 다시 확인. 남은 담당 배정 · 사업 대상 · 같은 코드 시스템이면 풀지 않는다 */
  async releaseCode(actor: Actor, rawCode: string, origin: WriteOrigin): Promise<{ code: string }> {
    this.gate(actor, '시스템 코드 예약 풀기');
    const code = systemCodeOrNull(rawCode);
    if (!code) throw fail('NOT_FOUND');
    return this.catalog.write(actor, origin, 'settings', async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('catalog.systems'))`);
      const [r] = await tx.select().from(RSV).where(eq(RSV.code, code)).for('update');
      if (!r) throw fail('NOT_FOUND');
      return { system: null, locked: r };
    }, async (tx, r) => {
      if ((await tx.select({ c: SYS.code }).from(SYS).where(eq(SYS.code, code))).length) throw conflict(`같은 코드 ${code}의 시스템이 목록에 있어 예약을 풀지 않았습니다`, 'exists');
      const users = await tx.select({ u: US.userId }).from(US).where(eq(US.systemCode, code));
      const projects = await tx.select({ id: PJ.id }).from(PJ).where(sql`${code} = any(${PJ.systems})`);
      if (users.length || projects.length) {
        throw conflict(`코드 ${code}을(를) 가리키는 담당 배정이 남아 있어 예약을 풀지 않았습니다 — 사용자 담당 시스템 ${users.length}명 · 사업 대상 시스템 ${projects.length}건을 먼저 정리하세요`, 'refs', { users: users.length, projects: projects.length });
      }
      // F-385(0047 — 외래 키 batches_system_fk를 풀었다): 영구 삭제한 시스템의 가져오기 묶음은 원래 코드를 이력으로 남긴다. 묶음이 남은 코드로 새 시스템을 등록하면
      // 옛 묶음이 새 시스템 조회 범위로 보이므로(TP6101-01 — DB 트리거 systems_code_batch_kept도 등록을 거절) 예약도 풀지 않는다(앱 검사)
      const [kept] = await tx.select({ n: sql<number>`count(*)::int` }).from(BATCH).where(eq(BATCH.systemCode, code));
      if (kept && kept.n > 0) {
        throw conflict(`코드 ${code}의 가져오기 묶음 ${kept.n}건이 이력으로 남아 있어 예약을 풀지 않았습니다 — 같은 코드로 새 시스템을 만들면 옛 묶음이 새 시스템에 보입니다`, 'batches', { batches: kept.n });
      }
      // CAT-9(T-P5-203): 그 코드의 DB 카탈로그 원천 · 판이 보관되어 있으면 DB 트리거 dbcat.code_held가 지우기를 막는다 → 409 DBCAT_CODE_HELD
      await tx.delete(RSV).where(eq(RSV.code, code)).catch((e: unknown) => { throw codeHeld(e) ? fail('DBCAT_CODE_HELD', undefined, { detail: { code } }) : e; });
      await this.catalog.audit(tx, actor, origin, { act: '시스템 코드 예약 해제', target: code, why: `영구 삭제한 시스템 ‘${r.name}’의 코드 — 같은 코드로 새 시스템 등록 가능(옛 담당 배정은 넘어가지 않음)`, sysCode: code, before: { reserved: true }, after: { reserved: false } }, '예약을 풀');
      return { code };
    });
  }

  private async columns(db: Db | DbTx): Promise<SystemColumnsDto> {
    const [r] = await db.select().from(COLS).where(eq(COLS.id, 1));
    if (!r) throw fail('NOT_FOUND');
    return { cols: syscolsOf(r.cols), hideInLogical: r.hideInLogical, codeTableRegOnly: r.codeTableRegOnly, excl: exclOf(r.exclTypes), rev: r.rev };
  }

  async getColumns(actor: Actor): Promise<SystemColumnsDto> {
    const d = denyCodeOf(this.catalog.ctx(), actor, 'model.view');
    if (d) throw this.catalog.deny(d, '시스템 컬럼 조회', 'model.view');
    return this.columns(this.db);
  }

  /**
   * 저장 바(BH-settings-050 · 162) — 두 체크 · 제외 유형(excl, T-P5-404 — 받으면 rules syscolsExcl로 정규화, 틀리면 400 field excl). If-Match rev, 바뀐 것 없으면 지금 값.
   * 감사 ‘설정 변경 — 시스템 컬럼’(제외 유형이 바뀌었을 때만 그 글을 더한다)
   */
  async updateColumns(actor: Actor, ifMatch: string | undefined, body: unknown, origin: WriteOrigin): Promise<SystemColumnsDto> {
    this.gate(actor, '시스템 컬럼 저장');
    const rev = parseIfMatch(ifMatch);
    const keys = ['hideInLogical', 'codeTableRegOnly', 'excl'] as const;
    if (!body || typeof body !== 'object' || Array.isArray(body) || !Object.keys(body).length || Object.keys(body).some((k) => !(keys as readonly string[]).includes(k))) throw fail('VALIDATION_MALFORMED');
    const b = body as Partial<Record<(typeof keys)[number], unknown>>;
    for (const k of ['hideInLogical', 'codeTableRegOnly'] as const) if (k in b && typeof b[k] !== 'boolean') throw fail('VALIDATION_FORMAT', { label: k }, { field: k });
    const excl = 'excl' in b ? parseExcl(b.excl) : null;
    return this.catalog.write(actor, origin, 'settings', async (tx) => {
      const [r] = await tx.select({ rev: COLS.rev }).from(COLS).where(eq(COLS.id, 1)).for('update');
      if (!r) throw fail('NOT_FOUND');
      return { system: null, locked: r };
    }, async (tx, l) => {
      if (l.rev !== rev) throw stale();
      const cur = await this.columns(tx);
      const next = { hideInLogical: (b.hideInLogical as boolean | undefined) ?? cur.hideInLogical, codeTableRegOnly: (b.codeTableRegOnly as boolean | undefined) ?? cur.codeTableRegOnly };
      const nextExcl = excl ?? cur.excl;
      const exclChanged = nextExcl.join() !== cur.excl.join();
      if (next.hideInLogical === cur.hideInLogical && next.codeTableRegOnly === cur.codeTableRegOnly && !exclChanged) return cur;
      await tx.update(COLS).set({ ...next, exclTypes: nextExcl, rev: cur.rev + 1, updatedAt: sql`now()`, updatedBy: actor.id }).where(eq(COLS.id, 1));
      const exText = (xs: readonly SyscolExcludable[]) => (xs.length ? `제외 ${xs.map((x) => ENTITY_TYPE_NAME[x]).join(' · ')}` : '제외 없음');
      const on = (x: typeof next, xs: readonly SyscolExcludable[]) =>
        `논리 모델에 ${x.hideInLogical ? '숨김' : '표시'} · 코드성 테이블(_R) ${x.codeTableRegOnly ? '등록 컬럼만' : '모든 컬럼'}${exclChanged ? ` · ${exText(xs)}` : ''}`;
      await this.catalog.audit(tx, actor, origin, {
        act: SYSCOL_AUDIT.update, target: SYSCOL_TARGET, why: `${on(cur, cur.excl)} → ${on(next, nextExcl)}`, sysCode: null,
        before: { hideInLogical: cur.hideInLogical, codeTableRegOnly: cur.codeTableRegOnly, ...(exclChanged ? { excl: cur.excl } : {}) }, after: { ...next, ...(exclChanged ? { excl: nextExcl } : {}) },
      }, '저장하');
      return this.columns(tx);
    });
  }

  /**
   * [용어로 추가] 후보(BH-settings-051 · T-P5-404) — 사용 중인 표준 용어 가운데 영문 약어가 컬럼명 규칙에 맞는 것(termUsable), q = 이름 · 영문 약어 부분 일치(공백 무시 · 대소문자 무시).
   * 이름 순 SYSCOL_CAND_LIMIT개. type = 도메인의 기본 DBMS 표준 타입(syscolTypeOf), dup = 지금 세트에 같은 컬럼명.
   */
  async listColumnCandidates(actor: Actor, rawQ: unknown): Promise<{ items: SystemColumnCandidateDto[] }> {
    this.gate(actor, '시스템 컬럼 후보 조회');
    const q = parseCandQuery(rawQ);
    const pat = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const rows = await this.db.select({ id: TERM.id, name: TERM.name, abbr: TERM.abbr, status: TERM.status, dName: DOM.name, dataType: DOM.dataType, length: DOM.length, scale: DOM.scale })
      .from(TERM).innerJoin(DOM, eq(DOM.id, TERM.domainId))
      .where(and(eq(TERM.status, 'active'), sql`${TERM.abbr} ~ '^[A-Z][A-Z0-9_]*$'`, sql`char_length(${TERM.abbr}) <= 30`,
        q ? sql`(replace(lower(${TERM.name}), ' ', '') like ${pat} or lower(${TERM.abbr}) like ${pat})` : sql`true`))
      .orderBy(asc(TERM.name), asc(TERM.id)).limit(SYSCOL_CAND_LIMIT);
    const cur = await this.columns(this.db);
    const have = new Set(cur.cols.map((c) => c.name.toUpperCase()));
    const types = await loadLogicalTypes(this.db);
    return {
      items: rows.filter((r) => termUsable(r)).map((r) => ({
        termId: r.id, term: r.name, name: r.abbr, domain: r.dName, type: syscolTypeOf({ name: r.dName, dataType: r.dataType, length: r.length, scale: r.scale }, types), dup: have.has(r.abbr.toUpperCase()),
      })),
    };
  }

  /** 시스템 컬럼 추가(BH-settings-160) — 사전 용어로만 · 바로 저장 · 감사 SYSCOL_AUDIT.add. 판정 순서는 system-columns.ts(F-1658 — 무변경이 먼저) */
  async addColumn(actor: Actor, ifMatch: string | undefined, body: unknown, origin: WriteOrigin): Promise<SystemColumnsDto> {
    this.gate(actor, '시스템 컬럼 추가');
    const rev = parseIfMatch(ifMatch);
    const b = parseAddBody(body);
    return this.catalog.write(actor, origin, 'settings', (tx) => this.lockColumns(tx), async (tx, l) => {
      const [t] = await tx.select({ id: TERM.id, name: TERM.name, abbr: TERM.abbr, status: TERM.status, dName: DOM.name, dataType: DOM.dataType, length: DOM.length, scale: DOM.scale })
        .from(TERM).innerJoin(DOM, eq(DOM.id, TERM.domainId)).where(eq(TERM.id, b.termId));
      if (!t || !termUsable(t)) throw fail('VALIDATION_FORMAT', { label: '표준 용어' }, { field: 'termId', detail: { reason: t ? 'unusable' : 'missing' } });
      const cur = await this.columns(tx);
      const col: SystemColumnDef = { termId: t.id, term: t.name, name: t.abbr, type: syscolTypeOf({ name: t.dName, dataType: t.dataType, length: t.length, scale: t.scale }, await loadLogicalTypes(tx)), req: b.req };
      const plan = planAdd(cur.cols, col, cur.excl);
      if (!syscolWriteGate(plan, l.rev, rev)) return cur;
      await tx.update(COLS).set({ cols: plan.next, rev: cur.rev + 1, updatedAt: sql`now()`, updatedBy: actor.id }).where(eq(COLS.id, 1));
      await this.catalog.audit(tx, actor, origin, {
        act: SYSCOL_AUDIT.add, target: SYSCOL_TARGET, why: `${syscolLine(col)} 추가 — 사전 용어 ${col.termId} · 모든 시스템의 물리 보기에 바로, DDL은 다음 만들기부터`, sysCode: null,
        before: { cols: cur.cols.map((c) => c.name) }, after: { cols: plan.next.map((c) => c.name), added: { ...col } },
      }, '추가하');
      return this.columns(tx);
    });
  }

  /** 시스템 컬럼 빼기(BH-settings-161) — 컬럼명(대소문자 무시) · 바로 저장 · 감사 SYSCOL_AUDIT.remove. 없으면 지금 값(F-1658) */
  async removeColumn(actor: Actor, rawName: string | undefined, ifMatch: string | undefined, origin: WriteOrigin): Promise<SystemColumnsDto> {
    this.gate(actor, '시스템 컬럼 빼기');
    const rev = parseIfMatch(ifMatch);
    const name = parseColName(rawName);
    return this.catalog.write(actor, origin, 'settings', (tx) => this.lockColumns(tx), async (tx, l) => {
      const cur = await this.columns(tx);
      const plan = planRemove(cur.cols, name);
      if (!syscolWriteGate(plan, l.rev, rev)) return cur;
      await tx.update(COLS).set({ cols: plan.next, rev: cur.rev + 1, updatedAt: sql`now()`, updatedBy: actor.id }).where(eq(COLS.id, 1));
      await this.catalog.audit(tx, actor, origin, {
        act: SYSCOL_AUDIT.remove, target: SYSCOL_TARGET, why: `${syscolLine(plan.col)} 빼기 — 증분 DDL에서는 DROP COLUMN(데이터 손실 경고)`, sysCode: null,
        before: { cols: cur.cols.map((c) => c.name), removed: { ...plan.col } }, after: { cols: plan.next.map((c) => c.name) },
      }, '빼');
      return this.columns(tx);
    });
  }

  /**
   * 시스템 컬럼 빼기 되돌리기(BH-settings-161 · T-P5-407 F-1690) — 그 컬럼명의 가장 최근 빼기 감사 기록에서 원래 값 · 위치를 읽어 되살린다(옛 기본 줄 termId null 그대로).
   * 판정 순서(F-1658과 같음): 이미 있으면 지금 값 → 빼기 기록 없음 404 → If-Match 409 → 규칙 400 field cols. 감사 SYSCOL_AUDIT.restore(같은 트랜잭션)
   */
  async restoreColumn(actor: Actor, rawName: string | undefined, ifMatch: string | undefined, origin: WriteOrigin): Promise<SystemColumnsDto> {
    this.gate(actor, '시스템 컬럼 되돌리기');
    const rev = parseIfMatch(ifMatch);
    const name = parseColName(rawName);
    return this.catalog.write(actor, origin, 'settings', (tx) => this.lockColumns(tx), async (tx, l) => {
      const cur = await this.columns(tx);
      if (cur.cols.some((c) => c.name.toUpperCase() === name.toUpperCase())) return cur;
      // 빼기 감사는 시스템 컬럼 대상(SYSCOL_TARGET) · 결과 ok만 — 드문 관리 동작이라 최근 것 하나만 읽는다
      const rows = (await tx.execute(sql`select before from audit.events
        where act = ${SYSCOL_AUDIT.remove} and target = ${SYSCOL_TARGET} and result = 'ok' and upper(before->'removed'->>'name') = upper(${name})
        order by at desc, id desc limit 1`)).rows as Array<{ before: unknown }>;
      const r = rows[0] ? removedFrom(rows[0].before, name) : null;
      if (!r) throw fail('NOT_FOUND');
      const plan = planRestore(cur.cols, r, cur.excl);
      if (!syscolWriteGate(plan, l.rev, rev)) return cur;
      const at = plan.next.indexOf(plan.col);
      await tx.update(COLS).set({ cols: plan.next, rev: cur.rev + 1, updatedAt: sql`now()`, updatedBy: actor.id }).where(eq(COLS.id, 1));
      await this.catalog.audit(tx, actor, origin, {
        act: SYSCOL_AUDIT.restore, target: SYSCOL_TARGET, why: `${syscolLine(plan.col)} 빼기 되돌림 — ${at + 1}번째 자리 · 모든 시스템의 물리 보기에 바로, DDL은 다음 만들기부터`, sysCode: null,
        before: { cols: cur.cols.map((c) => c.name) }, after: { cols: plan.next.map((c) => c.name), restored: { ...plan.col }, at },
      }, '되돌리');
      return this.columns(tx);
    });
  }

  private async lockColumns(tx: DbTx): Promise<{ system: null; locked: { rev: number } }> {
    const [r] = await tx.select({ rev: COLS.rev }).from(COLS).where(eq(COLS.id, 1)).for('update');
    if (!r) throw fail('NOT_FOUND');
    return { system: null, locked: r };
  }
}
