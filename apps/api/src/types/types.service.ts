import { Injectable } from '@nestjs/common';
import { and, desc, eq, inArray, isNull, lt, or, sql, type SQL } from 'drizzle-orm';
import { readTypeRuleVer, schema, type DbTx } from '@neodb/db';
import {
  DEFAULT_LOGICAL_TYPES, TYPE_AB_RE, TYPE_LIMITS, TYPE_SCOPE_COMMON, checkTypeCreateBody, checkTypeImpactBody, checkTypeMoveBody, checkTypeStatusBody, checkTypeUpdateBody, parseTypeLogQuery,
  type Actor, type Dbms, type LogicalType, type TypeCreateBody, type TypeLogAct, type TypeMap, type TypeRule,
} from '@neodb/domain';
import {
  chosungOf, defaultTypeRules, remappedRules, reserveNorm, typeAbbrError, typeCreateProblems, typeDenyCode, typeFits, typeMoveProblems, typePromoteDenyCode, typeRenames, typeRequestHandleDenyCode,
  typeStateOf, typeTargetText, typeVisible, type TypeDraft, type TypeState,
} from '@neodb/rules';
import { parseIfMatch } from '../approvals/approvals-input.js';
import { InjectDb, type Db } from '../common/db.provider.js';
import { assertCan, auditValues, badFormat, conflict, duplicate, notFound, parsed, record, sceneOf, stale, systemOf, typeDto, viewer, writer, type DataTypeDto } from './types.base.js';
import { R, closeRequest, lockRequest, requestDto, type TypeRequestDto } from './type-requests.sql.js';
import { toLogicalType } from './type-rows.js';
import {
  LT, changeMaps, countTerms, domainsOf, liveSystems, loadDomains, loadScene, loadUsage, lockTypeRules, notifyRequest, resultNotice, seenDomains, seenSystems, sysNameOf, textArr, usedAnywhere,
  type DomRow, type Q, type Scene, type SysRow, type TypeRow, type WriteOrigin,
} from './types.sql.js';

const L = schema.typeLog, DOM = schema.domains;
const NEED = ['ab', 'name', 'why', 'to', 'requestRev'];

export interface TypeSavedDto { type: DataTypeDto; ver: number; noMap: string[]; remapped: string[]; request: TypeRequestDto | null }
export interface TypeMovedDto { from: string; type: DataTypeDto; ver: number; renames: Array<{ from: string; to: string }>; counts: { domains: number; terms: number; attrs: number } }
export interface TypeLogDto { id: number; ver: number; act: TypeLogAct; abs: string[]; target: string; why: string; at: string; by: { id: string; name: string | null } }
export interface TypeDetailDto {
  type: DataTypeDto; systems: Array<{ code: string; name: string; dbms: Dbms; dbmsVersion: string; state: TypeState; rules: TypeRule[] }>;
  domains: string[]; direct: string[]; directCount: number; terms: number; partial: boolean; log: TypeLogDto[];
}
export interface TypeImpactDto {
  ver: number; nextVer: number; systems: Array<{ code: string; name: string; blank: boolean }>; domains: string[]; attrs: number; direct: number; terms: number;
  renames: Array<{ from: string; to: string }>; conflicts: string[]; partial: boolean;
}
type W = Scene & { tx: DbTx };
const logDto = (r: typeof L.$inferSelect): TypeLogDto => ({ id: r.id, ver: r.ver, act: r.act, abs: r.abs, target: r.target, why: r.why, at: r.at.toISOString(), by: { id: r.who, name: r.whoName } });
const fitsLive = (t: LogicalType, s: { code: string; dbms: Dbms }) => typeFits({ ...t, status: '사용' }, s.code, s.dbms);
const physOf = (p: Partial<Record<Dbms, string>>): Record<string, string> | null => (Object.keys(p).length ? { ...p } : null);
/** 목록 순서(F-1191) — 목업 datatypes.html(app.js TYPES0 · 새 타입은 뒤에 붙음): 기본 타입(DEFAULT_LOGICAL_TYPES 순 C · V · N · D · T · L · B · XML), 그 뒤 만든 차례 · 축약명 */
const DEFAULT_ORDER = new Map(DEFAULT_LOGICAL_TYPES.map((t, i) => [t.ab, i] as const));
export function listOrder<T extends { ab: string; createdAt: Date }>(rows: readonly T[]): T[] {
  const rank = (t: T) => DEFAULT_ORDER.get(t.ab) ?? DEFAULT_ORDER.size;
  return [...rows].sort((a, b) => rank(a) - rank(b) || a.createdAt.getTime() - b.createdAt.getTime() || (a.ab < b.ab ? -1 : a.ab > b.ab ? 1 : 0));
}

