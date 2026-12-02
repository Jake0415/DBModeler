/**
 * 사용자 메뉴 자리 — 목업 #btn-user · #pn-user(app.js 3542 · 3645줄~): 이름 첫 글자 단추 → 이름 · 역할 · 마이페이지 · 로그아웃.
 * 내 신청 · 알림 설정 · 테마 · 단축키 · 제품 정보는 그 화면 작업에서 붙인다.
 * 로그아웃: authLogout(POST /api/v1/auth/logout) → 세션 캐시를 비우고 /login.
 */
import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import { useApi, useMeData } from '../context';
import { DropMenu } from './DropMenu';

export function UserMenu() {
  const me = useMeData();
  const api = useApi();
  const qc = useQueryClient();
  const nav = useNavigate();
  const logout = async () => {
    await api.call('authLogout', {});
    qc.clear();
    void nav('/login', { replace: true });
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
          <button className="mi" role="menuitem" type="button" onClick={() => void logout()}>
            로그아웃
          </button>
        </>
      )}
    </DropMenu>
  );
}
