/**
 * 속성 표 보기(PN-31G · T-P2-406g) 순수 판정 — 목업 model.html renderGrid 1546 ~ 1582 · 일괄 편집 1592 ~ 1631.
 * - 표준 상태 = 서버 판정(std-align 행의 s)이 있으면 그것, 없으면 문서의 표시(AttrSnap.s — 602m). 미준수 = comb · unreg, 비대상 = na(목업 gpass 1542).
 * - 보안 = 최종 보안 값(rules attrPrivacy — 도메인 상속 · 직접 지정)이 있는 속성(T-P3-803).
 * - 선택은 속성 id를 따라간다(행이 옮겨져도 다른 속성으로 바뀌지 않음 — BH-model-378).
 */
import { toDdlExtra, type AttrSnap, type EntitySnap, type LiveItems } from '@neodb/model-doc';
import { attrPrivacy, judgeInputSigs, mergeDdlExtra, type DdlExtra, type DomainSecurityLookup, type ModelCheckModel } from '@neodb/rules';
import type { Layout } from '../canvas/toFlow';
import type { AttrPatch } from '../edits';

export const GRID_PAGE = 300;
export type GridFilter = 'all' | 'bad' | 'sec' | 'na';
/**
 * 화면 판정 — 엔터티 id → (속성 id → 표준 상태). 행은 늘 (엔터티 id, 속성 id) 두 단계로 찾는다(TPG6F26-R1-02) —
 * 문자열을 이어 붙인 열쇠는 그 문자열을 id로 쓰는 다른 속성과 겹칠 수 있다(문서 구조 검사는 id 글자를 막지 않는다).
 */
export type StdOf = ReadonlyMap<string, ReadonlyMap<string, string>>;
/** 행의 표준 상태 — 서버 판정 우선, 없으면 문서 표시. eid = 그 행의 엔터티 id(없으면 서버 판정을 보지 않는다) */
export const stdOf = (a: AttrSnap, judge?: StdOf, eid?: string): string | undefined => (eid !== undefined ? judge?.get(eid)?.get(a.id) : undefined) ?? a.s;
const put = (m: Map<string, Map<string, string>>, eid: string, aid: string, v: string): void => {
  let r = m.get(eid);
  if (!r) m.set(eid, (r = new Map()));
  r.set(aid, v);
};
/** 속성 id → 그 id를 가진 첫(문서 순서) 엔터티 id · 여러 엔터티에 있는지 — 투영(worker projectRows)이 같은 id는 첫 엔터티 행만 저장하는 규칙과 같다(F-776) */
export function attrOwners(items: LiveItems): Map<string, { eid: string; dup: boolean }> {
  const out = new Map<string, { eid: string; dup: boolean }>();
  for (const e of items.entities) {
    if (e.ref) continue;
    for (const a of e.attrs) {
      const o = out.get(a.id);
      if (o) o.dup = true;
      else out.set(a.id, { eid: e.id, dup: false });
    }
  }
  return out;
}
/**
 * 서버 판정을 행에 맞춘다(TPG6F26-02) — 서버 행의 엔터티(ent: 속성 id → 목록 행 entityId)가 지금 문서의 첫 엔터티가 아니면 버리고,
 * 판정은 늘 그 속성 id를 가진 첫(문서 순서) 엔터티 행에만 둔다 — 같은 id의 둘째 이후 행 · 문서에 없는 속성은 서버 판정 없이 문서 표시.
 * ent가 없는 판정(행 엔터티를 모르는 응답)은 첫 엔터티 행으로.
 */