/**
 * 데이터 타입(T-P3-402) — 계약 조각 datatypes.openapi.json, 결정 D-110. 결재 없이 바로 반영한다.
 * 쓰기 순서: 타입 규칙 잠금(자문 — 타입 · 매핑 저장이 차례로) → 실행자 재검사(지금 DB의 계정) → 찾기(404) → 권한(403) → rev(409) → 상태 · 검사 → 쓰기 + 변경 기록 + 감사를 한 트랜잭션에.
 */
@Injectable()
export class TypesService {
  constructor(@InjectDb() private readonly db: Db) {}

  /* ---------- 조회 ---------- */

  /** 한 스냅샷에서 읽는다 */
  private read<T>(actor: Actor, fn: (s: W) => Promise<T>): Promise<T> {
    return this.db.transaction(async (tx) => fn({ ...(await sceneOf(tx, actor)), tx }), { isolationLevel: 'repeatable read', accessMode: 'read only' });
  }

  async list(actor: Actor): Promise<{ ver: number; partial: boolean; items: DataTypeDto[] }> {
    return this.read(actor, async (s) => {
      const book = await loadUsage(s.tx, s);
      const items = listOrder(s.rows.filter((t) => typeVisible(s.ctx, s.me, t))).map((t) => typeDto(s, t, book));
      return { ver: await readTypeRuleVer(s.tx), partial: s.rows.length > 0 && book.of(s.rows[0]!.ab).partial, items };
    });
  }

  async get(actor: Actor, ab: string): Promise<TypeDetailDto> {
    return this.read(actor, async (s) => {
      const row = this.find(s, ab), t = toLogicalType(row);
      const book = await loadUsage(s.tx, s), u = book.of(ab);
      const ids = seenDomains(s, domainsOf(s.types, book.domains, ab)).map((d) => d.id);
      return {
        type: typeDto(s, row, book),
        systems: seenSystems(s).map((x) => ({ code: x.code, name: x.name, dbms: x.dbms, dbmsVersion: x.dbmsVersion, ...typeStateOf(t, x) })),
        domains: u.domains, direct: u.direct.slice(0, TYPE_LIMITS.direct), directCount: u.direct.length, terms: await countTerms(s.tx, s, ids), partial: u.partial,
        log: await this.logs(s, TYPE_LIMITS.detailLog, sql`${L.abs} @> array[${ab}]::text[]`),
      };
    });
  }

  /**
   * 변경 기록 — 한 시스템의 일은 그 시스템을 볼 수 있을 때만(R-28). 도메인 이름 변경(rename)은 바뀐 도메인을 하나라도 볼 수 있을 때만:
   * 바꿀 때의 전용 시스템과 지금 사전의 전용 시스템 둘 다 기관 공통이거나 볼 수 있어야 한다.
   */
  private async logs(s: W, limit: number, where?: SQL): Promise<TypeLogDto[]> {
    const codes = s.systems.map((x) => x.code).filter((c) => sysNameOf(s)(c) !== null);
    const renameSeen = sql`(${L.act} <> 'rename' or exists (
      select 1 from jsonb_array_elements(${L.detail} -> 'renames') x left join dict.domains d on d.id = x ->> 'id'
      where x ? 'system' and (x ->> 'system' is null or x ->> 'system' = any(${textArr(codes)})) and (d.target_system is null or d.target_system = any(${textArr(codes)}))))`;
    return (await s.tx.select().from(L).where(and(or(isNull(L.systemCode), inArray(L.systemCode, codes)), renameSeen, where)).orderBy(desc(L.id)).limit(limit)).map(logDto);
  }

