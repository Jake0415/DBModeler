import {
  ENCRYPT_KIND_NAME, NO_SECURITY, PRIVACY_KIND_NAME, PRIVACY_LIMITS, attrSecurityFrom, domainSecurityOf, privacyTextLen,
  type AttrSecurity, type DomainSecurity, type DomainSecurityRow, type EncryptKind, type PrivacyKind,
} from '@neodb/domain';
import { ownGet } from './own-keys.js';

/**
 * 개인정보 보호조치 판정(T-P3-801 · R5 · D-111) — 도메인 → 속성 상속, 속성은 더 강하게만, 개인정보 컬럼 판정. 순수.
 * 화면 · API(개인정보 컬럼 수) · worker(산출물) · 모델 검증이 같은 함수를 쓴다.
 */

/** 강한 순서: 없음 < 일반 < (고유식별 · 민감) — 같은 순위인 둘은 서로 바꿀 수 없다 */
const RANK: Readonly<Record<PrivacyKind, number>> = { none: 0, general: 1, unique: 2, sensitive: 2 };
const clash = (a: PrivacyKind, b: PrivacyKind): boolean => a !== b && RANK[a] === RANK[b];
const trim = (s: string | null | undefined): string => (s ?? '').trim();

/** 고유식별 · 민감인데 암호화가 없다(D-111 4) */
export const privacyNeedsEncryption = (s: Pick<DomainSecurity, 'kind' | 'enc'>): boolean => RANK[s.kind] === 2 && s.enc === 'none';
export const privacyEncText = (kind: PrivacyKind): string => `${PRIVACY_KIND_NAME[kind]}인데 암호화가 없음`;

/* ---------- 상속 ---------- */

/** 최종 보안 값 — source = none 지정 없음 · dom 도메인 상속 · direct 속성 직접 지정이 값을 바꿈 */
export interface FinalSecurity extends DomainSecurity {
  source: 'none' | 'dom' | 'direct';
  /** 직접 지정 사유(직접 지정일 때만) */
  why: string;
  /** why 사유 없는 직접 지정 · conflict 고유식별 ↔ 민감(도메인 값을 쓴다) */
  issue: 'why' | 'conflict' | null;
}

/** 도메인 값 + 속성 직접 지정 → 최종 값. 도메인보다 약한 지정은 무시한다(도메인이 나중에 강해져도 낮아지지 않는다) */
export function finalSecurity(dom: DomainSecurity, own: AttrSecurity | null): FinalSecurity {
  const kindUp = !!own?.kind && RANK[own.kind] > RANK[dom.kind];
  const encUp = !!own?.enc && own.enc !== dom.enc;
  const conflict = !!own?.kind && clash(own.kind, dom.kind);
  const direct = kindUp || encUp;
  return {
    kind: kindUp ? own!.kind! : dom.kind,
    enc: encUp ? own!.enc! : dom.enc,
    method: encUp ? null : dom.method,
    basis: (direct && own!.basis) || dom.basis,
    source: direct ? 'direct' : dom.kind === 'none' && dom.enc === 'none' ? 'none' : 'dom',
    why: direct ? own!.why : '',
    issue: conflict ? 'conflict' : direct && !own!.why ? 'why' : null,
  };
}

/* ---------- 속성에서 고치기 ---------- */

/** 화면에서 고른 값 — 구분 · 암호화는 최종 값 그대로(없음 포함) */
export interface AttrSecurityInput { kind: PrivacyKind; enc: EncryptKind; basis?: string | null; why: string }
export interface AttrSecurityProblem { field: 'kind' | 'enc' | 'basis' | 'why'; msg: string }

