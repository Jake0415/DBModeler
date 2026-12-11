import {
  DBMS_LIST, TYPE_KIND_NAME, TYPE_SCOPE_COMMON, typeRegisteredText, typeRejectedText, typeRequestedText, type Actor, type Dbms, type LogicalType, type TypeArg, type TypeKind, type TypeMap, type TypeRule,
} from '@neodb/domain';
import { canUser, inScope, viewScopeOf, type RulesCtx } from './access.js';
import { denyCodeOf, type DenyCode } from './deny.js';
import { parseDomName } from './dict-check.js';
import type { NotifyDraft } from './notify.js';
import { dbmsKey, defaultTypeRules, physType, typeFits, typeRulesError, type PhysTypeReason, type SystemTypeMap } from './type-map.js';

/**
 * 데이터 타입 · 축약명 · 타입 요청 판정(T-P3-401 · SC-19) — 순수. 기준: 목업 datatypes.html · assets/app.js 484 ~ 620줄.
 * 물리 타입 계산 · 규칙 검사는 type-map.ts, 도메인 이름 풀기는 dict-check.ts parseDomName(여기서 다시 만들지 않는다).
 * 403(@neodb/rules typeDenyCode …)은 가드(x-perm) 뒤 서비스가 다시 본다 — 화면도 같은 함수로 버튼을 막는다.
 */

/* ---------- 권한 ---------- */

type TypeAt = Pick<LogicalType, 'kind' | 'scope'>;
/** 시스템 전용이면 그 시스템을 맡은 사람만(R-27) — PERMS의 type.std · type.add는 기관 범위라 여기서 시스템 코드를 더 본다 */
const inTypeScope = (u: Actor, scope: string): boolean => scope === TYPE_SCOPE_COMMON || inScope(u, scope);
const scoped = (deny: DenyCode | null, u: Actor | undefined, scope: string): DenyCode | null => deny ?? (u && !inTypeScope(u, scope) ? 'FORBIDDEN_SCOPE' : null);

/** 등록 · 수정 · 옮기기 · 상태 — t = 등록은 본문의 값, 나머지는 **저장된** 타입의 값(본문이 아니라) */
export const typeDenyCode = (ctx: RulesCtx, u: Actor | undefined, t: TypeAt): DenyCode | null => scoped(denyCodeOf(ctx, u, t.kind === 'std' ? 'type.std' : 'type.add'), u, t.scope);
/** 표준으로 올리기 — type.std + 시스템 전용이었다면 그 시스템 */
export const typePromoteDenyCode = (ctx: RulesCtx, u: Actor | undefined, t: Pick<LogicalType, 'scope'>): DenyCode | null => scoped(denyCodeOf(ctx, u, 'type.std'), u, t.scope);
/** 타입 요청 보내기 — 담당 시스템의 모델러 */
export const typeRequestDenyCode = (ctx: RulesCtx, u: Actor | undefined, system: string): DenyCode | null => denyCodeOf(ctx, u, 'type.request', { system });
/** 타입 요청 처리(등록 · 거절) — type.add + 요청한 시스템을 맡은 사람 */
export const typeRequestHandleDenyCode = (ctx: RulesCtx, u: Actor | undefined, system: string): DenyCode | null => scoped(denyCodeOf(ctx, u, 'type.add'), u, system);
/** 요청 목록에 보이는가 — type.add는 모두, 그 밖은 자기 것 */
export const typeRequestVisible = (ctx: RulesCtx, u: Actor, by: string): boolean => by === u.id || canUser(ctx, u, 'type.add');

const canViewSystem = (ctx: RulesCtx, u: Actor, system: string | null): boolean => !!system && canUser(ctx, u, 'model.view', { system });
/** 목록 · 상세에 싣는 타입인가 — 조회 범위 밖 시스템의 전용 타입은 빠진다 */
export const typeVisible = (ctx: RulesCtx, u: Actor, t: Pick<LogicalType, 'scope'>): boolean => t.scope === TYPE_SCOPE_COMMON || canViewSystem(ctx, u, t.scope);

/* ---------- 쓰는 곳(R-28) ---------- */

