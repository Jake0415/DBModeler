/**
 * 업무 영역 정리의 순수 계산(T-P6-202) — DB 없이 시험한다.
 * 타입 변환(목업 app.js convertTypeByMap · typeConvBlocked · areaTypeChanges 598 ~ 617줄) · 참조 계획(moveAreaToSystem · copyRefPlan 619 ~ 660줄) ·
 * 막힘 → 오류(계약 조각 area-life: { code, message: msg, detail: { reason } }) · 본문 해석 · 모두 옮기기 계획 지문.
 */
import { createHash } from 'node:crypto';
import { AREA_LIFE_DENY, httpStatusOf, type AreaLifeDeny, type AreaLifeDenyReason, type ErrorCode, type LogicalType, type TypeMap } from '@neodb/domain';
import { logicalTypeOf, physType } from '@neodb/rules';
import { AppError, fail } from '../common/errors.js';
import type { AreaRelink, AreaRetype } from './area-doc.port.js';

/** 영역 작업본의 살아 있는 엔터티(계산에 쓰는 칸만) */
export interface DocAttr { id: string; name: string; type: string | null; len: number | null; scale: number | null }
export interface DocEnt { id: string; name: string; ref: { area: string; id: string } | null; attrs: DocAttr[] }
/** 시스템 타입 매핑(plan-context systemTypeMap과 같은 계산) */
export interface SysTypes { code: string; dbms: string; map: TypeMap }

const baseOf = (t: string): string => t.replace(/\(.*$/, '').trim().toUpperCase();
const hasArg = (t: string): boolean => /\((n|p|p,s)\)/i.test(t);
function argsOf(t: string): { len: number | null; scale: number | null } {
  const m = /\(([^)]*)\)\s*$/.exec(t);
  if (!m) return { len: null, scale: null };
  const [l, s] = m[1]!.split(',').map((x) => Number(x.trim()));
  return { len: Number.isFinite(l) ? l! : null, scale: s !== undefined && Number.isFinite(s) ? s : null };
}

/** 원래 시스템 매핑에서 이 물리 타입의 논리 타입 축약(목업 matchType — 글자 그대로 템플릿 먼저, 그다음 인자 있는 템플릿의 기본 이름) */
function abOfPhys(t: string, map: TypeMap): string | null {
  const s = t.trim().toUpperCase(), b = baseOf(t);
  for (const [ab, rules] of Object.entries(map)) for (const r of rules) if (!hasArg(r.t) && r.t.trim().toUpperCase() === s) return ab;
  for (const [ab, rules] of Object.entries(map)) for (const r of rules) if (hasArg(r.t) && baseOf(r.t) === b) return ab;
  return null;
}

/**
 * 영역을 다른 시스템으로 옮길 때의 타입 계획 — changes = 바꿀 속성(converted 수), blocked = 변환 불가 ‘엔터티.속성 타입’(경고만 — TP6101-06, 그대로 남김).
 * 속성 타입이 논리 타입 축약이면 DBMS와 무관하므로 바꾸지 않고, 대상 시스템에 맞지 않으면(매핑 없음) blocked.
 * 물리 타입이면 원래 매핑으로 논리 타입을 찾아 대상 매핑으로 다시 만든다 — 다르면 change, 대상에 없으면 blocked. 어느 매핑에도 없는 타입은 그대로.
 */
export function typePlan(ents: readonly DocEnt[], types: readonly LogicalType[], src: SysTypes, dst: SysTypes): { changes: AreaRetype[]; blocked: string[] } {
  const changes: AreaRetype[] = [];
  const blocked: string[] = [];
  if (src.code === dst.code) return { changes, blocked };
  for (const e of ents) {
    if (e.ref) continue;
    for (const a of e.attrs) {
      if (!a.type) continue;
      const label = `${e.name}.${a.name} ${a.type}`;
      const direct = logicalTypeOf(types, a.type);
      if (direct) {
        if (!physType(direct as LogicalType, a.len, a.scale, dst.dbms, { code: dst.code, rules: dst.map }).type) blocked.push(label);
        continue;
      }
      const ab = abOfPhys(a.type, src.map);
      const lt = ab ? logicalTypeOf(types, ab) : undefined;
      if (!lt) continue;
      const p = physType(lt as LogicalType, a.len, a.scale, dst.dbms, { code: dst.code, rules: dst.map });
      if (!p.type) { blocked.push(label); continue; }
      const to = baseOf(p.type), args = argsOf(p.type);
      const len = args.len ?? null, scale = args.scale ?? null;
      if (to !== baseOf(a.type) || len !== (a.len ?? null) || scale !== (a.scale ?? null)) changes.push({ entityId: e.id, attrId: a.id, type: to, len, scale });
    }
  }
  return { changes, blocked };
}

/** 영역 하나의 요약(참조 계획 입력) — systemCode = 지금 시스템, off = 사용 중지 · 삭제, copiedFrom = 복제 원본 */
export interface AreaNode { id: string; name: string; systemCode: string; off: boolean; deleted: boolean; copiedFrom: string | null }

