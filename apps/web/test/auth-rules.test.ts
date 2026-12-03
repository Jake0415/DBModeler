// @vitest-environment jsdom
// 로그인 화면의 판정 함수 — 실패 문구 해석(F-138 동안 domain code · 소문자 code 두 갈래), 돌아갈 주소 검사(F-148), 비밀번호 규칙(목업 app.js 63줄),
// 로그인 비밀번호 임시 보관(조정자 판정 2026-12-03: 화면 ref에만, 성공 · 실패 · 떠남에서 지움).
// 소문자 code는 실제 api-client(toApiError)를 거친 모양으로 만든다 — SERVER_INTERNAL + detail { status, received }, 서버 문구는 버려진다.
import { describe, expect, it } from 'vitest';
import { toApiError } from '@neodb/api-client';
import { apiError, checkMessageForm, type ApiError } from '@neodb/domain';
import { STATE_CHANGED, changeFailure, isPwChangeOnly, loginFailure, rawCodeOf } from '../src/session/authError';
import { returnName, safeReturnTo, sameOriginReferrer } from '../src/session/returnTo';
import { pwProblems, pwRuleText } from '../src/session/pwRules';
import { TransientSecret } from '../src/session/transientSecret';

const FAIL = 'ID 또는 비밀번호가 맞지 않습니다. 계속 틀리면 계정이 잠길 수 있습니다';
const TEMP = '일시적인 오류입니다. 잠시 후 다시 시도하세요';
/** 서버가 domain code로 보낸 응답(F-138 뒤) */
const domain = (status: number, body: Partial<ApiError> & { code: string; message: string }) => ({ status, error: toApiError(status, body) });
/** 지금 서버가 보내는 소문자 code 응답 — api-client가 SERVER_INTERNAL로 좁힌다 */
const lower = (status: number, code: string, message = '서버 문구') => ({ status, error: toApiError(status, { code, message }) });
const network = { status: 0, error: apiError('SERVER_INTERNAL', undefined, { detail: { reason: 'network' } }) };

describe('소문자 code 읽기 — api-client가 남긴 detail.received', () => {
  it('소문자 code는 detail.received로, domain code는 null', () => {
    expect(rawCodeOf(lower(401, 'unauthenticated').error)).toBe('unauthenticated');
    expect(rawCodeOf(domain(401, { code: 'AUTH_INVALID_CREDENTIALS', message: FAIL }).error)).toBeNull();
    expect(rawCodeOf(network.error)).toBeNull();
  });
});

