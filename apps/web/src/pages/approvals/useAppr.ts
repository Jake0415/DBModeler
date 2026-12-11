/**
 * 결재함 데이터 — approvalsList(상자별 · 커서 이어 받기) · approvalsGet(상세).
 * 목록 계약의 질의 = box · type · step · cursor · limit — 검색어 · 건수 칸이 없다(TP2205-04).
 * - 상자 목록은 커서로 끝까지 이어 받는다(자르지 않음 — L-7). 건수 = 서버가 열람 판정으로 거른 그 상자의 문서 수(참조함도 볼 수 있는 것만)
 * - 유형 · 단계 필터는 서버 질의(type · step)로 따로 받는다(filter 인자). 검색어는 계약에 칸이 없어 끝까지 받은 목록에서 화면이 거른다
 * 상세 404(없거나 볼 수 없음 — §13.2 한 가지 응답)는 null로 — 화면이 ‘문서를 찾을 수 없습니다’를 그린다.
 */
import { useQuery } from '@tanstack/react-query';
import type { ApiError, ApprovalDetail, ApprovalSummary } from '@neodb/api-client';
import { useApi, useMeData } from '../../context';
import { commonBusy, type Box } from './apprRules';

const PAGE = 200;
/** 유형 · 단계 필터(서버 질의) — 빈 값 = 거르지 않음 */
export type ListFilter = { type?: string; step?: string };
type ListQuery = { box: Box; limit: number; cursor?: string; type?: ApprovalSummary['type']; step?: ApprovalSummary['step'] };

export class ApprError extends Error {
  constructor(
    readonly status: number,
    readonly error: ApiError,
  ) {
    super(error.message);
  }
}

/** handledAny = 호출자가 처리한 결재 이력이 있는지(첫 쪽 응답 — 빈 대기함 문구 갈래, BH-approvals-027) */
export type BoxList = { items: ApprovalSummary[]; handledAny?: boolean };

export const apprKeys = {
  all: ['approvals'] as const,
  box: (who: string, box: Box, f?: ListFilter) => (f && (f.type || f.step) ? (['approvals', 'list', who, box, f.type ?? '', f.step ?? ''] as const) : (['approvals', 'list', who, box] as const)),
  doc: (who: string, id: string) => ['approvals', 'doc', who, id] as const,
};

export function useBoxList(box: Box, enabled = true, f?: ListFilter) {
  const api = useApi();
  const me = useMeData();
  return useQuery<BoxList, ApprError>({
    queryKey: apprKeys.box(me.id, box, f),
    enabled,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const items: ApprovalSummary[] = [];
      const seen = new Set<string>();
      let cursor: string | null = null;
      let handledAny = false;
      do {
        const query: ListQuery = { box, limit: PAGE };
        if (cursor) query.cursor = cursor;
        if (f?.type) query.type = f.type as ApprovalSummary['type'];
        if (f?.step) query.step = f.step as ApprovalSummary['step'];
        const r: Awaited<ReturnType<typeof api.call<'approvalsList'>>> = await api.call('approvalsList', { query, signal });
        if (!r.ok) throw new ApprError(r.status, r.error);
        items.push(...r.data.items);
        if (r.data.handledAny) handledAny = true;
        if (cursor) seen.add(cursor);
        cursor = r.data.nextCursor;
        // 같은 커서가 다시 오면 멈춘다(서버 오류로 끝없이 돌지 않게)
      } while (cursor && !seen.has(cursor));
      return { items, handledAny };
    },
  });
}

export function useDoc(id: string | null) {
  const api = useApi();
  const me = useMeData();
  return useQuery<ApprovalDetail | null, ApprError>({
    queryKey: apprKeys.doc(me.id, id ?? ''),
    enabled: !!id,
    // 공통표준을 반영하는 동안 진행을 다시 읽는다(T-P3-604)
    refetchInterval: (q) => (commonBusy(q.state.data) ? 5000 : false),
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

/**
 * 처리 [실행 취소](approvalsUndo — T-P3-004 계약 · BH-approvals-131 · 132). If-Match = 결정 뒤 rev(결정 응답의 rev), 행위자 헤더는 앱 API가 붙인다.
 * 생성 타입(operations.gen)은 005와 함께 들어오므로 그전까지는 계약 경로로 직접 부른다. 성공 = 결정 전 단계의 상세(ApprovalDetail)
 */
export function postUndo(api: ReturnType<typeof useApi>, id: string, rev: number) {
  return api.request<ApprovalDetail>('POST', '/api/v1/approvals/{id}/undo', { path: { id }, ifMatch: rev });
}
