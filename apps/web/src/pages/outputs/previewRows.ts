/**
 * 산출물 미리보기 자료(T-P4-005 · BH-outputs-014 · F-1302) — 고른 기준의 사본(modelVersionsGetSnapshot 본문)에서 바로 만든다.
 * 목업 outputs.html compute()(173 ~ 178줄) 그대로: 용어 사용 현황(표준 속성 용어별 물리명 · 도메인 · 사용 위치 수 — 많이 쓴 순),
 * 모델 검토 결과(M:N 미해소 관계 · 식별자 없음 · 타입/물리명 미정), 변경 이력(직전 확정본 대비 구분 · 대상 · 이전 → 이후 — 안정 id로 짝 · 파일과 같은 범위 · 판정).
 * 작업본이면 공동 편집 문서에서 읽은 자료(workModel.ts — TP4005-01).
 * 참조(ref) 엔터티는 뺀다. 열 머리 · 머리 문구는 worker 산출물(apps/worker outputs/generators.ts)과 같다. 미리보기는 줄 수를 화면이 자른다.
 */
import { ENCRYPT_KIND_NAME, PRIVACY_KIND_NAME, attrSecurityFrom } from '@neodb/domain';
import { toDdlExtra, type AttrSnap, type EntitySnap, type RelationSnap } from '@neodb/model-doc';
import { modelDiffCount, typeStr, type ModelCheckModel } from '@neodb/rules';

