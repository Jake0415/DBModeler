/**
 * 결재함 데이터 — approvalsList(상자별 · 커서 이어 받기) · approvalsGet(상세).
 * 목록 계약에 검색어 · 건수 칸이 없어(질의 = box · type · step · cursor · limit) 상자의 문서를 끝까지 받아(최대 MAX_ROWS) 화면이 거르고 센다
 * — 건수 = 서버가 열람 판정으로 거른 그 상자의 문서 수(참조함도 볼 수 있는 것만). 유형 · 단계 필터도 받은 목록에서(건수 줄 ‘N건 중 M건’에 전체가 필요).
 * 상세 404(없거나 볼 수 없음 — §13.2 한 가지 응답)는 null로 — 화면이 ‘문서를 찾을 수 없습니다’를 그린다.
 */
import { useQuery } from '@tanstack/react-query';
import type { ApiError, ApprovalDetail, ApprovalSummary } from '@neodb/api-client';
import { useApi, useMeData } from '../../context';
import type { Box } from './apprRules';

/** 한 상자에서 받는 최대 행 — 넘으면 잘렸다고 알린다(L-7) */
export const MAX_ROWS = 2000;
const PAGE = 200;

export class ApprError extends Error {
  constructor(
    readonly status: number,
    readonly error: ApiError,
  ) {
    super(error.message);
  }
}

export type BoxList = { items: ApprovalSummary[]; truncated: boolean };

export const apprKeys = {
  all: ['approvals'] as const,
  box: (who: string, box: Box) => ['approvals', 'list', who, box] as const,
  doc: (who: string, id: string) => ['approvals', 'doc', who, id] as const,
};

export function useBoxList(box: Box, enabled = true) {
  const api = useApi();
  const me = useMeData();
  return useQuery<BoxList, ApprError>({
    queryKey: apprKeys.box(me.id, box),
    enabled,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const items: ApprovalSummary[] = [];
      let cursor: string | null = null;
      do {
        const r: Awaited<ReturnType<typeof api.call<'approvalsList'>>> = await api.call('approvalsList', { query: cursor ? { box, limit: PAGE, cursor } : { box, limit: PAGE }, signal });
        if (!r.ok) throw new ApprError(r.status, r.error);
        items.push(...r.data.items);
        cursor = r.data.nextCursor;
      } while (cursor && items.length < MAX_ROWS);
      return { items: items.slice(0, MAX_ROWS), truncated: !!cursor };
    },
  });
}

export function useDoc(id: string | null) {
  const api = useApi();
  const me = useMeData();
  return useQuery<ApprovalDetail | null, ApprError>({
    queryKey: apprKeys.doc(me.id, id ?? ''),
    enabled: !!id,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const r = await api.call('approvalsGet', { path: { id: id! }, signal });
      if (r.ok) return r.data;
      if (r.status === 404) return null;
      throw new ApprError(r.status, r.error);
    },
  });
}
