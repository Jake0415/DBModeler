import { Injectable } from '@nestjs/common';
import { and, asc, eq, isNull, ne, sql } from 'drizzle-orm';
import { appendTypeLog, insertAudit, schema, workOfRow, type DbTx, type WorkRow } from '@neodb/db';
import { ROLE_NAME, holdPurgeDate, scopeDeniedDetail, typeAuditAct, type Actor, type AreaLifeState, type ModelerCandidateList, type AuditValues, type Dbms, type LogicalType, type ModelVersionState, type NamingTemplate, type Role, type TypeMap, type WorkReviewStep, type WorkState } from '@neodb/domain';
import { canUser, policyLoosenWhat, defaultTypeMap, defaultTypeRules, denyCodeOf, lookupDenyCode, namingPreview, permOf, systemEditorCount, typeFits, typeRulesError, typeRulesText, visibleSystems, type NamingSample, type PermId, type RulesCtx } from '@neodb/rules';
import { baseCtx } from '../auth/guards.js';
import { InjectDb, type Db } from '../common/db.provider.js';
import { AppError, fail } from '../common/errors.js';
import { loadRulesCtx } from '../approvals/approvals.sql.js';
import { createAdminRequest, notifyPolicyChanged, pendingOf, type PendingAdminRequestDto } from '../org/org-store.js';
import { areaWorkFields } from '../model-versions/area-work.sql.js';
import { areaBads } from '../outputs/area-bad.js';
import { loadLogicalTypes } from '../types/type-rows.js';
import { lockTypeRules } from '../types/types.sql.js';
import { isModelerCandidate, modelerCandidatesOf } from './modeler-candidates.js';
import {
  areaIdOrNull, badFormat, encodeCursor, parseAreaCreate, parseAreaListQuery, parseAreaUpdate, parseIfMatch, parseListQuery, parseNamingPreview, parseSystemCreate,
  parseSystemUpdate, parseTypeMapUpdate, schemaFormatFail, systemCodeOrNull, type ListQuery,
} from './catalog-input.js';

/** 쓰기 요청의 출처 — 감사 IP와 이 요청 세션의 rev(세션이 없으면 null) */
export interface WriteOrigin { ip: string | null; rev: number | null }

const RSV = schema.reservedSystemCodes;
const SYS = schema.systems, AREA = schema.areas, MV = schema.modelVersions, NT = schema.namingTemplates, TM = schema.typeMaps;
const U = schema.users, UR = schema.userRoles, US = schema.userSystems;

/** 응답 모양(계약 조각 System · Area · ModelVersion · SystemTypeMap) */
export interface SystemDto {
  code: string; name: string; description: string; dbms: Dbms; dbmsVersion: string; schema: string;
  naming: NamingTemplate; namingRef: { id: string; ver: number }; finalModel: boolean; rev: number;
  /** 이 시스템을 편집할 수 있는 활성 계정 수(F-728 · BH-system-014) — 지금 DB의 계정으로 @neodb/rules systemEditorCount */
  editorCount: number;
}
/** work = 작성 상태 기록(없으면 null — 계약 조각 model-work WorkVersionFields) */
export interface ModelVersionDto { ver: number; state: ModelVersionState; baseVer: number | null; rev: number; work: WorkState | null }
/** tables · ownerName · reviewStep · submittedAt = 영역 읽기 칸(WorkAreaFields — tables만 호출자 열람 기준) */
export interface AreaDto {
  id: string; systemCode: string; name: string; description: string; owner: string | null; off: boolean; rev: number; version: ModelVersionDto;
  tables: number; ownerName: string | null; reviewStep: WorkReviewStep | null; submittedAt: string | null;
  /** 진행 중 확정 신청 문서 id — review이고 호출자가 그 문서를 볼 수 있을 때만(BH-system-076) */
  reviewDocId?: string;
  /** 목록을 ?bad=true로 물었을 때만 — 미준수 수(준수율 조회와 같은 값). 볼 수 있는 모델이 없으면 칸 없음 */
  bad?: number;
  /** areasCreate 201에만 — 만든 직후 이 시스템을 편집할 수 있는 활성 계정이 없음(BH-system-014) */
  noEditor?: boolean;
  /** areasGet에만 — 영역 수명 상태(T-P6-405 · D-190 — 보관 중 영역도 조회 범위 안이면 읽는다) */
  lifeState?: AreaLifeState;
  /** areasGet에만 — lifeState deleted일 때 영구 삭제 예정일(KST YYYY-MM-DD), 아니면 null */
  purgeDate?: string | null;
}
export interface TypeMapDto { systemCode: string; dbms: Dbms; types: Array<Omit<LogicalType, 'phys' | 'description' | 'dbms'> & { dbms: string | null }>; rules: TypeMap; rev: number }

/** 시스템마다 고친 명명 템플릿의 판 id(바꾸면 새 판 — §13.7). 등록 때는 기관 기본 판(default · 1)을 가리킨다 */
export const systemTemplateId = (code: string) => `sys-${code}`;

const SYS_COLS = {
  code: SYS.code, name: SYS.name, description: SYS.description, dbms: SYS.dbms, dbmsVersion: SYS.dbmsVersion, schemaName: SYS.schemaName,
  finalModel: SYS.finalModel, rev: SYS.rev, tid: SYS.namingTemplateId, tver: SYS.namingTemplateVer,
  table: NT.tablePattern, pk: NT.pkPattern, fk: NT.fkPattern, index: NT.indexPattern,
};
export type SysRow = { code: string; name: string; description: string; dbms: Dbms; dbmsVersion: string; schemaName: string; finalModel: boolean; rev: number; tid: string; tver: number; table: string; pk: string; fk: string; index: string };
export const toSystem = (r: SysRow, editorCount: number): SystemDto => ({
  code: r.code, name: r.name, description: r.description, dbms: r.dbms, dbmsVersion: r.dbmsVersion, schema: r.schemaName,
  naming: { table: r.table, pk: r.pk, fk: r.fk, index: r.index }, namingRef: { id: r.tid, ver: r.tver }, finalModel: r.finalModel, rev: r.rev, editorCount,
});

/** 영역의 현재 버전 — 확정 안 된 버전, 없으면 마지막 확정 버전(조각 areasGet) */
interface CurVer { ver: number; state: ModelVersionState; baseVer: number | null; rev: number; snapshotId: string | null; workSt: WorkRow['workSt']; workRev: number; workStartAt: string | null; workDoneAt: string | null; workDoneBy: string | null }
const CUR_VER = sql<CurVer>`(select json_build_object('ver', v.ver, 'state', v.state, 'baseVer', v.base_ver, 'rev', v.rev, 'snapshotId', v.snapshot_id,
    'workSt', v.work_st, 'workRev', v.work_rev, 'workStartAt', v.work_start_at, 'workDoneAt', v.work_done_at, 'workDoneBy', v.work_done_by)
  from ${MV} v where v.area_id = ${AREA.id} order by (v.state <> 'confirmed') desc, v.ver desc limit 1)`;
