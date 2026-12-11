/**
 * 표준 사전 목록 행 표시(목업 dictionary.html 95 · 318줄) — 검색 결과 칸(T-P2-G6F15 계약)을 그대로 읽는다.
 * - 체크 칸: 기관 항목 · 진행 중 신청 없음만(pickable 276줄). 이유 = 공통 / ‘{신청번호} 진행 중’
 * - 금칙어로 찾았으면 이름 칸에 ‘‘{금칙어}’ 대신 이 표준을 쓰세요’(빨간 글씨)
 * - 사용 여부: 1 이상 ‘사용 중 n’ 배지, 0 ‘안 씀’
 */
import type { DictItemDetail, DictSearchItem, DictUsage } from '@neodb/api-client';
import { DICT_KIND_NAME } from '@neodb/domain';

export const pickable = (it: DictSearchItem): boolean => it.src === 'org' && !it.pending && it.ver > 0 && it.life !== 'archived';

export function pickWhy(it: DictSearchItem): string {
  if (it.src === 'common') return '공통 표준은 신청할 수 없습니다';
  // 신청번호는 호출자가 그 문서를 볼 수 있을 때만 온다 — 볼 수 없으면 번호 없이
  if (it.pending) return it.pendingDoc ? `${it.pendingDoc} 진행 중` : '다른 신청이 진행 중';
  return '고를 수 없는 상태';
}

export const forbidNote = (it: DictSearchItem): string | null => (it.forbidHit ? `‘${it.forbidHit}’ 대신 이 표준을 쓰세요` : null);

export function useView(it: DictSearchItem): { text: string; cls: string } {
  if (it.use === undefined) return { text: '—', cls: 'faint' };
  return it.use > 0 ? { text: `사용 중 ${it.use}`, cls: 'badge b-info' } : { text: '안 씀', cls: 'caption muted' };
}

/** 삭제 담기를 막는 이유(BH-dictionary-097) — 참조가 남은 단어 · 도메인(연관 건수는 서버 응답). 용어는 막지 않음(FB-4) */
export function delBlock(d: DictItemDetail): string | null {
  if (d.kind !== 'word' && d.kind !== 'domain') return null;
  const parts = [
    [d.relations.terms.total, '용어'],
    // 형식단어를 쓰는 도메인(목업 app.js 682 dictDeps) — 옛 응답에는 칸이 없다
    [d.relations.domains?.total ?? 0, '도메인'],
    [d.relations.codes.total, '코드'],
  ]
    .filter(([n]) => (n as number) > 0)
    .map(([n, l]) => `${l} ${n}개`);
  return parts.length ? `${parts.join(' · ')}가 이 ${DICT_KIND_NAME[d.kind]}를 써서 삭제할 수 없습니다(사용 중지를 쓰세요)` : null;
}

/**
 * 일괄 [삭제 담기](목업 dictionary.html 336 ~ 337줄) — 참조가 남은 단어 · 도메인 · 코드는 빠진다는 설명, 고른 것이 모두 그러면 흐림.
 * 단어 · 도메인 = 상세 참조(refOf — 아직 모르면 세지 않음), 코드 = 모델에서 쓰는 곳(검색 use — 목업 app.js 677줄), 용어는 막지 않음(FB-4)
 */
export function bulkDel(items: readonly DictSearchItem[], refOf: (it: DictSearchItem) => boolean | undefined): { disabled: boolean; title: string } {
  const n = items.filter((it) => (it.kind === 'code' ? (it.use ?? 0) > 0 : it.kind === 'word' || it.kind === 'domain' ? refOf(it) === true : false)).length;
  return { disabled: n > 0 && n === items.length, title: n ? `참조가 남은 단어 · 도메인 · 코드 ${n}건은 삭제할 수 없어 빠집니다(사용 중지를 쓰세요)` : '' };
}

/**
 * 상세 [삭제 담기] 풍선 — 모델에서 쓰는 용어는 흐리지 않고 알림만(목업 dictionary.html 395줄 · FB-4). 사용처 수 = 상세 usageTotal
 */
export const termDelHint = (d: { kind: string; usageTotal?: number }): string | null =>
  d.kind === 'term' && (d.usageTotal ?? 0) > 0 ? '모델에서 쓰는 용어 — 담기 전에 영향(작업본 · 결재 중 · 확정본)을 확인합니다' : null;

export interface ImpactPart {
  n: number;
  list: string[];
}
export interface TermImpact {
  work: ImpactPart;
  review: ImpactPart;
  conf: ImpactPart;
}
const uniq = (xs: string[]): string[] => [...new Set(xs)];
/**
 * 용어 삭제 영향(목업 app.js 689줄 termImpact · F-802) — 수는 상세 usageSplit(작업본 사용 컬럼 · 결재 중 · 확정본), 목록은 사용처(usages)로:
 * 작업본 = ‘영역 › 엔터티’, 결재 중 = 결재 문서 번호(목업 688 r.review.push(x.id) · F-1069 — 번호가 없으면 ‘영역 v{n}’), 확정본 = ‘영역 v{n}’(목업 소문자 — F-1071).
 * 용어가 아니거나 셋 다 0이면 null(확인 창 없이 담는다).
 */
export function termImpact(d: { kind: string; usageSplit?: { work: number; review: number; confirmed: number }; usages: ReadonlyArray<Pick<DictUsage, 'state' | 'areaName' | 'entityName' | 'ver' | 'docId'>> }): TermImpact | null {
  if (d.kind !== 'term') return null;
  const of = (s: DictUsage['state']) => d.usages.filter((u) => u.state === s);
  const work = of('edit');
  const review = of('review');
  const conf = of('confirmed');
  const sp = d.usageSplit ?? { work: work.length, review: review.length, confirmed: conf.length };
  if (!sp.work && !sp.review && !sp.confirmed) return null;
  const ver = (L: typeof work) => uniq(L.map((u) => `${u.areaName} v${u.ver}`));
  return {
    work: { n: sp.work, list: uniq(work.map((u) => `${u.areaName} › ${u.entityName}`)) },
    review: { n: sp.review, list: uniq(review.map((u) => u.docId || `${u.areaName} v${u.ver}`)) },
    conf: { n: sp.confirmed, list: ver(conf) },
  };
}
/** 영향 한 줄(목업 termImpactHtml li) — ‘{이름} {n} — 앞 5개, 외 n’ · 0이면 ‘{이름} 0’ */
export function impactLine(t: string, p: ImpactPart): string {
  if (!p.n) return `${t} 0`;
  const head = p.list.slice(0, 5).join(', ');
  return `${t} ${p.n}${head ? ` — ${head}${p.list.length > 5 ? ` 외 ${p.list.length - 5}` : ''}` : ''}`;
}

/** 변경일 — 목업 it.dt(YYYY-MM-DD, 이 기기 시간대) */
export function ymdOf(iso: string | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