/** 도메인 한 줄 — system = 시스템 전용이면 그 코드(dict.domains.target_system), 기관 공통이면 null */
export interface TypeUseDomain { name: string; system: string | null }
/** 볼 수 있는 도메인 이름 — 남의 시스템 전용 도메인은 뺀다. 미리보기의 바뀌는 이름(renames) · 겹치는 이름(conflicts) · 옮긴 결과도 이것으로 거른 이름만 싣는다 */
export const typeVisibleDomains = (ctx: RulesCtx, u: Actor, domains: readonly TypeUseDomain[]): string[] =>
  domains.filter((d) => d.system === null || canViewSystem(ctx, u, d.system)).map((d) => d.name);
/** 속성 한 줄 — system = 소속 시스템(지워진 영역이면 null), type = 모델 문서의 논리 타입, domain = 연결한 도메인 이름 */
export interface TypeUseAttr { system: string | null; areaName: string; entity: string; attr: string; type: string | null; domain: string | null }
export interface TypeUsage {
  domains: string[];
  attrs: number;
  /** 표준 외 타입을 바로 고른 속성 — ‘영역 · 엔터티.속성’ */
  direct: string[];
  /** 조회 범위 안만 셌다 — 화면은 ‘열람 범위 밖은 세지 않았습니다’. 범위 밖에 쓰는 곳이 있는지와 상관없이 계정의 조회 범위로만 정한다 */
  partial: boolean;
}
type AbList = ReadonlyArray<Pick<LogicalType, 'ab' | 'movedTo'>>;
/** 지금 쓰는 타입의 축약명 — 옮긴 축약명이면 새 축약명. 등록되지 않은 축약명(직접 입력 등)이면 undefined */
const liveAb = (types: AbList, ab: string | null | undefined): string | undefined => (ab ? logicalTypeOf(types, ab)?.ab : undefined);

/**
 * 쓰는 곳 — 볼 수 있는 것만. 옮긴 축약명을 쓰는 곳은 새 타입이 쓰는 곳으로 센다(문서는 고치지 않으므로 옛 축약명이 남아 있다).
 * 사용 중지 · 축약명 변경을 막는 서버 판정도 같은 이음(logicalTypeOf)으로, 다만 조회 범위를 거르지 않고 모두 센다.
 */
export function typeUsageOf(ctx: RulesCtx, u: Actor, t: Pick<LogicalType, 'ab' | 'kind'>, src: { domains: readonly TypeUseDomain[]; attrs: readonly TypeUseAttr[]; types: AbList }): TypeUsage {
  let attrs = 0;
  const direct: string[] = [];
  const ofDomain = (name: string) => liveAb(src.types, parseDomName(name, src.types)?.ab) === t.ab;
  for (const a of src.attrs) {
    if (!canViewSystem(ctx, u, a.system)) continue;
    const picked = liveAb(src.types, a.type) === t.ab;
    if (!picked && !(a.domain && ofDomain(a.domain))) continue;
    attrs++;
    if (picked && !a.domain && t.kind !== 'std') direct.push(`${a.areaName} · ${a.entity}.${a.attr}`);
  }
  return { domains: typeVisibleDomains(ctx, u, src.domains).filter(ofDomain), attrs, direct, partial: viewScopeOf(u) !== 'org' };
}

/* ---------- 옮긴 축약명 ---------- */

/** 축약명 → 타입. 옮긴 축약명이면 새 타입으로 이어 간다 — 확정 사본 · 작업본의 옛 축약명을 고치지 않아도 물리 타입이 나온다 */
export function logicalTypeOf<T extends Pick<LogicalType, 'ab' | 'movedTo'>>(types: readonly T[], ab: string): T | undefined {
  let t = types.find((x) => x.ab === ab);
  const seen = new Set<string>();
  while (t?.movedTo && !seen.has(t.ab)) {
    seen.add(t.ab);
    const to = t.movedTo;
    const next = types.find((x) => x.ab === to);
    if (!next || seen.has(next.ab)) break;
    t = next;
  }
  return t;
}

/* ---------- 등록 · 수정 · 옮기기 검사 ---------- */

/** 시스템 코드 → 이름. 볼 수 없으면 null */
type SysName = (code: string) => string | null;
export interface TypeSystem { code: string; name: string; dbms: Dbms }
export interface TypeProblem { level: 'block' | 'warn'; field: string; text: string }