describe('로그인 실패 문구 — domain code', () => {
  it('[BH-login-010] 틀린 비밀번호 · 없는 ID(AUTH_INVALID_CREDENTIALS)는 목업 74줄 전체 문구 + 비밀번호 칸', () => {
    expect(loginFailure(domain(401, { code: 'AUTH_INVALID_CREDENTIALS', message: 'ID 또는 비밀번호가 맞지 않습니다' }))).toEqual({ text: FAIL, field: 'pw' });
  });

  it('[BH-login-015] 잠김은 남은 분(detail.minutes)으로 목업 90줄 문구, 칸 표시 없음', () => {
    const r = domain(401, { code: 'AUTH_ACCOUNT_LOCKED', message: '서버 문구', detail: { minutes: 7 } });
    expect(loginFailure(r)).toEqual({ text: '비밀번호를 여러 번 틀려 계정이 잠겼습니다. 7분 뒤 다시 시도하거나 관리자에게 잠금 해제를 요청하세요' });
  });

  it('[BH-login-015] 잠김인데 자리 값(minutes)이 없으면 서버 문구 그대로', () => {
    const r = domain(401, { code: 'AUTH_ACCOUNT_LOCKED', message: '비밀번호를 여러 번 틀려 계정이 잠겼습니다. 3분 뒤 다시 시도하세요' });
    expect(loginFailure(r).text).toBe('비밀번호를 여러 번 틀려 계정이 잠겼습니다. 3분 뒤 다시 시도하세요');
  });

  it('[BH-login-013] 중지 계정은 목업 88줄 문구', () => {
    expect(loginFailure(domain(401, { code: 'AUTH_ACCOUNT_STOPPED', message: 'x' }))).toEqual({ text: '사용이 중지된 계정입니다. 관리자에게 문의하세요' });
  });

  it('[BH-login-014] 기한 만료는 날짜(detail.until)를 넣은 목업 89줄 문구', () => {
    const r = domain(401, { code: 'AUTH_ACCOUNT_EXPIRED', message: 'x', detail: { until: '2026-11-30' } });
    expect(loginFailure(r).text).toBe('사용 기한(2026-11-30)이 지난 계정입니다. 사업 담당자나 관리자에게 기한 연장을 요청하세요');
  });

  it('[BH-login-016] 임시 비밀번호 기한 만료는 목업 92줄 문구', () => {
    expect(loginFailure(domain(401, { code: 'AUTH_TEMP_PASSWORD_EXPIRED', message: 'x' })).text).toBe(
      '임시 비밀번호의 사용 기한(24시간)이 지났습니다. 관리자에게 다시 발급을 요청하세요',
    );
  });

  it('출처 검사 실패(403)는 §11.2 실패 문구 — 첫 문장만 ‘로그인하지 않았습니다’', () => {
    const t = loginFailure(domain(403, { code: 'SESSION_ORIGIN_MISMATCH', message: '요청을 처리하지 않았습니다. 다른 출처에서 온 요청입니다. NeoDB 화면에서 다시 시도하세요' })).text;
    expect(t).toBe('로그인하지 않았습니다. 다른 출처에서 온 요청입니다. NeoDB 화면에서 다시 시도하세요');
    expect(checkMessageForm(t, 'failure')).toEqual([]);
  });

  it('DB 연결 실패(503)는 서버 원인 문장으로 실패 문구', () => {
    const t = loginFailure(domain(503, { code: 'SERVER_UNAVAILABLE', message: '요청을 처리하지 못했습니다. DB에 연결하지 못했습니다. 잠시 후 다시 시도하세요' })).text;
    expect(t).toBe('로그인하지 않았습니다. DB에 연결하지 못했습니다. 잠시 후 다시 시도하세요');
  });

  it('네트워크 실패 · 요청 예외는 failureText(‘로그인’)', () => {
    expect(loginFailure(network)).toEqual({ text: `로그인하지 않았습니다. ${TEMP}` });
    expect(loginFailure(undefined)).toEqual({ text: `로그인하지 않았습니다. ${TEMP}` });
  });
});

describe('로그인 실패 문구 — 소문자 code(F-138 동안)', () => {
  it('[BH-login-010] 401 unauthenticated는 무슨 문구였든 목업 74줄 전체 문구 — 계정 상태를 화면이 추측하지 않는다', () => {
    for (const m of ['ID 또는 비밀번호가 맞지 않습니다', '사용이 중지된 계정입니다. 관리자에게 문의하세요', '비밀번호를 여러 번 틀려 계정이 잠겼습니다. 3분 뒤 다시 시도하세요']) {
      expect(loginFailure(lower(401, 'unauthenticated', m))).toEqual({ text: FAIL, field: 'pw' });
    }
  });

  it('소문자 500 · 403(forbidden)은 서버 문구를 받을 수 없어 일시적 오류 실패 문구', () => {
    expect(loginFailure(lower(500, 'boom')).text).toBe(`로그인하지 않았습니다. ${TEMP}`);
    expect(loginFailure(lower(403, 'forbidden', '다른 출처의 요청은 받지 않습니다')).text).toBe(`로그인하지 않았습니다. ${TEMP}`);
  });
});

