/**
 * dbcat 수집 원천(T-P5-203) — 목록(열람) · 등록 · 스키마 변경 · 수집 중지 · 다시 사용(Admin) · 추출 SQL 내려받기(수집 권한).
 * 계약 dbcat.openapi.json(dbcatListSources · CreateSource · UpdateSource · StopSource · ResumeSource · GetExtractSql).
 * 권한: 가드(@Can) + 서비스가 대상 시스템 범위로 다시 판정(lookupDenyCode), 쓰기는 원천 · 시스템 행을 잠근 뒤 실행자 재확인 → dbcatWriteGate.
 * 감사는 업무 변경과 같은 트랜잭션 — 실패하면 되돌린다(500 SERVER_AUDIT_FAILED).
 */
import { Injectable } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import {
  DBCAT_ENVS, DBCAT_ENV_CODES, SYSTEM_CODE_RE, dbcatCheckSchemas, dbcatExCheck, dbcatExRules, dbcatExText, dbcatPickSource, dbcatSourceId, dbcatSql, dbcatSqlFileName,
  dbcatWriteGate, type Actor, type DbcatDbms, type DbcatEnv, type DbcatExRules,
} from '@neodb/domain';
import { InjectDb, type Db } from '../common/db.provider.js';
import { AppError, fail } from '../common/errors.js';
import { audit, uniqueViolation } from '../model-imports/access.js';
import { loadActorRow, rulesCtx } from '../model-imports/plan-context.js';
import { canUser } from '@neodb/rules';
import {
  SRC, canOn, gateSystem, loadSource, notFound, orderSources, sourceDto, srcTarget, statusOf, sysState, throwGate, writeRecheck,
  type SourceDto, type SourceRow, type WriteOrigin,
} from './dbcat-access.js';
import { editableAreaCount } from './dbcat-import.service.js';
import { importGateOf } from './dbcat-import-plan.js';

export interface GateDto { ok: boolean; reason: string | null; why: string | null }
export interface SourceListDto {
  sys: { code: string; name: string; dbms: DbcatDbms; off: boolean; deleted: boolean };
  items: SourceDto[];
  picked: string | null;
  /** import = 모델로 가져오기 표시(C3 §1 3단 · DbcatImportGate) · archive = [삭제한 시스템 보관] 보임(dbcat.archive) — T-P5-208 계약 */
  perms: { collect: GateDto; source: boolean; import: { role: boolean; why: string | null }; archive: boolean };
}

const malformed = (field: string) => fail('VALIDATION_MALFORMED', undefined, { field });

/** 스키마 입력 검사(domain dbcatCheckSchemas) — 비면 400 필수, 그 밖 400 형식(detail.why) */
export function checkSchemasInput(dbms: DbcatDbms, v: unknown): string[] {
  if (!Array.isArray(v) || v.length > 50 || v.some((x) => typeof x !== 'string' || x.length > 128)) throw malformed('schemas');
  const r = dbcatCheckSchemas(dbms, v);
  if (r.ok) return r.schemas;
  if (!v.some((x) => String(x).trim())) throw fail('VALIDATION_REQUIRED_INPUT', { label: '대상 스키마' }, { field: 'schemas' });
  throw fail('VALIDATION_FORMAT', { label: '대상 스키마' }, { field: 'schemas', detail: { why: r.why } });
}

