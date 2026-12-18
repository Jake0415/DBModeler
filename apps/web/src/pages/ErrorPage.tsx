/**
 * 오류 · 안내(SC-57) — 목업 error.html 26 ~ 58줄. code = 403 · 404 · 500 · maint · logout · expired, 모르는 code · 없음 → 404(46줄).
 * - 주소 값(need · what · from)은 글자로만(JSX 글자 — 49 ~ 51줄 FC-01). 링크는 URL API로 만든다(53줄).
 * - 돌아갈 곳은 session/returnTo로 검사한 같은 출처의 앱 경로만(F-148 — 29 · 30 · 54줄).
 * - 로그아웃 · 세션 만료는 셸 없이(app.js 3510줄), 나머지는 세션이 있으면 셸 안 · 없으면 셸 없이.
 *   임시 비밀번호 세션(pwChangeRequired)에는 셸을 그리지 않는다(변경 단계 밖 접근 차단 — 설계 §13.6).
 * - 403: need가 없으면 ‘Admin’을 지어내지 않는다 — 세션 확인이 넘긴 서버 문구(location.state.reason)를 이유 줄에(조정자 판정 2026-12-03).
 * - 500 오류 ID 줄 · [오류 ID 복사](40 · 58줄, T-P1-16f): 값은 주소 rid — 요청이 500으로 실패해 이리로 올 때 서버가 준 요청 ID(5xx 본문 requestId ·
 *   응답 헤더 X-Request-Id)를 넘긴다(새로 고침해도 남게). 꼴(isRequestId — 영숫자 · - · _ 1 ~ 64자)이 아니면 무시하고 글자로만 보인다.
 *   rid가 없으면(직접 열기 · 네트워크 실패) 줄 · 버튼을 그리지 않는다 — 목업 표본 값(E-20261118-7F3A)이나 새 값을 지어내지 않는다.
 *   복사: 클립보드 → 목업 토스트 문구, 안 되면 목업 대체 동작(‘오류 ID를 복사하세요’ 입력 창). 셸 없는 화면에도 토스트 자리를 둔다.
 * 판 정보 꼬리(49줄): 빌드 때 값(lib/buildInfo — D-027, T-P1-26). [검색으로 찾기] = 전체 검색 창(what을 검색어로 — 56줄), 셸이 없으면(세션 없음) 홈으로.
 */
import { useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import type { Me } from '@neodb/api-client';
import { MeContext } from '../context';
import { Shell } from '../shell/Shell';
import { useShellDialogs } from '../shell/ShellDialogs';
import { Icon } from '../shell/icons';
import { ToastProvider, Toasts, useToast } from '../shell/Toast';
import { useMe } from '../session/SessionGate';
import { isRequestId } from '../session/requestId';
import { safeReturnTo, sameOriginReferrer } from '../session/returnTo';
import { useDocTitle } from './useDocTitle';
import { versionLine } from '../lib/buildInfo';
import { useSystems } from './system/useCatalog';

const CODES = ['403', '404', '500', 'maint', 'logout', 'expired'] as const;
type Code = (typeof CODES)[number];
const codeOf = (v: string | null): Code => (CODES as readonly string[]).includes(v ?? '') ? (v as Code) : '404';

/** 목업 josa(app.js 118줄) — 마지막 글자에 받침이 있으면 앞, 없으면(한글이 아니어도) 뒤 */
function josa(w: string, pair: string): string {
  const c = w.charCodeAt(w.length - 1);
  const has = c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 > 0;
  const [a, b] = pair.split('/');
  return w + (has ? a : b);
}

/** checking = 계정 정보를 다시 읽는 중(셸 없이) — 계정에 따라 달라지는 문구(내 담당 시스템)는 그리지 않는다 */
function Body({ code, me, checking = false }: { code: Code; me: Me | null; checking?: boolean }) {
  const [sp] = useSearchParams();
  const loc = useLocation();
  const nav = useNavigate();
  const need = sp.get('need') || null;
  const what = sp.get('what') || null;
  const from = sp.get('from');
  const reasonState = (loc.state as { reason?: unknown } | null)?.reason;
  const reason = typeof reasonState === 'string' && reasonState ? reasonState : null;
  const back500 = safeReturnTo(from) ?? sameOriginReferrer(document.referrer);
  const ridParam = sp.get('rid');
  const rid = isRequestId(ridParam) ? ridParam : null;
  const toast = useToast();
  const dialogs = useShellDialogs();
  // 목업 58줄 — 클립보드에 복사, 안 되면 입력 창에 보여 준다
  const copyId = (id: string) => {
    const ok = () => toast(`오류 ID ${id}를 복사했습니다 — 문의할 때 붙여 넣으세요`, 'success');
    (navigator.clipboard ? navigator.clipboard.writeText(id) : Promise.reject(new Error('no clipboard'))).then(ok, () => {
      window.prompt('오류 ID를 복사하세요', id);
    });
  };

  // 조회 범위 밖(R-11) 403 — ?scope=<시스템 코드>(목업 error.html 46 ~ 48 · 55줄, F-458): 역할 문구 대신 범위 문구 + [담당 시스템 추가 요청]
  //   빈 &scope=(영역으로 연 범위 밖 — 시스템을 알려 주지 않음, D-123 ⑤)도 같은 범위 문구, 요청할 시스템을 모르므로 [마이페이지] · [홈으로](목업 48 ~ 50 · F-1769)
  const scope = code === '403' ? sp.get('scope') : null;
  const systems = useSystems(!!me && scope !== null, { passive: true }).data;
  const sysName = (c: string) => systems?.find((s) => s.code === c)?.name ?? c;

  let head: string, title: string, text: ReactNode, acts: ReactNode;
  switch (code) {
    case '403': {
      if (scope !== null) {
        const mine = me ? me.systems.map(sysName).join(', ') || '없음' : '없음';
        [head, title] = ['403 · 권한 없음', '이 화면을 볼 권한이 없습니다'];
        text = (
          <>
            <span>{josa(what ?? '이 화면', '은/는')}</span> 내 조회 범위 밖이라 볼 수 없습니다.
            {checking ? null : (
              <>
                {' '}
                조회 범위: 내 담당 시스템(<span>{mine}</span>).
              </>
            )}
          </>
        );
        acts = !scope ? (
          <>
            <Link className="btn primary" to={{ pathname: '/mypage', hash: '#profile' }}>
              마이페이지
            </Link>
            <Link className="btn" to="/">
              홈으로
            </Link>
          </>
        ) : (
          <>
            <Link className="btn primary" id="req-sys" to={{ pathname: '/mypage', search: `?${new URLSearchParams({ req: 'sys', sys: scope }).toString()}` }} title={`담당 시스템에 ${sysName(scope)} 추가를 요청합니다`}>
              담당 시스템 추가 요청
            </Link>
            <Link className="btn" to="/">
              홈으로
            </Link>
          </>
        );
        break;
      }
      const req = new URLSearchParams();
      if (need) req.set('req', need);
      req.set('what', what ?? '');
      const why = need ? (
        <>
          <span>{josa(what ?? '이 화면', '은/는')}</span> <b>{need}</b> 역할이 필요합니다.
        </>
      ) : reason ? (
        <>
          <span>{reason}</span>
          {/[.!?]$/.test(reason) ? '' : '.'}
        </>
      ) : null;
      const roles = me ? `지금 역할: ${me.roleNames.join(', ') || '조회만'}.` : null;
      [head, title] = ['403 · 권한 없음', '이 화면을 볼 권한이 없습니다'];
      text = (
        <>
          {why}
          {why && roles ? ' ' : ''}
          {roles}
        </>
      );
      acts = (
        <>
          <Link className="btn primary" id="req-role" to={{ pathname: '/mypage', search: `?${req.toString()}`, hash: '#profile' }} title={need ? `Admin에게 ${need} 역할을 요청합니다` : undefined}>
            역할 변경 요청
          </Link>
          <Link className="btn" to="/">
            홈으로
          </Link>
        </>
      );
      break;
    }
    case '500': {
      [head, title] = ['500 · 일시적인 오류', '요청을 처리하지 못했습니다'];
      text = (
        <>
          잠시 후 다시 시도하세요.{' '}
          {back500 ? (
            <>
              [다시 시도]를 누르면 <b>{`이전 화면(${back500.split(/[?#]/)[0]})`}</b>으로 돌아갑니다.
            </>
          ) : (
            '[다시 시도]는 홈으로 돌아갑니다.'
          )}{' '}
          저장하지 않은 입력은 남아 있지 않을 수 있으니 돌아가서 확인하세요.
          {rid && (
            <>
              <br />
              <span className="mono caption">오류 ID: {rid}</span>
            </>
          )}
        </>
      );
      acts = (
        <>
          <Link className="btn primary" id="retry" to={back500 ?? '/'}>
            다시 시도
          </Link>
          {back500 && (
            <Link className="btn" to="/">
              홈으로
            </Link>
          )}
          {rid && (
            <button className="btn" id="cp-id" type="button" onClick={() => copyId(rid)}>
              오류 ID 복사
            </button>
          )}
        </>
      );
      break;
    }
    case 'maint':
      [head, title] = ['점검 중', '서비스 점검 중입니다'];
      text = '지금은 NeoDB에 연결할 수 없습니다. 점검이 끝나면 다시 쓸 수 있습니다. 작성 중이던 ERD는 마지막으로 저장된 상태까지 보관되어 있습니다. 예정 종료 시각은 공지를 확인하세요.';
      acts = (
        <button className="btn" type="button" onClick={() => window.location.reload()}>
          다시 시도
        </button>
      );
      break;
    case 'logout':
      [head, title] = ['로그아웃', '로그아웃되었습니다'];
      text = '공동 편집 중이던 업무 영역의 접속자 목록에서도 빠졌습니다.';
      acts = (
        <Link className="btn primary" to="/login">
          다시 로그인
        </Link>
      );
      break;
    case 'expired': {
      const q = new URLSearchParams({ expired: '1', from: safeReturnTo(from) ?? '/' });
      [head, title] = ['세션 만료', '30분 동안 입력이 없어 세션이 만료됐습니다'];
      text = '편집 중이던 내용은 이 브라우저에 보관했습니다. 다시 로그인하면 원래 화면으로 돌아가 이어서 작업합니다.';
      acts = (
        <Link className="btn primary" to={`/login?${q.toString()}`}>
          다시 로그인하고 이어서 작업
        </Link>
      );
      break;
    }
    default:
      [head, title] = ['404 · 찾을 수 없음', '찾는 화면이나 문서가 없습니다'];
      text = (
        <>
          {what && (
            <>
              <b>{what}</b>
              <span>{josa(what, '은/는').slice(what.length)}</span>{' '}
            </>
          )}
          삭제됐거나 다른 곳으로 옮겨졌을 수 있습니다. 검색으로 찾거나 홈에서 다시 시작하세요.
        </>
      );
      acts = (
        <>
          <Link className="btn primary" to="/">
            홈으로
          </Link>
          {/* F-1456: 계정을 다시 읽는 동안(checking — 셸 없음)은 누르지 못하게 — 끝나면 셸의 전체 검색(목업 56줄), 세션이 없으면 홈 */}
          <button className="btn" id="go-search" type="button" disabled={checking} onClick={() => (me ? dialogs.open('search', undefined, what ?? '') : void nav('/'))}>
            <Icon name="search" size={14} /> 검색으로 찾기
          </button>
          <button className="btn ghost" type="button" onClick={() => void nav(-1)}>
            이전 화면
          </button>
        </>
      );
  }

  useDocTitle(`${head} · NeoDB`);

  return (
    <div className="err" id="err">
      <div className="code">{head}</div>
      <h1>{title}</h1>
      <p>{text}</p>
      <div className="acts">{acts}</div>
      <div className="foot">{versionLine()}</div>
    </div>
  );
}

function Bare({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <div id="app" className="bare">
        <div id="content" className="page">
          <div className="scroll">{children}</div>
        </div>
        <Toasts />
      </div>
    </ToastProvider>
  );
}

/**
 * 세션이 있으면 셸 안 — 세션 확인 요청을 한 번 한다.
 * 들어올 때 캐시된 계정 정보를 다시 읽는 중이면(권한 회수 뒤 낡음 표시 — OutputsPage FORBIDDEN_SCOPE 등) 다시 읽기가 끝날 때까지
 * 본문만 셸 없이 그린다 — 낡은 권한의 메뉴 · 역할 문구를 먼저 그리지 않는다(F-1404 · TP4G4F3-02).
 */
function WithSession({ code }: { code: Code }) {
  const q = useMe();
  // 오프라인이면 다시 읽기가 대기(paused)라 isFetching=false — 대기도 ‘아직 다시 읽는 중’으로 본다(TP4FEG6-01)
  const busy = q.fetchStatus !== 'idle';
  const [checked, setChecked] = useState(() => !busy);
  if (!checked && !busy) setChecked(true);
  if (q.isPending) return <div id="app" className="bare" aria-busy="true" />;
  if (!checked && q.isSuccess)
    return (
      <Bare>
        <Body code={code} me={null} checking />
      </Bare>
    );
  if (q.isSuccess && !q.data.pwChangeRequired)
    return (
      <MeContext.Provider value={q.data}>
        <Shell>
          <div className="scroll">
            <Body code={code} me={q.data} />
          </div>
        </Shell>
      </MeContext.Provider>
    );
  return (
    <Bare>
      <Body code={code} me={null} />
    </Bare>
  );
}

export function ErrorPage() {
  const [sp] = useSearchParams();
  const code = codeOf(sp.get('code'));
  if (code === 'logout' || code === 'expired')
    return (
      <Bare>
        <Body code={code} me={null} />
      </Bare>
    );
  return <WithSession code={code} />;
}
