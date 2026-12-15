import { SYSCOL_EXCLUDABLE, SYSCOL_NAME_RE, type LogicalType, type SyscolExcludable, type SystemColumnDef } from '@neodb/domain';
import { logicalTypeOf, physType, syscolsExcl, syscolsUpdateErrors, typeStr } from '@neodb/rules';
import { fail } from '../common/errors.js';
import { domainModelType } from '../std-align/std-align-calc.js';

/**
 * 시스템 컬럼 세트 W2(T-P5-404 · 33 §3-1 · BH-settings-051 · 160 · 161 · 162) — 순수 판정. DB · 잠금 · 감사는 system-life.service가 한다.
 *
 * 무변경 재시도와 If-Match의 판정 순서(F-1658 · TP5402-06 — 이 작업에서 정함):
 *   추가 · 빼기는 **무변경 판정이 먼저**다. 요청한 결과가 이미 세트에 있으면(같은 컬럼명이 있음 · 뺄 컬럼명이 없음) If-Match가 옛 값이어도
 *   쓰지 않고 200 + 지금 세트. 첫 응답을 잃고 옛 rev로 다시 보낸 재시도가 409로 끝나지 않게 한다. 바꿀 것이 있을 때만 If-Match를 보고 다르면 409 CONFLICT_STALE_REVISION.
 *   (저장 바 PUT system-columns는 세트 전체 값을 정하는 요청이라 기존대로 If-Match가 먼저다.)
 */

/** 저장된 행 → 계약 모양(옛 기본 네 줄은 termId 없음 → null) */
export function syscolsOf(raw: ReadonlyArray<{ termId?: string | null; term: string; name: string; type: string; req: boolean }>): SystemColumnDef[] {
  return raw.map((c) => ({ termId: c.termId ?? null, term: c.term, name: c.name, type: c.type, req: c.req }));
}

/** 저장된 제외 유형 → 순서 정규화(SYSCOL_EXCLUDABLE 순 — 모르는 값은 버린다) */
export const exclOf = (raw: readonly string[]): SyscolExcludable[] => syscolsExcl(raw.filter((x): x is SyscolExcludable => (SYSCOL_EXCLUDABLE as readonly string[]).includes(x)));

