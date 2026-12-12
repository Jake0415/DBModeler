/**
 * 모델 화면의 사전 읽기 — api-client 생성 operation(dictionarySearchItems · dictionaryGetItem)으로만. 사전 화면(SC-10)과 같은 operation · 같은 질의 꼴.
 * - 용어 · 엔터티 용어 검색(자동완성 — BH-model-149 · 163)
 * - 용어 → 도메인 상세의 타입 · 길이 · 소수점(용어를 적용할 때 — BH-model-165 · TP2406-07)
 */
import type { ApiClient, DictSearchItem } from '@neodb/api-client';
import { domainSecurityOf } from '@neodb/domain';

/**
 * match — 'contains'면 길이와 상관없이 용어명 · 약어 포함 일치(D-085 · 목업 model.html 217 사전 탭), 'name'이면 용어명 포함 일치만
 * (목업 1659 속성 이름 자동완성 · 1660 비슷한 용어, TPG6F24-02). 기본 auto = 사전 화면과 같은 규칙.
 */
export async function searchDict(api: ApiClient, q: string, kind: 'term' | 'entity-term', limit: number, match: 'auto' | 'contains' | 'name' = 'auto', signal?: AbortSignal): Promise<DictSearchItem[]> {
  const r = await api.call('dictionarySearchItems', { query: { q, kind, limit, match }, ...(signal ? { signal } : {}) }).catch(() => null);
  return r && r.ok ? r.data.items : [];
}

/** 자동완성 정확 일치 · 비슷한 용어 개수(목업 model.html 1659 · 1661) */
const AC_HIT_MAX = 30;
const AC_SIMILAR_MAX = 20;

/**
 * 속성 이름 자동완성(BH-model-163, 목업 model.html 1657 ~ 1663).
 * - similar=false: 입력을 이름에 포함하는 용어 최대 30(match=name — 서버가 30건 자르기 전에 이름으로 거른다, TPG6F24-02)
 * - similar=true: 입력의 모든 인접 두 글자 조각(중복 제거) 중 하나라도 이름에 포함하는 용어, 정확 일치 목록(위 30건)은 빼고 최대 20(TPG6F24-03).
 *   조각마다 이름 포함으로 찾아 조각 순서대로 번갈아 합친다(한 조각이 20자리를 다 차지하지 않게). 조각 하나에서 정확 일치 30건을 빼도 20건이 남도록 50건씩 받는다.
 */
export async function searchTermsForAttr(api: ApiClient, q: string, similar: boolean, signal?: AbortSignal): Promise<DictSearchItem[]> {
  if (!similar) return searchDict(api, q, 'term', AC_HIT_MAX, 'name', signal);
  const chars = [...q];
  const grams = [...new Set(chars.slice(0, -1).map((c, i) => c + chars[i + 1]))];
  // 공백이 낀 조각('객 ')은 양끝 공백을 뗀 글자('객')로 조회한다(서버도 검색어 양끝 공백을 지운다) — 비면 건너뛴다(F-771 · TPG6F24-R2-01 · D-087).
  // 한 글자로 넓게 찾은 결과는 아래에서 원래 조각(공백째)을 이름에 포함하는지 다시 걸러 목업 1662와 같게 맞춘다(TPG6F24-R1-04).
  const sendGrams = [...new Set(grams.map((g) => g.trim()).filter(Boolean))];
  if (!sendGrams.length) return [];
  const [hit, ...lists] = await Promise.all([searchDict(api, q, 'term', AC_HIT_MAX, 'name', signal), ...sendGrams.map((g) => searchDict(api, g, 'term', AC_HIT_MAX + AC_SIMILAR_MAX, 'name', signal))]);
  const seen = new Set(hit!.map((t) => t.id));
  const out: DictSearchItem[] = [];
  for (let i = 0; out.length < AC_SIMILAR_MAX && lists.some((l) => i < l.length); i++) {
    for (const l of lists) {
      const t = l[i];
      // 서버 결과를 그대로 믿지 않고 원래 두 글자 조각을 이름에 그대로 포함하는지 다시 거른다(목업 1662 TERMS[i].n.includes(g))
      if (!t || seen.has(t.id) || !grams.some((g) => t.name.includes(g))) continue;
      seen.add(t.id);
      out.push(t);
      if (out.length >= AC_SIMILAR_MAX) break;
    }
  }
  return out;
}

/**
 * 도메인 데이터 타입(사전 값 — 표준 이름 CHAR · VARCHAR · NUMERIC · DATETIME · TIMESTAMP · CLOB · BLOB) → 모델 속성의 논리 타입 약어(C · V · N · D · T · L · B).
 * 모델 문서의 type은 논리 약어라(시스템 타입 매핑이 물리 타입을 계산) 표준 이름을 그대로 쓰면 ‘— 타입 미정’이 된다(G6F08 BH-model-076 · 178).
 * 모르는 이름은 그대로 둔다(추가 · DBMS 전용 약어일 수 있음).
 */
