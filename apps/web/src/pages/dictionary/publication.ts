/**
 * 공표 상태(publicationsGetState) — 사전 머리 배지 · 공표 창 · 변경 내역 머리가 함께 쓴다(T-P3-204).
 * 질의 키가 ['dict', …]라 사전이 바뀌면(공표 · 영구 삭제) 함께 다시 읽는다.
 */
import { useQuery } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router';
import type { PublicationState } from '@neodb/api-client';
import type { ApiError } from '@neodb/domain';
import { useApi, useMeData } from '../../context';
import { pageReload } from '../../shell/reload';
import { useToast } from '../../shell/Toast';
import { isPwChangeOnly } from '../../session/authError';
import { authRedirect } from '../../session/authRedirect';
import { safeReturnTo } from '../../session/returnTo';
import { fmtAt } from '../audit/rows';
import { ListError } from './fail';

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

/**
 * 되돌릴 수 없는 쓰기(공표 · 영구 삭제) 직전 — 다른 탭에서 사용자가 바뀌었으면(같은 세션 쿠키) 알리고 false(BH-dictionary-012).
 * 확인에 실패하면 막지 않는다 — 서버가 행위자 헤더로 다시 본다.
 */
export function useSameActor(): () => Promise<boolean> {
  const api = useApi();
  const me = useMeData();
  const toast = useToast();
  return async () => {
    const who = await api.call('authGetMe', {});
    if (!who.ok || who.data.id === me.id) return true;
    toast(`다른 탭에서 사용자가 바뀌었습니다(지금 ${who.data.name}) — 새로고침한 뒤 다시 처리하세요`, 'danger', [{ label: '새로고침', fn: () => pageReload.run() }]);
    return false;
  };
}