/** 저장 바 요청의 excl — 배열 · 겹침 없음 · SYSCOL_EXCLUDABLE 값만(D-169 ⑥ 어떤 부분집합이든). 틀리면 400 VALIDATION_FORMAT field excl */
export function parseExcl(v: unknown): SyscolExcludable[] {
  if (!Array.isArray(v) || v.some((x) => typeof x !== 'string') || new Set(v).size !== v.length || syscolsUpdateErrors([], v as string[]).length) {
    throw fail('VALIDATION_FORMAT', { label: '제외할 테이블 유형' }, { field: 'excl' });
  }
  return syscolsExcl(v as SyscolExcludable[]);
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** 추가 요청 본문 { termId, req } — 모르는 칸 · 형식 오류는 400 */
export function parseAddBody(body: unknown): { termId: string; req: boolean } {
  if (!isObj(body)) throw fail('VALIDATION_MALFORMED');
  for (const k of Object.keys(body)) if (k !== 'termId' && k !== 'req') throw fail('VALIDATION_MALFORMED', undefined, { field: k });
  if (body.termId === undefined || body.termId === null || body.termId === '') throw fail('VALIDATION_REQUIRED_INPUT', { label: '표준 용어' }, { field: 'termId' });
  if (typeof body.termId !== 'string' || body.termId.length > 64) throw fail('VALIDATION_FORMAT', { label: '표준 용어' }, { field: 'termId' });
  if (body.req === undefined || body.req === null) throw fail('VALIDATION_REQUIRED_INPUT', { label: '필수' }, { field: 'req' });
  if (typeof body.req !== 'boolean') throw fail('VALIDATION_FORMAT', { label: '필수' }, { field: 'req' });
  return { termId: body.termId, req: body.req };
}

/** 빼기 경로의 컬럼명 — 1 ~ 30자(경로 모양 — 틀리면 400 VALIDATION_MALFORMED, 계약 x-errors). 비교는 대소문자 무시 */
export function parseColName(v: string | undefined): string {
  const s = (v ?? '').trim();
  if (!s || s.length > 30) throw fail('VALIDATION_MALFORMED', undefined, { field: 'name' });
  return s;
}

/** 후보 검색어 — 100자까지, 공백을 지우고 소문자(사전 검색과 같은 결 — 이름 · 영문 약어 부분 일치) */
export function parseCandQuery(q: unknown): string {
  if (q === undefined || q === null) return '';
  if (typeof q !== 'string') throw fail('VALIDATION_MALFORMED', undefined, { field: 'q' });
  if ([...q].length > 100) throw fail('VALIDATION_FORMAT', { label: '검색어' }, { field: 'q' });
  return q.replace(/\s+/g, '').toLowerCase();
}

/**
 * 용어 도메인 → 시스템 컬럼 타입(33 §3-1 — 세트는 모든 시스템 공통이라 기본 DBMS Oracle 매핑의 표준 타입 표기, 예 VARCHAR2(20) · DATE).
 * 도메인 이름 · 데이터타입 원문으로 논리 타입을 고르고(std-align domainModelType과 같은 규칙) DBMS 기본 규칙으로 물리 타입을 만든다.
 * 고르지 못하면 데이터타입 원문(길이 · 소수 붙임).
 */
export function syscolTypeOf(d: { name: string; dataType: string; length: number | null; scale: number | null }, types: readonly LogicalType[]): string {
  const abs = new Set(types.filter((t) => t.status === '사용').map((t) => t.ab));
  const mt = domainModelType(d, abs);
  const lt = mt?.t ? logicalTypeOf(types, mt.t) : undefined;
  const p = lt && mt ? physType(lt, mt.len, mt.scale, 'Oracle') : null;
  return p?.type || typeStr({ type: d.dataType, len: d.length, scale: d.scale });
}

/** 사용 중 표준 용어인가 — 활성 · 영문 약어가 컬럼명 규칙(SYSCOL_NAME_RE · 30자)에 맞음 */
export const termUsable = (t: { status: string; abbr: string }): boolean => t.status === 'active' && SYSCOL_NAME_RE.test(t.abbr) && t.abbr.length <= 30;

/** invalid = 추가 후 세트가 규칙에 어긋난 이유(rules syscolsUpdateErrors 첫 cols 오류) — 쓰기 판정(syscolWriteGate)이 리비전 판정 뒤에 400으로 낸다 */
export type SyscolPlan = { write: false } | { write: true; next: SystemColumnDef[]; col: SystemColumnDef; invalid?: string };

/** 추가 계획 — 같은 컬럼명(대소문자 무시)이 있으면 쓰지 않음. 아니면 끝에 더하고 rules syscolsUpdateErrors로 검사(30줄 · 규칙 → invalid, 던지지 않음 — TP5404-02) */
export function planAdd(cur: readonly SystemColumnDef[], col: SystemColumnDef, excl: readonly string[]): SyscolPlan {
  if (cur.some((c) => c.name.toUpperCase() === col.name.toUpperCase())) return { write: false };
  const next = [...cur, col];
  const err = syscolsUpdateErrors(next, excl).find((e) => e.field === 'cols');
  return err ? { write: true, next, col, invalid: err.reason } : { write: true, next, col };
}

/** 빼기 계획 — 그 컬럼명이 없으면 쓰지 않음 */
export function planRemove(cur: readonly SystemColumnDef[], name: string): SyscolPlan {
  const col = cur.find((c) => c.name.toUpperCase() === name.toUpperCase());
  if (!col) return { write: false };
  return { write: true, next: cur.filter((c) => c !== col), col };
}

/**
 * 빼기 감사 기록의 before(T-P5-404 removeColumn — { cols: 뺄 때 세트의 컬럼명 순서, removed: 뺀 행 })에서 그 컬럼명의 원래 값 · 원래 위치(T-P5-407 F-1690).
 * 원래 값은 그대로(옛 기본 줄 termId null 포함). 순번을 모르면 끝(MAX_SAFE_INTEGER — 계획이 끝으로 줄인다). 모양이 틀리거나 다른 컬럼이면 null.
 */
export function removedFrom(before: unknown, name: string): { col: SystemColumnDef; at: number } | null {
  if (!isObj(before) || !isObj(before.removed)) return null;
  const r = before.removed;
  if (typeof r.name !== 'string' || r.name.toUpperCase() !== name.toUpperCase()) return null;
  if (typeof r.term !== 'string' || typeof r.type !== 'string' || typeof r.req !== 'boolean') return null;
  if (r.termId !== null && r.termId !== undefined && typeof r.termId !== 'string') return null;
  const col: SystemColumnDef = { termId: (r.termId as string | null | undefined) ?? null, term: r.term, name: r.name, type: r.type, req: r.req };
  const cols = Array.isArray(before.cols) ? before.cols : [];
  const at = cols.findIndex((c) => typeof c === 'string' && c.toUpperCase() === r.name!.toString().toUpperCase());
  return { col, at: at < 0 ? Number.MAX_SAFE_INTEGER : at };
}

/** 되살리기 계획 — 같은 컬럼명이 이미 있으면 쓰지 않음(무변경 먼저). 아니면 원래 자리(지금 세트가 짧으면 끝)에 넣고 rules syscolsUpdateErrors로 검사 */
export function planRestore(cur: readonly SystemColumnDef[], r: { col: SystemColumnDef; at: number }, excl: readonly string[]): SyscolPlan {
  if (cur.some((c) => c.name.toUpperCase() === r.col.name.toUpperCase())) return { write: false };
  const next = [...cur];
  next.splice(Math.min(Math.max(r.at, 0), next.length), 0, r.col);
  const err = syscolsUpdateErrors(next, excl).find((e) => e.field === 'cols');
  return err ? { write: true, next, col: r.col, invalid: err.reason } : { write: true, next, col: r.col };
}

/** F-1658 판정 순서 — 무변경이면 rev와 상관없이 지금 값(false), 바꿀 것이 있는데 rev가 다르면 409, 그다음 추가 후 세트가 틀리면 400 field cols, 아니면 씀(true) */
export function syscolWriteGate(plan: SyscolPlan, curRev: number, ifMatchRev: number): plan is Extract<SyscolPlan, { write: true }> {
  if (!plan.write) return false;
  if (curRev !== ifMatchRev) throw fail('CONFLICT_STALE_REVISION');
  if (plan.invalid) throw fail('VALIDATION_FORMAT', { label: '시스템 컬럼' }, { field: 'cols', detail: { reason: plan.invalid } });
  return true;
}

/** 감사 칸 — 한 줄 요약(컬럼명 · 타입 · 필수) */
export const syscolLine = (c: SystemColumnDef): string => `${c.term}(${c.name} ${c.type}${c.req ? ' NOT NULL' : ''})`;