const AREA_COLS = { id: AREA.id, systemCode: AREA.systemCode, name: AREA.name, description: AREA.description, owner: AREA.owner, off: AREA.off, rev: AREA.rev, version: CUR_VER, deletedAt: AREA.deletedAt, purgeAt: AREA.purgeAt };
/** deletedAt · purgeAt은 수명 상태 계산용 — 응답에는 싣지 않는다(areasOut이 뺀다) */
type AreaRow = { id: string; systemCode: string; name: string; description: string; owner: string | null; off: boolean; rev: number; version: CurVer; deletedAt: Date | null; purgeAt: Date | null };
/** 영역 수명 상태(T-P6-405 · D-190 — @neodb/rules areaLifeState와 같은 판정: 삭제 보관 > 사용 중지 > 사용) */
const lifeOf = (r: AreaRow): { lifeState: AreaLifeState; purgeDate: string | null } =>
  r.deletedAt ? { lifeState: 'deleted', purgeDate: holdPurgeDate(r.purgeAt) } : { lifeState: r.off ? 'off' : 'live', purgeDate: null };
const day = (s: string | null) => (s ? new Date(s) : null);
/** 버전 칸 — 작성 상태는 @neodb/db workOfRow(기록 없음 = null) */
export const toVersion = (v: CurVer): ModelVersionDto => ({
  ver: Number(v.ver), state: v.state, baseVer: v.baseVer, rev: Number(v.rev),
  work: workOfRow({ ver: Number(v.ver), workSt: v.workSt, workRev: Number(v.workRev), workStartAt: day(v.workStartAt), workDoneAt: day(v.workDoneAt), workDoneBy: v.workDoneBy }),
});

/** 이름 순 — DB 정렬 규칙(en_US.utf8 등)과 상관없이 한국어 순서로(목록은 걸러 낸 뒤 앱에서 자른다) */
const KO = new Intl.Collator('ko');
const byName = (a: { name: string }, b: { name: string }) => KO.compare(a.name, b.name);

const notFound = () => fail('NOT_FOUND');
const stale = () => fail('CONFLICT_STALE_REVISION');
/** 영구 삭제해 예약된 코드로 등록(BH-settings-153 — 목업 settings.html 329줄 문구). catalogCreateSystem의 계약 x-errors 안(409 CONFLICT_DUPLICATE field code) · detail.reason code_reserved */
export const codeReserved = () => new AppError(409, 'CONFLICT_DUPLICATE', '영구 삭제한 시스템의 코드입니다 — 다시 쓰려면 Admin이 [영구 삭제한 시스템 코드]에서 예약을 먼저 풉니다', 'code', { reason: 'code_reserved' });
const duplicate = (field: 'code' | 'name') => fail('CONFLICT_DUPLICATE', { label: field === 'code' ? '시스템 코드' : '이름' }, { field });

function uniqueViolation(e: unknown): string | null {
  let c: unknown = e;
  for (let i = 0; i < 4 && c && typeof c === 'object'; i++) {
    const o = c as { code?: unknown; constraint?: unknown; cause?: unknown };
    if (o.code === '23505') return typeof o.constraint === 'string' ? o.constraint : '';
    c = o.cause;
  }
  return null;
}

/** 실행자 · 담당 후보를 DB에서(사용자 · 역할 · 담당 시스템 한 문장 — session.service actorOf와 같은 모양) */
/**
 * 시스템 → 편집할 수 있는 활성 계정 수(BH-system-014 · 목업 system.html 141 ma-go) — 지금 DB의 계정마다 @neodb/rules systemEditorCount(canUser(model.edit, { system })):
 * 사용 중지 · 기한 지남은 canUser가 거른다. 영역 담당 범위(biz 할당)와 상관없이 시스템 범위로 본다(계약 catalog System.editorCount · Area.noEditor). 계정은 한 번만 읽는다.
 */
export async function editorCounter(db: Db | DbTx): Promise<(system: string) => number> {
  const { ctx, users } = await loadRulesCtx(db);
  const all = [...users.values()];
  return (system) => systemEditorCount(ctx, all, system);
}

async function loadActor(db: Db | DbTx, id: string): Promise<(Actor & { sessRev: number }) | null> {
  const [r] = await db.select({
    u: U,
    roles: sql<Role[]>`coalesce((select array_agg(r.role) from ${UR} r where r.user_id = ${U.id}), '{}')`,
    systems: sql<string[]>`coalesce((select array_agg(y.system_code) from ${US} y where y.user_id = ${U.id}), '{}')`,
  }).from(U).where(eq(U.id, id));
  if (!r) return null;
  const u = r.u;
  return { id: u.id, name: u.name, roles: r.roles, systems: r.systems, status: u.status, kind: u.kind, until: u.until ?? undefined, viewScope: u.viewScope ?? undefined, pwTemp: u.pwTemp, sessRev: u.sessRev };
}

/**
 * catalog(T-P2-404) — 시스템 · 업무 영역 · 명명 템플릿 · 시스템 타입 매핑.
 * 권한은 두 번: 컨트롤러 가드(@Can — 대상 없이) + 여기서 실행 직전 대상 시스템까지(denyCodeOf · lookupDenyCode — 범위 밖 403 FORBIDDEN_SCOPE · 범위 안 없음 404).
 * 쓰기는 트랜잭션 안에서 업무 잠금을 얻은 뒤 실행자를 DB에서 다시 읽어 같은 판정(그사이 권한 회수 → 403 FORBIDDEN_STALE_PERMISSION, 세션 rev 바뀜 → 401 SESSION_REVOKED).
 * 감사는 업무 변경과 같은 트랜잭션(§13.5) — 감사 쓰기가 실패하면 전부 되돌리고 500 SERVER_AUDIT_FAILED.
 */
@Injectable()
export class CatalogService {
  constructor(@InjectDb() private readonly db: Db) {}

  // ---- 판정

  ctx(areaSystem: Record<string, string> = {}): RulesCtx {
    return { ...baseCtx(), systemOfArea: (a) => areaSystem[a] ?? null };
  }

