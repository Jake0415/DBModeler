import {
  candConvertedText, candDecidedText, candRegisteredText, type Actor, type CandClosed, type CandKind, type CandState, type DictItemOp, type DictKind,
} from '@neodb/domain';
import { canUser, type RulesCtx } from './access.js';
import { reserveNorm } from './dict-reserve.js';
import type { NotifyDraft } from './notify.js';

/**
 * 후보 큐 판정(T-P3-201 · MD-42 · 43). 순수. 기준: 목업 app.js candState · addCandidate · candidates.html.
 * 목업과 다른 점: 문서가 끝나지 않아도 **그 항목이 반려되면** 다시 대기(목업 linkState와 같은 규칙 — 상태 이름만 보던 candState를 맞춤).
 * ‘보류’는 상태로 두지 않는다 — 처리하지 않은 후보는 대기에 남는다(목업 칩 5개가 사양).
 */

const REVIEW = ['da', 'biz', 'final'];

/** 연결 문서 — itemStatus = 연결한 항목의 상태(항목을 찾지 못하면 null) */
export interface CandStateInput { closed: CandClosed | null; doc: { step: string; itemStatus: 'pending' | 'rejected' | 'applied' | null } | null }

export function candState(c: CandStateInput): CandState {
  if (c.closed) return c.closed;
  if (!c.doc) return 'open';
  if (REVIEW.includes(c.doc.step)) return c.doc.itemStatus === 'pending' ? 'converting' : 'open';
  return c.doc.step === 'done' && c.doc.itemStatus === 'applied' ? 'done' : 'open';
}

/** convert = 전환 신청 · link = 이미 있는 신청에 연결 · register = 같은 이름을 다시 등록 */
export type CandAct = 'convert' | 'link' | 'reject' | 'guide' | 'reopen' | 'register';
const DECIDED: Readonly<Record<'convert' | 'link' | 'reject' | 'guide', CandState>> = { convert: 'converting', link: 'converting', reject: 'rejected', guide: 'guided' };

/**
 * 전이 — 할 수 없으면 null(409 CONFLICT_STATE). 처리는 대기에서만, 다시 열기는 DA가 닫은 것만.
 * 신청 전환은 여기서 되돌리지 않는다 — 그 신청을 회수 · 반려하면 저절로 대기로 돌아온다. 등록 완료도 되돌리지 않는다.
 * register: newPlaces = 새로 더해진 발생 위치 수, live = 같은 이름의 표준이 지금 사전에서 사용 중인가(기본 true).
 */
export function candTransition(from: CandState, act: CandAct, o: { newPlaces?: number; live?: boolean } = {}): CandState | null {
  if (act === 'register') {
    if (from === 'done') return o.live === false ? 'open' : 'done';
    return (from === 'rejected' || from === 'guided') && (o.newPlaces ?? 0) > 0 ? 'open' : from;
  }
  if (act === 'reopen') return from === 'rejected' || from === 'guided' ? 'open' : null;
  return from === 'open' ? DECIDED[act] : null;
}

/** 후보 하나를 가리키는 열쇠 — (종류, 이름 키). DB 고유 색인 candidates_name_uq와 같다 */
export const candNameKey = (name: string): string => reserveNorm(name);

type PlaceKey = { areaId: string | null; entId: string; attrId: string | null };
const placeKey = (p: PlaceKey) => JSON.stringify([p.areaId, p.entId, p.attrId]);
/** 이미 있는 위치 · 요청 안에서 겹치는 위치를 뺀 새 발생 위치 */
export function candNewPlaces<T extends PlaceKey>(have: readonly PlaceKey[], incoming: readonly T[]): T[] {
  const seen = new Set(have.map(placeKey));
  return incoming.filter((p) => !seen.has(placeKey(p)) && !!seen.add(placeKey(p)));
}

/** 요청자 — 최초 등록자가 먼저, 겹침 없이 */
export const candRequesters = (createdBy: string, places: ReadonlyArray<{ by: string }>): string[] => [...new Set([createdBy, ...places.map((p) => p.by)])];

/** 이 결재 문서 항목에 연결할 수 있는가 — 결재 중 · 반려되지 않은 추가 · 같은 종류(용어 후보는 엔터티 용어도) · 같은 이름 */
export function candLinkable(c: { kind: CandKind; name: string }, docStep: string, item: { kind: DictKind; op: DictItemOp; name: string; status: string }): boolean {
  const kinds: readonly DictKind[] = c.kind === 'word' ? ['word'] : ['term', 'entity-term'];
  return REVIEW.includes(docStep) && item.op === 'add' && item.status === 'pending' && kinds.includes(item.kind) && candNameKey(item.name) === candNameKey(c.name);
}

export interface CandSimilarEntry { id: string; kind: DictKind; src: 'common' | 'org'; status: 'active' | 'retired'; name: string; abbr: string; synonyms: readonly string[]; forbidden: readonly string[] }
/**
 * 유사 표준어 하나(없으면 null) — 같은 종류의 사용 중 항목에서: ① 이음동의어 · 금칙어가 이 이름 ② 같은 약어 ③ 단어만: 길이가 같고 첫 글자가 같으며 한 글자만 다름.
 * 같은 순위면 공통 먼저, 그다음 id 순. 서버는 이 세 조건으로 좁혀 읽은 항목을 넘긴다.
 */