/** 축약명 검사(목업 typeAbbrErr) — 문제없으면 ''. except = 고치는 중인 자기 축약명 */
export function typeAbbrError(ab: string, kind: TypeKind, types: ReadonlyArray<Pick<LogicalType, 'ab' | 'name' | 'status' | 'scope'>>, o: { except?: string; sysName?: SysName } = {}): string {
  const s = ab.trim();
  if (!s) return '축약명을 입력하세요';
  if (/\d/.test(s)) return '숫자는 쓸 수 없습니다 — 도메인 이름의 길이 숫자와 섞입니다';
  if (!/^[A-Z]+$/.test(s)) return '영문 대문자만 씁니다';
  if (kind === 'std' && s.length !== 1) return '표준 축약명은 영문 대문자 1자입니다';
  if (kind !== 'std' && (s.length < 2 || s.length > 3)) return '추가 · DBMS 전용 축약명은 영문 대문자 2~3자입니다(1자는 표준 전용)';
  const dup = types.find((t) => t.ab === s && t.ab !== o.except);
  if (!dup) return '';
  const sys = dup.scope === TYPE_SCOPE_COMMON ? null : o.sysName?.(dup.scope) ?? null;
  // 볼 수 없는 시스템의 전용 타입이면 이름도 알리지 않는다(R-28) — 축약명은 기관에 하나라 겹침 자체는 알려야 한다
  if (dup.scope !== TYPE_SCOPE_COMMON && !sys) return `‘${s}’는 이미 있습니다 — 다른 시스템 전용`;
  const only = sys ? ` · ${sys} 전용` : '';
  return `‘${s}’는 이미 있습니다 — ${dup.name}${dup.status === '사용' ? '' : '(사용 중지)'}${only}`;
}

/** 물리 타입 칸이 필요한 DBMS(목업 physTargets) — DBMS 전용 = 그 DBMS · 시스템 전용 = 그 시스템의 DBMS · 표준 = 네 가지 · 공통 추가 = 쓰는 중인 DBMS */
export function typePhysTargets(t: { kind: TypeKind; dbms: Dbms | null; scope: string }, systems: readonly TypeSystem[]): Dbms[] {
  if (t.kind === 'dbms') return t.dbms ? [t.dbms] : [];
  if (t.scope !== TYPE_SCOPE_COMMON) return systems.filter((s) => s.code === t.scope).map((s) => s.dbms);
  return t.kind === 'std' ? [...DBMS_LIST] : [...new Set(systems.map((s) => s.dbms))];
}

