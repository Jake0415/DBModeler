/**
 * 공표 상태(publicationsGetState) — 사전 머리 배지 · 공표 창 · 변경 내역 머리가 함께 쓴다(T-P3-204).
 * 질의 키가 ['dict', …]라 사전이 바뀌면(공표 · 영구 삭제) 함께 다시 읽는다.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router';
import type { PublicationState } from '@neodb/api-client';
import { formatMessage, type ApiError } from '@neodb/domain';
import type { PermId } from '@neodb/rules';
import { useApi, useMeData, useToday } from '../../context';
import { canNow } from '../../session/access';
import { ME_QUERY_KEY, applyIdentity, identityEpochNow } from '../../session/sessionIdentity';
import { pageReload } from '../../shell/reload';
import { useToast } from '../../shell/Toast';
import { isPwChangeOnly } from '../../session/authError';
import { authRedirect } from '../../session/authRedirect';
import { safeReturnTo } from '../../session/returnTo';
import { fmtAt } from '../audit/rows';
import { ListError, failText } from './fail';

export const publicationKey = (uid: string) => ['dict', 'publication', uid] as const;

export function usePublication() {
  const api = useApi();
  const me = useMeData();
  return useQuery<PublicationState, ListError>({
    queryKey: publicationKey(me.id),
    queryFn: async ({ signal }) => {
      const r = await api.call('publicationsGetState', { signal });
      if (!r.ok) throw new ListError(r.status, r.error);
      return r.data;
    },
    retry: false,
    refetchOnWindowFocus: false,
  });
}

/** 사전 머리 배지 뒤쪽(목업 dictionary.html 243줄) — ‘ · 기관 사전 제정 n차 (월/일 공표)’, 공표 전 · 모르면 빈 글 */
export function orgRoundText(s: Pick<PublicationState, 'round' | 'at'> | undefined): string {
  if (!s?.round || !s.at) return '';
  return ` · 기관 사전 제정 ${s.round}차 (${fmtAt(s.at).slice(5, 10).replace('-', '/')} 공표)`;
}

/** 변경 내역 머리 배지(목업 dict-history.html 44줄) */
export const roundBadge = (s: Pick<PublicationState, 'round' | 'at'>): string => `현재 제정 ${s.round}차 · ${s.at ? `${fmtAt(s.at)} 공표` : '공표 전'}`;

/** 쓰기 응답이 세션 문제(401 · 임시 비밀번호)면 로그인 화면으로 보내고 true — 권한 403은 부르는 쪽이 알린다 */
export function useAuthExit(): (r: { status: number; error: ApiError }) => boolean {
  const loc = useLocation();
  const nav = useNavigate();
  return (r) => {
    if (r.status !== 401 && !isPwChangeOnly(r.status, r.error)) return false;
    const to = authRedirect(r.status, r.error, safeReturnTo(loc.pathname + loc.search));
    if (to) void nav(to.to, { replace: true, state: to.state });
    return true;
  };
}

/** 창을 연 사람 — 계정 id와 그때의 정체 epoch(D-056) */
export interface Opener {
  uid: string;
  epoch: number;
}
export const openerOf = (me: { id: string }): Opener => ({ uid: me.id, epoch: identityEpochNow() });
/** ok = 보내도 됨 · gone = 연 사람이 아니거나 권한이 없음(창을 닫고 입력을 버린다) · unknown = 확인하지 못함(입력은 둔다) */
export type ActorCheck = 'ok' | 'gone' | 'unknown';

/**
 * 되돌릴 수 없는 쓰기(공표 · 영구 삭제) 직전 — 서버의 지금 나가 창을 연 계정이고 그 권한이 있는지 다시 본다(D-056 · D-077 · BH-dictionary-012).
 * 아니면 이유를 알리고 보내지 않는다. 같은 사람의 역할 · 범위가 바뀌었으면 나 캐시도 맞춘다(다른 사람이면 맞추지 않는다 — ShellWatch TP3705-R1-01).
 */
export function useActorCheck(perm: PermId, head: string): (by: Opener) => Promise<ActorCheck> {
  const api = useApi();
  const qc = useQueryClient();
  const today = useToday();
  const toast = useToast();
  const exit = useAuthExit();
  return async (by) => {
    const who = await api.call('authGetMe', {});
    if (by.epoch !== identityEpochNow()) return 'gone';
    if (!who.ok) {
      if (!exit(who)) toast(failText(new ListError(who.status, who.error), head), 'danger');
      return 'unknown';
    }
    const reload = [{ label: '새로고침', fn: () => pageReload.run() }];
    if (who.data.id !== by.uid) {
      toast(`다른 탭에서 사용자가 바뀌었습니다(지금 ${who.data.name}) — 새로고침한 뒤 다시 처리하세요`, 'danger', reload);
      return 'gone';
    }
    const moved = applyIdentity(qc, who.data);
    if (!moved && canNow(who.data, perm, today)) return 'ok';
    qc.setQueryData(ME_QUERY_KEY, who.data);
    toast(formatMessage('error.permission.changed'), 'danger', reload);
    return 'gone';
  };
}