  /** 거부 코드 → 오류(FORBIDDEN 문구는 가드와 같은 결 — 조치 이름) */
  deny(code: 'FORBIDDEN' | 'FORBIDDEN_SCOPE' | 'NOT_FOUND', action: string, pid: PermId, askedSystem?: string | null): AppError {
    if (code === 'NOT_FOUND') return notFound();
    // 범위 거부 detail.systemCode(D-123 ⑤ · F-1297) — 요청 경로에 넣은 시스템 코드 그대로만(있는 · 없는 시스템 같은 모양, 영역 거부는 칸 없음)
    if (code === 'FORBIDDEN_SCOPE') { const detail = scopeDeniedDetail(askedSystem); return fail('FORBIDDEN_SCOPE', { action }, detail ? { detail } : {}); }
    const who = permOf(pid).roles.filter((r) => r !== '*').map((r) => ROLE_NAME[r as keyof typeof ROLE_NAME]).join(' · ') || '사용 중인 계정';
    return fail('FORBIDDEN', { roles: who, action }, { detail: { perm: pid } });
  }

  /** 직접 조회 · 대상 시스템이 있는 쓰기 — 대상이 없어도 권한 먼저(lookupDenyCode). code = null(형식 틀림)은 없는 시스템 */
  private async systemGate(actor: Actor, pid: PermId, code: string | null, action: string, tx: Db | DbTx = this.db): Promise<string> {
    const exists = code !== null && (await tx.select({ c: SYS.code }).from(SYS).where(and(eq(SYS.code, code), isNull(SYS.deletedAt)))).length > 0;
    const d = lookupDenyCode(this.ctx(), actor, pid, { system: code ?? '' }, exists);
    if (d) throw this.deny(d, action, pid, code);
    return code!;
  }

  /** 영역 직접 조회 · 쓰기 — 없는 영역은 소속 시스템을 몰라 담당 범위 계정에게는 범위 밖(lookupDenyCode 규칙) */
  /** held = 삭제(30일 보관) 영역도 대상으로(T-P6-405 · D-190 — 조회 areasGet만. 쓰기 게이트는 지금처럼 404) */
  private async areaGate(actor: Actor, pid: PermId, rawId: string, action: string, tx: Db | DbTx = this.db, held = false): Promise<{ id: string; systemCode: string }> {
    const id = areaIdOrNull(rawId);
    const [row] = id ? await tx.select({ id: AREA.id, systemCode: AREA.systemCode }).from(AREA).where(held ? eq(AREA.id, id) : and(eq(AREA.id, id), isNull(AREA.deletedAt))) : [];
    const ctx = this.ctx(row ? { [row.id]: row.systemCode } : {});
    const d = lookupDenyCode(ctx, actor, pid, { area: id ?? rawId }, !!row);
    if (d) throw this.deny(d, action, pid);
    return row!;
  }

  /**
   * 쓰기 트랜잭션 — ① lock: 업무 잠금(권고 잠금 · 대상 행 FOR UPDATE)을 먼저 얻고 대상 시스템을 알려 준다 →
   * ② 잠금을 얻은 **뒤** 실행자를 DB에서 다시 읽어 같은 권한 · 대상으로 판정(TP2404-02 — 잠금 대기 중 회수 · 중지 · 기한 · 세션 회수) →
   * ③ fn: 쓰기. 고유 제약 위반(경합)은 409로, 그 밖의 오류는 그대로.
   */
  async write<L, T>(
    actor: Actor, origin: WriteOrigin, pid: PermId,
    lock: (tx: DbTx) => Promise<{ system: string | null; locked: L }>, fn: (tx: DbTx, locked: L) => Promise<T>, dup?: (constraint: string) => AppError,
  ): Promise<T> {
    try {
      return await this.db.transaction(async (tx) => {
        const { system, locked } = await lock(tx);
        await this.recheckActor(tx, actor, origin, pid, system);
        return fn(tx, locked);
      });
    } catch (e) {
      if (e instanceof AppError) throw e;
      const c = uniqueViolation(e);
      if (c !== null && dup) throw dup(c);
      throw e;
    }
  }

  /**
   * 실행 직전 재검사(같은 트랜잭션) — 실행자 사용자 행을 FOR SHARE로 잠근 뒤(회수 · 중지는 sess_rev를 올리는 UPDATE라 이 트랜잭션이 끝날 때까지 기다린다)
   * 새 문장으로 다시 읽는다(READ COMMITTED — 잠금 대기 중 커밋된 회수가 보인다). 세션 rev가 다르면 401 SESSION_REVOKED, 권한 · 범위가 없으면 403 FORBIDDEN_STALE_PERMISSION.
   */
  private async recheckActor(tx: DbTx, actor: Actor, origin: WriteOrigin, pid: PermId, system: string | null): Promise<void> {
    await tx.select({ id: U.id }).from(U).where(eq(U.id, actor.id)).for('share');
    const fresh = await loadActor(tx, actor.id);
    if (!fresh || origin.rev === null || fresh.sessRev !== origin.rev) throw fail('SESSION_REVOKED', undefined, { detail: { reason: 'stale' } });
    if (!canUser(this.ctx(), fresh, pid, system ? { system } : undefined)) throw fail('FORBIDDEN_STALE_PERMISSION');
  }

  /**
   * 시스템 단위 업무 잠금 — 대상 시스템 행을 FOR NO KEY UPDATE로 잠근다(같은 시스템의 영역 만들기 · 타입 매핑 수정 · 시스템 정보 수정끼리 직렬화,
   * 다른 표의 외래 키 검사(KEY SHARE)는 막지 않음). 실행자 재검사 · 어떤 INSERT · UPDATE보다 먼저 부른다(TP2404-R1-01 · 02). 없으면 404.
   */
  private async lockSystem(tx: DbTx, code: string, liveOnly: boolean): Promise<{ dbms: string; off: boolean }> {
    const [s] = await tx.select({ dbms: SYS.dbms, off: SYS.off }).from(SYS)
      .where(liveOnly ? and(eq(SYS.code, code), isNull(SYS.deletedAt)) : eq(SYS.code, code)).for('no key update');
    if (!s) throw notFound();
    return s;
  }

  async audit(tx: DbTx, actor: Actor, origin: WriteOrigin, a: { act: string; target: string; why: string; sysCode: string | null; kind?: 'admin' | 'work'; before?: AuditValues | null; after?: AuditValues | null }, verb: string) {
    try {
      await insertAudit(tx, { actor: { id: actor.id, name: actor.name }, ip: origin.ip, kind: a.kind ?? 'admin', act: a.act, target: a.target, why: a.why, sysCode: a.sysCode, before: a.before ?? null, after: a.after ?? null });
    } catch {
      throw fail('SERVER_AUDIT_FAILED', { verb });
    }
  }

  // ---- 시스템

