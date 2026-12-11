/**
 * 후보 큐 → 사전 신청 전환(/dictionary?cand={후보 ID} — BH-dictionary-200 · D-109 1).
 * - 주소의 후보를 읽어 바구니 패널을 그 종류의 폼으로 채워 연다. 이미 처리된 후보는 열지 않고 알린다.
 * - 담은 행에 후보를 적어 두고(BasketRow.cand), 신청할 때 cand.decide가 있고 이름 · 종류를 바꾸지 않은 추가 항목에만 candLinks를 싣는다.
 *   권한이 없는 사람(모델러)은 폼만 채워지고 연결 없는 보통 신청이 된다.
 */
import { useEffect, useRef } from 'react';
import type { ApiClient, ApprovalCreate, CandidateDetail } from '@neodb/api-client';
import type { ApiError } from '@neodb/domain';
import { failureSentence } from '../../../session/failure';
import { KIND_LABEL, STATE_LABEL } from '../../candidates/candRules';
import type { Basket, BasketRow } from './basket';

/** 행에 적어 두는 후보 — 담을 때의 이름 · 종류와 다르면 연결하지 않는다 */
export interface CandMark {
  id: string;
  name: string;
  kind: 'word' | 'term';
}
export interface CandOpen extends CandMark {
  abbr: string;
  places: number;
}
export const candIdOf = (search: string): string | null => new URLSearchParams(search).get('cand') || null;
export const candOpenOf = (c: CandidateDetail): CandOpen => ({ id: c.id, name: c.name, kind: c.kind, abbr: c.abbr, places: c.placeCount });

/** 패널 머리 띠 — 굵은 앞부분 · 나머지(목업 dictionary.html 854줄). canLink = 후보를 이 신청에 연결할 권한 */
export const candBannerHead = (c: CandOpen, eul: (w: string) => string): string => `후보 ‘${c.name}’${eul(c.name)} ${KIND_LABEL[c.kind]} 신청으로 전환`;
export const candBannerRest = (c: CandOpen, canLink: boolean): string => ` — 발생 위치 ${c.places}곳. 값을 확인하고 [바구니에 담기] 후 신청하${canLink ? '면 후보가 이 신청에 연결됩니다.' : '세요.'}`;
export const candReason = (c: CandOpen): string => `후보 큐 ${c.places}곳 발생 — ${c.name}`;

/** 폼에서 만든 행에 후보를 적는다 — 이름 · 종류가 그대로인 추가 행만 */
export function markCand(row: BasketRow, c: CandOpen | undefined): BasketRow {
  return c && row.op === 'add' && row.kind === c.kind && row.name === c.name ? { ...row, cand: { id: c.id, name: c.name, kind: c.kind } } : row;
}

type Links = NonNullable<ApprovalCreate['candLinks']>;
export function candLinksOf(rows: readonly BasketRow[], canDecide: boolean): Links {
  if (!canDecide) return [];
  const seen = new Set<string>();
  const out: Links = [];
  for (const r of rows) {
    const m = r.cand;
    if (!m || typeof m.id !== 'string' || r.op !== 'add' || r.kind !== m.kind || r.name !== m.name || seen.has(m.id)) continue;
    seen.add(m.id);
    out.push({ candId: m.id, itemKey: r.key });
  }
  return out;
}
/** 계약 한도 — 신청 한 건의 후보 연결 100건. 넘으면 조용히 버리지 않고 신청을 막는 이유 */
export const CAND_LINK_MAX = 100;
export function candLinkBlock(rows: readonly BasketRow[], canDecide: boolean): string | null {
  const n = candLinksOf(rows, canDecide).length;
  return n > CAND_LINK_MAX ? `후보 연결은 한 번에 ${CAND_LINK_MAX}건까지입니다(지금 ${n}건) — 바구니를 나눠 신청하세요` : null;
}
export function withCandLinks(body: ApprovalCreate, rows: readonly BasketRow[], canDecide: boolean): ApprovalCreate {
  const candLinks = candLinksOf(rows, canDecide);
  return candLinks.length ? { ...body, candLinks } : body;
}

/** 후보 연결이 거절된 신청인가 — 그사이 처리된 후보의 id(409) 또는 ‘all’(400 candLinks · 403은 여기서 다루지 않는다). 아니면 null */
export function candRefused(status: number, e: ApiError): string | null {
  const d = e.detail as { reason?: unknown; candId?: unknown } | undefined;
  if (status === 409 && e.code === 'CONFLICT_STATE' && d?.reason === 'cand') return typeof d.candId === 'string' ? d.candId : 'all';
  return status === 400 && !!e.field?.startsWith('candLinks') ? 'all' : null;
}
/** 거절된 후보 표시를 바구니에서 뺀다 — 다음 신청은 연결 없이 간다 */
export const dropCand = (b: Basket, id: string): Basket => ({ ...b, items: b.items.map((r) => (r.cand && (id === 'all' || r.cand.id === id) ? (({ cand: _c, ...rest }) => rest)(r) : r)) });
export const CAND_REFUSED = '신청하지 않았습니다 — 후보가 그사이 처리돼 연결할 수 없습니다. 다시 누르면 연결 없이 신청합니다';

/** 주소의 ?cand를 읽어 연다. 읽는 사이 주소가 바뀌거나 화면을 떠나면 버린다 */
export function useCandOpen(p: { api: ApiClient; candId: string | null; onOpen(c: CandOpen): void; toast(text: string, type: 'info' | 'danger'): void }): void {
  const live = useRef(p);
  live.current = p;
  useEffect(() => {
    const id = p.candId;
    if (!id) return;
    const ac = new AbortController();
    void p.api
      .call('candidatesGet', { path: { id }, signal: ac.signal })
      .then((r) => {
        if (ac.signal.aborted) return;
        const { toast, onOpen } = live.current;
        if (!r.ok) return toast(r.status === 404 || r.status === 400 ? '후보를 찾을 수 없습니다' : failureSentence('후보를 불러오지 못했습니다', r.error), r.status === 404 || r.status === 400 ? 'info' : 'danger');
        if (r.data.state !== 'open') return toast(`후보 ‘${r.data.name}’ — 이미 처리됐습니다(${STATE_LABEL[r.data.state]})`, 'info');
        onOpen(candOpenOf(r.data));
      })
      .catch(() => undefined);
    return () => ac.abort();
  }, [p.candId]);
}