/** If-Match(필수) — 원천 rev. ETag 따옴표 · W/ 앞붙임은 벗긴다. 없으면 400 필수, 정수가 아니면 400 VALIDATION_MALFORMED(중지 · 다시 사용 계약에 형식 오류 코드가 없다) */
export function parseIfMatch(v: string | undefined): number {
  if (v === undefined || !v.trim()) throw fail('VALIDATION_REQUIRED_INPUT', { label: 'If-Match' }, { field: 'If-Match' });
  const t = v.trim().replace(/^W\//, '').replace(/^"(.*)"$/, '$1');
  if (!/^[1-9]\d{0,15}$/.test(t)) throw malformed('If-Match');
  return Number(t);
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * 제외 규칙 입력(계약 DbcatExRulesInput) — 모양이 틀리면 400 VALIDATION_MALFORMED(field), 다듬은 뒤 글자 규칙이 틀리면 400 VALIDATION_FORMAT(field tables | cols · detail.why).
 * 다듬기 · 글자 규칙은 domain dbcatExCheck 하나.
 */
export function checkExInput(body: unknown): DbcatExRules {
  if (!isObj(body)) throw malformed('body');
  const extra = Object.keys(body).find((k) => !['tables', 'cols', 'views'].includes(k));
  if (extra) throw malformed(extra);
  for (const f of ['tables', 'cols'] as const) {
    const v = body[f];
    if (!Array.isArray(v) || v.length > 100 || v.some((x) => typeof x !== 'string' || x.length > 128)) throw malformed(f);
  }
  if (typeof body.views !== 'boolean') throw malformed('views');
  const r = dbcatExCheck(body as { tables: string[]; cols: string[]; views: boolean });
  if (!r.ok) throw fail('VALIDATION_FORMAT', { label: r.field === 'tables' ? '제외 테이블 패턴' : '제외 컬럼' }, { field: r.field, detail: { why: r.why } });
  return r.ex;
}

/** 시스템 코드(경로) — 형식이 틀리면 찾지 못함 */
export function systemCodeOf(raw: string): string {
  const c = String(raw ?? '');
  if (!SYSTEM_CODE_RE.test(c)) throw notFound();
  return c;
}

@Injectable()
export class DbcatSourcesService {
  constructor(@InjectDb() private readonly db: Db) {}

  /**
   * 원천 목록(dbcatListSources) — 사용 중지 · 삭제(30일 보관) 시스템도 열람 범위 안이면 시스템 상태와 함께 돌려준다(F-1602 — 계약 sys.off · deleted).
   * 설정 권한이 없는 화면은 이 응답의 시스템 이름으로 대체 안내(SYS_REDIRECT · BH-db-catalog-040)를 만든다. 쓰기는 perms.collect(dbcatWriteGate)가 막는다.
   */
  async list(actor: Actor, rawCode: string): Promise<SourceListDto> {
    const code = systemCodeOf(rawCode);
    const s = await sysState(this.db, code);
    gateSystem(actor, 'dbcat.view', code, !!s, 'DB 카탈로그 보기');
    if (!s) throw notFound();
    const rows = orderSources(await this.db.select().from(SRC).where(eq(SRC.systemCode, code)));
    const items = await Promise.all(rows.map((r) => sourceDto(this.db, r)));
    const pick = dbcatPickSource(items.map((x) => ({ id: x.id, env: x.env, st: x.status, snaps: x.snapCount })));
    const g = dbcatWriteGate({ action: 'collect', can: canOn(actor, 'dbcat.collect', code), sys: s, sourceStatus: pick ? items.find((x) => x.id === pick.id)!.status : null });
    return {
      sys: { code: s.code, name: s.name, dbms: s.dbms, off: s.off, deleted: s.deleted },
      items, picked: pick?.id ?? null,
      perms: { collect: g.ok ? { ok: true, reason: null, why: null } : { ok: false, reason: g.reason, why: g.why }, source: canOn(actor, 'dbcat.source', code), // F-1605 — 허용이면 reason null(계약 DbcatGate)
        import: importGateOf(actor, s, canOn(actor, 'dbcat.import', code) ? await editableAreaCount(this.db, actor, code) : 0),
        archive: canUser(rulesCtx(), actor, 'dbcat.archive') },
    };
  }

  /** 원천 등록(dbcatCreateSource) — id = SRC-<시스템>-<OP|QA|DV>, DBMS = 시스템 DBMS(바꾸지 않음) */
  async create(actor: Actor, rawCode: string, body: unknown, origin: WriteOrigin): Promise<SourceDto> {
    const code = systemCodeOf(rawCode);
    const s0 = await sysState(this.db, code);
    gateSystem(actor, 'dbcat.source', code, !!s0, 'DB 카탈로그 원천 등록');
    if (!isObj(body)) throw malformed('body');
    if (body.env === undefined || body.env === null || body.env === '') throw fail('VALIDATION_REQUIRED_SELECT', { label: '환경' }, { field: 'env' });
    if (!(DBCAT_ENVS as readonly unknown[]).includes(body.env)) throw malformed('env');
    const env = body.env as DbcatEnv;
    const schemas = checkSchemasInput(s0!.dbms, body.schemas);
    const id = dbcatSourceId(code, env);
    try {
      const row = await this.db.transaction(async (tx) => {
        const s = await writeRecheck(tx, actor, origin, { action: 'source', pid: 'dbcat.source', code, label: '원천을 등록' });
        const dup = await tx.select({ id: SRC.id }).from(SRC).where(and(eq(SRC.systemCode, code), eq(SRC.env, DBCAT_ENV_CODES[env])));
        if (dup.length) throw fail('CONFLICT_DUPLICATE', { label: '환경의 원천' }, { field: 'env' });
        const [r] = await tx.insert(SRC).values({ id, systemCode: code, env: DBCAT_ENV_CODES[env], dbms: s.dbms, schemas, createdBy: actor.id, updatedBy: actor.id }).returning();
        await audit(tx, actor, origin, {
          act: 'DB 카탈로그 원천 등록', target: srcTarget(r!), sysCode: code,
          why: `${env} · ${s.dbms} · 스키마 ${schemas.join(', ')}`, after: { id, env, dbms: s.dbms, schemas: schemas.join(', ') },
        }, '등록하');
        return r!;
      });
      return sourceDto(this.db, row);
    } catch (e) {
      if (e instanceof AppError) throw e;
      if (uniqueViolation(e) !== null) throw fail('CONFLICT_DUPLICATE', { label: '환경의 원천' }, { field: 'env' });
      throw e;
    }
  }

  /** 스키마 변경(dbcatUpdateSource) — 바뀐 것이 없으면 저장 · 감사 없이 지금 값(C2X-11) */
  async update(actor: Actor, id: string, ifMatch: string | undefined, body: unknown, origin: WriteOrigin): Promise<SourceDto> {
    const r0 = await loadSource(this.db, id);
    gateSystem(actor, 'dbcat.source', r0.systemCode, true, 'DB 카탈로그 원천 변경');
    const rev = parseIfMatch(ifMatch);
    if (!isObj(body)) throw malformed('body');
    const schemas = checkSchemasInput(r0.dbms as DbcatDbms, body.schemas);
    const row = await this.db.transaction(async (tx) => {
      const r = await loadSource(tx, id, 'update');
      await writeRecheck(tx, actor, origin, { action: 'source', pid: 'dbcat.source', code: r.systemCode, label: '원천을 변경' });
      if (Number(r.rev) !== rev) throw fail('CONFLICT_STALE_REVISION');
      if (r.schemas.join('\u0001') === schemas.join('\u0001')) return r;
      const [u] = await tx.update(SRC).set({ schemas, rev: sql`${SRC.rev} + 1`, updatedAt: new Date(), updatedBy: actor.id }).where(eq(SRC.id, id)).returning();
      await audit(tx, actor, origin, {
        act: 'DB 카탈로그 원천 변경', target: srcTarget(r), sysCode: r.systemCode,
        why: `대상 스키마 ${r.schemas.join(', ')} → ${schemas.join(', ')} — 이 원천으로 만든 미리보기는 저장되지 않습니다`,
        before: { schemas: r.schemas.join(', ') }, after: { schemas: schemas.join(', ') },
      }, '변경하');
      return u!;
    });
    return sourceDto(this.db, row);
  }

  /** 수집 중지 · 다시 사용(dbcatStopSource · dbcatResumeSource) — 이미 그 상태면 409 CONFLICT_STATE. 중지해도 저장한 판은 그대로 */
  async setStatus(actor: Actor, id: string, ifMatch: string | undefined, to: 'active' | 'stopped', origin: WriteOrigin): Promise<SourceDto> {
    const r0 = await loadSource(this.db, id);
    const label = to === 'stopped' ? '수집 중지' : '수집 다시 사용';
    gateSystem(actor, 'dbcat.source', r0.systemCode, true, `DB 카탈로그 원천 ${label}`);
    const rev = parseIfMatch(ifMatch);
    const row = await this.db.transaction(async (tx) => {
      const r = await loadSource(tx, id, 'update');
      await writeRecheck(tx, actor, origin, { action: 'source', pid: 'dbcat.source', code: r.systemCode, label: '원천을 변경' });
      if (Number(r.rev) !== rev) throw fail('CONFLICT_STALE_REVISION');
      if (r.status === to) throw fail('CONFLICT_STATE', { action: label });
      const [u] = await tx.update(SRC).set({ status: to, rev: sql`${SRC.rev} + 1`, updatedAt: new Date(), updatedBy: actor.id }).where(eq(SRC.id, id)).returning();
      await audit(tx, actor, origin, {
        act: 'DB 카탈로그 원천 변경', target: srcTarget(r), sysCode: r.systemCode,
        why: `상태 ${statusOf(r.status)} → ${statusOf(to)}`, before: { status: statusOf(r.status) }, after: { status: statusOf(to) },
      }, '변경하');
      return u!;
    });
    return sourceDto(this.db, row);
  }

  /**
   * 비교 제외 규칙 저장(dbcatSaveExclusions · BH-db-catalog-048 · C2X-11) — Admin(dbcat.source). domain dbcatExCheck로 다듬고 검사(400 VALIDATION_FORMAT field tables | cols).
   * 원천 행을 잠근 뒤 실행자 · 시스템 상태 재검사(사용 중지 · 삭제 = 409 DBCAT_WRITE_LOCKED) → If-Match → 바뀐 것이 없으면 저장 · 감사 없이 지금 값.
   * 감사 ‘DB 카탈로그 비교 제외 규칙 변경’(이전 → 이후 dbcatExText)은 같은 트랜잭션. rev가 오르면 비교 · 준수 재사용 키가 바뀌어 다음 조회가 새 실행이 된다.
   */
  async saveExclusions(actor: Actor, id: string, ifMatch: string | undefined, body: unknown, origin: WriteOrigin): Promise<SourceDto> {
    const r0 = await loadSource(this.db, id);
    gateSystem(actor, 'dbcat.source', r0.systemCode, true, 'DB 카탈로그 비교 제외 규칙 변경');
    const rev = parseIfMatch(ifMatch);
    const ex = checkExInput(body);
    const row = await this.db.transaction(async (tx) => {
      const r = await loadSource(tx, id, 'update');
      await writeRecheck(tx, actor, origin, { action: 'source', pid: 'dbcat.source', code: r.systemCode, label: '비교 제외 규칙을 변경' });
      if (Number(r.rev) !== rev) throw fail('CONFLICT_STALE_REVISION');
      const before = dbcatExRules(r.ex as never);
      if (dbcatExText(before) === dbcatExText(ex)) return r;
      const [u] = await tx.update(SRC).set({ ex, rev: sql`${SRC.rev} + 1`, updatedAt: new Date(), updatedBy: actor.id }).where(eq(SRC.id, id)).returning();
      await audit(tx, actor, origin, {
        act: 'DB 카탈로그 비교 제외 규칙 변경', target: srcTarget(r), sysCode: r.systemCode,
        why: `${dbcatExText(before)} → ${dbcatExText(ex)}`, before: { ex: dbcatExText(before) }, after: { ex: dbcatExText(ex) },
      }, '변경하');
      return u!;
    });
    return sourceDto(this.db, row);
  }

  /** 추출 SQL(dbcatGetExtractSql) — 실행자를 DB에서 다시 읽어 판정(권한 회수 403 FORBIDDEN_STALE_PERMISSION · 잠금 409) */
  async extractSql(actor: Actor, id: string): Promise<{ text: string; fileName: string }> {
    const r = await loadSource(this.db, id);
    gateSystem(actor, 'dbcat.collect', r.systemCode, true, '추출 SQL 내려받기');
    await this.freshGate(actor, r, '추출 SQL을 내려받');
    const src = { id: r.id, dbms: r.dbms as DbcatDbms, schemas: r.schemas };
    return { text: dbcatSql(src), fileName: dbcatSqlFileName(src) };
  }

  /** 읽기 쪽 쓰기 판정(트랜잭션 없이) — 실행자를 DB에서 다시 읽고 시스템 · 원천 상태를 본다 */
  async freshGate(actor: Actor, r: SourceRow, action: string): Promise<void> {
    const fresh = await loadActorRow(this.db, actor.id);
    const can = !!fresh && canUser(rulesCtx(), fresh, 'dbcat.collect', { system: r.systemCode });
    throwGate(dbcatWriteGate({ action: 'collect', can, sys: await sysState(this.db, r.systemCode), sourceStatus: statusOf(r.status) }), action);
  }
}