describe('비밀번호 변경 실패 갈래 — domain code', () => {
  it('[BH-login-031] 규칙 위반(AUTH_PASSWORD_WEAK + detail.problems)은 ‘비밀번호 규칙: …’, 변경 폼에 남음', () => {
    const r = domain(400, { code: 'AUTH_PASSWORD_WEAK', message: 'x', detail: { problems: ['영문 포함', 'ID를 포함하면 안 됨'] } });
    expect(changeFailure(r)).toEqual({ stage: 'change', field: 'n1', text: '비밀번호 규칙: 영문 포함 · ID를 포함하면 안 됨' });
  });

  it('[BH-login-031] 규칙 위반인데 problems가 없으면 서버 문구', () => {
    const r = domain(400, { code: 'AUTH_PASSWORD_WEAK', message: '비밀번호를 바꾸지 않았습니다. 새 비밀번호가 규칙에 맞지 않습니다(비밀번호 규칙: 이름 포함). 규칙에 맞는 새 비밀번호를 입력하세요' });
    expect(changeFailure(r)).toEqual({ stage: 'change', field: 'n1', text: r.error.message });
  });

  it('[BH-login-032] 같은 비밀번호(AUTH_PASSWORD_SAME)는 ‘이전 비밀번호와 같습니다’', () => {
    expect(changeFailure(domain(400, { code: 'AUTH_PASSWORD_SAME', message: 'x' }))).toEqual({ stage: 'change', field: 'n1', text: '이전 비밀번호와 같습니다' });
  });

  it('[BH-login-034] 지금 비밀번호 불일치(MISMATCH) · 세션 회수 · 만료 · 로그인 필요는 로그인 폼으로 + ‘계정 상태가 바뀌었습니다…’', () => {
    for (const [status, code] of [
      [400, 'AUTH_PASSWORD_MISMATCH'],
      [401, 'SESSION_REVOKED'],
      [401, 'SESSION_EXPIRED'],
      [401, 'AUTH_REQUIRED'],
    ] as const) {
      expect(changeFailure(domain(status, { code, message: 'x' }))).toEqual({ stage: 'login', text: STATE_CHANGED });
    }
    expect(STATE_CHANGED).toBe('계정 상태가 바뀌었습니다. 처음부터 다시 로그인하세요');
  });

  it('[BH-login-016] 임시 비밀번호 기한 만료(401)는 로그인 폼으로 + 목업 92줄 문구', () => {
    expect(changeFailure(domain(401, { code: 'AUTH_TEMP_PASSWORD_EXPIRED', message: 'x' }))).toEqual({
      stage: 'login',
      text: '임시 비밀번호의 사용 기한(24시간)이 지났습니다. 관리자에게 다시 발급을 요청하세요',
    });
  });

  it('네트워크 · 5xx · 출처 검사 실패는 변경 폼에 남아 §11.2 실패 문구(‘비밀번호를 바꾸지 않았습니다’)', () => {
    expect(changeFailure(network)).toEqual({ stage: 'change', field: 'n1', text: `비밀번호를 바꾸지 않았습니다. ${TEMP}` });
    expect(changeFailure(undefined)).toEqual({ stage: 'change', field: 'n1', text: `비밀번호를 바꾸지 않았습니다. ${TEMP}` });
    const o = changeFailure(domain(403, { code: 'SESSION_ORIGIN_MISMATCH', message: '요청을 처리하지 않았습니다. 다른 출처에서 온 요청입니다. NeoDB 화면에서 다시 시도하세요' }));
    expect(o).toEqual({ stage: 'change', field: 'n1', text: '비밀번호를 바꾸지 않았습니다. 다른 출처에서 온 요청입니다. NeoDB 화면에서 다시 시도하세요' });
    expect(checkMessageForm(o.text, 'failure')).toEqual([]);
  });
});

describe('비밀번호 변경 실패 갈래 — 소문자 code(F-138 동안)', () => {
  it('[BH-login-031] weak_password는 화면 규칙 문구(서버가 어긴 규칙을 알 수 없음)', () => {
    expect(changeFailure(lower(400, 'weak_password'))).toEqual({ stage: 'change', field: 'n1', text: `비밀번호 규칙: ${pwRuleText()}` });
  });

  it('[BH-login-032] same_password는 ‘이전 비밀번호와 같습니다’', () => {
    expect(changeFailure(lower(400, 'same_password'))).toEqual({ stage: 'change', field: 'n1', text: '이전 비밀번호와 같습니다' });
  });

  it('[BH-login-034] wrong_password · 401 unauthenticated(재발급 · 회수 · 중지 · 임시 기한 만료 구분 불가)는 로그인 폼으로 + ‘계정 상태가 바뀌었습니다…’', () => {
    expect(changeFailure(lower(400, 'wrong_password'))).toEqual({ stage: 'login', text: STATE_CHANGED });
    expect(changeFailure(lower(401, 'unauthenticated'))).toEqual({ stage: 'login', text: STATE_CHANGED });
  });

  it('모르는 소문자 400 · 500은 변경 폼에 남아 일시적 오류 실패 문구', () => {
    expect(changeFailure(lower(400, 'bad_input'))).toEqual({ stage: 'change', field: 'n1', text: `비밀번호를 바꾸지 않았습니다. ${TEMP}` });
    expect(changeFailure(lower(500, 'boom'))).toEqual({ stage: 'change', field: 'n1', text: `비밀번호를 바꾸지 않았습니다. ${TEMP}` });
  });
});

