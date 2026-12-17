/**
 * 사용자 메뉴 자리 — 목업 #btn-user · #pn-user(app.js 3542 · 3645줄~): 이름 첫 글자 단추 → 이름 · 역할 · 마이페이지 · 로그아웃.
 * 내 신청(진행 중 · 보완 필요) · 알림 설정 · 테마 · 단축키 · 도움말 · 제품 정보(새 기능 배지) · 버전 줄 — T-P3-705(BH-_shell-039 ~ 050).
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
import { BUILD_INFO } from '../lib/buildInfo';
import { docGroup } from '../pages/approvals/docGroup';
import { useBoxList } from '../pages/approvals/useAppr';
import { failureText } from '../session/failure';
import { exitState } from '../session/sessionExit';
import { endSession as endQuerySession } from '../session/sessionIdentity';
import { DropMenu } from './DropMenu';
import { endSession } from './idleRules';
import { applyTheme, saveTheme, useSeenVersion, useTheme, type Theme } from './prefs';
import { backToUserButton, useShellDialogs } from './ShellDialogs';
import { useToast } from './Toast';

const THEMES: ReadonlyArray<[Theme, string]> = [
  ['light', '라이트'],
  ['dark', '다크'],
  ['system', '시스템'],
];

/** 내 신청 건수 — 진행 중(결재 중) · 보완 필요(반려 · 회수). 메뉴를 열 때 결재함 ‘내 신청’ 목록으로 센다 — 마이페이지 ‘내 신청’과 같은 목록 · 같은 셈(docGroup) */
function MineCount() {
  const q = useBoxList('mine');
  if (!q.data) return null;
  const live = q.data.items.filter((d) => docGroup(d.step) === 'live').length;
  const fix = q.data.items.filter((d) => docGroup(d.step) === 'fix').length;
  return (
    <span className="caption muted" style={{ marginLeft: 'auto' }}>
      진행 중 {live}
      {fix ? ` · 보완 필요 ${fix}` : ''}
    </span>
  );
}

export function UserMenu() {
  const me = useMeData();
  const dialogs = useShellDialogs();
  const toast = useToast();
  const theme = useTheme();
  const seen = useSeenVersion(me.id);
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
      // 캐시와 계정 정체 epoch를 함께 버린다 — 로그인 화면을 거치지 않고 돌아와도 앞 계정의 보내기 상태 · 늦은 응답이 남지 않게(TP6403-RR1-01)
      endQuerySession(qc);
      endSession(window.localStorage); // 세션 표지 · 공유 유휴 시각 지우기(TP4004-R2)
      // 세션 종료 표지 — 미저장 입력 확인을 건너뛴다(TP109-14 — 경로가 아니라 표지로)
      void nav('/error?code=logout', { replace: true, state: exitState(null) });
      return;
    }
    setError(failureText('로그아웃', r?.error));
  };
  const newVer = seen !== BUILD_INFO.version;
  const later = (f: () => void) => () => setTimeout(f, 0); // 메뉴가 닫힌 뒤 창을 연다(초점이 메뉴 단추로 돌아온 다음)
  return (
    <DropMenu
      wrapClass="wrap-contents"
      buttonClass="avatar btnlike"
      buttonId="btn-user"
      ariaLabel={`사용자 메뉴 · ${me.name}`}
      label={
        <>
          {me.name.slice(0, 1)}
          {newVer && <span className="newdot" title="새 기능" />}
        </>
      }
      menuClass="pop-menu umenu"
      role="menu"
      menuLabel="사용자 메뉴"
    >
      {(close) => (
        <>
          <div className="who">
            <b>{me.name}</b>
            {(me.org || me.mail) && <div className="caption muted">{[me.org, me.mail].filter(Boolean).join(' · ')}</div>}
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
          <Link className="mi" role="menuitem" to="/mypage#mine" onClick={close}>
            내 신청 <MineCount />
          </Link>
          <Link className="mi" role="menuitem" to="/mypage#notify" onClick={close}>
            알림 설정
          </Link>
          <div className="sep" />
          <div className="mi-theme">
            테마
            <span className="seg" role="group" aria-label="테마" style={{ marginLeft: 'auto' }}>
              {THEMES.map(([k, l]) => (
                <button
                  key={k}
                  type="button"
                  className={theme === k ? 'on' : undefined}
                  aria-pressed={theme === k}
                  onClick={() => {
                    saveTheme(k);
                    applyTheme(k);
                  }}
                >
                  {l}
                </button>
              ))}
            </span>
          </div>
          <button className="mi" role="menuitem" type="button" onClick={() => { close(); later(() => dialogs.open('keys', backToUserButton))(); }}>
            단축키<kbd>?</kbd>
          </button>
          <button className="mi" role="menuitem" type="button" onClick={() => { close(); toast('도움말 문서를 새 탭으로 엽니다', 'info'); }}>
            도움말
          </button>
          <button className="mi" role="menuitem" type="button" onClick={() => { close(); later(() => dialogs.open('about', backToUserButton))(); }}>
            제품 정보{' '}
            {newVer && (
              <span className="badge b-info" style={{ marginLeft: 'auto' }}>
                새 기능
              </span>
            )}
          </button>
          <div className="ver">
            {BUILD_INFO.product} {BUILD_INFO.version} · build {BUILD_INFO.build}
          </div>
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