export interface PreviewModel {
  entities: readonly EntitySnap[];
  relations: readonly RelationSnap[];
  /** 사본 본문의 extra(기본값 등 — 파일의 변경 판정과 같게). 작업본은 없음 */
  extra?: Record<string, unknown>;
  /**
   * 용어 사용 현황에만 쓰는 엔터티(작업본 — 서버 표준 판정(std-align)을 입힌 것, TP4005-R1). 없으면 entities.
   * 모델 검토 · 변경 이력은 entities(문서의 원래 값)만 본다 — 판정을 섞으면 직전 확정본과 같은 속성도 ‘변경’이 된다(TP4005-R21)
   */
  termEntities?: readonly EntitySnap[];
  /**
   * 지금 사전의 연결 상태(modelVersionsGetDictLinks) — 편집 중 작업본에만(apps/api complianceAt이 dictLinksOf를 견주는 때와 같다, TP5302-02).
   * 확정본 · 제출 사본은 당시 표준이라 없음(BH-model-537)
   */
  dict?: JudgeDict;
  /** 사본을 만든 때의 검수 기준 판(meta.checkVer — 서버 basisPolicy와 같은 값, TP5302-01). 없으면(작업본 · 이전 판 사본) 지금 판 */
  checkVer?: number | null;
}
/** 판정에 쓰는 지금 사전 — 삭제된 용어 이름 · 연결한 엔터티 용어의 지금 물리명(dict-links 응답 그대로) */
export interface JudgeDict {
  gone: readonly string[];
  /** active = 준수 판정이 쓰는 용어인가(rules entityTermActive — 공표 · 사용 중). false(사용 중지)는 연결 끊김(F-1685) */
  entityTerms: readonly { id: string; phys: string; active: boolean }[];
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
  for (const e of tables({ ...m, entities: m.termEntities ?? m.entities }, ids))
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

/* ---------- 변경 이력 — worker 산출물(apps/worker outputs/generators.ts changeLogSheets · pickModel)과 같은 범위 · 변경 판정(TP4005-02) ---------- */

type Rec = Record<string, unknown>;
type XSec = 'attrs' | 'entities' | 'relations';
type Extra = Partial<Record<XSec, Record<string, Rec>>>;
const show = (v: unknown): string => (v === true ? 'Y' : v === false ? 'N' : v == null || v === '' ? '—' : String(v));
const ENT_F: Array<[string, string]> = [['name', '논리명'], ['phys', '물리명'], ['desc', '설명']];
const ATTR_F: Array<[string, string]> = [['name', '논리명'], ['phys', '물리명'], ['type', '타입'], ['pk', 'PK'], ['nn', '필수'], ['dom', '도메인'], ['desc', '설명'], ['sec', '개인정보 직접 지정'], ['codeId', '코드 그룹']];
/** extra.attrs[id] 칸 중 이름으로 적는 것(테이블 정의서 ‘기본값’ 열과 같은 칸) */
const ATTR_XF: Array<[string, string]> = [['def', '기본값']];
/** 관계 칸의 이전 → 이후(목업 assets/app.js 1730 ~ 1755 — 종류 · 관계명 · 자식 쪽 개수 · 부모 쪽 · 부모 행 삭제 시 · FK 짝) */
const KN: Rec = { nonid: '1:N 비식별', id: '1:N 식별', one: '1:1', mn: 'M:N' };
const CN: Rec = { '0n': '0개 이상', '1n': '1개 이상', '01': '0~1개', '1': '정확히 1개' };
const ON: Rec = { may: '없어도 됨', must: '반드시' };
const DN: Rec = { none: '막기', cascade: 'CASCADE', setnull: 'SET NULL' };
const fkText = (v: unknown) => (Array.isArray(v) ? v.map((p: { child?: string; parent?: string }) => `${p.parent ?? '?'}→${p.child ?? '?'}`).sort().join(', ') : '');
const REL_F: Array<[string, string, (v: unknown) => string]> = [
  ['kind', '종류', (v) => show(KN[String(v)] ?? v)],
  ['name', '관계명', show],
  ['card', '자식 쪽 개수', (v) => show(CN[String(v)] ?? v)],
  ['opt', '부모 쪽', (v) => show(ON[String(v)] ?? v)],
  ['onDelete', '부모 행 삭제 시', (v) => show(DN[String(v || 'none')] ?? v)],
  ['fk', 'FK 짝', (v) => show(fkText(v))],
];

/** 개인정보 직접 지정(T-P3-803) — 구분 · 암호화 · 근거 · 사유. 지정이 없으면 null(worker secText와 같다) */
const secText = (v: unknown): string | null => {
  const s = attrSecurityFrom(v);
  return s && [s.kind && PRIVACY_KIND_NAME[s.kind], s.enc && ENCRYPT_KIND_NAME[s.enc], s.basis && `근거: ${s.basis}`, s.why && `사유: ${s.why}`].filter(Boolean).join(' · ');
};
const attrVal = (a: AttrSnap, k: string): unknown => (k === 'type' ? (a.type == null ? null : typeStr(a)) : k === 'sec' ? secText((a as unknown as Rec).sec) : (a as unknown as Rec)[k]);

/** 판정 extra — 본문 extra 위에 문서 표시(toDdlExtra)를 덮는다(worker judgedExtra와 같은 규칙) */
export function judgedExtra(m: PreviewModel): Extra | undefined {
  const doc = toDdlExtra({ entities: m.entities, relations: m.relations }) as Extra;
  const base = m.extra as Extra | undefined;
  if (!Object.keys(doc).length) return base;
  const out: Extra = {};
  for (const k of ['attrs', 'entities', 'relations'] as const) {
    const sec: Record<string, Rec> = { ...(base?.[k] ?? {}) };
    for (const [id, v] of Object.entries(doc[k] ?? {})) sec[id] = { ...(sec[id] ?? {}), ...v };
    if (Object.keys(sec).length) out[k] = sec;
  }
  return Object.keys(out).length ? out : undefined;
}
const xOf = (x: Extra | undefined, sec: XSec, id: string) => x?.[sec]?.[id];
const xOne = (x: Extra | undefined, sec: XSec, id: string) => {
  const v = xOf(x, sec, id);
  return v ? { [sec]: { [id]: v } } : {};
};
const diffOf = (a: unknown, b: unknown) => modelDiffCount(a as ModelCheckModel, b as ModelCheckModel);
const isDel = (o: unknown) => !!(o as Rec).del;
const liveEnts = (m: PreviewModel) => m.entities.filter((e) => !e.ref && !isDel(e)).map((e) => ({ ...e, attrs: (e.attrs ?? []).filter((a) => !isDel(a)) }));

/** 선택한 테이블로 거르기(worker pickModel) — null이면 그대로. 관계는 양 끝을 모두 고른 것만 */
export function pickModel(m: PreviewModel, ids: readonly string[] | null): PreviewModel {
  if (!ids) return m;
  const want = new Set(ids);
  return { ...m, entities: m.entities.filter((e) => want.has(e.id)), relations: m.relations.filter((r) => want.has(r.from) && want.has(r.to)) };
}

/**
 * 변경 이력 — prev(비교 기준 확정본) → cur, ids = 선택한 테이블(null = 전체 — 파일처럼 두 쪽 다 pickModel로 먼저 거른다).
 * ‘바뀌었는가’는 짝마다 rules modelDiffCount(파일과 같은 판정), 이름 있는 칸은 이전 → 이후를 적는다. 관계는 한 줄에 바뀐 칸들(건수는 파일과 같다).
 * prev가 없으면 ‘비교할 이전 확정본 없음’(행 없음)
 */
export function changeLogOf(prev0: PreviewModel | null, cur0: PreviewModel, ids: readonly string[] | null = null): PreviewRows {
  if (!prev0) return { head: CHANGE_HEAD, caption: '비교할 이전 확정본 없음', rows: [] };
  const prev = pickModel(prev0, ids), cur = pickModel(cur0, ids);
  const xA = judgedExtra(prev), xB = judgedExtra(cur);
  const refs = new Set([...prev.entities, ...cur.entities].filter((e) => e.ref && !isDel(e)).map((e) => e.id));
  const ents = (m: PreviewModel) => new Map(liveEnts(m).filter((e) => !refs.has(e.id)).map((e) => [e.id, e] as const));
  const A = ents(prev), B = ents(cur);
  const rows: string[][] = [];
  for (const [id, e] of B) {
    const p = A.get(id);
    if (!p) {
      rows.push(['추가', e.name, '엔터티 추가']);
      continue;
    }
    if (diffOf({ entities: [{ ...p, attrs: [] }], relations: [], extra: xOne(xA, 'entities', id) }, { entities: [{ ...e, attrs: [] }], relations: [], extra: xOne(xB, 'entities', id) }).chgE) {
      const pv = (k: string) => show((p as unknown as Rec)[k]), ev = (k: string) => show((e as unknown as Rec)[k]);
      const n = rows.length;
      for (const [k, l] of ENT_F) if (pv(k) !== ev(k)) rows.push(['변경', e.name, `${l} ${pv(k)} → ${ev(k)}`]);
      if (rows.length === n) rows.push(['변경', e.name, '엔터티 변경']);
    }
    const pa = new Map(p.attrs.map((a) => [a.id, a] as const));
    for (const a of e.attrs) {
      const o = pa.get(a.id);
      if (!o) {
        rows.push(['추가', `${e.name}.${a.name}`, '속성 추가']);
        continue;
      }
      const shell = { ...e, attrs: [] };
      if (!diffOf({ entities: [{ ...shell, attrs: [o] }], relations: [], extra: xOne(xA, 'attrs', a.id) }, { entities: [{ ...shell, attrs: [a] }], relations: [], extra: xOne(xB, 'attrs', a.id) }).chgA) continue;
      const at = `${e.name}.${a.name}`;
      const n = rows.length;
      for (const [k, l] of ATTR_F) if (show(attrVal(o, k)) !== show(attrVal(a, k))) rows.push(['변경', at, `${l} ${show(attrVal(o, k))} → ${show(attrVal(a, k))}`]);
      for (const [k, l] of ATTR_XF) {
        const was = show(xOf(xA, 'attrs', a.id)?.[k]), now = show(xOf(xB, 'attrs', a.id)?.[k]);
        if (was !== now) rows.push(['변경', at, `${l} ${was} → ${now}`]);
      }
      if (rows.length === n) rows.push(['변경', at, '속성 변경']);
    }
    const now = new Set(e.attrs.map((a) => a.id));
    for (const o of p.attrs) if (!now.has(o.id)) rows.push(['삭제', `${e.name}.${o.name}`, '속성 삭제']);
  }
  for (const [id, p] of A) if (!B.has(id)) rows.push(['삭제', p.name, '엔터티 삭제']);
  const nameOf = (id: string) => B.get(id)?.name ?? A.get(id)?.name ?? id;
  const rels = (m: PreviewModel) => new Map(m.relations.filter((r) => !isDel(r) && !refs.has(r.from) && !refs.has(r.to)).map((r) => [r.id, r] as const));
  const RA = rels(prev), RB = rels(cur);
  const relName = (r: RelationSnap) => `${nameOf(r.from)} → ${nameOf(r.to)}${r.name ? ` (${r.name})` : ''}`;
  for (const [id, r] of RB) {
    const p = RA.get(id);
    if (!p) rows.push(['추가', relName(r), '관계 추가']);
    else if (diffOf({ entities: [], relations: [p], extra: xOne(xA, 'relations', id) }, { entities: [], relations: [r], extra: xOne(xB, 'relations', id) }).chgR) {
      const what = REL_F.map(([k, l, f]) => [l, f((p as unknown as Rec)[k]), f((r as unknown as Rec)[k])] as const).filter(([, a, b]) => a !== b).map(([l, a, b]) => `${l} ${a} → ${b}`);
      rows.push(['변경', relName(r), what.length ? what.join(' · ') : '관계 변경']);
    }
  }
  for (const [id, p] of RA) if (!RB.has(id)) rows.push(['삭제', relName(p), '관계 삭제']);
  return { head: CHANGE_HEAD, caption: `직전 확정본 대비 ${rows.length}건`, rows };
}