/** 대상 시스템에서 원본 id → 사용 중 복제본(목업 copies — copiedFrom · !off) */
export function copiesIn(nodes: readonly AreaNode[], target: string): Map<string, AreaNode> {
  const m = new Map<string, AreaNode>();
  for (const n of nodes) if (n.systemCode === target && n.copiedFrom && !n.off && !m.has(n.copiedFrom)) m.set(n.copiedFrom, n);
  return m;
}

/**
 * 옮기기 참조 계획(TP6101-07 · 목업 moveAreaToSystem · system.html 211 · 212줄):
 * refsIn = 이 영역을 참조하는 원래 시스템 영역 이름, refsRelink = 나가는 참조 중 대상 복제본으로 다시 이을 영역, refsOut = 끊길 나가는 참조(원래 시스템에 남는 영역).
 * 나가는 참조가 이미 대상 시스템의 영역이면 그대로 이어진다(어느 목록에도 넣지 않음)
 */
export function moveRefPlan(areaId: string, ents: readonly DocEnt[], refBy: readonly AreaNode[], nodes: readonly AreaNode[], target: string) {
  const by = new Map(nodes.map((n) => [n.id, n]));
  const copies = copiesIn(nodes, target);
  const self = by.get(areaId);
  const refsIn = [...new Set(refBy.filter((n) => n.systemCode === self?.systemCode).map((n) => n.name))];
  const outIds = [...new Set(ents.filter((e) => e.ref && e.ref.area !== areaId).map((e) => e.ref!.area))];
  const relink: AreaRelink[] = [];
  const refsRelink: string[] = [], refsOut: string[] = [];
  for (const id of outIds) {
    const c = copies.get(id);
    if (c) { relink.push({ from: id, to: c.id, toName: c.name }); refsRelink.push(by.get(id)?.name ?? id); continue; }
    if (by.get(id)?.systemCode === target) continue;
    refsOut.push(by.get(id)?.name ?? id);
  }
  const relinkedEnts = ents.filter((e) => e.ref && relink.some((r) => r.from === e.ref!.area)).length;
  return { refsIn, refsOut, refsRelink, relink, relinkedEnts };
}

/**
 * 복제 참조 계획(목업 copyRefPlan · copyAreaToSystem): keep = 대상에 복제본이 있거나 대상 시스템 영역이거나 같은 회차에 처리할(pending) 참조, lost = 나머지(복제본에서 뺀다).
 * relink = 대상 복제본으로 다시 이을 것(pending은 회차 끝에 다시 잇는다 — 여기선 keep만), dropRefsTo = 뺄 참조의 영역
 */
export function cloneRefPlan(areaId: string, ents: readonly DocEnt[], nodes: readonly AreaNode[], target: string, pending: ReadonlySet<string> = new Set()) {
  const by = new Map(nodes.map((n) => [n.id, n]));
  const copies = copiesIn(nodes, target);
  const refs = ents.filter((e) => e.ref && e.ref.area !== areaId);
  const inT = (a: string) => copies.has(a) || by.get(a)?.systemCode === target || pending.has(a);
  const keep = refs.filter((e) => inT(e.ref!.area)), lost = refs.filter((e) => !inT(e.ref!.area));
  const relinkIds = [...new Set(refs.map((e) => e.ref!.area).filter((a) => copies.has(a)))];
  const relink: AreaRelink[] = relinkIds.map((a) => ({ from: a, to: copies.get(a)!.id, toName: copies.get(a)!.name }));
  const dropRefsTo = [...new Set(lost.map((e) => e.ref!.area))];
  return { keep: keep.length, lost: lost.length, relink, dropRefsTo, relinkedEnts: refs.filter((e) => copies.has(e.ref!.area)).length };
}

/** 막힘 → 계약 오류({ code, message: msg, detail: { reason } }). 입력 검사 막힘은 field도 */
const DENY_FIELD: Partial<Record<AreaLifeDenyReason, string>> = {
  why_required: 'why', why_too_long: 'why', name_required: 'name', name_too_long: 'name', name_taken_clone: 'name', confirm_required: 'confirm', same_system: 'target',
};
export function denyError(d: AreaLifeDeny): AppError {
  return new AppError(httpStatusOf(d.code), d.code as ErrorCode, d.msg, DENY_FIELD[d.reason], { reason: d.reason });
}
/** 이유 하나로 바로 오류 */
export const denyOf = (reason: AreaLifeDenyReason, msg?: string): AppError => {
  const def = AREA_LIFE_DENY[reason];
  return denyError({ reason, code: def.code, msg: msg ?? def.msg({}) });
};

/**
 * (F-1806 · TP6202-07) 정리 요청 진입 거절의 역할별 사유 — rules areaRequestGate와 같은 순서(Admin → 모델러 아님 → 담당 밖).
 * model.edit 판정(가드 · 서비스 앞 담당 범위)에 막힌 계정에게만 쓴다. canManage = PERMS area.manage(canUser). 모델러인데 담당 안이면 null(기본 거절)
 */