  async listLog(actor: Actor, raw: Record<string, unknown>): Promise<{ ver: number; items: TypeLogDto[]; nextCursor: string | null }> {
    const q = parsed(raw, parseTypeLogQuery(raw));
    return this.read(actor, async (s) => {
      const rows = await this.logs(s, q.limit + 1, q.cursor === null ? undefined : lt(L.id, q.cursor));
      const items = rows.slice(0, q.limit);
      return { ver: await readTypeRuleVer(s.tx), items, nextCursor: rows.length > q.limit ? String(items.at(-1)!.id) : null };
    });
  }

  /** 저장 전 영향 — 아무것도 쓰지 않는다. 모두 볼 수 있는 것만(R-28) */
  async previewImpact(actor: Actor, raw: unknown): Promise<TypeImpactDto> {
    const b = parsed(raw, checkTypeImpactBody(raw));
    return this.read(actor, async (s) => {
      const ver = await readTypeRuleVer(s.tx);
      const at = (t: LogicalType, blank: (x: SysRow) => boolean) => seenSystems(s).filter((x) => fitsLive(t, x)).map((x) => ({ code: x.code, name: x.name, blank: blank(x) }));
      if (b.act === 'add') {
        assertCan((u) => typeDenyCode(s.ctx, u, b), s.me, actor, '타입을 등록');
        const t: LogicalType = { ab: '', name: '', arg: '', kind: b.kind, scope: b.scope, status: '사용', ...(b.dbms ? { dbms: b.dbms } : {}) };
        const partial = (await loadUsage(s.tx, s)).of(s.rows[0]!.ab).partial;
        return { ver, nextVer: ver + 1, systems: at(t, (x) => !b.phys[x.dbms]), domains: [], attrs: 0, direct: 0, terms: 0, renames: [], conflicts: [], partial };
      }
      const row = this.find(s, b.ab), t = toLogicalType(row);
      assertCan((u) => (b.act === 'promote' ? typePromoteDenyCode : typeDenyCode)(s.ctx, u, row), s.me, actor, '타입을 저장');
      const book = await loadUsage(s.tx, s), u = book.of(b.ab);
      const mine = seenDomains(s, domainsOf(s.types, book.domains, b.ab)), known = new Set(seenDomains(s, book.domains).map((d) => d.name));
      const renames = b.act === 'move' || b.act === 'promote' ? typeRenames(u.domains, b.ab, b.to, s.types) : [];
      return {
        ver, nextVer: ver + 1,
        systems: at(b.act === 'promote' ? { ...t, kind: 'std', scope: TYPE_SCOPE_COMMON } : t, (x) => (b.act === 'edit' ? !b.phys[x.dbms] : !this.rulesIn(t, x).length)),
        domains: u.domains, attrs: u.attrs, direct: u.direct.length, terms: await countTerms(s.tx, s, mine.map((d) => d.id)),
        renames, conflicts: renames.map((r) => r.to).filter((n) => known.has(n)), partial: u.partial,
      };
    });
  }

  /** 시스템 x에서의 규칙 — 저장한 칸, 없으면 DBMS 기본 */
  private rulesIn(t: LogicalType, x: { dbms: Dbms; rules: TypeMap }): TypeRule[] {
    return x.rules[t.ab] ?? defaultTypeRules(x.dbms, t);
  }

  /** 타입 하나 — 볼 수 없는 시스템의 전용 타입도 없는 것과 같다(404) */
  private find(s: Scene, ab: string): TypeRow {
    const row = TYPE_AB_RE.test(ab) ? s.rows.find((t) => t.ab === ab) : undefined;
    if (!row || !typeVisible(s.ctx, s.me, row)) throw notFound();
    return row;
  }

  /* ---------- 쓰기 ---------- */