/** 고른 값 → 저장할 직접 지정(도메인과 같으면 null = `sec` 칸을 지운다). 더 강하게만 · 바꿨으면 사유 필수 */
export function attrSecurityEdit(dom: DomainSecurity, v: AttrSecurityInput): { ok: true; value: AttrSecurity | null } | { ok: false; problems: AttrSecurityProblem[] } {
  const problems: AttrSecurityProblem[] = [];
  const add = (field: AttrSecurityProblem['field'], msg: string) => problems.push({ field, msg });
  const kind = v.kind !== 'none' && v.kind !== dom.kind ? v.kind : null;
  const enc = v.enc !== 'none' && v.enc !== dom.enc ? v.enc : null;
  const basis = trim(v.basis), why = trim(v.why);
  if (clash(v.kind, dom.kind)) add('kind', `고유식별정보와 민감정보는 서로 바꿀 수 없습니다 — 도메인(${PRIVACY_KIND_NAME[dom.kind]})을 고치세요`);
  else if (RANK[v.kind] < RANK[dom.kind]) add('kind', `도메인보다 약하게 바꿀 수 없습니다 — 도메인 값: ${PRIVACY_KIND_NAME[dom.kind]}`);
  if (v.enc === 'none' && dom.enc !== 'none') add('enc', `도메인에서 정한 암호화를 없앨 수 없습니다 — 도메인 값: ${ENCRYPT_KIND_NAME[dom.enc]}`);
  if (privacyTextLen(basis) > PRIVACY_LIMITS.basis) add('basis', `법정 근거는 ${PRIVACY_LIMITS.basis}자까지입니다`);
  if ((kind || enc) && !why) add('why', '도메인과 다르게 정하는 사유를 적으세요');
  else if (privacyTextLen(why) > PRIVACY_LIMITS.why) add('why', `사유는 ${PRIVACY_LIMITS.why}자까지입니다`);
  if (problems.length) return { ok: false, problems };
  return { ok: true, value: kind || enc ? { kind, enc, basis: basis && basis !== dom.basis ? basis : null, why } : null };
}

/* ---------- 옛 글 ---------- */

/**
 * 표 등록 · 화면에서 쓰던 글 → 값. 모르는 글은 null(오류로 알린다). ‘구분 · 암호화’ 순서 무관.
 * ‘암호화 대상’은 개인정보 여부를 말하지 않으므로 구분 없음 + 양방향이다.
 */
export function readSecurityText(s: string): { kind: PrivacyKind; enc: EncryptKind } | null {
  let kind: PrivacyKind | null = null, enc: EncryptKind | null = null;
  for (const part of s.normalize('NFC').split(/[·+,/]/)) {
    const t = part.replace(/\s+/g, '');
    if (!t) continue;
    const k: PrivacyKind | null = /^(일반)?개인정보$/.test(t) ? 'general' : /^고유식별(정보)?$/.test(t) ? 'unique' : /^민감(정보)?$/.test(t) ? 'sensitive' : null;
    if (k) {
      if (kind) return null;
      kind = k;
    } else if (/^(암호화대상|암호화(\(.*\))?|(양방향|단방향)(\(.*\))?)$/.test(t)) {
      if (enc) return null;
      enc = t.includes('단방향') ? 'one' : 'two';
    } else if (t !== '없음') return null;
  }
  return { kind: kind ?? 'none', enc: enc ?? 'none' };
}

/** 구분 · 암호화 → 도메인 신청 값 칸(DICT_AFTER_FIELDS.domain) — 옛 칸도 함께 채워 옛 화면 · 조회가 깨지지 않는다 */
export function securityAfter(s: { kind: PrivacyKind; enc: EncryptKind }, basis?: string | null): Record<string, unknown> {
  return {
    privacyKind: s.kind, personal: s.kind !== 'none', encrypted: s.enc !== 'none', encryptMethod: s.enc === 'none' ? null : ENCRYPT_KIND_NAME[s.enc],
    ...(basis === undefined ? {} : { privacyBasis: trim(basis) || null }),
  };
}

/* ---------- 개인정보 컬럼 ---------- */

export type DomainSecurityEntry = DomainSecurity & { id: string; name: string };
/** 속성의 dom(도메인 id 또는 이름) → 보안 값, 없으면 null */
export type DomainSecurityLookup = (dom: string) => DomainSecurityEntry | null;

/** 사전 도메인 행(보안 값이 있는 것만 넘겨도 된다) → 찾기. 이름이 겹치면 강한 쪽, id가 이름보다 먼저 */
export function domainSecurityLookup(rows: ReadonlyArray<DomainSecurityRow & { id: string; name: string }>): DomainSecurityLookup {
  const m = new Map<string, DomainSecurityEntry>();
  const all = rows.map((r): DomainSecurityEntry => ({ id: r.id, name: r.name, ...domainSecurityOf(r) }));
  for (const d of all) {
    const p = m.get(d.name);
    if (!p || RANK[d.kind] > RANK[p.kind] || (RANK[d.kind] === RANK[p.kind] && p.enc === 'none')) m.set(d.name, d);
  }
  for (const d of all) m.set(d.id, d);
  return (dom) => m.get(dom) ?? null;
}