const base = (t: string): string => t.replace(/\(.*$/, '').trim().toUpperCase();
/** 길이 없는 타입부터 — 목업 sort((a, b) => a.arg === '' ? 0 : 1) */
const bareFirst = (types: readonly LogicalType[]): LogicalType[] => [...types.filter((t) => t.arg === ''), ...types.filter((t) => t.arg !== '')];

export interface TypeDraft { kind: TypeKind; dbms: Dbms | null; scope: string; ab: string; name: string; arg: TypeArg; phys: Partial<Record<Dbms, string>>; why: string }
/** 등록 · 수정 창의 검사(목업 tProbs, 같은 차례) — block이 있으면 저장하지 않는다. old = 고치는 중인 타입, used = 쓰는 곳이 있음 */
export function typeCreateProblems(d: TypeDraft, c: { types: readonly LogicalType[]; systems: readonly TypeSystem[]; sysName?: SysName; old?: LogicalType; used?: boolean }): TypeProblem[] {
  const out: TypeProblem[] = [];
  const B = (field: string, text: string) => out.push({ level: 'block', field, text });
  const W = (text: string) => out.push({ level: 'warn', field: 'phys', text });
  const others = c.types.filter((t) => t.ab !== c.old?.ab && t.status === '사용');
  const e = typeAbbrError(d.ab, d.kind, c.types, { ...(c.old ? { except: c.old.ab } : {}), ...(c.sysName ? { sysName: c.sysName } : {}) });
  if (e) B('ab', e);
  if (c.old && c.used && d.ab !== c.old.ab) B('ab', '쓰는 곳이 있는 축약명은 바꾸지 않습니다 — [새 축약명으로 옮기기]를 쓰세요');
  if (c.old && c.used && d.arg !== c.old.arg) B('arg', '쓰는 곳이 있으면 인자를 바꿀 수 없습니다 — 도메인 이름의 길이 해석이 달라집니다');
  const name = d.name.trim();
  if (!name) B('name', '논리 타입 이름을 입력하세요');
  else if (others.some((t) => t.name === name)) B('name', '같은 이름의 타입이 있습니다');
  if (!d.why.trim()) B('why', '변경 사유를 입력하세요');
  for (const [k, v] of Object.entries(d.phys)) {
    const err = typeRulesError([{ lo: d.arg === '' ? null : 0, hi: null, t: v }], { arg: d.arg });
    if (err) B('phys', `${k}: ${err}`);
    const b = v.replace(/\(.*$/, '');
    const same = bareFirst(others).find((t) => defaultTypeRules(k, t).some((r) => base(r.t) === base(v)));
    if (same) W(`${k} ${b}는 이미 ${same.ab}(${same.name})가 씁니다 — 기존 타입을 쓰는 것이 맞는지 확인하세요`);
  }
  const miss = typePhysTargets(d, c.systems).filter((x) => !d.phys[x]);
  if (miss.length) W(`${miss.join(' · ')} 물리 타입이 비어 ‘매핑 없음’으로 남습니다`);
  return out;
}

const DBMS_PROMOTE = 'DBMS 전용 타입은 표준으로 올릴 수 없습니다 — 모든 DBMS의 물리 타입이 필요';

/** 옮기면 바뀌는 도메인 이름 — 축약명만 바꾸고 길이 · 소수점 기호는 쓰인 그대로 둔다 */
export function typeRenames(domains: readonly string[], from: string, to: string, types: AbList): Array<{ from: string; to: string }> {
  const out: Array<{ from: string; to: string }> = [];
  for (const raw of domains) {
    const n = raw.trim();
    const p = parseDomName(n, types);
    if (p?.ab !== from) continue;
    const tail = /[A-Z](\d*(?:[,_]\d+)?)$/.exec(n)?.[1] ?? '';
    out.push({ from: raw, to: p.cls + to + tail });
  }
  return out;
}

/** 옮기기 · 올리기 창의 검사(목업 mCheck) — domains = 이 타입을 쓰는 도메인 이름, known = 사전의 모든 도메인 이름 */
export function typeMoveProblems(x: { type: LogicalType; to: string; why: string; promote: boolean; domains: readonly string[]; known: readonly string[]; types: readonly LogicalType[]; sysName?: SysName }): TypeProblem[] {
  const out: TypeProblem[] = [];
  const B = (field: string, text: string) => out.push({ level: 'block', field, text });
  if (x.promote && x.type.kind === 'dbms') B('kind', DBMS_PROMOTE);
  const e = typeAbbrError(x.to, x.promote ? 'std' : x.type.kind, x.types, x.sysName ? { sysName: x.sysName } : {});
  if (e) B('to', e);
  if (!x.why.trim()) B('why', '변경 사유를 입력하세요');
  if (!e) {
    const known = new Set(x.known);
    for (const r of typeRenames(x.domains, x.type.ab, x.to, x.types)) if (known.has(r.to)) B('to', `도메인 ${r.to}이 이미 있습니다 — 다른 축약명을 고르세요`);
  }
  return out;
}

/** 상세 버튼을 막는 이유 — '' = 누를 수 있음 · 글 = 흐리게 + 툴팁 · null = 버튼 없음(목업 blkEdit · blkMove · blkStop) */
export interface TypeActWhy { edit: string | null; move: string | null; promote: string | null; stop: string | null; reuse: string | null }
export function typeActWhy(ctx: RulesCtx, u: Actor | undefined, t: LogicalType, used: { domains: number; attrs: number }): TypeActWhy {
  const SCOPE = '담당 시스템 밖이라 할 수 없습니다';
  const deny = typeDenyCode(ctx, u, t);
  const edit = deny === 'FORBIDDEN' ? (t.kind === 'std' ? '표준 타입은 DA만 고칩니다' : '타입 등록 권한(DA)이 필요합니다') : deny ? SCOPE : '';
  const pd = typePromoteDenyCode(ctx, u, t);
  const promote = pd === 'FORBIDDEN' ? '표준으로 올리기는 DA' : t.kind === 'dbms' ? DBMS_PROMOTE : pd ? SCOPE : '';
  const live = t.status === '사용';
  const off = live ? '' : '사용 중지한 타입입니다';
  const inUse = used.domains + used.attrs > 0;
  return {
    edit: edit || off,
    move: edit || off || (inUse ? '' : '쓰는 곳이 없어 [수정]에서 바로 바꿀 수 있습니다'),
    promote: t.kind === 'std' ? null : promote || off,
    stop: !live ? null : edit || (inUse ? `쓰는 곳(도메인 ${used.domains} · 속성 ${used.attrs})이 있어 사용 중지할 수 없습니다` : ''),
    reuse: live ? null : edit || (t.movedTo ? '옮긴 축약명은 다시 쓰지 않습니다' : ''),
  };
}

/* ---------- 시스템별 매핑 ---------- */

/** 이 시스템의 DBMS 기본값(목업 typeMapDefault(dbms, code)) — 이 시스템에 쓰는 타입 모두 */
export function defaultSystemTypeMap(code: string, dbms: string, types: readonly LogicalType[]): TypeMap {
  return Object.fromEntries(types.filter((t) => typeFits(t, code, dbms)).map((t) => [t.ab, defaultTypeRules(dbms, t)]));
}

/** 매핑 표 ‘점검’ 칸(목업 drawMap stt) */
export function typeMapRowCheck(rules: readonly TypeRule[], t: Pick<LogicalType, 'arg'>): { level: 'block' | 'warn' | 'ok'; text: string } {
  const err = typeRulesError(rules, t);
  if (err) return { level: 'block', text: err };
  const last = rules[rules.length - 1];
  if (!last) return { level: 'warn', text: '매핑 없음 — DDL 전 점검에서 막음' };
  return t.arg === 'f' && last.hi != null && last.hi < 9 ? { level: 'warn', text: `${last.hi}자리 넘으면 상한으로 줄임` } : { level: 'ok', text: '' };
}

/** 감사 · 변경 기록에 적는 규칙(목업 fmt) */
export const typeRulesText = (t: Pick<LogicalType, 'arg'>, rules: readonly TypeRule[]): string =>
  rules.map((r) => (t.arg === '' ? r.t : `${r.lo}~${r.hi ?? ''} ${r.t}`)).join(' / ') || '없음';

type SysMap = SystemTypeMap & { dbms: Dbms };
export type TypeState = 'ok' | 'no_map' | 'not_target';
/** 상세 ‘시스템별 물리 타입’ 한 줄. 사용 중지한 타입도 범위 · DBMS로만 본다(목업 sysRows) */
export function typeStateOf(t: LogicalType, m: SysMap): { state: TypeState; rules: TypeRule[] } {
  if (!typeFits({ ...t, status: '사용' }, m.code, m.dbms)) return { state: 'not_target', rules: [] };
  const rules = m.rules[t.ab] ?? defaultTypeRules(m.dbms, t);
  return { state: rules.length ? 'ok' : 'no_map', rules: [...rules] };
}

const SAMPLE_LEN: Readonly<Record<TypeArg, number | null>> = { n: 10, 'p,s': 15, f: 0, '': null };
/** 목록의 ‘예’ 열(목업 sample) — 이 시스템의 물리 타입 하나 */
export function typeSample(t: LogicalType, m: SysMap): { state: TypeState; type: string | null } {
  const { state } = typeStateOf(t, m);
  return { state, type: state === 'ok' ? physType({ ...t, status: '사용' }, SAMPLE_LEN[t.arg], null, m.dbms, m).type : null };
}

/**
 * 타입을 고칠 때 한 시스템의 새 규칙(BH-datatypes-044) — 규칙이 없거나 첫 규칙이 아직 기본값이면 새 물리 타입으로 바꾼다. 바꿀 것이 없으면 null.
 * 인자가 바뀌면(쓰는 곳이 없을 때만) 옛 범위가 새 인자에 맞지 않으므로 규칙 하나로 다시 만든다.
 */
export function remappedRules(prev: LogicalType, next: { arg: TypeArg; phys: Partial<Record<Dbms, string>> }, dbms: Dbms, cur: readonly TypeRule[]): TypeRule[] | null {
  const t = next.phys[dbms];
  if (!t) return null;
  if (!cur.length || next.arg !== prev.arg) return [{ lo: next.arg === '' ? null : 0, hi: null, t }];
  const was = prev.phys?.[dbms] ?? defaultTypeRules(dbms, prev)[0]?.t;
  return cur[0]!.t === was && was !== t ? cur.map((r, i) => (i ? { ...r } : { ...r, t })) : null;
}

/** 도메인 이름 → 물리 타입(목업 domPhys) */
export function domainPhysType(name: string, types: readonly LogicalType[], dbms: string, m?: SystemTypeMap): { ab: string | null; type: string | null; warn: string; reason: PhysTypeReason } {
  const p = parseDomName(name, types);
  const t = p && logicalTypeOf(types, p.ab);
  return p && t ? { ab: p.ab, ...physType(t, p.len, p.sc, dbms, m) } : { ab: null, type: null, warn: '도메인 이름을 해석할 수 없음', reason: 'NO_MAP' };
}

/* ---------- 타입 요청 ---------- */

/** 요청 창의 막는 검사(목업 rCheck) */
export function typeRequestProblems(r: { system: string; phys: string; why: string }): string[] {
  return [!r.system && '담당 시스템이 없어 요청할 수 없습니다', !r.phys.trim() && '필요한 물리 타입을 입력하세요', !r.why.trim() && '이유를 입력하세요'].filter((x): x is string => !!x);
}
/** 이미 매핑된 물리 타입이면 알림 글(보낼 수는 있다) */
export function typeRequestWarning(phys: string, m: SysMap, sysName: string, types: readonly LogicalType[]): string {
  const p = base(phys);
  const hit = p && bareFirst(types.filter((t) => typeFits(t, m.code, m.dbms))).find((t) => typeStateOf(t, m).rules.some((r) => base(r.t) === p));
  return hit ? `${sysName}에는 이미 ${hit.ab}(${hit.name})가 ${p}로 매핑돼 있습니다 — 그 타입의 도메인을 쓰면 됩니다` : '';
}

type Req = { id: string; system: string; phys: string; why: string; by: string; byName: string };
/** 요청 알림 — 그 요청을 처리할 수 있는 사람(보낸 사람 제외). 새 outbox 토픽 없이 요청 트랜잭션에서 바로 쓴다(finishNotices 업무 키 `type-req:<id>:<rev>`) */
export function typeRequestNotices(ctx: RulesCtx, r: Req, sysName: string): NotifyDraft[] {
  const to = ctx.users.filter((u) => u.id !== r.by && typeRequestHandleDenyCode(ctx, u, r.system) === null).map((u) => u.id).sort();
  return to.length ? [{ to, kind: 'dict', target: { t: 'org' }, ...typeRequestedText(r, r.byName, sysName) }] : [];
}
/** 결과 알림 — 요청자에게(등록 · 거절) */
export const typeResultNotice = (r: Req, x: { ab: string; name: string } | { why: string }, sysName: string): NotifyDraft => ({
  to: [r.by], kind: 'dict', target: { t: 'own' }, ...('why' in x ? typeRejectedText(r, x.why) : typeRegisteredText(r, x, sysName)),
});

/** 변경 이력의 대상 글 — 목업 `${ab} · ${이름}` / `${옛} → ${새} · ${이름}` */
export const typeTargetText = (t: Pick<LogicalType, 'ab' | 'name'>, to?: string): string => `${t.ab}${to ? ` → ${to}` : ''} · ${t.name}`;
/** 종류 배지 글(목업 kindTag) */
export const typeKindText = (t: Pick<LogicalType, 'kind' | 'dbms'>): string => TYPE_KIND_NAME[t.kind] + (t.kind === 'dbms' ? ` · ${dbmsKey(t.dbms)}` : '');
/** 적용 범위 글(목업 scopeTxt) */
export const typeScopeText = (t: Pick<LogicalType, 'scope'>, sysName: SysName): string => (t.scope === TYPE_SCOPE_COMMON ? '기관 공통' : `${sysName(t.scope) ?? '다른 시스템'} 전용`);