  private write<T>(actor: Actor, origin: WriteOrigin, fn: (s: W) => Promise<T>): Promise<T> {
    return this.db.transaction(async (tx) => {
      await lockTypeRules(tx);
      const { ctx, me } = await writer(tx, actor, origin);
      return fn({ ...(await loadScene(tx, ctx, me)), tx });
    });
  }
  /** 고칠 타입 — 404 → 403 → 409 rev */
  private target(s: W, actor: Actor, ab: string, rev: number, promote = false): TypeRow {
    const row = this.find(s, ab);
    assertCan((u) => (promote ? typePromoteDenyCode : typeDenyCode)(s.ctx, u, row), s.me, actor, promote ? '표준으로 올리기' : '타입을 저장');
    if (row.rev !== rev) throw stale(row.rev);
    return row;
  }
  /** 등록 · 수정 창의 막는 검사 — 겹침은 409, 나머지는 400 + rules 글 */
  private check(s: W, d: TypeDraft, old?: LogicalType): void {
    const systems = liveSystems(s);
    for (const p of typeCreateProblems(d, { types: s.types, systems, sysName: sysNameOf(s), ...(old ? { old } : {}) })) {
      if (p.level !== 'block') continue;
      if (p.field === 'ab' && !typeAbbrError(d.ab, d.kind, [])) throw duplicate('ab', p.text); // 꼴은 맞다 = 남은 이유는 겹침
      if (p.field === 'name') throw duplicate('name', p.text);
      throw badFormat(p.field, p.text);
    }
  }
  /** 저장 뒤의 응답 값 */
  private async saved(s: W, ab: string, ver: number, remapped: readonly string[], request: TypeRequestDto | null): Promise<TypeSavedDto> {
    const now = { ...(await loadScene(s.tx, s.ctx, s.me)), tx: s.tx };
    const row = now.rows.find((t) => t.ab === ab)!, t = toLogicalType(row);
    const seen = seenSystems(now);
    return {
      type: typeDto(now, row, await loadUsage(s.tx, now)), ver,
      noMap: t.status === '사용' ? seen.filter((x) => typeStateOf(t, x).state === 'no_map').map((x) => x.code) : [],
      remapped: seen.map((x) => x.code).filter((c) => remapped.includes(c)), request,
    };
  }

  /** 멱등 키를 차지 · 재생하기 전의 범위 검사(@IdempotencyScope) — 담당을 잃은 사람에게 저장된 응답을 다시 주지 않는다 */
  async assertCreateScope(actor: Actor, raw: unknown): Promise<void> {
    const c = checkTypeCreateBody(raw);
    if (!c.ok) return; // 형식 오류는 처리기가 400으로
    const { ctx, me } = await viewer(this.db, actor);
    assertCan((u) => typeDenyCode(ctx, u, c.value), me, actor, '타입을 등록');
    if (c.value.requestId === null) return;
    // 응답에 요청 정보가 들어 있다 — 기관 공통 타입이어도 저장된 요청의 시스템을 지금 맡고 있어야 한다(R-27). 없는 요청은 처리기가 404로
    const [r] = await this.db.select({ system: R.systemCode }).from(R).where(eq(R.id, c.value.requestId));
    if (r) assertCan((u) => typeRequestHandleDenyCode(ctx, u, r.system), me, actor, '요청을 처리');
  }
  /** 멱등 재생 본문 — 그사이 조회 범위가 좁아졌으면 볼 수 없는 시스템의 코드 · 쓰는 곳 수를 뺀다(R-28) */
  async replayCreated(actor: Actor, body: unknown): Promise<TypeSavedDto> {
    const r = body as TypeSavedDto;
    return this.read(actor, async (s) => {
      const seen = new Set(seenSystems(s).map((x) => x.code));
      const u = s.types.some((t) => t.ab === r.type.ab) ? (await loadUsage(s.tx, s)).of(r.type.ab) : null;
      const usage = !u ? { domains: 0, attrs: 0 } : u.partial ? { domains: u.domains.length, attrs: u.attrs } : r.type.usage;
      return { ...r, type: { ...r.type, usage }, noMap: r.noMap.filter((c) => seen.has(c)), remapped: r.remapped.filter((c) => seen.has(c)) };
    });
  }