describe('변경 전용 세션 403 — 설계 §13.6 · guards.ts 45줄', () => {
  it('403 SESSION_PASSWORD_CHANGE_REQUIRED만 변경 갈래, 권한 거부 · 소문자 forbidden은 아님', () => {
    expect(isPwChangeOnly(403, domain(403, { code: 'SESSION_PASSWORD_CHANGE_REQUIRED', message: 'x' }).error)).toBe(true);
    expect(isPwChangeOnly(403, domain(403, { code: 'FORBIDDEN', message: 'x' }).error)).toBe(false);
    expect(isPwChangeOnly(403, lower(403, 'forbidden', '임시 비밀번호를 먼저 바꾸세요').error)).toBe(false);
    expect(isPwChangeOnly(401, domain(401, { code: 'SESSION_PASSWORD_CHANGE_REQUIRED', message: 'x' }).error)).toBe(false);
  });
});

const O = 'http://localhost:5777';

describe('돌아갈 주소 검사 — F-148', () => {
  it('[BH-login-042] 같은 출처의 앱 내부 경로는 그대로(경로 · 검색 · 해시)', () => {
    expect(safeReturnTo('/model?area=rq', O)).toBe('/model?area=rq');
    expect(safeReturnTo('/', O)).toBe('/');
    expect(safeReturnTo('/mypage?req=DA#profile', O)).toBe('/mypage?req=DA#profile');
    expect(safeReturnTo('/a/../model', O)).toBe('/model');
  });

  it('[BH-login-007] 바깥 주소 · 스킴 · 프로토콜 상대 · 역슬래시 · 제어 문자 · 상대 경로는 거부', () => {
    const bad = [
      'https://evil.example',
      'https://evil.example/model',
      'http://localhost:5777/model',
      '//evil.example',
      '//evil.example/model',
      '/\\evil.example',
      '\\\\evil.example',
      '/model\\..\\x',
      'javascript:alert(1)',
      'JAVASCRIPT:alert(1)',
      'data:text/html,x',
      '/model\nSet-Cookie: x',
      '/\t/evil.example',
      '/model\u0000',
      '/model\u007f',
      ' /model',
      'model',
      '',
    ];
    for (const v of bad) expect(safeReturnTo(v, O), JSON.stringify(v)).toBeNull();
    for (const v of [null, undefined, 42, {}]) expect(safeReturnTo(v, O)).toBeNull();
  });

  it('[BH-login-007] 로그인 · 오류 화면 자신은 거부(error.html 29줄)', () => {
    for (const v of ['/login', '/login?from=%2F', '/login/', '/error', '/error?code=500', '/error#x']) expect(safeReturnTo(v, O), v).toBeNull();
    expect(safeReturnTo('/login-help', O)).toBe('/login-help');
  });

  it('[BH-error-012] referrer는 같은 출처의 전체 주소만 경로로, 다른 사이트 · 로그인 · 오류 화면은 null', () => {
    expect(sameOriginReferrer(`${O}/model?area=rq#t`, O)).toBe('/model?area=rq#t');
    expect(sameOriginReferrer('https://evil.example/model', O)).toBeNull();
    expect(sameOriginReferrer(`${O}/error?code=500`, O)).toBeNull();
    expect(sameOriginReferrer(`${O}/login`, O)).toBeNull();
    expect(sameOriginReferrer('', O)).toBeNull();
    expect(sameOriginReferrer('not a url', O)).toBeNull();
  });

  it('[BH-login-007] 정규화 · 인코딩으로 비껴가는 값도 이동에 쓸 최종 문자열로 거부(TP108-02)', () => {
    const bad = [
      '/.//evil.example', // 점 경로를 풀면 //evil.example(프로토콜 상대)
      '/..//evil.example',
      '/a/..//evil.example',
      '/%2e//evil.example',
      '/%2E%2E//evil.example/x',
      '/%2F%2Fevil.example', // 인코딩한 ‘/’
      '/%2f/evil.example',
      '/%5Cevil', // 인코딩한 ‘\’
      '/%5cevil',
      '/x%5C..%5Cy',
      '/model%00', // 인코딩한 제어 문자
      '/model%0ASet-Cookie:x',
      '/%E0%A4%A', // 풀 수 없는 인코딩
    ];
    for (const v of bad) expect(safeReturnTo(v, O), JSON.stringify(v)).toBeNull();
  });

  it('[BH-login-007] 로그인 · 오류 화면 자신은 라우터가 맞추는 그대로 거부 — 대소문자 · 퍼센트 인코딩 · 끝 / · 점 경로(TP108-02)', () => {
    const self = ['/LOGIN', '/Login?from=%2F', '/ERROR#x', '/Error?code=500', '/error/', '/login//', '/error///?code=500', '/%6Cogin', '/%6c%6F%67%69%6E', '/./login', '/x/../error', '/%2e/login', '//login'];
    for (const v of self) expect(safeReturnTo(v, O), v).toBeNull();
    for (const v of ['/login-help', '/loginx', '/errors', '/model/login', '/model?from=%2Flogin']) expect(safeReturnTo(v, O), v).toBe(v);
  });

  it('[BH-login-042] 받아들인 값은 그대로 이동 · 링크에 써도 같은 출처 — ‘/’로 시작 · ‘//’ · ‘/\\’ 아님 · 다시 풀어도 같은 출처 · 다시 검사해도 같은 값', () => {
    const corpus = [
      '/model?area=rq',
      '/mypage?req=DA#profile',
      '/a/../model',
      '/model?from=%2F%2Fevil.example',
      '/a//b',
      '/%EB%AA%A8%EB%8D%B8',
      '/.//evil.example',
      '/%2e%2e//evil.example',
      '/./model',
      '/model/./x/../y?q=1#h',
    ];
    const kept = corpus.map((v) => safeReturnTo(v, O)).filter((v): v is string => v !== null);
    expect(kept).toEqual(['/model?area=rq', '/mypage?req=DA#profile', '/model', '/model?from=%2F%2Fevil.example', '/a//b', '/%EB%AA%A8%EB%8D%B8', '/model', '/model/y?q=1#h']);
    for (const out of kept) {
      expect(out.startsWith('/') && !out.startsWith('//') && !out.startsWith('/\\'), out).toBe(true);
      expect(new URL(out, O).origin, out).toBe(O);
      expect(safeReturnTo(out, O), out).toBe(out);
    }
  });

  it('기본 출처는 지금 창(window.location.origin)', () => {
    expect(safeReturnTo('/model')).toBe('/model');
  });

  it('[BH-login-005] 돌아갈 화면 이름 — 화면 목록 이름의 앞부분, 없거나 검증 실패면 ‘홈’', () => {
    expect(returnName('/model?area=rq')).toBe('모델');
    expect(returnName('/import-excel')).toBe('모델 엑셀 가져오기');
    expect(returnName('/domain-groups#x')).toBe('도메인 그룹');
    expect(returnName('/')).toBe('홈');
    expect(returnName('/unknown')).toBe('홈');
    expect(returnName(null)).toBe('홈');
  });
});

