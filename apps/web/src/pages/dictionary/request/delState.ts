/**
 * 바구니 삭제 행의 지금 상태(BH-dictionary-178 · 189) — 담은 뒤 참조가 생겼을 수 있어 항목 상세를 읽어 다시 본다(목업 queueBlock · delBlock).
 * - 단어 · 도메인 · 코드: 참조가 남으면 block(이유) → ‘삭제 불가’ 배지 + 신청 막음
 * - 모델에서 쓰는 용어: warn ‘연결 끊김 경고 · 작업본 n곳 · 결재 중 n건 · 확정본 n버전’(막지 않음 — FB-4)
 * 상세를 아직 못 읽은 행은 넣지 않는다(서버가 신청 때 다시 막는다).
 */
import { useQueries } from '@tanstack/react-query';
import type { DictItemDetail, DictKind } from '@neodb/api-client';
import { useApi } from '../../../context';
import { ListError } from '../fail';
import { detailLimit } from '../limit';
import { delBlock, termImpact } from '../rowView';
import type { BasketRow } from './basket';

export const DEL_BLOCK = '참조가 남은 단어 · 도메인 · 코드는 삭제할 수 없습니다 — 사용 중지로 바꾸세요';
export interface DelState {
  block?: string;
  warn?: string;
}

export function delStateOf(d: Pick<DictItemDetail, 'kind' | 'relations' | 'usages' | 'usageSplit' | 'usageTotal'>): DelState {
  const use = d.usageTotal ?? 0;
  if (d.kind === 'word' || d.kind === 'domain') {
    const b = delBlock(d as DictItemDetail);
    return b ? { block: b } : {};
  }
  if (d.kind === 'code') return use ? { block: `모델 ${use}곳에서 쓰는 중 — 삭제할 수 없습니다(사용 중지를 쓰세요)` } : {};
  const im = termImpact(d);
  return im ? { warn: `연결 끊김 경고 · 작업본 ${im.work.n}곳 · 결재 중 ${im.review.n}건 · 확정본 ${im.conf.n}버전` } : {};
}

/** 행 key → 상태 */
export function useDelStates(rows: readonly BasketRow[]): ReadonlyMap<string, DelState> {
  const api = useApi();
  // 도메인분류는 삭제 신청이 없다(추가 · 변경 · 사용 중지만)
  const dels = rows.filter((r): r is BasketRow & { kind: DictKind } => r.op === 'delete' && !!r.id && r.kind !== 'class');
  // 같은 항목이 두 행이면 질의는 하나 — useQueries는 같은 열쇠가 겹치면 경고한다
  const items = [...new Map(dels.map((r) => [`${r.kind}/${r.id}`, r])).entries()];
  const qs = useQueries({
    queries: items.map(([k, r]) => ({
      queryKey: ['dict', 'item', k],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        detailLimit(async () => {
          const res = await api.call('dictionaryGetItem', { path: { kind: r.kind, id: r.id! }, signal });
          if (!res.ok) throw new ListError(res.status, res.error);
          return res.data;
        }, signal),
      retry: false,
      refetchOnWindowFocus: false,
    })),
  });
  const byItem = new Map(items.map(([k], i) => [k, qs[i]?.data]));
  return new Map(
    dels.flatMap((r) => {
      const d = byItem.get(`${r.kind}/${r.id}`);
      return d ? [[r.key, delStateOf(d)] as const] : [];
    }),
  );
}