  async create(actor: Actor, raw: unknown, origin: WriteOrigin): Promise<TypeSavedDto> {
    const b = parsed(raw, checkTypeCreateBody(raw), NEED);
    return this.write(actor, origin, async (s) => {
      assertCan((u) => typeDenyCode(s.ctx, u, b), s.me, actor, '타입을 등록');
      const ask = b.requestId === null ? null : await this.askedBy(s, actor, b);
      if (b.scope !== TYPE_SCOPE_COMMON && !liveSystems(s).some((x) => x.code === b.scope)) throw badFormat('scope', '없는 시스템입니다');
      this.check(s, b);
      await s.tx.insert(LT).values({
        ab: b.ab, name: b.name, arg: b.arg, kind: b.kind, dbms: b.dbms, scope: b.scope, phys: physOf(b.phys), description: b.description, why: b.why, createdBy: s.me.id,
      });
      const after = auditValues({ ...b, phys: b.phys as Record<string, string>, status: '사용' });
      const ver = await record(s.tx, s.me, origin, { act: 'add', abs: [b.ab], system: systemOf(b), target: typeTargetText(b), why: b.why, detail: { after }, after });
      let request: TypeRequestDto | null = null;
      if (ask) {
        const closed = await closeRequest(s.tx, ask, s.me, { state: 'registered', ab: b.ab });
        const sysName = s.systems.find((x) => x.code === ask.systemCode)?.name ?? ask.systemCode;
        await notifyRequest(s.tx, s.ctx, closed, [resultNotice(s.ctx, closed, { ab: b.ab, name: b.name }, sysName)]);
        request = requestDto(s.ctx, s.me, closed, sysName);
      }
      return this.saved(s, b.ab, ver, [], request);
    });
  }
  /** 이 등록으로 닫을 요청 — 행을 잠근 뒤 담당 → rev → 상태 → 적용 범위 */
  private async askedBy(s: W, actor: Actor, b: TypeCreateBody) {
    const r = await lockRequest(s.tx, b.requestId!);
    if (!r) throw notFound();
    assertCan((u) => typeRequestHandleDenyCode(s.ctx, u, r.systemCode), s.me, actor, '요청을 처리');
    if (r.rev !== b.requestRev) throw stale(r.rev);
    if (r.state !== 'open') throw conflict('request_closed');
    if (b.scope !== TYPE_SCOPE_COMMON && b.scope !== r.systemCode) throw conflict('request_system');
    return r;
  }

  async update(actor: Actor, ab: string, ifMatch: string | undefined, raw: unknown, origin: WriteOrigin): Promise<TypeSavedDto> {
    const rev = parseIfMatch(ifMatch), b = parsed(raw, checkTypeUpdateBody(raw), NEED);
    return this.write(actor, origin, async (s) => {
      const row = this.target(s, actor, ab, rev), old = toLogicalType(row);
      if (row.status !== '사용') throw conflict('retired');
      // 막는 판정은 원본에서 전부(D-110 5) — 축약명 · 인자를 바꿀 때만 읽는다
      const used = (b.ab !== row.ab || b.arg !== row.arg) && await usedAnywhere(s.tx, s.types, await loadDomains(s.tx), ab);
      if (used) throw conflict(b.ab !== row.ab ? 'in_use_ab' : 'in_use_arg');
      const draft: TypeDraft = { ...b, kind: row.kind, dbms: row.dbms, scope: row.scope };
      this.check(s, draft, old);
      const next: LogicalType = { ...old, ab: b.ab, arg: b.arg, phys: b.phys };
      await s.tx.update(LT).set({ ab: b.ab, name: b.name, arg: b.arg, phys: physOf(b.phys), description: b.description, rev: rev + 1 }).where(eq(LT.ab, ab));
      const remapped: string[] = [];
      await changeMaps(s.tx, s.systems, s.me.id, (x) => {
        const stored = x.rules[ab];
        // 저장한 칸이 없으면 기본 규칙이 곧 새 물리 타입을 쓴다 — 바뀐 시스템으로 알리기만 한다
        const fresh = fitsLive(old, x) ? remappedRules(old, b, x.dbms, stored ?? defaultTypeRules(x.dbms, old)) : null;
        const same = fresh && !stored && JSON.stringify(defaultTypeRules(x.dbms, next)) === JSON.stringify(fresh);
        if (fresh && JSON.stringify(fresh) !== JSON.stringify(stored ?? defaultTypeRules(x.dbms, old))) remapped.push(x.code);
        const rules = fresh && !same ? fresh : stored;
        if (!rules || (b.ab === ab && rules === stored)) return null;
        return { ...Object.fromEntries(Object.entries(x.rules).filter(([k]) => k !== ab)), [b.ab]: rules };
      });
      const before = auditValues(row), after = auditValues({ ...row, ...b, phys: b.phys as Record<string, string> });
      const ver = await record(s.tx, s.me, origin, {
        act: 'edit', abs: [...new Set([ab, b.ab])], system: systemOf(row), target: typeTargetText({ ab, name: b.name }, b.ab === ab ? undefined : b.ab), why: b.why, detail: { before, after }, before, after,
      });
      return this.saved(s, b.ab, ver, remapped, null);
    });
  }

