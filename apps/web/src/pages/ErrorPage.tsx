/**
 * 오류 · 안내(SC-57) — 목업 error.html 26 ~ 58줄. code = 403 · 404 · 500 · maint · logout · expired, 모르는 code · 없음 → 404(46줄).
 * - 주소 값(need · what · from)은 글자로만(JSX 글자 — 49 ~ 51줄 FC-01). 링크는 URL API로 만든다(53줄).
 * - 돌아갈 곳은 session/returnTo로 검사한 같은 출처의 앱 경로만(F-148 — 29 · 30 · 54줄).
 * - 로그아웃 · 세션 만료는 셸 없이(app.js 3510줄), 나머지는 세션이 있으면 셸 안 · 없으면 셸 없이.
 *   임시 비밀번호 세션(pwChangeRequired)에는 셸을 그리지 않는다(변경 단계 밖 접근 차단 — 설계 §13.6).
 * - 403: need가 없으면 ‘Admin’을 지어내지 않는다 — 세션 확인이 넘긴 서버 문구(location.state.reason)를 이유 줄에(조정자 판정 2026-12-03).
 * 그리지 않음(값의 출처가 계약에 없음): 500 오류 ID 줄 · [오류 ID 복사](40 · 58줄), 판 정보 꼬리(49줄). 전체 검색이 없어 [검색으로 찾기]는 홈으로(56줄).
 */
import { useEffect, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import type { Me } from '@neodb/api-client';
import { MeContext } from '../context';
import { Shell } from '../shell/Shell';
import { Icon } from '../shell/icons';
import { useMe } from '../session/SessionGate';
import { safeReturnTo, sameOriginReferrer } from '../session/returnTo';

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

function Body({ code, me }: { code: Code; me: Me | null }) {
  const [sp] = useSearchParams();
  const loc = useLocation();
  const nav = useNavigate();
  const need = sp.get('need') || null;
  const what = sp.get('what') || null;
  const from = sp.get('from');
  const reasonState = (loc.state as { reason?: unknown } | null)?.reason;
  const reason = typeof reasonState === 'string' && reasonState ? reasonState : null;
  const back500 = safeReturnTo(from) ?? sameOriginReferrer(document.referrer);

  let head: string, title: string, text: ReactNode, acts: ReactNode;
  switch (code) {
    case '403': {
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
          <button className="btn" id="go-search" type="button" onClick={() => void nav('/')}>
            <Icon name="search" size={14} /> 검색으로 찾기
          </button>
          <button className="btn ghost" type="button" onClick={() => void nav(-1)}>
            이전 화면
          </button>
        </>
      );
  }

  useEffect(() => {
    document.title = `${head} · NeoDB`;
  }, [head]);

  return (
    <div className="err" id="err">
      <div className="code">{head}</div>
      <h1>{title}</h1>
      <p>{text}</p>
      <div className="acts">{acts}</div>
    </div>
  );
}

function Bare({ children }: { children: ReactNode }) {
  return (
    <div id="app" className="bare">
      <div id="content" className="page">
        <div className="scroll">{children}</div>
      </div>
    </div>
  );
}

/** 세션이 있으면 셸 안 — 세션 확인 요청을 한 번 한다 */
function WithSession({ code }: { code: Code }) {
  const q = useMe();
  if (q.isPending) return <div id="app" className="bare" aria-busy="true" />;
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
