// 모델 불변식 판정 — 저장을 막지 않는다(§13.1). 위반 목록을 돌려주고, 확정 신청 · 승인 재검사 · 게이트 B의 modelCheck ‘막음’이 쓴다.
// 입력은 스냅샷(살아 있는 항목만) — 순수 함수라 packages/rules로 옮겨도 그대로 쓸 수 있다.
// 시스템 안 테이블 물리명 유일(영역 사이)은 문서 하나로 판정할 수 없어 여기서는 문서 안만 본다.
import type { LiveItems } from './schema.js';

export type ViolationCode = 'entity-name-dup' | 'entity-phys-dup' | 'attr-name-dup' | 'attr-phys-dup' | 'fk-incomplete';
export interface Violation { code: ViolationCode; ids: string[]; message: string }

const norm = (v: string) => v.trim().toLowerCase();
const physKey = (v: string) => { const n = norm(v); return n === '' || n === '—' ? null : n; };

function groups<T extends { id: string }>(list: T[], keyOf: (x: T) => string | null): string[][] {
  const m = new Map<string, string[]>();
  for (const x of list) { const k = keyOf(x); if (k === null) continue; const g = m.get(k); if (g) g.push(x.id); else m.set(k, [x.id]); }
  return [...m.values()].filter((g) => g.length > 1);
}

export function modelInvariants(snap: LiveItems): Violation[] {
  const out: Violation[] = [];
  const push = (code: ViolationCode, ids: string[], message: string) => out.push({ code, ids, message });
  for (const g of groups(snap.entities, (e) => (norm(e.name) ? norm(e.name) : null))) push('entity-name-dup', g, '엔터티명이 같은 엔터티가 있습니다');
  for (const g of groups(snap.entities, (e) => physKey(e.phys))) push('entity-phys-dup', g, '테이블 물리명이 같은 엔터티가 있습니다');
  for (const e of snap.entities) {
    for (const g of groups(e.attrs, (a) => (norm(a.name) ? norm(a.name) : null))) push('attr-name-dup', g, `${e.name} 안에 논리명이 같은 속성이 있습니다`);
    for (const g of groups(e.attrs, (a) => physKey(a.phys))) push('attr-phys-dup', g, `${e.name} 안에 물리명이 같은 컬럼이 있습니다`);
  }
  const byId = new Map(snap.entities.map((e) => [e.id, e]));
  for (const r of snap.relations) {
    if (r.kind === 'mn') continue;
    const parent = byId.get(r.from);
    if (!parent) continue;
    const paired = new Set(r.fk.map((p) => p.parent));
    if (parent.attrs.some((a) => a.pk && !paired.has(a.id))) push('fk-incomplete', [r.id], `${parent.name}의 식별자 중 FK 짝이 없는 것이 있습니다(미완성 FK)`);
  }
  return out;
}