  async setStatus(actor: Actor, ab: string, ifMatch: string | undefined, raw: unknown, origin: WriteOrigin): Promise<TypeSavedDto> {
    const rev = parseIfMatch(ifMatch), b = parsed(raw, checkTypeStatusBody(raw), NEED);
    return this.write(actor, origin, async (s) => {
      const row = this.target(s, actor, ab, rev);
      if (row.status === b.status) throw conflict('status');
      if (b.status === '중지') {
        if (await usedAnywhere(s.tx, s.types, await loadDomains(s.tx), ab)) throw conflict('in_use');
      } else {
        if (row.movedTo) throw conflict('moved');
        if (s.rows.some((t) => t.ab !== ab && t.status === '사용' && t.name === row.name)) throw duplicate('name', '같은 이름의 타입이 있습니다');
      }
      await s.tx.update(LT).set({ status: b.status, rev: rev + 1 }).where(eq(LT.ab, ab));
      const ver = await record(s.tx, s.me, origin, {
        act: b.status === '중지' ? 'stop' : 'reuse', abs: [ab], system: systemOf(row), target: typeTargetText(row), why: b.why, before: { status: row.status }, after: { status: b.status },
      });
      return this.saved(s, ab, ver, [], null);
    });
  }

  /** 옮기기 · 표준으로 올리기 — 새 타입 + 매핑 칸 복사 + 쓰는 도메인 이름 바꾸기 + 옛 타입 사용 중지(movedTo). 모델 문서는 고치지 않는다(D-110 1) */
  async move(actor: Actor, ab: string, ifMatch: string | undefined, raw: unknown, origin: WriteOrigin, promote: boolean): Promise<TypeMovedDto> {
    const rev = parseIfMatch(ifMatch), { to, why } = parsed(raw, checkTypeMoveBody(raw), NEED);
    return this.write(actor, origin, async (s) => {
      const row = this.target(s, actor, ab, rev, promote), old = toLogicalType(row);
      if (row.status !== '사용') throw conflict('retired');
      if (promote && row.kind !== 'add') throw conflict(row.kind === 'dbms' ? 'dbms_promote' : 'std_promote');
      const kind = promote ? 'std' : row.kind, e = typeAbbrError(to, kind, s.types, { sysName: sysNameOf(s) });
      if (e) throw typeAbbrError(to, kind, []) ? badFormat('to', e) : duplicate('to', e);
      const all = await loadDomains(s.tx, true);
      const mine = domainsOf(s.types, all, ab);
      if (!promote && !mine.length && !await usedAnywhere(s.tx, s.types, all, ab)) throw conflict('unused');
      const moved = await this.planRenames(s, old, to, why, promote, mine, all);
      // 바꾸기 전에 센다 — 볼 수 있는 것만(R-28)
      const book = await loadUsage(s.tx, s), seen = new Set(seenDomains(s, mine).map((d) => d.id));
      const counts = { domains: moved.filter((m) => seen.has(m.id)).length, terms: await countTerms(s.tx, s, [...seen]), attrs: book.of(ab).attrs };
      // 도메인 먼저 — 판정 세대 잠금 순서(dict → type)를 다른 경로와 맞춘다
      for (const m of moved) {
        await s.tx.update(DOM).set({ name: m.to, chosung: chosungOf(m.to), ver: m.ver + 1, updatedAt: sql`now()`, ...(m.dataType === ab ? { dataType: to } : {}) }).where(eq(DOM.id, m.id));
      }
      const phys: Record<string, string> = { ...(row.phys ?? {}) };
      const rulesOf = (x: { code: string; dbms: Dbms; rules: TypeMap }) => (fitsLive(old, x) ? this.rulesIn(old, x) : []);
      if (promote) for (const x of liveSystems(s)) {
        const first = rulesOf(x)[0]?.t;
        if (first && !phys[x.dbms]) phys[x.dbms] = first;
      }
      await s.tx.update(LT).set({ status: '중지', rev: rev + 1 }).where(eq(LT.ab, ab));
      const made = { ab: to, name: row.name, arg: row.arg, kind: promote ? 'std' as const : row.kind, dbms: row.dbms, scope: promote ? TYPE_SCOPE_COMMON : row.scope, phys: physOf(phys), description: row.description };
      await s.tx.insert(LT).values({ ...made, why, createdBy: s.me.id });
      await s.tx.update(LT).set({ movedTo: to }).where(eq(LT.ab, ab));
      const now: LogicalType = { ...old, ab: to, kind: made.kind, scope: made.scope, phys: phys as NonNullable<LogicalType['phys']> };
      await changeMaps(s.tx, s.systems, s.me.id, (x) => {
        const rules = x.rules[ab] ?? rulesOf(x);
        // 저장한 칸은 그대로 복사. 저장하지 않은 기본 규칙도 새 축약명의 기본과 다르면 적어 둔다(표준 타입의 기본 규칙은 축약명에 달려 있다)
        const need = x.rules[ab] ? true : rules.length > 0 && JSON.stringify(rules) !== JSON.stringify(defaultTypeRules(x.dbms, now));
        return need ? { ...x.rules, [to]: rules } : null;
      });
      const ver = await record(s.tx, s.me, origin, {
        act: promote ? 'promote' : 'move', abs: [ab, to], system: systemOf(row), target: typeTargetText(row, to), why, before: auditValues(row), after: auditValues({ ...row, ...made, status: '사용' }),
      });
      if (moved.length) {
        // 변경 기록의 글에는 이름도 수도 싣지 않는다 — 남의 시스템 전용 도메인이 섞일 수 있다(R-28). 전부는 감사에 남는다
        await record(s.tx, s.me, origin, {
          act: 'rename', abs: [ab, to], system: systemOf(row), target: typeTargetText(row, to), why, detail: { renames: moved.map((m) => ({ id: m.id, from: m.from, to: m.to, system: m.system })) },
          // 감사 대상 = 바뀐 도메인 이름(목업 datatypes.html 355 ‘a → b, …’ — F-1191). 감사는 Admin · 감사 화면만 보고 전부 남긴다(변경 기록 글과 다름)
          auditTarget: moved.map((m) => `${m.from} → ${m.to}`).join(', ').slice(0, 1000), after: { renames: moved.map((m) => `${m.from} → ${m.to}`).join(' · ').slice(0, 2000) },
        });
      }
      const type = (await this.saved(s, to, ver, [], null)).type;
      return { from: ab, type, ver, renames: moved.filter((m) => seen.has(m.id)).map((m) => ({ from: m.from, to: m.to })), counts };
    });
  }

