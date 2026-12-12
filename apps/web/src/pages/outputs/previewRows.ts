/**
 * 산출물 미리보기 자료(T-P4-005 · BH-outputs-014 · F-1302) — 고른 기준의 사본(modelVersionsGetSnapshot 본문)에서 바로 만든다.
 * 목업 outputs.html compute()(173 ~ 178줄) 그대로: 용어 사용 현황(표준 속성 용어별 물리명 · 도메인 · 사용 위치 수 — 많이 쓴 순),
 * 모델 검토 결과(M:N 미해소 관계 · 식별자 없음 · 타입/물리명 미정), 변경 이력(직전 확정본 대비 구분 · 대상 · 이전 → 이후 — 안정 id로 짝).
 * 참조(ref) 엔터티는 뺀다. 열 머리 · 머리 문구는 worker 산출물(apps/worker outputs/generators.ts)과 같다. 미리보기는 줄 수를 화면이 자른다.
 */
import type { AttrSnap, EntitySnap, RelationSnap } from '@neodb/model-doc';
import { typeStr } from '@neodb/rules';

export interface PreviewModel {
  entities: readonly EntitySnap[];
  relations: readonly RelationSnap[];
}
export interface PreviewRows {
  head: readonly string[];
  caption: string;
  rows: string[][];
}

export const TERM_HEAD: readonly string[] = ['용어', '물리명', '도메인', '사용 위치 수'];
export const REVIEW_HEAD: readonly string[] = ['구분', '위치', '내용'];
export const CHANGE_HEAD: readonly string[] = ['구분', '대상', '변경'];

const tables = (m: PreviewModel, ids: readonly string[] | null): EntitySnap[] => m.entities.filter((e) => !e.ref && (!ids || ids.includes(e.id)));
const cmp = (a: string, b: string) => a.localeCompare(b, 'ko');

/** 용어 사용 현황 — 표준(s ok) 속성의 용어별 첫 물리명 · 도메인과 사용 위치 수 */
export function termUsageOf(m: PreviewModel, ids: readonly string[] | null): PreviewRows {
  const terms = new Map<string, { phys: string; dom: string; n: number }>();
  for (const e of tables(m, ids))
    for (const a of e.attrs) {
      if (a.s !== 'ok') continue;
      const t = terms.get(a.name) ?? { phys: a.phys || '—', dom: a.dom || '—', n: 0 };
      t.n++;
      terms.set(a.name, t);
    }
  const rows = [...terms].sort((x, y) => y[1].n - x[1].n || cmp(x[0], y[0])).map(([n, t]) => [n, t.phys, t.dom, String(t.n)]);
  return { head: TERM_HEAD, caption: `표준 용어 ${rows.length}`, rows };
}

/** 모델 검토 결과 — 목업 차례: M:N 미해소 관계 → 엔터티마다(식별자 없음 → 타입 · 물리명 미정) */
export function modelReviewOf(m: PreviewModel, ids: readonly string[] | null): PreviewRows {
  const ents = tables(m, ids);
  const byId = new Map(m.entities.map((e) => [e.id, e] as const));
  const want = (id: string) => !ids || ids.includes(id);
  const rows: string[][] = [];
  for (const r of m.relations) {
    if (r.kind !== 'mn' || !(want(r.from) || want(r.to))) continue;
    const a = byId.get(r.from), b = byId.get(r.to);
    if (a && b) rows.push(['관계', `${a.name} ↔ ${b.name}`, 'M:N 미해소']);
  }
  for (const e of ents) {
    if (!e.attrs.some((a) => a.pk)) rows.push(['식별자', e.name, '식별자 없음']);
    for (const a of e.attrs) {
      const noType = !typeStr(a);
      if (noType || !a.phys) rows.push(['물리 정보', `${e.name}.${a.name}`, noType ? '타입 미정' : '물리명 미정']);
    }
  }
  return { head: REVIEW_HEAD, caption: rows.length ? `확인 필요 ${rows.length}` : '확인할 항목 없음', rows };
}

/**
 * 변경 이력의 비교 기준 — ver보다 앞선 마지막 확정본과 그 사본 해시(버전 목록 snapshot.hash). 버전 목록을 못 읽었으면 최신 확정본(confVer)이 ver보다 앞설 때만
 * (해시 없음 — 서버가 그 버전의 확정 사본). 없으면 null(목업 ‘비교할 이전 확정본 없음’)
 */