export function requestRoleDeny(canManage: boolean, modeler: boolean, outOfScope: boolean): AppError | null {
  if (canManage) return denyOf('admin_direct');
  if (!modeler) return denyOf('not_modeler');
  return outOfScope ? denyOf('not_scope') : null;
}

/** 작업본 포트가 없을 때(D-185) — 트랜잭션 전에 막는다 */
export const AREA_DOC_PENDING_MSG = '작업본 변경 준비 중 — 잠시 뒤 다시 시도하세요';
export const docPending = (): AppError => new AppError(503, 'SERVER_UNAVAILABLE', AREA_DOC_PENDING_MSG, undefined, { reason: 'area_doc_pending' });

/* ---------- 본문 해석(계약 스키마 — 모르는 칸 · 형식 틀림은 400 VALIDATION_MALFORMED) ---------- */

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
function only(body: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!isObj(body)) throw fail('VALIDATION_MALFORMED');
  for (const k of Object.keys(body)) if (!keys.includes(k)) throw fail('VALIDATION_MALFORMED', undefined, { field: k });
  return body;
}
const CODE_RE = /^[A-Z][A-Z0-9]{1,9}$/;
const HASH_RE = /^[0-9a-f]{64}$/;
function str(b: Record<string, unknown>, k: string, max: number, required = true): string {
  const v = b[k];
  if (v === undefined || v === null) { if (required) throw fail('VALIDATION_MALFORMED', undefined, { field: k }); return ''; }
  if (typeof v !== 'string' || v.length > max) throw fail('VALIDATION_MALFORMED', undefined, { field: k });
  return v;
}
function code(b: Record<string, unknown>, k: string): string {
  const v = str(b, k, 10);
  if (!CODE_RE.test(v)) throw fail('VALIDATION_MALFORMED', undefined, { field: k });
  return v;
}
function bool(b: Record<string, unknown>, k: string): boolean {
  if (typeof b[k] !== 'boolean') throw fail('VALIDATION_MALFORMED', undefined, { field: k });
  return b[k] as boolean;
}

export function parseCleanupBody(body: unknown): { kind: 'off' | 'delete'; why: string } {
  const b = only(body, ['kind', 'why']);
  if (b.kind !== 'off' && b.kind !== 'delete') throw fail('VALIDATION_MALFORMED', undefined, { field: 'kind' });
  return { kind: b.kind, why: str(b, 'why', 4000) };
}
export function parsePurgeBody(body: unknown): { confirm: boolean } {
  return { confirm: bool(only(body, ['confirm']), 'confirm') };
}
/** 다시 사용 · 되살리기 — 본문 없음(빈 객체도 받는다) */
export function parseEmptyBody(body: unknown): void {
  if (body === undefined || body === null) return;
  only(body, []);
}
export const parseMoveBody = (body: unknown): { target: string } => ({ target: code(only(body, ['target']), 'target') });
export function parseCloneBody(body: unknown): { target: string; name: string } {
  const b = only(body, ['target', 'name']);
  return { target: code(b, 'target'), name: str(b, 'name', 400) };
}
export function parseBulkBody(body: unknown): { target: string; planHash: string; owners: boolean; offOriginals: boolean } {
  const b = only(body, ['target', 'planHash', 'owners', 'offOriginals']);
  const planHash = str(b, 'planHash', 64);
  if (!HASH_RE.test(planHash)) throw fail('VALIDATION_MALFORMED', undefined, { field: 'planHash' });
  return { target: code(b, 'target'), planHash, owners: bool(b, 'owners'), offOriginals: bool(b, 'offOriginals') };
}
export const parseRequestBody = (body: unknown): { why: string } => ({ why: str(only(body, ['why']), 'why', 4000) });
/** 쿼리 target — 형식 틀림은 400 VALIDATION_FORMAT(field target) */
export function parseTargetQuery(v: unknown, required: boolean): string | null {
  if (v === undefined || v === '') {
    if (required) throw fail('VALIDATION_FORMAT', { label: '대상 시스템' }, { field: 'target' });
    return null;
  }
  if (typeof v !== 'string' || !CODE_RE.test(v)) throw fail('VALIDATION_FORMAT', { label: '대상 시스템' }, { field: 'target' });
  return v;
}

/**
 * 모두 옮기기 계획 지문 — 대상 · 행(순서 · 행위 · 건너뜀 이유 · 수)이 같으면 같다.
 * revs = 계획 당시 원본 시스템 · 영역 rev(F-1810 · TP6202-RR1-03 — 설명만 바뀐 것도 다른 계획)
 */
export interface PlanRevs { system: number; areas: ReadonlyArray<readonly [string, number]> }
export function planHashOf(target: string, rows: readonly unknown[], revs?: PlanRevs): string {
  return createHash('sha256').update(JSON.stringify(revs ? { target, rows, revs } : { target, rows })).digest('hex');
}