/**
 * 속성의 직접 지정 — `sec` 칸(domain AttrSecurity). 예전 꼴(sec 글자 · true + enc · secReason 글자)도 읽는다. 자기 키만 본다.
 * 예전 글이 ‘암호화 대상’처럼 암호화만 말하면 구분은 없음이다(개인정보 컬럼으로 세지 않는다 — privacyColumns). 뜻을 모르는 글은 일반 개인정보로 읽는다.
 */
export function attrSecurityOf(a: object): AttrSecurity | null {
  const own = (k: string) => ownGet(a as Record<string, unknown>, k);
  const str = (k: string) => { const v = own(k); return typeof v === 'string' ? v.trim() : ''; };
  const s = own('sec');
  if (s !== true && !str('sec')) return attrSecurityFrom(s);
  const t = readSecurityText(str('sec')) ?? { kind: 'general', enc: 'none' };
  const e = str('enc');
  const enc = e && e !== '없음' ? (e.includes('단방향') ? 'one' : 'two') : t.enc;
  return attrSecurityFrom({ kind: s === true ? 'general' : t.kind, enc, why: str('secReason') });
}

/** oldNoWhy = 예전 꼴의 직접 지정인데 사유가 없다 — 예전에는 사유를 적을 곳이 없었으므로 모델 검증이 막지 않고 경고한다 */
export interface AttrPrivacy { security: FinalSecurity; domain: { id: string; name: string } | null; oldNoWhy: boolean }

/** 속성 하나의 최종 보안 값 */
export function attrPrivacy(a: object, look: DomainSecurityLookup): AttrPrivacy {
  const { dom, sec } = { dom: ownGet(a as Record<string, unknown>, 'dom'), sec: ownGet(a as Record<string, unknown>, 'sec') };
  const d = typeof dom === 'string' && dom ? look(dom) : null;
  const own = attrSecurityOf(a);
  return { security: finalSecurity(d ?? NO_SECURITY, own), domain: d && { id: d.id, name: d.name }, oldNoWhy: !!own && !own.why && typeof sec !== 'object' };
}

export interface PrivacyEntityLike {
  id: string; name: string; phys: string; ref?: unknown; del?: unknown;
  attrs: ReadonlyArray<{ id: string; name: string; phys: string; del?: unknown }>;
}
export interface PrivacyColumn extends AttrPrivacy { entityId: string; attrId: string; /** ‘테이블.컬럼’(물리명이 없으면 논리명) — outputs.exports.pii_cols의 값 */ column: string }

/** 개인정보 컬럼(최종 구분이 ‘없음’이 아닌 것) — 엔터티 · 속성 순. 참조 사본 · 지운 것은 뺀다. 암호화 표시만 있는 컬럼(옛 ‘암호화 대상’)은 개인정보가 아니므로 세지 않는다 */
export function privacyColumns(entities: readonly PrivacyEntityLike[], look: DomainSecurityLookup): PrivacyColumn[] {
  const out: PrivacyColumn[] = [];
  for (const e of entities) {
    if (e.ref || e.del) continue;
    for (const a of e.attrs) {
      if (a.del) continue;
      const p = attrPrivacy(a, look);
      if (p.security.kind !== 'none') out.push({ entityId: e.id, attrId: a.id, column: `${e.phys || e.name}.${a.phys || a.name}`, ...p });
    }
  }
  return out;
}

/** 산출물 칸(domain EXPORT_PRIVACY_HEADERS 순서) — 구분 · 암호화(도메인에 적힌 방법 그대로) · 출처 */
export function privacyCells(p: Pick<AttrPrivacy, 'security' | 'domain'>):[kind: string, enc: string, source: string] {
  const s = p.security;
  const source = s.source === 'none' ? '—' : s.source === 'direct' ? (s.why ? '직접 지정 · 사유 있음' : '직접 지정') : p.domain ? `도메인 상속(${p.domain.name})` : '도메인 상속';
  return [PRIVACY_KIND_NAME[s.kind], s.enc === 'none' ? ENCRYPT_KIND_NAME.none : (s.method ?? ENCRYPT_KIND_NAME[s.enc]), source];
}