  sysQuery(db: Db | DbTx) {
    return db.select(SYS_COLS).from(SYS).innerJoin(NT, and(eq(NT.id, SYS.namingTemplateId), eq(NT.ver, SYS.namingTemplateVer)));
  }
  private async findSystem(db: Db | DbTx, code: string): Promise<SystemDto> {
    const [r] = await this.sysQuery(db).where(and(eq(SYS.code, code), isNull(SYS.deletedAt)));
    if (!r) throw notFound();
    return toSystem(r as SysRow, (await editorCounter(db))(code));
  }

  /**
   * 시스템 목록 — 조회 범위 안 시스템만(visibleSystems — 범위 밖은 403이 아니라 빠진다, R-11).
   * 정렬: 담당 시스템 먼저 → 이름(한국어 순) → 코드(R-18 — 첫 화면이 담당 시스템을 고르게, D-034 — 조각 정렬 문구도 이 순서). 시스템 수는 적어 걸러 낸 뒤 자른다(cursor = 마지막 코드 — 정렬 전체에서 그 다음부터라 쪽 경계에서 빠짐 · 겹침 없음).
   */
  async listSystems(actor: Actor, raw: Record<string, unknown>): Promise<{ items: SystemDto[]; nextCursor: string | null }> {
    const d = denyCodeOf(this.ctx(), actor, 'model.view');
    if (d) throw this.deny(d, '시스템 조회', 'model.view');
    const q = parseListQuery(raw);
    const editors = await editorCounter(this.db);
    const rows = (await this.sysQuery(this.db).where(and(isNull(SYS.deletedAt), eq(SYS.off, false))).orderBy(asc(SYS.name), asc(SYS.code))).map((r) => toSystem(r as SysRow, editors(r.code)));
    const vis = new Set(visibleSystems(this.ctx(), actor, 'model.view', rows.map((r) => r.code)));
    const mine = new Set(actor.systems);
    const sorted = rows.filter((r) => vis.has(r.code)).sort((a, b) => Number(mine.has(b.code)) - Number(mine.has(a.code)) || byName(a, b) || (a.code < b.code ? -1 : 1));
    return page(sorted, q, (r) => r.code);
  }

  async getSystem(actor: Actor, rawCode: string): Promise<SystemDto> {
    const code = await this.systemGate(actor, 'model.view', systemCodeOrNull(rawCode), '시스템 조회');
    return this.findSystem(this.db, code);
  }