export function scopeJudge(judge: ReadonlyMap<string, string>, items: LiveItems, ent?: ReadonlyMap<string, string>): Map<string, Map<string, string>> {
  const own = attrOwners(items);
  const out = new Map<string, Map<string, string>>();
  for (const [id, v] of judge) {
    const o = own.get(id);
    if (!o) continue;
    const at = ent?.get(id);
    if (at !== undefined && at !== o.eid) continue;
    put(out, o.eid, id, v);
  }
  return out;
}
/** 이름 즉시 판정(표시 없는 속성 이름 → 상태)을 행마다 — 엔터티 id → 속성 id */
export function nameJudge(items: LiveItems, byName: ReadonlyMap<string, string>): Map<string, Map<string, string>> {
  const out = new Map<string, Map<string, string>>();
  for (const e of items.entities) for (const a of e.attrs) if (!a.s && byName.has(a.name)) put(out, e.id, a.id, byName.get(a.name)!);
  return out;
}
/** 저장 상태 — seq = 서버가 확인한 이 탭의 마지막 순번(ACK), waiting = 아직 확인 안 된 편집이 있음 */
export interface SaveSeq {
  seq: number;
  waiting: boolean;
}
/**
 * 받은 서버 판정 하나 — src = 판정 기준 순번(head.basis.srcSeq, 없으면 null) · no = 그 조회를 시작한 번호(표 안에서 1부터 늘어남) ·
 * sigs = 행의 판정 입력 지문(std-align 목록 행 sig — T-P2-G6F26, 칸이 없는 행은 빠짐)
 */
export interface JudgeData {
  byId: ReadonlyMap<string, string>;
  src: number | null;
  no: number;
  sigs?: ReadonlyMap<string, string>;
}
/**
 * 지금 문서 행의 판정 입력 지문(속성 id → sig) — 서버 투영과 같은 함수(@neodb/rules judgeInputSigs) · 같은 변환(model-doc toDdlExtra — worker modelOfSnapshot).
 * 같은 속성 id가 여러 엔터티에 있으면 문서 순서 첫 엔터티 행(투영이 저장하는 행 — TPG6F26-02 · F-776). 참조 엔터티 속성은 판정 행이 없어 빠진다.
 * base = 사본 본문 extra(model-doc snapshotExtraOf — 확정본 · 제출본 사본을 열었을 때) — worker modelOfSnapshot과 같은 우선순위(rules mergeDdlExtra)로 문서 표시를 덮는다(TPG6F26-03).
 */
export function docSigs(items: LiveItems, base?: object): Map<string, string> {
  const extra = mergeDdlExtra(base as DdlExtra | undefined, toDdlExtra(items) as DdlExtra);
  const m = { entities: items.entities, relations: items.relations, ...(extra ? { extra } : {}) } as unknown as ModelCheckModel;
  const by = judgeInputSigs(m).byEnt;
  const out = new Map<string, string>();
  for (const [id, o] of attrOwners(items)) {
    const s = by[o.eid]?.[id];
    if (s !== undefined) out.set(id, s);
  }
  return out;
}
/** 행 판정 지문이 지금 문서와 같은가(T-P2-G6F26) — sig 없는 행은 undefined(수정 3 규칙으로) */
const sigFresh = (jd: JudgeData, id: string, now: ReadonlyMap<string, string>): boolean | undefined => {
  const s = jd.sigs?.get(id);
  return s === undefined ? undefined : s === now.get(id);
};
/**
 * 지문을 기다리는 행의 열쇠(T-P2-G6F26) — sig 있는 행 중 지금 문서 지문과 다른 행 + (sig 있는 응답이면) 목록에 아직 없는 문서 속성.
 * sig 없는 옛 응답이면 ''(수정 3 규칙의 waitSig가 맡는다). 바뀌면 재조회 상한을 다시 센다.
 */