export function similarStandard(c: { kind: CandKind; name: string; abbr: string }, entries: readonly CandSimilarEntry[]): CandSimilarEntry | null {
  const key = candNameKey(c.name), ab = reserveNorm(c.abbr);
  const near = (n: string) => {
    const a = [...key], b = [...candNameKey(n)];
    return c.kind === 'word' && a.length >= 2 && a.length === b.length && a[0] === b[0] && a.filter((x, i) => x !== b[i]).length === 1;
  };
  const rank = (e: CandSimilarEntry): number => {
    if (e.status !== 'active' || (c.kind === 'word' ? e.kind !== 'word' : e.kind !== 'term' && e.kind !== 'entity-term')) return 9;
    if ([...e.synonyms, ...e.forbidden].some((s) => candNameKey(s) === key)) return 1;
    if (ab && reserveNorm(e.abbr) === ab) return 2;
    return near(e.name) ? 3 : 9;
  };
  const hits = entries.map((e) => ({ e, r: rank(e) })).filter((x) => x.r < 9);
  hits.sort((x, y) => x.r - y.r || Number(y.e.src === 'common') - Number(x.e.src === 'common') || (x.e.id < y.e.id ? -1 : 1));
  return hits[0]?.e ?? null;
}

/**
 * 신청에 후보를 이을 수 있는가(approvalsCreate candLinks) — 후보를 신청으로 전환하는 것은 후보 처리라 cand.decide를 다시 검사한다(D-109 1, 임시 비밀번호 막음 포함).
 * 아니면 403 FORBIDDEN이고 신청도 만들지 않는다. 연결이 없으면 묻지 않는다 — 모델러의 ?cand= 신청은 연결 없이 보통 신청이다.
 */
export const candLinksAllowed = (ctx: RulesCtx, u: Actor | undefined, links: readonly unknown[] | undefined): boolean => !links?.length || canUser(ctx, u, 'cand.decide');

export interface CandPlaceRow {
  areaId: string | null; areaName: string | null; systemCode: string | null; systemName: string | null;
  ver: number; entId: string; entName: string; attrId: string | null; attrName: string | null;
}
export type CandPlaceSeen = Omit<CandPlaceRow, 'systemCode' | 'ver' | 'entId'> & { ver: number | null; entId: string | null };
/** 보는 사람에게 주는 발생 위치 — 조회 범위 밖(또는 지워진 영역)이면 영역 · 시스템 · 위치 식별자(버전 · 엔터티 · 속성 id)를 싣지 않는다. 이름만 남는다(화면은 ‘다른 시스템 › 엔터티’ — BH-candidates-019 · D-109 3) */
export function candPlaceView(ctx: RulesCtx, u: Actor, p: CandPlaceRow): CandPlaceSeen {
  const see = !!p.systemCode && canUser(ctx, u, 'model.view', { system: p.systemCode });
  // 칸을 이름으로 하나씩 — 부르는 쪽 행에 덧붙은 칸(내부 id 등)이 새어 나가지 않는다(R1-01)
  const names = { entName: p.entName, attrName: p.attrName };
  return see
    ? { areaId: p.areaId, areaName: p.areaName, systemName: p.systemName, ver: p.ver, entId: p.entId, attrId: p.attrId, ...names }
    : { areaId: null, areaName: null, systemName: null, ver: null, entId: null, attrId: null, ...names };
}

type CandRef = { id: string; kind: CandKind; name: string };
/** 등록 알림 — 살아 있는 DA(등록한 사람 제외). 행으로 바꾸기 · 설정 거르기는 finishNotices(업무 키 `cand:<id>:<rev>`) */
export function candRegisterNotices(ctx: RulesCtx, c: CandRef, o: { by: Pick<Actor, 'id' | 'name'>; places: number; place: { entName: string; attrName: string | null } | null }): NotifyDraft[] {
  const to = ctx.users.filter((u) => u.status !== 'stopped' && u.roles.includes('da') && u.id !== o.by.id).map((u) => u.id).sort();
  return to.length ? [{ to, kind: 'cand', target: { t: 'org' }, ...candRegisteredText(c, { places: o.places, byName: o.by.name, place: o.place }) }] : [];
}
/** 처리(반려 · 안내 · 연결) 알림 — 요청자 모두 */
export function candDecideNotices(c: CandRef, what: CandClosed | { linkedTo: string }, by: Pick<Actor, 'name'>, requesters: readonly string[]): NotifyDraft[] {
  return requesters.length ? [{ to: [...requesters], kind: 'cand', target: { t: 'org' }, ...candDecidedText(c, what, by.name) }] : [];
}
/** 신청 전환 알림 — 요청자마다 자기가 등록한 발생 위치 수(위치 없이 등록했으면 1), 신청한 사람은 빼고 */
export function candConvertNotices(c: CandRef, docId: string, byId: string, createdBy: string, places: ReadonlyArray<{ by: string }>): NotifyDraft[] {
  return candRequesters(createdBy, places).filter((id) => id !== byId).map((id) => ({
    to: [id], kind: 'cand' as const, target: { t: 'org' as const }, ...candConvertedText(c, docId, Math.max(1, places.filter((p) => p.by === id).length)),
  }));
}