  /**
   * 시스템 등록(settings · Admin) — 코드 형식 · 이름/코드 서로 겹침(settings.html 328 · 355줄 — 409 CONFLICT_DUPLICATE field) ·
   * 같은 트랜잭션에서 그 DBMS의 기본 타입 매핑(rules.defaultTypeMap — BH-settings-064) + 감사 ‘시스템 등록’.
   * 같은 코드(삭제 보관 중 · 사용 중지 포함)는 기본 키로 막힌다. 영구 삭제 코드 예약은 범위 밖(뒤 단계).
   */
  async createSystem(actor: Actor, body: unknown, origin: WriteOrigin): Promise<SystemDto> {
    const d = denyCodeOf(this.ctx(), actor, 'settings');
    if (d) throw this.deny(d, '시스템 등록', 'settings');
    const s = parseSystemCreate(body);
    return this.write(actor, origin, 'settings', async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('catalog.systems'))`);
      await lockTypeRules(tx); // 기본 매핑을 만드는 동안 타입이 바뀌지 않게(T-P3-402)
      return { system: null, locked: null };
    }, async (tx) => {
      await this.assertSystemUnique(tx, { code: s.code, name: s.name });
      // 영구 삭제한 시스템 코드(예약)는 다시 등록하지 못한다(BH-settings-148 · 153 — 예약 풀기와 같은 잠금 catalog.systems 안에서 본다)
      if ((await tx.select({ c: RSV.code }).from(RSV).where(eq(RSV.code, s.code))).length) throw codeReserved();
      await tx.insert(SYS).values({ code: s.code, name: s.name, description: s.description, dbms: s.dbms, dbmsVersion: s.dbmsVersion, schemaName: s.schema, finalModel: s.finalModel, createdBy: actor.id });
      const types = await loadLogicalTypes(tx);
      await tx.insert(TM).values({ systemCode: s.code, rules: defaultTypeMap(s.dbms, types), updatedBy: actor.id });
      const db = `${s.dbms} ${s.dbmsVersion}`.trim();
      await this.audit(tx, actor, origin, {
        act: '시스템 등록', target: `${s.name} (${s.code})`, why: `${db} · 스키마 ${s.schema} — DBMS는 바꿀 수 없음 · ${s.dbms} 기본 타입 매핑`, sysCode: s.code,
        before: null, after: { code: s.code, name: s.name, description: s.description, dbms: s.dbms, dbmsVersion: s.dbmsVersion, schema: s.schema, finalModel: s.finalModel },
      }, '등록하');
      return this.findSystem(tx, s.code);
    }, (c) => duplicate(c === 'systems_live_name_uq' ? 'name' : 'code'));
  }

  /** 이름 · 코드 겹침(목업 sr-go · si-go) — 코드 = 다른 시스템 코드(삭제 보관 포함) · 다른 시스템 이름, 이름 = 살아 있는 다른 시스템 이름 · 다른 시스템 코드 */
  private async assertSystemUnique(tx: DbTx, o: { code?: string; name?: string; except?: string }) {
    const other = o.except ? ne(SYS.code, o.except) : undefined;
    if (o.code !== undefined) {
      if ((await tx.select({ c: SYS.code }).from(SYS).where(eq(SYS.code, o.code))).length) throw duplicate('code');
      if ((await tx.select({ c: SYS.code }).from(SYS).where(and(eq(SYS.name, o.code), other))).length) throw duplicate('code');
    }
    if (o.name !== undefined) {
      if ((await tx.select({ c: SYS.code }).from(SYS).where(and(eq(SYS.name, o.name), isNull(SYS.deletedAt), other))).length) throw duplicate('name');
      if ((await tx.select({ c: SYS.code }).from(SYS).where(and(eq(SYS.code, o.name), other))).length) throw duplicate('name');
    }
  }

  /**
   * 시스템 정보 · 명명 템플릿 · 모델 확정 최종 승인 칸 수정(settings) — If-Match rev, 본문 dbms 400(parseSystemUpdate).
   * 바뀐 것이 없으면 저장 · 감사 없이 지금 값. 명명 템플릿을 바꾸면 그 시스템 판 id(sys-코드)의 새 판(행은 바꾸지 않는다).
   * 감사(같은 트랜잭션): 정보 ‘시스템 정보 수정’ · 명명 ‘설정 변경 — 명명 템플릿’ · 최종 승인 칸 ‘설정 변경 — 결재선’(전 → 후).
   * **최종 승인 끄기(true → false — 느슨해지는 변경)는 두 사람 확인(R-01 · F-322 · T-P4-102)**: 그 칸만 떼어 관리 변경 확인 요청(org createAdminRequest,
   * policy_loosen, before { finalModel: { 코드: true } } · after { 코드: false }, 사유 why 필수 — 없으면 400 field why)으로 만들고 나머지 칸은 바로 저장한다(켜기는 바로).
   * 확인할 기관 담당자(나 말고)가 없으면 409 no_confirmer · 같은 칸 대기 요청이 있으면 409 pending_exists — 둘 다 트랜잭션 전체를 되돌린다. 응답 adminRequest.
   */
  async updateSystem(actor: Actor, rawCode: string, ifMatch: string | undefined, body: unknown, origin: WriteOrigin): Promise<SystemDto & { adminRequest: PendingAdminRequestDto | null }> {
    const code = await this.systemGate(actor, 'settings', systemCodeOrNull(rawCode), '시스템 정보 수정');
    const rev = parseIfMatch(ifMatch);
    const p = parseSystemUpdate(body);
    const why = (s: string) => (p.why ? `${s} — ${p.why}` : s);
    let adminRequest: PendingAdminRequestDto | null = null;
    const saved = await this.write(actor, origin, 'settings', async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('catalog.systems'))`);
      const [locked] = await tx.select({ rev: SYS.rev }).from(SYS).where(and(eq(SYS.code, code), isNull(SYS.deletedAt))).for('update');
      if (!locked) throw notFound();
      return { system: code, locked };
    }, async (tx, locked) => {
      if (locked.rev !== rev) throw stale();
      const cur = await this.findSystem(tx, code);
      // F-415 — 바꾸는 스키마도 시스템의 지금 DBMS 식별자 규칙으로(등록과 같은 판정)
      if (p.schema !== undefined && p.schema !== cur.schema) {
        const bad = schemaFormatFail(p.schema, cur.dbms);
        if (bad) throw bad;
      }
      const info = { name: p.name ?? cur.name, description: p.description ?? cur.description, dbmsVersion: p.dbmsVersion ?? cur.dbmsVersion, schema: p.schema ?? cur.schema };
      const infoChanged = info.name !== cur.name || info.description !== cur.description || info.dbmsVersion !== cur.dbmsVersion || info.schema !== cur.schema;
      const namingChanged = !!p.naming && (Object.keys(p.naming) as (keyof NamingTemplate)[]).some((k) => p.naming![k] !== cur.naming[k]);
      // 끄기(true → false)는 느슨해지는 변경 — 바로 바꾸지 않고 확인 요청으로(R-01 · F-322). 켜기는 바로
      const loosen = p.finalModel === false && cur.finalModel === true;
      if (loosen && !p.why) throw fail('VALIDATION_REQUIRED_INPUT', { label: '사유' }, { field: 'why' });
      const finalChanged = !loosen && p.finalModel !== undefined && p.finalModel !== cur.finalModel;
      if (!infoChanged && !namingChanged && !finalChanged && !loosen) return cur;
      if (info.name !== cur.name) await this.assertSystemUnique(tx, { name: info.name, except: code });
      const set: Partial<typeof SYS.$inferInsert> = { name: info.name, description: info.description, dbmsVersion: info.dbmsVersion, schemaName: info.schema, rev: cur.rev + (infoChanged || namingChanged || finalChanged ? 1 : 0) };
      if (finalChanged) set.finalModel = p.finalModel!;
      if (namingChanged) {
        const tid = systemTemplateId(code);
        const [m] = await tx.select({ v: sql<number>`coalesce(max(${NT.ver}), 0)::int` }).from(NT).where(eq(NT.id, tid));
        const ver = m!.v + 1;
        const n = p.naming!;
        await tx.insert(NT).values({ id: tid, ver, tablePattern: n.table, pkPattern: n.pk, fkPattern: n.fk, indexPattern: n.index, createdBy: actor.id });
        set.namingTemplateId = tid;
        set.namingTemplateVer = ver;
      }
      if (infoChanged || namingChanged || finalChanged) await tx.update(SYS).set(set).where(eq(SYS.code, code));
      const target = `${info.name} (${code})`;
      if (infoChanged) {
        const line = (x: { name: string; dbmsVersion: string; schema: string; description: string }) => `${x.name} · ${`${cur.dbms} ${x.dbmsVersion}`.trim()} · ${x.schema} · ${x.description}`;
        await this.audit(tx, actor, origin, {
          act: '시스템 정보 수정', target, why: why(`${line(cur)} → ${line(info)}`), sysCode: code,
          before: { name: cur.name, description: cur.description, dbmsVersion: cur.dbmsVersion, schema: cur.schema }, after: { ...info },
        }, '저장하');
      }
      if (namingChanged) {
        await this.audit(tx, actor, origin, {
          act: '설정 변경 — 명명 템플릿', target, why: why(`${cur.namingRef.id} 판 ${cur.namingRef.ver} → ${set.namingTemplateId} 판 ${set.namingTemplateVer}`), sysCode: code,
          before: { ...cur.naming }, after: { ...p.naming! },
        }, '저장하');
      }
      if (finalChanged) {
        const on = (b: boolean) => (b ? '모델 확정 최종 승인 사용' : '모델 확정 최종 승인 안 함');
        await this.audit(tx, actor, origin, {
          act: '설정 변경 — 결재선', target, why: why(`${on(cur.finalModel)} → ${on(p.finalModel!)} · 다음 신청부터 결재선이 바뀝니다 · 진행 중 문서는 신청 때 결재선 그대로`), sysCode: code,
          before: { finalModel: cur.finalModel }, after: { finalModel: p.finalModel! },
        }, '저장하');
        // 다른 기관 담당자에게 ‘결재 정책이 바뀌었습니다’(BH-settings-039 · 목업 501 ‘결재선: … 모델 최종 승인 (이름) 켬’)
        const { ctx } = await loadRulesCtx(tx);
        await notifyPolicyChanged(tx, ctx, actor.id, `sys-final:${code}:${set.rev}`, [`결재선: 모델 최종 승인 ${info.name} ${p.finalModel ? '켬' : '끔'}`]);
      }
      if (loosen) {
        const { ctx, users } = await loadRulesCtx(tx);
        const { row } = await createAdminRequest(tx, ctx, users.get(actor.id) ?? actor, origin, {
          kind: 'policy_loosen', target: null, title: `결재 정책 — ${policyLoosenWhat({ before: { finalModel: { [code]: true } }, after: { finalModel: { [code]: false } } }, { [code]: info.name })}`,
          why: p.why!, before: { finalModel: { [code]: true } }, after: { finalModel: { [code]: false } }, action: '저장',
        });
        adminRequest = pendingOf(row);
      }
      return this.findSystem(tx, code);
    }, (c) => duplicate(c === 'systems_name_code_uq' || c === 'systems_live_name_uq' ? 'name' : 'code'));
    return { ...saved, adminRequest };
  }

  /** 명명 미리보기 — 지금 템플릿(전) · 보낸 템플릿(후) 이름 목록 · 길이 경고(warn). 저장 없음. 표본이 없으면 이 시스템 영역 이름으로 고른다 */
  async previewNaming(actor: Actor, rawCode: string, body: unknown): Promise<{ dbms: Dbms; before: NamingTemplate; after: NamingTemplate; rows: ReturnType<typeof namingPreview> }> {
    const code = await this.systemGate(actor, 'model.view', systemCodeOrNull(rawCode), '명명 미리보기');
    const p = parseNamingPreview(body);
    const cur = await this.findSystem(this.db, code);
    const samples: NamingSample[] = p.samples ?? DEFAULT_SAMPLES;
    return { dbms: cur.dbms, before: cur.naming, after: p.template, rows: namingPreview(cur.naming, p.template, samples, cur.dbms) };
  }

  // ---- 업무 영역

  async listAreas(actor: Actor, rawCode: string, raw: Record<string, unknown>): Promise<{ items: AreaDto[]; nextCursor: string | null }> {
    const code = await this.systemGate(actor, 'model.view', systemCodeOrNull(rawCode), '업무 영역 조회');
    const q = parseAreaListQuery(raw);
    const rows = ((await this.db.select(AREA_COLS).from(AREA).where(and(eq(AREA.systemCode, code), isNull(AREA.deletedAt)))) as AreaRow[])
      .sort((a, b) => byName(a, b) || (a.id < b.id ? -1 : 1));
    // 읽기 칸은 이 쪽(page)에 실리는 영역만 묶어 읽는다
    const pg = page(rows, q, (r) => r.id);
    const items = await this.areasOut(this.db, actor, pg.items);
    if (!q.bad) return { items, nextCursor: pg.nextCursor };
    // tables · bad는 같은 읽기(한 스냅샷 · 같은 기준 사본)에서 — 따로 읽으면 그 사이 바뀐 판을 섞을 수 있다(TP3052-03)
    const bads = await areaBads(this.db, actor, items);
    return { items: items.map((a) => { const x = bads.get(a.id); return x ? { ...a, tables: x.tables, bad: x.bad } : a; }), nextCursor: pg.nextCursor };
  }

  async getArea(actor: Actor, rawId: string): Promise<AreaDto> {
    const a = await this.areaGate(actor, 'model.view', rawId, '업무 영역 조회', this.db, true);
    return this.findArea(this.db, actor, a.id, { held: true });
  }

  /**
   * 담당 모델러 후보(areasListModelerCandidates · F-737) — 대상 판정은 areasGet과 같은 순서(lookupDenyCode(area.info) — 역할 없음 · 중지 · 기한 403,
   * 범위 밖 403 FORBIDDEN_SCOPE, 범위 안 없음 404, Admin은 adminAll로 전체 범위). 후보 = modelerCandidatesOf(사용자 전체, 영역 시스템).
   */
  async modelerCandidates(actor: Actor, rawId: string): Promise<ModelerCandidateList> {
    const a = await this.areaGate(actor, 'area.info', rawId, '담당 모델러 후보 조회');
    const { ctx, users } = await loadRulesCtx(this.db);
    const orgs = new Map((await this.db.select({ id: U.id, org: U.org }).from(U)).map((r) => [r.id, r.org]));
    return modelerCandidatesOf(ctx, [...users.values()].map((u) => ({ ...u, org: orgs.get(u.id) ?? '' })), a.systemCode);
  }

  /**
   * 영역 만들기 멱등 재생 본문(F-724 · T-P3-005) — 저장된 201 본문의 영역 칸은 그대로, 모델에서 나온 칸(tables · ownerName · reviewStep · submittedAt · reviewDocId ·
   * 작성 상태)은 지금 호출자의 model.view 판정(areasOut과 같은 areaWorkFields)으로 다시. 영역 행이 지워졌으면 저장된 값으로 판정한다(볼 수 없으면 가린다).
   */
  async replayArea(actor: Actor, body: unknown): Promise<unknown> {
    const b = body as AreaDto | null;
    if (!b || typeof b !== 'object' || typeof b.id !== 'string' || !b.version) return body;
    const [r] = await this.db.select(AREA_COLS).from(AREA).where(eq(AREA.id, b.id));
    const cur = r as AreaRow | undefined;
    const version = cur ? { ver: Number(cur.version.ver), state: cur.version.state, snapshotId: cur.version.snapshotId } : { ver: b.version.ver, state: b.version.state, snapshotId: null };
    const { visible, ...x } = (await areaWorkFields(this.db, actor, [{ id: b.id, owner: cur ? cur.owner : b.owner, version }])).get(b.id)!;
    const { reviewDocId: _drop, ...rest } = b;
    return { ...rest, ...x, version: visible ? b.version : { ...b.version, work: null } };
  }

  /** o.held = 삭제 보관 영역도 읽고 수명 상태(lifeState · purgeDate)를 싣는다 — areasGet만(T-P6-405) */
  private async findArea(db: Db | DbTx, actor: Actor, id: string, o: { held?: boolean } = {}): Promise<AreaDto> {
    const [r] = await db.select(AREA_COLS).from(AREA).where(o.held ? eq(AREA.id, id) : and(eq(AREA.id, id), isNull(AREA.deletedAt)));
    if (!r) throw notFound();
    const [out] = await this.areasOut(db, actor, [r as AreaRow]);
    return o.held ? { ...out!, ...lifeOf(r as AreaRow) } : out!;
  }

  /**
   * 영역 행 → 응답 — 버전 칸(work) + 읽기 칸(tables · ownerName · reviewStep · submittedAt). 목록 · 한 건 · 만들기 · 정보 고치기(바뀐 것 없음 포함)가 모두 이 함수를 지나고,
   * 모델에서 나온 칸은 model-versions areaWorkFields 한 곳이 호출자의 model.view 범위를 확인한 뒤에만 채운다(TPG6F12B-01 — 영역 수와 상관없이 묶어 읽음).
   */
  private async areasOut(db: Db | DbTx, actor: Actor, rows: readonly AreaRow[]): Promise<AreaDto[]> {
    const extra = await areaWorkFields(db, actor, rows.map((r) => ({ id: r.id, owner: r.owner, version: { ver: Number(r.version.ver), state: r.version.state, snapshotId: r.version.snapshotId } })));
    return rows.map(({ deletedAt: _d, purgeAt: _p, ...r }) => {
      const { visible, ...x } = extra.get(r.id)!;
      const version = toVersion(r.version);
      // 모델을 볼 수 없는 호출자(조회 범위 밖 Admin의 만들기 · 고치기 응답)에게는 작성 상태 기록도 싣지 않는다
      return { ...r, version: visible ? version : { ...version, work: null }, ...x };
    });
  }

  /** 담당 자격(목업 BH-system-027 ‘이 시스템을 편집할 수 있는 사용자’) — 후보 API와 같은 판정(isModelerCandidate — 중지 · 기한 · model.edit · 담당 범위, F-737). 아니면 400 field owner */
  private async assertOwner(tx: DbTx, owner: string | null, system: string) {
    if (owner === null) return;
    const u = await loadActor(tx, owner);
    if (!isModelerCandidate(this.ctx(), u ?? undefined, system)) throw badFormat('owner', '이 시스템을 편집할 수 있는 사용자만 담당으로 정할 수 있습니다');
  }

  /** 멱등 키 재생 · 차지 전 대상 범위 검사(TP2011-01) — createArea 첫 단계와 같은 판정(범위 밖 403 FORBIDDEN_SCOPE · 범위 안 없음 404) */
  async assertAreaCreateScope(actor: Actor, rawCode: string): Promise<void> {
    await this.systemGate(actor, 'area.create', systemCodeOrNull(rawCode), '업무 영역 만들기');
  }

  /**
   * 업무 영역 만들기(area.create — 모델러 · DA · Admin, 담당 시스템 · Admin 전체) — 이름 앞뒤 공백 정리, 같은 시스템 안 살아 있는 이름 중복 409(areas_live_name_uq).
   * 모델 버전 ver 1 · edit는 DB 트리거(areas_first_version)가 같은 트랜잭션에서 쓴다 — 앱은 넣지 않는다. 감사 ‘업무 영역 만들기’.
   */
  async createArea(actor: Actor, rawCode: string, body: unknown, origin: WriteOrigin): Promise<AreaDto> {
    const code = await this.systemGate(actor, 'area.create', systemCodeOrNull(rawCode), '업무 영역 만들기');
    const p = parseAreaCreate(body);
    return this.write(actor, origin, 'area.create', async (tx) => {
      const sys = await this.lockSystem(tx, code, true); // 업무 잠금(TP2404-R1-01) — 실행자 재검사 · INSERT보다 먼저
      // 사용 중지한 시스템에는 새 업무 영역을 만들 수 없다(T-P4-105b — 목업 settings.html 376줄 사용 중지 확인 창)
      if (sys.off) throw new AppError(404, 'NOT_FOUND', '사용 중지한 시스템에는 업무 영역을 만들 수 없습니다 — 설정 › 시스템 › [시스템 정보]에서 다시 사용으로 바꾼 뒤 만드세요');
      return { system: code, locked: null };
    }, async (tx) => {
      await this.assertOwner(tx, p.owner, code);
      const [row] = await tx.insert(AREA).values({ systemCode: code, name: p.name, description: p.description, owner: p.owner, createdBy: actor.id }).returning({ id: AREA.id });
      await this.audit(tx, actor, origin, {
        act: '업무 영역 만들기', target: `${p.name} (${row!.id})`, why: `${code} · v1 작업 버전`, sysCode: code, kind: 'work',
        before: null, after: { name: p.name, description: p.description, owner: p.owner },
      }, '만들');
      const made = await this.findArea(tx, actor, row!.id);
      return { ...made, noEditor: (await editorCounter(tx))(code) === 0 };
    }, () => fail('CONFLICT_DUPLICATE', { label: '업무 영역 이름' }, { field: 'name' }));
  }

  /** 업무 영역 이름 · 설명 · 담당(area.info — 모델러 · Admin) — If-Match rev, 바뀐 것 없으면 저장 없이 200. 감사 ‘업무 영역 정보 수정’(목업 app.js 302줄 문구) */
  async updateArea(actor: Actor, rawId: string, ifMatch: string | undefined, body: unknown, origin: WriteOrigin): Promise<AreaDto> {
    const a = await this.areaGate(actor, 'area.info', rawId, '업무 영역 정보 수정');
    const rev = parseIfMatch(ifMatch);
    const p = parseAreaUpdate(body);
    return this.write(actor, origin, 'area.info', async (tx) => {
      const [locked] = await tx.select({ rev: AREA.rev, name: AREA.name, description: AREA.description, owner: AREA.owner, systemCode: AREA.systemCode }).from(AREA)
        .where(and(eq(AREA.id, a.id), isNull(AREA.deletedAt))).for('update');
      if (!locked) throw notFound();
      return { system: locked.systemCode, locked }; // 잠근 행의 소속 시스템으로 재검사
    }, async (tx, locked) => {
      if (locked.rev !== rev) throw stale();
      const next = { name: p.name ?? locked.name, description: p.description ?? locked.description, owner: p.owner === undefined ? locked.owner : p.owner };
      const keys = (['name', 'description', 'owner'] as const).filter((k) => next[k] !== locked[k]);
      if (!keys.length) return this.findArea(tx, actor, a.id);
      if (next.owner !== locked.owner) await this.assertOwner(tx, next.owner, locked.systemCode);
      await tx.update(AREA).set({ ...next, rev: locked.rev + 1 }).where(eq(AREA.id, a.id));
      const LB = { name: '이름', description: '설명', owner: '담당' } as const;
      const names = await this.userNames(tx, [locked.owner, next.owner]);
      const show = (k: (typeof keys)[number], v: string | null) => (k === 'owner' ? (v ? names[v] ?? v : '—') : v || '—');
      await this.audit(tx, actor, origin, {
        act: '업무 영역 정보 수정', target: `${next.name} (${a.id})`, why: keys.map((k) => `${LB[k]} ${show(k, locked[k])} → ${show(k, next[k])}`).join(' · '),
        sysCode: a.systemCode, kind: 'work',
        before: Object.fromEntries(keys.map((k) => [k, locked[k]])), after: Object.fromEntries(keys.map((k) => [k, next[k]])),
      }, '저장하');
      return this.findArea(tx, actor, a.id);
    }, () => fail('CONFLICT_DUPLICATE', { label: '업무 영역 이름' }, { field: 'name' }));
  }

  private async userNames(tx: DbTx, ids: (string | null)[]): Promise<Record<string, string>> {
    const want = ids.filter((x): x is string => !!x);
    if (!want.length) return {};
    const rows = await tx.select({ id: U.id, name: U.name }).from(U).where(sql`${U.id} in ${want}`);
    return Object.fromEntries(rows.map((r) => [r.id, r.name]));
  }

  // ---- 타입 매핑

  private async typeMapOf(db: Db | DbTx, code: string): Promise<TypeMapDto> {
    const [s] = await db.select({ dbms: SYS.dbms }).from(SYS).where(eq(SYS.code, code));
    if (!s) throw notFound();
    const [m] = await db.select({ rules: TM.rules, rev: TM.rev }).from(TM).where(eq(TM.systemCode, code));
    const fit = (await loadLogicalTypes(db)).filter((t) => typeFits(t, code, s.dbms));
    const stored = (m?.rules ?? {}) as TypeMap;
    const rules: TypeMap = {};
    for (const t of fit) rules[t.ab] = stored[t.ab] ?? defaultTypeRules(s.dbms, t);
    return {
      systemCode: code, dbms: s.dbms, rules, rev: m?.rev ?? 1,
      types: fit.map((t) => ({ ab: t.ab, name: t.name, arg: t.arg, kind: t.kind, dbms: t.dbms ?? null, scope: t.scope, status: t.status })),
    };
  }

  async getTypeMap(actor: Actor, rawCode: string): Promise<TypeMapDto> {
    const code = await this.systemGate(actor, 'model.view', systemCodeOrNull(rawCode), '타입 매핑 조회');
    return this.typeMapOf(this.db, code);
  }

  /**
   * 시스템 타입 매핑 수정(type.map — DA · 담당 시스템) — 사유 필수 · If-Match rev. 키는 이 시스템에 쓰는 논리 타입만(아니면 400 field = 축약명),
   * 규칙 검사 rules.typeRulesError(실패 400 VALIDATION_FORMAT field = 축약명, detail.reason). 보낸 칸만 바꾸고 나머지는 저장된 값 그대로. 변경 기록(판 +1) · 감사 ‘데이터 타입 — 시스템 매핑 저장’.
   */
  async updateTypeMap(actor: Actor, rawCode: string, ifMatch: string | undefined, body: unknown, origin: WriteOrigin): Promise<TypeMapDto> {
    const code = await this.systemGate(actor, 'type.map', systemCodeOrNull(rawCode), '타입 매핑 수정');
    const rev = parseIfMatch(ifMatch);
    const p = parseTypeMapUpdate(body);
    return this.write(actor, origin, 'type.map', async (tx) => {
      // 업무 잠금(TP2404-R1-02) — 시스템 행 잠금으로 매핑 행이 없는 경우까지 직렬화. 행 만들기(ON CONFLICT)는 실행자 재검사 뒤 fn에서
      // 타입 규칙 잠금이 먼저(T-P3-402) — 타입 저장(잠금 → 매핑 행)과 같은 순서라야 교착하지 않는다
      await lockTypeRules(tx);
      const s = await this.lockSystem(tx, code, false);
      const [row] = await tx.select({ rules: TM.rules, rev: TM.rev }).from(TM).where(eq(TM.systemCode, code)).for('update');
      return { system: code, locked: { rules: row?.rules ?? {}, rev: row?.rev ?? 1, missing: !row, dbms: s.dbms } };
    }, async (tx, locked) => {
      const s = { dbms: locked.dbms };
      if (locked.rev !== rev) throw stale();
      const fit = new Map((await loadLogicalTypes(tx)).filter((t) => typeFits(t, code, s.dbms)).map((t) => [t.ab, t]));
      for (const [ab, list] of Object.entries(p.rules)) {
        const t = fit.get(ab);
        if (!t) throw badFormat(ab, '이 시스템에 쓰지 않는 논리 타입입니다');
        const err = typeRulesError(list, t);
        if (err) throw badFormat(ab, err);
      }
      const before = (locked.rules ?? {}) as TypeMap;
      const changed = Object.keys(p.rules).filter((ab) => JSON.stringify(before[ab] ?? null) !== JSON.stringify(p.rules[ab]));
      if (!changed.length) return this.typeMapOf(tx, code);
      if (locked.missing) await tx.insert(TM).values({ systemCode: code, rules: {} }).onConflictDoNothing();
      await tx.update(TM).set({ rules: { ...before, ...p.rules }, rev: locked.rev + 1, updatedAt: new Date(), updatedBy: actor.id }).where(eq(TM.systemCode, code));
      // 변경 기록(T-P3-402 · D-110 3) — 매핑 저장도 타입 규칙 판을 올린다. 사유 칸은 ‘전 → 후’
      const text = (ab: string, rules: TypeMap[string] | undefined) => typeRulesText(fit.get(ab)!, rules ?? defaultTypeRules(s.dbms, fit.get(ab)!));
      await appendTypeLog(tx, {
        act: 'map', abs: changed, systemCode: code, target: `${code} · ${changed.join(', ')}`, why: changed.map((ab) => `${ab} ${text(ab, before[ab])} → ${text(ab, p.rules[ab])}`).join(' · '),
        detail: { reason: p.reason }, who: actor.id, whoName: actor.name,
      });
      await this.audit(tx, actor, origin, {
        act: typeAuditAct('map'), target: `${code} · ${changed.join(', ')}`, why: p.reason, sysCode: code,
        before: Object.fromEntries(changed.map((ab) => [ab, (before[ab] ?? null) as unknown as AuditValues[string]])),
        after: Object.fromEntries(changed.map((ab) => [ab, p.rules[ab] as unknown as AuditValues[string]])),
      }, '저장하');
      return this.typeMapOf(tx, code);
    });
  }
}

/** 표본이 없을 때(작업본 표본 고르기는 모델 문서가 생기는 P2-5xx 몫) — 목업 settings.html 미리보기와 같은 결의 고정 표본 */
const DEFAULT_SAMPLES: NamingSample[] = [
  { entityStdName: 'CUST', classSuffix: '_M', areaAbbr: 'CM', parents: [], indexCount: 1 },
  { entityStdName: 'ORDR', classSuffix: '_T', areaAbbr: 'OD', parents: ['CUST_M'], indexCount: 1 },
];

/** 정렬된 전체에서 cursor(마지막 키) 다음부터 limit개 — 모르는 키는 400(VALIDATION_MALFORMED field cursor) */
function page<T>(all: T[], q: ListQuery, key: (x: T) => string): { items: T[]; nextCursor: string | null } {
  let from = 0;
  if (q.cursor !== null) {
    const i = all.findIndex((x) => key(x) === q.cursor);
    if (i < 0) throw fail('VALIDATION_MALFORMED', undefined, { field: 'cursor' });
    from = i + 1;
  }
  const items = all.slice(from, from + q.limit);
  const more = from + q.limit < all.length;
  return { items, nextCursor: more && items.length ? encodeCursor(key(items[items.length - 1]!)) : null };
}
