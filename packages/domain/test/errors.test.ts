import { describe, expect, it } from 'vitest';
import {
  ERROR_AREAS,
  ERROR_CODES,
  ERRORS,
  MESSAGES,
  MessageParamError,
  apiError,
  FAILURE_COULD_NOT,
  checkMessage,
  checkMessageForm,
  formatMessage,
  httpStatusOf,
  isErrorCode,
  placeholdersOf,
  type ErrorCode,
  type MessageDef,
  type MessageKey,
} from '../src/index.js';

describe('오류 코드 목록', () => {
  it('코드는 겹치지 않고 대문자 스네이크다', () => {
    expect(new Set(ERROR_CODES).size).toBe(ERROR_CODES.length);
    for (const c of ERROR_CODES) expect(c).toMatch(/^[A-Z]+(_[A-Z]+)*$/);
  });

  it('모든 코드에 영역 · HTTP 상태 · 문구 키 · 근거가 있다', () => {
    for (const c of ERROR_CODES) {
      const d = ERRORS[c];
      expect(d.code).toBe(c);
      expect(ERROR_AREAS).toContain(d.area);
      expect(d.status).toBeGreaterThanOrEqual(400);
      expect(d.status).toBeLessThan(600);
      expect(d.basis.length).toBeGreaterThan(0);
      expect(Object.keys(MESSAGES)).toContain(d.key);
    }
  });

  it('모든 문구 키에 문구가 있고, 쓰이지 않는 문구 키가 없다', () => {
    const used = new Set(ERROR_CODES.map((c) => ERRORS[c].key));
    for (const [k, m] of Object.entries(MESSAGES)) {
      expect(m.text.trim().length, k).toBeGreaterThan(0);
      expect(used.has(k as MessageKey), k).toBe(true);
    }
  });

  it('문구 키는 겹치지 않는다(코드 하나에 키 하나)', () => {
    const keys = ERROR_CODES.map((c) => ERRORS[c].key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('모든 영역에 코드가 하나 이상 있다', () => {
    for (const a of ERROR_AREAS) expect(ERROR_CODES.some((c) => ERRORS[c].area === a), a).toBe(true);
  });
});

describe('코드 → HTTP 상태', () => {
  it.each<[ErrorCode, number]>([
    ['AUTH_REQUIRED', 401],
    ['AUTH_INVALID_CREDENTIALS', 401],
    ['SESSION_EXPIRED', 401],
    ['SESSION_REVOKED', 401],
    ['FORBIDDEN', 403],
    ['FORBIDDEN_SCOPE', 403],
    ['VALIDATION_REQUIRED_INPUT', 400],
    ['NOT_FOUND', 404],
    ['CONFLICT_STALE_REVISION', 409],
    ['CONFLICT_DUPLICATE', 409],
    ['LOCK_HELD', 409],
    ['SERVER_INTERNAL', 500],
    ['SERVER_UNAVAILABLE', 503],
  ])('%s → %i', (code, status) => {
    expect(httpStatusOf(code)).toBe(status);
  });

  it('권한 영역 코드는 모두 403이다', () => {
    for (const c of ERROR_CODES.filter((x) => ERRORS[x].area === 'permission')) expect(httpStatusOf(c), c).toBe(403);
  });

  it('[TP103-04] 잠금(LOCK_HELD)은 409 — 설계 §6에 423이 없어 충돌 계열, 코드로 구분한다', () => {
    expect(httpStatusOf('LOCK_HELD')).toBe(409);
    expect(ERRORS.LOCK_HELD.area).toBe('lock');
    expect(ERROR_CODES.some((c) => ERRORS[c].status === 423)).toBe(false);
  });

  it('모르는 코드는 500으로 본다', () => {
    expect(httpStatusOf('NO_SUCH_CODE')).toBe(500);
    expect(isErrorCode('NO_SUCH_CODE')).toBe(false);
    expect(isErrorCode('FORBIDDEN')).toBe(true);
  });
});

describe('문구 형식 검사(디자인 가이드 §11.2 · §11.1)', () => {
  it('등록된 모든 문구가 자기 종류의 형식을 지킨다', () => {
    for (const k of Object.keys(MESSAGES) as MessageKey[]) expect(checkMessage(k), k).toEqual([]);
  });

  it('[TP103-02] 비밀번호 규칙 문구(passwordWeak)는 세 문장 — 동작 · 원인(목업 ‘비밀번호 규칙: …’) · 다음 행동', () => {
    const m = MESSAGES['error.auth.passwordWeak'];
    expect(m.kind).toBe('failure');
    expect(checkMessageForm(m.text, 'failure')).toEqual([]);
    expect(formatMessage('error.auth.passwordWeak', { problems: '12자 이상 · 숫자 포함' })).toBe(
      '비밀번호를 바꾸지 않았습니다. 새 비밀번호가 규칙에 맞지 않습니다(비밀번호 규칙: 12자 이상 · 숫자 포함). 규칙에 맞는 새 비밀번호를 입력하세요',
    );
  });

  it('[TP103-02] ‘못했습니다’ 예외는 이름 붙인 목록(목업 500 화면 근거)에만 있다', () => {
    expect(Object.keys(FAILURE_COULD_NOT).sort()).toEqual(['error.server.internal', 'error.server.unavailable']);
    for (const why of Object.values(FAILURE_COULD_NOT)) expect(why).toContain('error.html');
    for (const [k, m] of Object.entries(MESSAGES)) {
      if (m.kind === 'failure' && !(k in FAILURE_COULD_NOT)) expect(m.text.split('. ')[0], k).toMatch(/지 않았습니다$/);
    }
  });

  describe('실패(failure) — {동작}하지 않았습니다. {원인}. {다음 행동}', () => {
    it('허용: 세 문장 형식', () => {
      expect(checkMessageForm('저장하지 않았습니다. 그사이 다른 사람이 바꿨습니다. 다시 불러오세요', 'failure')).toEqual([]);
    });
    it('허용: 이름 붙인 예외(목업 500 화면)의 ‘못했습니다’', () => {
      expect(checkMessageForm('요청을 처리하지 못했습니다. 일시적인 오류입니다. 잠시 후 다시 시도하세요', 'failure', { couldNot: true })).toEqual([]);
    });
    it('[TP103-02] 거부: 예외로 이름 붙이지 않은 ‘못했습니다’', () => {
      expect(checkMessageForm('저장하지 못했습니다. 일시적인 오류입니다. 잠시 후 다시 시도하세요', 'failure')).not.toEqual([]);
    });
    it('[TP103-02] 거부: 원인 없는 두 문장', () => {
      expect(checkMessageForm('저장하지 않았습니다. 다시 불러오세요', 'failure')).not.toEqual([]);
    });
    it('[TP103-02] 거부: 네 문장', () => {
      expect(checkMessageForm('저장하지 않았습니다. 그사이 바뀌었습니다. 다른 사람이 고쳤습니다. 다시 불러오세요', 'failure')).not.toEqual([]);
    });
    it('[TP103-02] 거부: 첫 문장 중간에 실패 구절(동작이 둘 · 이어 붙인 절)', () => {
      expect(checkMessageForm('저장하지 않았습니다 그리고 기록하지 않았습니다. 그사이 바뀌었습니다. 다시 불러오세요', 'failure')).not.toEqual([]);
      expect(checkMessageForm('저장하지 않았습니다 — 그사이 바뀌었습니다. 다른 사람이 고쳤습니다. 다시 불러오세요', 'failure')).not.toEqual([]);
    });
    it('[TP103-02] 거부: 원인 자리에 지시', () => {
      expect(checkMessageForm('저장하지 않았습니다. 새로고침하세요. 다시 불러오세요', 'failure')).not.toEqual([]);
    });
    it('[TP103-02] 거부: 세 문장인데 끝 문장에 지시가 없음', () => {
      expect(checkMessageForm('저장하지 않았습니다. 그사이 바뀌었습니다. 다른 사람이 고쳤습니다', 'failure')).not.toEqual([]);
    });
    it('거부: 첫 문장이 ‘않았습니다’로 끝나지 않음', () => {
      expect(checkMessageForm('저장 실패. 다시 하세요', 'failure')).not.toEqual([]);
    });
    it('거부: 다음 행동(…하세요)이 없음', () => {
      expect(checkMessageForm('저장하지 않았습니다. 그사이 바뀌었습니다', 'failure')).not.toEqual([]);
    });
    it('거부: 한 문장뿐', () => {
      expect(checkMessageForm('저장하지 않았습니다', 'failure')).not.toEqual([]);
    });
  });

  describe('권한 거부(denied) — {역할}만 {동작}할 수 있습니다', () => {
    it('허용', () => expect(checkMessageForm('Admin만 사용자를 관리할 수 있습니다', 'denied')).toEqual([]));
    it('거부: 형식이 다름', () => expect(checkMessageForm('권한이 없습니다', 'denied')).not.toEqual([]));
  });

  describe('필수 값(required) — 입력하세요 · 고르세요', () => {
    it('허용', () => {
      expect(checkMessageForm('ID를 입력하세요', 'required')).toEqual([]);
      expect(checkMessageForm('역할을 고르세요', 'required')).toEqual([]);
    });
    it('거부: 다른 끝맺음', () => expect(checkMessageForm('ID가 필요합니다', 'required')).not.toEqual([]));
  });

  describe('안내(notice) — 합니다체', () => {
    it('허용', () => expect(checkMessageForm('사용이 중지된 계정입니다. 관리자에게 문의하세요', 'notice')).toEqual([]));
    it('거부: 해요체', () => expect(checkMessageForm('계정이 잠겼어요', 'notice')).not.toEqual([]));
  });

  describe('공통 규칙', () => {
    it('거부: ‘~해야 합니다’형', () => {
      expect(checkMessageForm('저장하지 않았습니다. 먼저 로그인해야 합니다. 다시 하세요', 'failure')).not.toEqual([]);
    });
    it('거부: 끝에 마침표', () => {
      expect(checkMessageForm('사용이 중지된 계정입니다.', 'notice')).not.toEqual([]);
    });
    it('거부: 빈 문구', () => expect(checkMessageForm('  ', 'notice')).not.toEqual([]));
    it.each(['품의', '철회', '읽기 전용', '열람 전용', '다운로드', '파싱'])('거부: 쓰지 않는 말 ‘%s’', (w) => {
      expect(checkMessageForm(`${w}을 하지 않았습니다. 이유입니다. 다시 하세요`, 'failure').join()).toContain(w);
    });
  });
});

describe('자리표시 채우기 formatMessage', () => {
  it('자리표시 이름을 뽑는다(중복 없이, 나온 순서)', () => {
    expect(placeholdersOf('{a}와 {b}, 다시 {a}')).toEqual(['a', 'b']);
    expect(placeholdersOf('자리표시 없음')).toEqual([]);
  });

  it('허용: 모든 자리표시를 채운다', () => {
    expect(formatMessage('error.permission.forbidden', { roles: 'DA · Admin', action: '감사 로그를 조회' })).toBe(
      'DA · Admin만 감사 로그를 조회할 수 있습니다',
    );
  });

  it('숫자는 천 단위 쉼표로 채운다(§11.3)', () => {
    expect(formatMessage('error.auth.accountLocked', { minutes: 1200 })).toContain('1,200분');
  });

  it('값 안의 중괄호는 다시 바꾸지 않는다', () => {
    expect(formatMessage('error.permission.forbidden', { roles: '{action}', action: '조회' })).toBe('{action}만 조회할 수 있습니다');
  });

  it('거부: 빠진 값이 있으면 예외(빠진 이름을 알려 준다)', () => {
    expect(() => formatMessage('error.permission.forbidden', { roles: 'Admin' })).toThrow(MessageParamError);
    try {
      formatMessage('error.permission.forbidden', {});
    } catch (e) {
      expect((e as MessageParamError).missing).toEqual(['roles', 'action']);
    }
  });

  it('조사 을(를) · 이(가) · 은(는) · 와(과) · 으로(로)를 값의 끝소리에 맞춘다', () => {
    expect(formatMessage('error.validation.requiredInput', { label: '이름' })).toBe('이름을 입력하세요');
    expect(formatMessage('error.validation.requiredInput', { label: '부서' })).toBe('부서를 입력하세요');
    expect(formatMessage('error.validation.requiredInput', { label: 'ID' })).toBe('ID를 입력하세요');
    expect(formatMessage('error.validation.requiredInput', { label: 'URL' })).toBe('URL을 입력하세요');
    expect(formatMessage('error.validation.requiredInput', { label: '항목 3' })).toBe('항목 3을 입력하세요');
    expect(formatMessage('error.validation.requiredInput', { label: '항목 2' })).toBe('항목 2를 입력하세요');
    expect(formatMessage('error.validation.requiredSelect', { label: '역할' })).toBe('역할을 고르세요');
    expect(formatMessage('error.conflict.duplicate', { label: '사용자 ID' })).toContain('같은 사용자 ID가 이미 있습니다');
    expect(formatMessage('error.conflict.duplicate', { label: '이메일' })).toContain('같은 이메일이 이미 있습니다');
  });

  it('경계: 끝소리를 모르는 값(기호)은 조사를 두 꼴 그대로 둔다', () => {
    expect(formatMessage('error.validation.requiredInput', { label: '***' })).toBe('***을(를) 입력하세요');
  });

  it('경계: 자리표시가 없는 문구는 값 없이 그대로', () => {
    expect(formatMessage('error.session.expired')).toBe(MESSAGES['error.session.expired'].text);
    expect(formatMessage('error.session.expired', { extra: 'x' })).toBe(MESSAGES['error.session.expired'].text);
  });

  it('거부: 모르는 문구 키는 예외', () => {
    expect(() => formatMessage('error.nope' as MessageKey)).toThrow(/문구 키/);
  });
});

describe('오류 응답 apiError', () => {
  it('{ code, message } — 문구를 채운다', () => {
    expect(apiError('FORBIDDEN', { roles: 'Admin', action: '사용자를 관리' })).toEqual({
      code: 'FORBIDDEN',
      message: 'Admin만 사용자를 관리할 수 있습니다',
    });
  });

  it('field · detail은 줄 때만 붙는다', () => {
    const e = apiError('VALIDATION_REQUIRED_INPUT', { label: 'ID' }, { field: 'id', detail: { max: 20 } });
    expect(e).toEqual({ code: 'VALIDATION_REQUIRED_INPUT', message: 'ID를 입력하세요', field: 'id', detail: { max: 20 } });
    expect('field' in apiError('NOT_FOUND')).toBe(false);
    expect('detail' in apiError('NOT_FOUND')).toBe(false);
  });

  it('거부: 빠진 값이 있으면 예외', () => {
    expect(() => apiError('FORBIDDEN')).toThrow(MessageParamError);
  });

  it('[TP103-01] 상태 충돌(CONFLICT_STATE 409)은 실패 형식 세 문장 — 실패한 동작 · 원인 · 다음 행동, ‘다른 탭’은 없다', () => {
    const def: MessageDef = MESSAGES['error.conflict.state'];
    expect(def.kind).toBe('failure');
    expect(def.mockup).toBeUndefined();
    expect(checkMessage('error.conflict.state')).toEqual([]);
    expect(placeholdersOf(def.text)).toEqual(['action']);
    expect(httpStatusOf('CONFLICT_STATE')).toBe(409);
    for (const action of ['승인', '확정 신청을 회수']) {
      const { code, message } = apiError('CONFLICT_STATE', { action });
      expect(code).toBe('CONFLICT_STATE');
      expect(checkMessageForm(message, 'failure'), message).toEqual([]);
      expect(message.split('. '), message).toHaveLength(3);
      expect(message.startsWith(`${action}하지 않았습니다. `), message).toBe(true);
      expect(message).not.toContain('다른 탭');
    }
    expect(apiError('CONFLICT_STATE', { action: '승인' }).message).toBe(
      '승인하지 않았습니다. 그사이 상태가 바뀌었습니다. 최신 상태로 다시 불러온 뒤 다시 하세요',
    );
  });

  it('[TP103-01] 거부: 상태 충돌에 실패한 동작(action)을 주지 않으면 예외', () => {
    expect(() => apiError('CONFLICT_STATE')).toThrow(MessageParamError);
  });

  it('[TP103-01] 상태 충돌의 근거는 설계 §6 · §13.4 — 목업 다른 탭 알림(app.js 3770줄)이 아니다', () => {
    const { basis } = ERRORS.CONFLICT_STATE;
    expect(basis).toContain('§6');
    expect(basis).toContain('§13.4');
    expect(basis).not.toContain('3770');
    expect(basis).not.toContain('다른 탭');
  });
});
