/**
 * F-308 · BH-dictionary-060 — ?sel={항목 ID} 단독 링크(결재 문서 상세 · 전역 검색) 호환. 상세 경로는 종류가 필요하므로
 * 종류마다 dictionaryGetItem을 물어 처음 찾은 종류로 ‘{종류}/{id}’를 만든다. 못 찾으면 null(아무것도 고르지 않음).
 * 주소 값은 글자로만 쓴다(선택자 · 마크업을 만들지 않음).
 */
import { useQuery } from '@tanstack/react-query';
import { DICT_KINDS } from '@neodb/domain';
import { useApi } from '../../../context';

export const isBareSel = (sel: string) => !!sel && !sel.includes('/') && /^[\w.:-]{1,64}$/.test(sel);

export function useResolveSel(sel: string): { resolved: string | null | undefined } {
  const api = useApi();
  const bare = !!sel && !sel.includes('/');
  const q = useQuery({
    queryKey: ['dict', 'resolve', sel],
    enabled: bare,
    retry: false,
    queryFn: async ({ signal }) => {
      if (!isBareSel(sel)) return null;
      for (const kind of DICT_KINDS) {
        const r = await api.call('dictionaryGetItem', { path: { kind, id: sel }, signal });
        if (r.ok) return `${kind}/${sel}`;
        if (r.status !== 404 && r.status !== 400) return null;
      }
      return null;
    },
  });
  return { resolved: bare ? (q.isFetched ? (q.data ?? null) : undefined) : undefined };
}

/** 상세 pending 한 줄의 문서 번호 — 202 pendingForItem의 docId. 열람 판정으로 못 보는 문서는 null(‘다른 신청이 진행 중’만, R-07) */
export function pendingDoc(p: Record<string, unknown>): string | null {
  const v = p.docId;
  return typeof v === 'string' && v ? v : null;
}