describe('비밀번호 규칙 — 목업 app.js 63줄 pwProblems', () => {
  it('[BH-login-031] 어긴 규칙을 목업 순서 · 글자로', () => {
    expect(pwProblems('tdatmp', 'abc')).toEqual(['9자 이상', '숫자 포함', '특수문자(!@#$ 등) 포함']);
    expect(pwProblems('tdatmp', '')).toEqual(['9자 이상', '영문 포함', '숫자 포함', '특수문자(!@#$ 등) 포함']);
    expect(pwProblems('tdatmp', 'Abc def1!x')).toEqual(['공백 불가']);
    expect(pwProblems('tdatmp', 'xTDATMP1!9')).toEqual(['ID를 포함하면 안 됨']);
    expect(pwProblems('tdatmp', 'Raaab1234!')).toEqual(['같은 문자 3번 연속 금지']);
    expect(pwProblems('tdatmp', 'Neodb!2027x')).toEqual([]);
    expect(pwProblems('tdatmp', 'Ab1!', 4)).toEqual([]);
  });

  it('[BH-login-030] 규칙 안내 문구(목업 96줄, 기본 9자)', () => {
    expect(pwRuleText()).toBe('9자 이상 · 영문 · 숫자 · 특수문자(!@#$ 등, 공백 불가) · ID 미포함 · 같은 문자 3번 연속 금지 · 이전 비밀번호와 달라야 합니다');
  });
});

describe('로그인 비밀번호 임시 보관', () => {
  it('넣고 읽고 지운다 — 지우면 null', () => {
    const s = new TransientSecret();
    expect(s.get()).toBeNull();
    s.set('p');
    expect(s.get()).toBe('p');
    s.clear();
    expect(s.get()).toBeNull();
  });

  it('글자로 바꾸거나 JSON으로 내보내도 값이 나오지 않는다(로그 · 오류 보고에 섞여도 새지 않음)', () => {
    const s = new TransientSecret();
    s.set('Secret!123');
    expect(String(s)).not.toContain('Secret!123');
    expect(JSON.stringify({ s })).not.toContain('Secret!123');
    expect(Object.keys(s)).toEqual([]);
  });
});