export function sigWait(jd: JudgeData | null, now: ReadonlyMap<string, string>): string {
  if (!jd?.sigs?.size) return '';
  const out: string[] = [];
  for (const [id, s] of now) if (jd.sigs.has(id) ? jd.sigs.get(id) !== s : !jd.byId.has(id)) out.push(`${id}:${s}`);
  return out.sort().join('|');
}
/** 판정 재조회 — 3초 간격 · 같은 기다림 열쇠로 최대 5번(F-769 · TPG6F08-R3-03), 그 뒤 멈추고 다음 편집(열쇠 바뀜) · 창 포커스 때 다시 센다 */
export const JUDGE_POLL_MS = 3000;
export const JUDGE_POLL_MAX = 5;
export interface Poll {
  key: string;
  tries: number;
}
/** 재조회 상태 다음 값 — fetched = 조회 한 번 끝남(같은 열쇠면 +1, 열쇠가 바뀌면 0부터) · focus = 0부터 */
export function pollNext(prev: Poll | null, key: string, ev: 'fetched' | 'focus'): Poll {
  if (!prev || prev.key !== key || ev === 'focus') return { key, tries: 0 };
  return { key, tries: prev.tries + 1 };
}
export const polling = (p: Poll | null): boolean => !!p && p.key !== '' && p.tries < JUDGE_POLL_MAX;
/**
 * 판정을 기다리는 행 하나(TPG6F08-R2-01 · R2-02).
 * - base = 마지막으로 받아들인 판정 때의 판정 입력 지문(fp)과 그 판정 값(val). 판정 입력이 다시 base.fp와 같아지면(실행 취소 · 다시 고침) base.val을 바로 쓴다.
 * - need = 서버 판정을 다시 받아들일 조건 — 수 = 판정 기준 순번 하한(내 편집의 ACK 순번) · null = 내 편집 저장 확인 전 ·
 *   { after } = 다른 편집자 변경 — 그 변경을 본 뒤 시작한 조회(no > after)의 판정.
 */
export interface StdMark {
  base: { fp: string | undefined; val: string | undefined };
  need: number | null | { after: number };
}
/** 표준 표시 추적 상태 — seen = 마지막으로 본 판정 입력 지문 · marks = 판정을 기다리는 행 · jd = 마지막으로 본 판정 · localNo = 마지막으로 본 내 편집 수 */
export interface StdMarks {
  seen: ReadonlyMap<string, string | undefined>;
  marks: ReadonlyMap<string, StdMark>;
  jd: JudgeData | null;
  localNo: number;
}
export interface StdInput {
  save: SaveSeq;
  /** 지금 가진 서버 판정(없으면 null) */
  jd: JudgeData | null;
  /** 지금까지 시작한 판정 조회 수 */
  fetchNo: number;
  /** 이 브라우저에서 일어난 편집(Yjs 로컬 트랜잭션) 수 — 앞 단계보다 늘었으면 이번 변경은 내 편집으로 본다 */
  localNo: number;
}
/** 서버 판정이 판정 입력 지문으로 보는 문서 칸 — 문서의 표준 표시(s). 비대상 · 대상 되돌리기 · 바꾸기(comb)가 모두 이 칸을 바꾼다 */
const fpOf = (a: AttrSnap): string | undefined => a.s;
const fresh = (m: StdMark, jd: JudgeData): boolean =>
  typeof m.need === 'number' ? jd.src !== null && jd.src >= m.need : m.need !== null && jd.no > m.need.after;

/**
 * 표준 표시 변경 추적(TPG6F08-05 · R1-07 · R2-01 · R2-02) — 도착 순서와 상관없이:
 * - 내 편집: 저장 확인 전 하한 미정(null), 확인되면 하한 = ACK 순번(앞 판정 기준과 max 하지 않는다).
 * - 다른 편집자 변경: 그 변경을 본 뒤 시작한 조회의 판정을 받아들인다(앞 판정 + 1로 고정하지 않는다).
 * - 이미 받은 판정도 매번 다시 본다 — 판정이 ACK보다 먼저 왔으면 ACK 때 바로 받아들인다.
 * - 받아들이면 그 행은 기다림에서 빠지고, 그 판정이 다음 변경의 base가 된다.
 * 같은 입력이면 같은 결과(StrictMode 두 번 렌더에도 안전).
 */
