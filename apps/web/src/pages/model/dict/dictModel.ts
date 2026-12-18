/**
 * 사전 칸(PN-32 · T-P2-406g) 순수 판정 — 목업 model.html renderDict 217 · 바구니 231 · 용어 자동분석 229.
 * - 보안(개인정보) · 신청 중 문서는 사전 검색 결과(DictSearchItem)에 칸이 없다 — 배지는 출처만.
 */
import { isTermSig, type AttrInput, type TermSig } from '@neodb/model-doc';
import type { DictCheckContext, DictSearchItem } from '@neodb/api-client';
import { decomposeName } from '@neodb/rules';
import type { BasketRow } from '../../dictionary/request/basket';
import { newRowKey } from '../../dictionary/request/basket';

export const DICT_LIMIT = 80;
/** 서버에서 받아 화면에서 거르는 수(SEARCH_LIMIT_MAX) — 용어명 · 약어로만 거른 뒤 앞 80건(BH-model-071) */
export const DICT_FETCH = 200;

/** 검색어에 맞는 용어인가 — 용어명에 들었거나 약어(대문자 비교)에 들었다(목업 renderDict 217: t.n.includes(q) || t.a.includes(q.toUpperCase())) */
export const dictHit = (t: Pick<DictSearchItem, 'name' | 'abbr'>, q: string): boolean => !q || t.name.includes(q) || (t.abbr ?? '').toUpperCase().includes(q.toUpperCase());

/** 더 있을 때 문구(목업 model.html 219) — 서버 건수 상한에 닿았으면(totalCapped) ‘n건 이상 중’(F-765) */
export const dictMoreText = (total: number, shown: number, capped = false): string | null => (total > shown ? `${total.toLocaleString()}건${capped ? ' 이상' : ''} 중 ${shown}건 — 이름이나 약어를 더 입력하세요` : null);
export const dictNoneText = (q: string): string => `‘${q}’에 맞는 표준 용어가 없습니다 — 아래 [후보 등록]으로 후보 큐에 올리세요.`;
export const srcBadge = (t: DictSearchItem): { text: string; cls: string } => (t.src === 'common' ? { text: '공통', cls: 'b-info' } : { text: '기관', cls: 'b-neutral' });

/**
 * 연결 당시 참조 서명(T-P6-302d · D-188 4항 · F-696) — API가 계산해 준 DictSearchItem.sig를 그대로(화면에서 해시를 만들지 않는다).
 * 없거나 형식이 틀리면 null(문서 쓰기가 던지지 않게 — sig 없이 기록, 판정은 옛 연결처럼 추정 D-112)
 */
export const dictSig = (t: DictSearchItem): TermSig | null => (isTermSig(t.sig) ? t.sig : null);

/** 용어 → 속성(이름 · 물리명 · 도메인 · 타입 — MD-50). 도메인 타입을 못 읽었으면 타입 칸은 넣지 않는다 */
export function termAttrInput(t: DictSearchItem, dt: { type: string | null; len: number | null; scale: number | null } | null): AttrInput {
  const sig = dictSig(t);
  // 사전 용어로 넣은 속성 = 표준(목업 model.html 1678 fromTerm s · 속성 입력 commitAttr와 같은 s ok + term — 준수율 집계 BH-model-064)
  return { name: t.name, phys: t.abbr, dom: t.domainName, ...(dt ? { type: dt.type, len: dt.len, scale: dt.scale } : {}), pk: false, nn: false, s: 'ok', term: t.id, ...(sig ? { sig } : {}) };
}

/** 분류어(끝 단어) → 기본 도메인(목업 model.html 234 — 모르면 명V100) */
const CLASS_DOM: Readonly<Record<string, string>> = { 일자: '연월일C8', 명: '명V100', ID: 'ID V10', 코드: '코드C2', 여부: '여부C1', 내용: '내용V1000', 금액: '금액N15', 순번: '일련번호N10', 일시: '일시T' };

/** 새 용어 분해(목업 decompose) — 약어(모르는 단어가 있으면 빈 값) · 분류어 기준 도메인 · 모르는 단어 */
export function termDraft(name: string, ctx: DictCheckContext | null): { abbr: string; dom: string; unknown: string[] } {
  if (!ctx) return { abbr: '', dom: '명V100', unknown: [] };
  const parts = decomposeName(name, ctx).parts;
  const unknown = parts.filter((p) => p.unknown).map((p) => p.w);
  const last = parts[parts.length - 1];
  return { abbr: unknown.length ? '' : parts.map((p) => p.abbr ?? '').join(ctx.policy.naming.sep), dom: (last && CLASS_DOM[last.w]) ?? '명V100', unknown };
}

/** 바구니 ‘용어 추가’ 줄(BH-model-084 — 목업 235) — 약어 · 도메인은 분해 결과(모르는 단어가 있으면 약어는 비움) */
export function basketRowOf(name: string, areaName: string, entName: string | null, draft?: { abbr: string; dom: string }): BasketRow {
  return { key: newRowKey(), kind: 'term', op: 'add', name, ...(draft?.abbr ? { abbr: draft.abbr } : {}), ...(draft?.dom ? { dom: draft.dom } : {}), from: `모델 ${areaName}${entName ? ` › ${entName}` : ''}` };
}

/** 용어 자동분석 주소(BH-model-086 — 목업 wizUrl · ctxQ 262 · 266): 엔터티가 선택돼 있으면 &ents + 문맥 &e(고른 속성이면 &a) */
export const wizardHref = (area: string, ent: string | null, attr?: string | null): string =>
  `/term-wizard?area=${encodeURIComponent(area)}&from=model${ent ? `&ents=${encodeURIComponent(ent)}&e=${encodeURIComponent(ent)}${attr ? `&a=${encodeURIComponent(attr)}` : ''}` : ''}`;