export function prevConfirmedOf(
  versions: ReadonlyArray<{ ver: number; state: string; snapshot?: { hash: string } | null }> | null,
  ver: number,
  confVer: number,
): { ver: number; hash: string | null } | null {
  if (!versions) return confVer && confVer < ver ? { ver: confVer, hash: null } : null;
  const row = versions.filter((v) => v.state === 'confirmed' && v.ver < ver).sort((a, b) => b.ver - a.ver)[0];
  return row ? { ver: row.ver, hash: row.snapshot?.hash ?? null } : null;
}

const show = (v: unknown): string => (v === true ? 'Y' : v === false ? 'N' : v == null || v === '' ? '—' : String(v));
const ENT_F: Array<[keyof EntitySnap, string]> = [['name', '논리명'], ['phys', '물리명'], ['desc', '설명']];
const ATTR_F: Array<[string, string, (a: AttrSnap) => unknown]> = [
  ['name', '논리명', (a) => a.name],
  ['phys', '물리명', (a) => a.phys],
  ['type', '타입', (a) => (a.type == null ? null : typeStr(a))],
  ['pk', 'PK', (a) => a.pk],
  ['nn', '필수', (a) => a.nn],
  ['dom', '도메인', (a) => a.dom],
  ['desc', '설명', (a) => a.desc],
  ['defaultValue', '기본값', (a) => a.defaultValue],
];
const relKey = (r: RelationSnap) => JSON.stringify([r.kind, r.name, r.card, r.opt, r.onDelete, r.fk]);

/** 변경 이력 — prev(비교 기준 확정본) → cur. prev가 없으면 ‘비교할 이전 확정본 없음’(행 없음) */
export function changeLogOf(prev: PreviewModel | null, cur: PreviewModel): PreviewRows {
  if (!prev) return { head: CHANGE_HEAD, caption: '비교할 이전 확정본 없음', rows: [] };
  const refs = new Set([...prev.entities, ...cur.entities].filter((e) => e.ref).map((e) => e.id));
  const ents = (m: PreviewModel) => new Map(m.entities.filter((e) => !refs.has(e.id)).map((e) => [e.id, e] as const));
  const A = ents(prev), B = ents(cur);
  const rows: string[][] = [];
  for (const [id, e] of B) {
    const p = A.get(id);
    if (!p) {
      rows.push(['추가', e.name, '엔터티 추가']);
      continue;
    }
    for (const [k, l] of ENT_F) if (show(p[k]) !== show(e[k])) rows.push(['변경', e.name, `${l} ${show(p[k])} → ${show(e[k])}`]);
    const pa = new Map(p.attrs.map((a) => [a.id, a] as const));
    for (const a of e.attrs) {
      const o = pa.get(a.id);
      if (!o) {
        rows.push(['추가', `${e.name}.${a.name}`, '속성 추가']);
        continue;
      }
      for (const [, l, get] of ATTR_F) if (show(get(o)) !== show(get(a))) rows.push(['변경', `${e.name}.${a.name}`, `${l} ${show(get(o))} → ${show(get(a))}`]);
    }
    const now = new Set(e.attrs.map((a) => a.id));
    for (const o of p.attrs) if (!now.has(o.id)) rows.push(['삭제', `${e.name}.${o.name}`, '속성 삭제']);
  }
  for (const [id, p] of A) if (!B.has(id)) rows.push(['삭제', p.name, '엔터티 삭제']);
  const nameOf = (id: string) => B.get(id)?.name ?? A.get(id)?.name ?? id;
  const rels = (m: PreviewModel) => new Map(m.relations.filter((r) => !refs.has(r.from) && !refs.has(r.to)).map((r) => [r.id, r] as const));
  const RA = rels(prev), RB = rels(cur);
  const relName = (r: RelationSnap) => `${nameOf(r.from)} → ${nameOf(r.to)}${r.name ? ` (${r.name})` : ''}`;
  for (const [id, r] of RB) {
    const p = RA.get(id);
    if (!p) rows.push(['추가', relName(r), '관계 추가']);
    else if (relKey(p) !== relKey(r)) rows.push(['변경', relName(r), '관계 변경']);
  }
  for (const [id, p] of RA) if (!RB.has(id)) rows.push(['삭제', relName(p), '관계 삭제']);
  return { head: CHANGE_HEAD, caption: `직전 확정본 대비 ${rows.length}건`, rows };
}