export function trackStd(prev: StdMarks | null, items: LiveItems, inp: StdInput): StdMarks {
  const { save, jd } = inp;
  const mine = !!prev && inp.localNo !== prev.localNo;
  const seen = new Map<string, string | undefined>();
  const marks = new Map<string, StdMark>();
  // F-778: 같은 속성 id를 두 엔터티가 쓰면 서버 판정은 첫 엔터티 행 하나뿐이다(attrOwners — 투영 규칙) — 둘째 행의 변경은 그 판정의 신선도와 상관없다
  const owner = attrOwners(items);
  for (const e of items.entities)
    for (const a of e.attrs) {
      const own = owner.get(a.id);
      if (own && own.eid !== e.id) continue;
      const fp = fpOf(a);
      seen.set(a.id, fp);
      const old = prev?.marks.get(a.id);
      if (prev && prev.seen.has(a.id) && prev.seen.get(a.id) !== fp) {
        // base = 기다리던 행이면 그대로, 아니면 바로 앞 단계의 입력과 그때 쓰던 판정
        const base = old?.base ?? { fp: prev.seen.get(a.id), val: prev.jd?.byId.get(a.id) };
        marks.set(a.id, { base, need: mine || save.waiting ? null : { after: inp.fetchNo } });
      } else if (old) marks.set(a.id, old);
    }
  for (const [id, was] of marks) {
    const m = was.need === null && !save.waiting ? { ...was, need: save.seq } : was;
    if (jd && fresh(m, jd)) marks.delete(id);
    else if (m !== was) marks.set(id, m);
  }
  return { seen, marks, jd, localNo: inp.localNo };
}
/**
 * 화면에 쓸 서버 판정 — 기다리는 행은 서버 판정을 쓰지 않고(문서 표시), 판정 입력이 base와 같으면 base 판정 값.
 * 상태 열과 거르기가 같은 값을 보도록 둘 다 이 결과를 쓴다.
 */
export function freshJudge(jd: JudgeData, st: StdMarks, now: ReadonlyMap<string, string> = new Map()): Map<string, string> {
  const out = new Map<string, string>();
  for (const [id, j] of jd.byId) {
    // T-P2-G6F26: sig가 있는 행은 지문이 지금 문서와 같을 때만(순번 · ACK · 편집 출처를 보지 않는다), 아니면 문서 표시로 기다린다
    const f = sigFresh(jd, id, now);
    if (f === undefined ? !st.marks.has(id) : f) out.set(id, j);
  }
  // 수정 3 규칙(sig 없는 행만) — 판정 입력(s)이 base와 같아지면 base 판정
  for (const [id, m] of st.marks) if (!jd.sigs?.has(id) && m.base.val !== undefined && st.seen.get(id) === m.base.fp) out.set(id, m.base.val);
  return out;
}
/** 판정을 기다리는 행의 서명(수정 3 규칙 — sig 없는 행만) — 바뀌면 판정을 다시 조회한다(R2-03). 기다리는 행이 없으면 '' */
export const waitSig = (st: StdMarks): string =>
  [...st.marks].filter(([id]) => !st.jd?.sigs?.has(id)).map(([id, m]) => `${id}:${st.seen.get(id) ?? ''}:${m.need === null ? '-' : typeof m.need === 'number' ? m.need : `a${m.need.after}`}`).sort().join('|');
/** 거르기 통과(목업 gpass 1542) */
export function gridPass(a: AttrSnap, filter: GridFilter, judge?: StdOf, eid?: string, look?: DomainSecurityLookup | null): boolean {
  const s = stdOf(a, judge, eid);
  if (filter === 'bad') return s === 'comb' || s === 'unreg';
  if (filter === 'sec') return attrPrivacy(a, look ?? (() => null)).security.source !== 'none';
  if (filter === 'na') return s === 'na';
  return true;
}
export interface GridRow {
  e: EntitySnap;
  a: AttrSnap;
  fk: boolean;
}

/** 거르기 · 찾기를 지난 행 전부(그리는 것은 앞 limit행) */
export function gridRows(items: LiveItems, o: { filter: GridFilter; find: string; layout: Layout; judge?: StdOf; /** 도메인 보안 값 — 아직 모르면 직접 지정만 본다 */ look?: DomainSecurityLookup | null }): GridRow[] {
  const fk = new Set(items.relations.flatMap((r) => r.fk.map((p) => p.child)));
  const f = o.find, F = f.toUpperCase();
  const out: GridRow[] = [];
  for (const e of items.entities)
    for (const a of e.attrs) if (gridPass(a, o.filter, o.judge, e.id, o.look) && (!f || a.name.includes(f) || (o.layout === 'A' && a.phys.includes(F)))) out.push({ e, a, fk: fk.has(a.id) });
  return out;
}