const LOGICAL_OF: Readonly<Record<string, string>> = { CHAR: 'C', VARCHAR: 'V', VARCHAR2: 'V', NUMERIC: 'N', NUMBER: 'N', DECIMAL: 'N', DATETIME: 'D', DATE: 'D', TIMESTAMP: 'T', CLOB: 'L', TEXT: 'L', BLOB: 'B' };
export const logicalOf = (dataType: string | null | undefined): string | null => (dataType ? (LOGICAL_OF[dataType.trim().toUpperCase()] ?? dataType) : null);

export interface DomainType {
  type: string | null;
  len: number | null;
  scale: number | null;
  /** 속성이 상속할 개인정보 구분이 있는 도메인(적용 토스트 — BH-model-165). 없으면 칸도 없다 */
  personal?: true;
}

/**
 * 용어의 도메인 타입 — 용어 상세의 연관 도메인 → 도메인 상세(TP2406R1-03).
 * - ok + dt: 도메인 타입 · ok + null: 용어에 연관 도메인이 없음(정상 응답)
 * - ok false: 용어 · 도메인 상세를 읽지 못함(네트워크 · 서버 오류) — 부르는 쪽은 아무것도 바꾸지 않는다
 * system = 모델의 시스템 — 다른 시스템 전용 도메인의 보안 속성은 상속하지 않는다(privacy/domainSecurity와 같게)
 */
export type DomainResult = { ok: true; dt: DomainType | null } | { ok: false };
export async function domainOfTerm(api: ApiClient, term: DictSearchItem, system?: string): Promise<DomainResult> {
  const t = await api.call('dictionaryGetItem', { path: { kind: 'term', id: term.id } }).catch(() => null);
  if (!t || !t.ok) return { ok: false };
  const ref = t.data.relations?.domain;
  if (!ref) return { ok: true, dt: null };
  const d = await api.call('dictionaryGetItem', { path: { kind: 'domain', id: ref.id } }).catch(() => null);
  if (!d || !d.ok || !d.data.domain) return { ok: false };
  const f = d.data.domain;
  const inherits = d.data.scope !== 'system' || d.data.targetSystem === system;
  const personal = inherits && !!f.security && domainSecurityOf(f.security).kind !== 'none';
  return { ok: true, dt: { type: logicalOf(f.dataType), len: f.length, scale: f.scale, ...(personal ? { personal } : {}) } };
}

/** 용어를 속성에 적용한 토스트(목업 model.html 1716 — 약어 · 개인정보 상속 · FK 안내). FK가 아니면 적용한 타입 */
export function termAppliedText(t: Pick<DictSearchItem, 'name' | 'abbr'>, d: DomainType | null, isFk: boolean): string {
  const size = !d || d.len === null ? '' : `(${d.len}${d.scale !== null ? `,${d.scale}` : ''})`;
  // FK는 부모의 도메인을 따르므로 보안 속성도 부모 것 — 용어의 개인정보 상속 문구를 붙이지 않는다(목업 1717 · F-1294 — T-P4-010 F-1234)
  if (isFk) return `‘${t.name}’ 용어를 적용했습니다 · ${t.abbr} · FK라 타입·도메인·보안 속성은 부모를 따릅니다`;
  const tail = d?.type ? ` · ${d.type}${size}` : '';
  return `‘${t.name}’ 용어를 적용했습니다 · ${t.abbr}${d?.personal ? ' · 도메인 보안 속성(개인정보) 상속' : ''}${tail}`;
}
/**
 * 결재 중인 엔터티 용어(새 용어 신청 — 아직 사전에 없음)인가(G6F08 BH-model-152 — 목업 1717 t.st !== '사용').
 * 사전 검사 문맥(dictionaryGetCheckContext)의 결재 중 추가 항목에서 같은 이름을 찾는다. 있으면 신청번호(볼 수 없으면 null), 없으면 undefined.
 */
export async function pendingEntityTerm(api: ApiClient, name: string): Promise<string | null | undefined> {
  const r = await api.call('dictionaryGetCheckContext', {}).catch(() => null);
  if (!r || !r.ok) return undefined;
  const o = r.data.open.find((x) => x.item.kind === 'entity-term' && x.item.name === name);
  return o ? o.doc : undefined;
}

/** 고를 수 있는 용어 — 폐기 용어는 골라도 약어를 쓰지 않는다(TP2406R1-01) */
export const activeTerm = (t: DictSearchItem | null | undefined): DictSearchItem | null => (t && t.status === 'active' ? t : null);
