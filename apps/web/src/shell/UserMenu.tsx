/**
 * 사용자 메뉴 자리 — 목업 #btn-user · #pn-user(app.js 3542 · 3645줄~): 이름 첫 글자 단추 → 이름 · 역할 · 마이페이지 · 로그아웃.
 * 내 신청 · 알림 설정 · 테마 · 단축키 · 제품 정보는 그 화면 작업에서 붙인다.
 * 로그아웃: authLogout(POST /api/v1/auth/logout, apps/api auth.controller.ts 72~79줄) — 성공이거나 이미 세션이 없으면(401)
 * 세션 캐시를 비우고 로그아웃 안내(/error?code=logout — 목업 app.js 3676줄, T-P1-08). 그 밖의 실패(서버 오류 · 네트워크)는 서버 세션이 남아 있을 수 있어 이동하지 않고,
 * 메뉴에 이유(§11.2 실패 문구)를 보이고 [로그아웃 다시 시도]로 바꾼다.
 * 요청이 예외로 끝나도(응답 본문 읽기 실패 · 예상 못 한 throw) 같다 — 서버가 처리했는지 알 수 없으니 캐시를 지우지 않고,
 * 진행 상태는 finally에서 반드시 풀어 다시 시도할 수 있게 한다(이미 로그아웃됐으면 다시 시도가 401 → 로그아웃 안내).
 */
import { useId, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import { useApi, useMeData } from '../context';
import { failureText } from '../session/failure';
import { exitState } from '../session/sessionExit';
import { DropMenu } from './DropMenu';

export function UserMenu() {
  const me = useMeData();
  const api = useApi();
  const qc = useQueryClient();
  const nav = useNavigate();
  const errId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestLogout = () => api.call('authLogout', {});
  const logout = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    let r: Awaited<ReturnType<typeof requestLogout>> | undefined;
    try {
      r = await requestLogout();
    } catch {
      r = undefined; // 결과를 모른다 — 아래에서 실패로 안내
    } finally {
      setBusy(false);
    }
    if (r && (r.ok || r.status === 401)) {
      qc.clear();
      // 세션 종료 표지 — 미저장 입력 확인을 건너뛴다(TP109-14 — 경로가 아니라 표지로)
      void nav('/error?code=logout', { replace: true, state: exitState(null) });
      return;
    }
    setError(failureText('로그아웃', r?.error));
  };
  return (
    <DropMenu
      wrapClass="wrap-contents"
      buttonClass="avatar btnlike"
      ariaLabel={`사용자 메뉴 · ${me.name}`}
      label={me.name.slice(0, 1)}
      menuClass="pop-menu umenu"
      role="menu"
      menuLabel="사용자 메뉴"
    >
      {(close) => (
        <>
          <div className="who">
            <b>{me.name}</b>
            <div className="role-tag u-mt-4">
              {(me.roleNames.length ? me.roleNames : ['조회만']).map((r) => (
                <span className="badge" key={r}>
                  {r}
                </span>
              ))}
            </div>
          </div>
          <Link className="mi" role="menuitem" to="/mypage" onClick={close}>
            마이페이지
          </Link>
          <div className="sep" />
          {error && (
            <p className="mi-err" role="alert" id={errId}>
              {error}
            </p>
          )}
          <button className="mi" role="menuitem" type="button" aria-busy={busy || undefined} aria-describedby={error ? errId : undefined} onClick={() => void logout()}>
            {error ? '로그아웃 다시 시도' : '로그아웃'}
          </button>
        </>
      )}
    </DropMenu>
  );
}
