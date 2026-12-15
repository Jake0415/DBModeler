/**
 * 기준 시각 비교(T-P5-303 · SC-16 W2 · D-159 ⑪) — 주소 ?cmp=<A>~<B> 읽기 · 쓰기와 비교 · 내려받기 요청 꼴.
 * 목업 dict-history.html openCmp(urlSync(['cmp'], …)) · 계약 model-w2 조각 dictionaryCompareChanges · dictionaryDownloadCompare.
 * 시점 값은 서버가 준 글자(start · now · pub<n> · d7 · d30 · ISO — 마이크로초까지) 그대로 주고받는다: Date로 바꾸면 밀리초 아래가 잘린다(TP5301-05).
 */
import { DICT_COMPARE_TEXT, type DictCompareResult as ResultKind } from '@neodb/domain';
import type { ApiClient, ApiResult, DictCompareResult } from '@neodb/api-client';

export type CmpPair = { a: string; b: string };

/** ?cmp=<A>~<B> — 없으면 null. 한쪽이 비면 빈 글자(서버가 400 VALIDATION_FORMAT으로 그 칸을 알린다) */
export function cmpOf(search: string): CmpPair | null {
  const v = new URLSearchParams(search).get('cmp');
  if (v == null) return null;
  const i = v.indexOf('~');
  return i < 0 ? { a: v, b: '' } : { a: v.slice(0, i), b: v.slice(i + 1) };
}

/** 주소 검색 부분에 cmp를 쓰거나(null이면) 지운다 — 다른 키는 남긴다 */
export function writeCmp(search: string, c: CmpPair | null): string {
  const p = new URLSearchParams(search);
  if (c) p.set('cmp', `${c.a}~${c.b}`);
  else p.delete('cmp');
  const s = p.toString();
  return s ? `?${s}` : '';
}

export const COMPARE_URL = '/api/v1/dictionary/changes/compare';
export const COMPARE_DOWNLOAD_URL = '/api/v1/dictionary/changes/compare/download';

/** 비교 — 고르지 않은 시점(undefined)은 보내지 않는다(서버 기본: A = 현재 제정 차수 공표, B = 지금) */
export function fetchCompare(api: ApiClient, pick: Partial<CmpPair>): Promise<ApiResult<DictCompareResult>> {
  const query: Record<string, string> = {};
  if (pick.a !== undefined) query.a = pick.a;
  if (pick.b !== undefined) query.b = pick.b;
  return api.request<DictCompareResult>('GET', COMPARE_URL, { query });
}

/** 내려받기 — 비교와 같은 시점 값(서버가 CSV를 만들고 같은 트랜잭션에서 감사를 남긴다) */
export function downloadCompare(api: ApiClient, c: CmpPair): Promise<ApiResult<Blob>> {
  return api.request<Blob>('POST', COMPARE_DOWNLOAD_URL, { body: { a: c.a, b: c.b }, responseType: 'blob' });
}

/** 내려받기를 흐리게 할 이유(R-17) — 순서 오류면 서버 why, 결과 0건이면 ‘내려받을 변경이 없습니다’ */
export function downloadBlock(r: Pick<DictCompareResult, 'why' | 'total'> | null | undefined): string {
  if (!r) return DICT_COMPARE_TEXT.noDownload;
  return r.why || (r.total ? '' : DICT_COMPARE_TEXT.noDownload);
}

/** 409 CONFLICT_STATE detail.reason → 안내(order · empty) — 그 밖은 null */
export function conflictText(detail: unknown): string | null {
  const reason = typeof detail === 'object' && detail !== null ? (detail as { reason?: unknown }).reason : undefined;
  if (reason === 'order') return DICT_COMPARE_TEXT.order;
  if (reason === 'empty') return DICT_COMPARE_TEXT.noDownload;
  return null;
}

export type { ResultKind };