  /** 바꿀 도메인 이름 — 공통표준 · 결재 중 · 이름 겹침이면 막는다 */
  private async planRenames(s: W, t: LogicalType, to: string, why: string, promote: boolean, mine: readonly DomRow[], all: readonly DomRow[]): Promise<Array<DomRow & { from: string; to: string }>> {
    if (mine.some((d) => d.src === 'common')) throw conflict('domain_common');
    const moved = mine.flatMap((d) => typeRenames([d.name], t.ab, to, s.types).map((r) => ({ ...d, from: d.name, to: r.to })));
    if (!moved.length) return [];
    const names = moved.map((m) => m.to);
    if (typeMoveProblems({ type: t, to, why, promote, domains: moved.map((m) => m.from), known: all.map((d) => d.name), types: s.types }).some((p) => p.field === 'to')) throw conflict('domain_exists');
    if (new Set(names).size !== names.length) throw conflict('domain_exists');
    // 수정 · 폐기 신청 중인 도메인, 새 이름으로 신청 중인 도메인
    const held = await this.held(s.tx, moved.map((m) => m.id), names.map(reserveNorm));
    if (held) throw conflict('domain_reserved');
    return moved;
  }
  private async held(q: Q, ids: readonly string[], keys: readonly string[]): Promise<boolean> {
    const { rows } = await q.execute(sql`select 1 from dict.item_reservations where kind = 'domain' and (item_id = any(${textArr(ids)}) or name_key = any(${textArr(keys)})) limit 1`);
    return rows.length > 0;
  }
}