export const gridCount = (n: number, total: number, filter: GridFilter): string => (filter === 'all' ? `${n}개` : `${n}개 / 전체 ${total}개`);

/** 찾은 말 강조 조각 */
export function marks(text: string, q: string): Array<{ t: string; m: boolean }> {
  if (!q || !text.includes(q)) return [{ t: text, m: false }];
  const out: Array<{ t: string; m: boolean }> = [];
  text.split(q).forEach((s, i) => {
    if (i) out.push({ t: q, m: true });
    if (s) out.push({ t: s, m: false });
  });
  return out;
}

export interface AttrWrite {
  eid: string;
  aid: string;
  patch: AttrPatch;
  label: string;
}

/** 보이는 행(참조 엔터티 제외) 논리명 바꾸기 계획(BH-model-377) — 이름이 바뀌면 표준 상태는 조합 가능(comb), 비대상은 그대로(목업 1605) */
export function replacePlan(rows: readonly GridRow[], find: string, rep: string): Array<{ eid: string; aid: string; name: string; s: 'comb' | 'na' }> {
  if (!find) return [];
  return rows
    .filter((r) => !r.e.ref && r.a.name.includes(find))
    .map((r) => ({ eid: r.e.id, aid: r.a.id, name: r.a.name.split(find).join(rep), s: r.a.s === 'na' ? 'na' : 'comb' }));
}

export interface BulkValues {
  /** 도메인 이름(‘’ = 유지) */
  dom: string;
  /** ‘1’ 예 · ‘0’ 아니오 · ‘’ 유지 */
  nn: '' | '1' | '0';
  /** 표준 — ‘in’ 대상 · ‘na’ 비대상 · ‘’ 유지(목업 1575 g-std) */
  std?: '' | 'in' | 'na';
  /** 비대상 사유(std = na일 때 필수) */
  why?: string;
}
/** 비대상 사유 없이 적용(목업 1613) */
export const NA_WHY = '비대상 사유를 입력하세요 — 확정 결재에서 DA가 검토합니다';
export interface DomainFields {
  type: string | null;
  len: number | null;
  scale: number | null;
}

/** 일괄 계획 — 바꿀 항목이 없으면 오류, 참조 엔터티 속성은 빼고 센다(BH-model-381 · 383) */
export function bulkPlan(scope: readonly string[], items: LiveItems, v: BulkValues, dt?: DomainFields | null): { error: string } | { targets: AttrWrite[]; skipRef: number } {
  if (!v.dom && !v.nn && !v.std) return { error: '바꿀 항목을 고르세요' };
  if (v.std === 'na' && !(v.why ?? '').trim()) return { error: NA_WHY };
  const where = new Map<string, { e: EntitySnap; a: AttrSnap }>();
  for (const e of items.entities) for (const a of e.attrs) where.set(a.id, { e, a });
  const patch: AttrPatch = {};
  if (v.dom) Object.assign(patch, { dom: v.dom }, dt ? { type: dt.type, len: dt.len, scale: dt.scale } : {});
  if (v.nn) patch.nn = v.nn === '1';
  if (v.std === 'na') Object.assign(patch, { s: 'na', naReason: (v.why ?? '').trim() });
  const targets: AttrWrite[] = [];
  let skipRef = 0;
  for (const id of scope) {
    const w = where.get(id);
    if (!w) continue;
    if (w.e.ref) {
      skipRef += 1;
      continue;
    }
    // 표준 ‘대상’ = 비대상이던 속성만 미등록으로 되돌리고 사유를 지운다(목업 1618)
    const own: AttrPatch = v.std === 'in' && w.a.s === 'na' ? { ...patch, s: 'unreg', naReason: '' } : patch;
    targets.push({ eid: w.e.id, aid: w.a.id, patch: own, label: `${w.e.name}.${w.a.name}` });
  }
  return { targets, skipRef };
}

/** 두 번 확인 서명 — 선택이나 값이 바뀌면 확인이 풀린다(BH-model-384) */
export const applySig = (sel: readonly string[], v: BulkValues): string => `${[...sel].sort().join(',')}|${v.dom}|${v.nn}|${v.std ?? ''}|${v.why ?? ''}`;
