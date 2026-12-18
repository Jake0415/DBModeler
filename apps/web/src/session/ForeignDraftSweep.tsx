/**
 * 앱 시작(전체 페이지 로드) 때 다른 계정의 영역 창 보관 값을 지운다(F-1203 · D-200 · TP6G7D-RR1-01).
 * SSO 로그인은 서버가 복귀 주소로 바로 보내므로 세션 확인(SessionGate) 밖 화면(ERD 인쇄)에 도착하면 useMe의 지우기를 거치지 않는다 —
 * 보관 값이 있을 때만 나를 한 번 물어 로그인한 계정을 확인하고 다른 계정 키를 지운다. 세션이 없으면(401 등) 아무것도 하지 않는다(이동 · 만료 표지 없음).
 * 나 조회 캐시 · 만료 표지는 건드리지 않는다(SessionGate가 따로 묻는다 — 두 번 지워도 무해).
 */
import { useEffect } from 'react';
import { useApi } from '../context';
import { draftStore, dropForeignAreaDrafts, hasAreaDrafts } from '../pages/system/areaDraft';

export function ForeignDraftSweep(): null {
  const api = useApi();
  useEffect(() => {
    const s = draftStore();
    if (!s || !hasAreaDrafts(s)) return;
    const ac = new AbortController();
    void api
      .call('authGetMe', { signal: ac.signal })
      .then((r) => {
        if (r.ok && !ac.signal.aborted) dropForeignAreaDrafts(s, r.data.id, Date.now());
      })
      .catch(() => undefined);
    return () => ac.abort();
  }, [api]);
  return null;
}
