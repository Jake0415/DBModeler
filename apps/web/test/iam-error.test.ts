// 사용자 관리(iam) 응답 오류 → 화면 문구 · 칸 — 한 곳(session/iamError). 지시서 T-P1-09 10번.
// domain code는 MESSAGES 문구, 409 CONFLICT_STATE는 detail.reason별 목업 문구(settings.html 696 · 722줄), 400 VALIDATION_*의 field는 그 칸으로,
// 소문자 code(api-client가 SERVER_INTERNAL + detail.received로 좁힘)는 서버 문구를 받을 수 없어 §11.2 실패 문구, 401은 세션 갈래.
import { describe, expect, it } from 'vitest';
import { formatMessage, type ApiError } from '@neodb/domain';
import { iamFailure } from '../src/session/iamError';

const TEMP = '일시적인 오류입니다. 잠시 후 다시 시도하세요';
const domain = (status: number, error: Partial<ApiError> & { code: ApiError['code'] }) => ({ status, error: { message: 'x', ...error } as ApiError });
const lower = (status: number, code: string) => ({
  status,
  error: { code: 'SERVER_INTERNAL', message: formatMessage('error.server.internal'), detail: { status, received: code } } as ApiError,
});
const conflict = (reason: string, message = '저장하지 않았습니다. 그사이 상태가 바뀌었습니다. 최신 상태로 다시 불러온 뒤 다시 하세요') =>
  domain(409, { code: 'CONFLICT_STATE', message, detail: { reason } });

describe('iamFailure — 409 CONFLICT_STATE detail.reason', () => {
  it('[BH-settings-125] 저장에서 last_admin은 목업 696줄 문구', () => {
    expect(iamFailure(conflict('last_admin'), 'save')).toEqual({ kind: 'text', text: '마지막 Admin의 Admin 역할은 뺄 수 없습니다 — 다른 사용자에게 먼저 주세요' });
  });

  it('[BH-settings-134] 사용 중지에서 last_admin은 목업 722줄 문구', () => {
    expect(iamFailure(conflict('last_admin'), 'stop')).toEqual({ kind: 'text', text: '마지막 Admin은 중지할 수 없습니다' });
  });

  it('needs_owner_confirm(Q-6 보류)은 서버 문구 그대로', () => {
    const r = conflict('needs_owner_confirm', '저장하지 않았습니다. 기관 담당자 확인이 필요합니다. 나중에 다시 하세요');
    expect(iamFailure(r, 'create')).toEqual({ kind: 'text', text: r.error.message });
  });

  it('그 밖의 reason(not_locked · sso_account · already_stopped · not_stopped)은 error.conflict.state — 이 동작의 이름으로', () => {
    for (const reason of ['not_locked', 'sso_account', 'already_stopped', 'not_stopped', 'whatever']) {
      expect(iamFailure(conflict(reason), 'unlock')).toEqual({ kind: 'text', text: formatMessage('error.conflict.state', { action: '잠금 해제' }) });
    }
    expect(iamFailure(conflict('not_stopped'), 'resume')).toMatchObject({ text: formatMessage('error.conflict.state', { action: '다시 사용' }) });
  });
});

describe('iamFailure — 칸 오류', () => {
  it('[BH-settings-096] 409 CONFLICT_DUPLICATE(field=id)는 ID 칸에 messages 109줄 문구', () => {
    expect(iamFailure(domain(409, { code: 'CONFLICT_DUPLICATE', field: 'id' }), 'create')).toEqual({
      kind: 'field',
      field: 'id',
      text: formatMessage('error.conflict.duplicate', { label: 'ID' }),
    });
  });

  it('[BH-settings-093] 409 CONFLICT_DUPLICATE(field=mail)는 이메일 칸에', () => {
    expect(iamFailure(domain(409, { code: 'CONFLICT_DUPLICATE', field: 'mail' }), 'save')).toEqual({
      kind: 'field',
      field: 'mail',
      text: formatMessage('error.conflict.duplicate', { label: '이메일' }),
    });
  });

  it('[BH-settings-097] 삭제된 계정이 쓰던 ID(detail.reason=reserved_id)는 목업 문구', () => {
    const r = domain(409, { code: 'CONFLICT_DUPLICATE', field: 'id', detail: { reason: 'reserved_id' } });
    expect(iamFailure(r, 'create')).toEqual({ kind: 'field', field: 'id', text: '삭제된 계정이 쓰던 ID라 다시 쓸 수 없습니다(기록이 섞이지 않게)' });
  });

  it('400 VALIDATION_*의 field는 그 칸에 서버 문구 — viewWhy는 조회 범위 예외 사유 칸(scwhy)', () => {
    const msg = '전화번호을(를) 입력하세요';
    expect(iamFailure(domain(400, { code: 'VALIDATION_REQUIRED_INPUT', field: 'phone', message: msg }), 'create')).toEqual({ kind: 'field', field: 'phone', text: msg });
    expect(iamFailure(domain(400, { code: 'VALIDATION_FORMAT', field: 'viewWhy', message: 'm' }), 'save')).toEqual({ kind: 'field', field: 'scwhy', text: 'm' });
  });

  it('모르는 칸 · 칸 없는 VALIDATION_MALFORMED는 문구만', () => {
    expect(iamFailure(domain(400, { code: 'VALIDATION_MALFORMED', field: 'projectId', message: 'm1' }), 'save')).toEqual({ kind: 'text', text: 'm1' });
    expect(iamFailure(domain(400, { code: 'VALIDATION_MALFORMED', message: 'm2' }), 'save')).toEqual({ kind: 'text', text: 'm2' });
  });
});

describe('iamFailure — 권한 · 세션', () => {
  it('401은 무슨 code든 세션 갈래(SessionGate가 로그인으로)', () => {
    expect(iamFailure(domain(401, { code: 'SESSION_EXPIRED' }), 'save')).toEqual({ kind: 'session' });
    expect(iamFailure(lower(401, 'unauthenticated'), 'load')).toEqual({ kind: 'session' });
  });

  it('403 변경 전용 세션(SESSION_PASSWORD_CHANGE_REQUIRED)도 세션 갈래', () => {
    expect(iamFailure(domain(403, { code: 'SESSION_PASSWORD_CHANGE_REQUIRED' }), 'save')).toEqual({ kind: 'session' });
  });

  it('[TP109-19] 세션 갈래는 상태 401 또는 상태 403 + 정확한 변경 전용 코드뿐 — 상태 · 코드가 어긋난 응답은 세션 갈래가 아니다', () => {
    const code = 'SESSION_PASSWORD_CHANGE_REQUIRED' as const;
    const f500 = iamFailure(domain(500, { code }), 'save');
    expect(f500.kind).toBe('text');
    expect(f500.kind === 'text' && f500.text.startsWith('저장하지 않았습니다')).toBe(true);
    expect(iamFailure(domain(409, { code }), 'reset').kind).toBe('text');
    expect(iamFailure(domain(400, { code }), 'create').kind).toBe('text');
    expect(iamFailure(domain(200, { code }), 'load').kind).not.toBe('session');
    expect(iamFailure(domain(403, { code }), 'save')).toEqual({ kind: 'session' });
    expect(iamFailure(domain(401, { code: 'FORBIDDEN' }), 'save')).toEqual({ kind: 'session' });
  });

  it('403 FORBIDDEN · FORBIDDEN_STALE_PERMISSION · 소문자 forbidden은 ‘권한이 바뀌었습니다 — 새로고침…’(나를 다시 읽는 갈래)', () => {
    const want = { kind: 'stale', text: formatMessage('error.permission.changed') };
    expect(iamFailure(domain(403, { code: 'FORBIDDEN' }), 'save')).toEqual(want);
    expect(iamFailure(domain(403, { code: 'FORBIDDEN_STALE_PERMISSION' }), 'stop')).toEqual(want);
    expect(iamFailure(lower(403, 'forbidden'), 'load')).toEqual(want);
  });

  it('403 FORBIDDEN_SELF_ROLE_CHANGE는 messages 96줄 문구', () => {
    expect(iamFailure(domain(403, { code: 'FORBIDDEN_SELF_ROLE_CHANGE' }), 'save')).toEqual({ kind: 'text', text: formatMessage('error.permission.selfRoleChange') });
  });
});

describe('iamFailure — 실패 문구(§11.2)', () => {
  it('네트워크 실패 · 요청 예외는 그 동작의 실패 문구 + 일시적 오류', () => {
    const network = { status: 0, error: { code: 'SERVER_INTERNAL', message: formatMessage('error.server.internal'), detail: { reason: 'network' } } as ApiError };
    expect(iamFailure(network, 'save')).toEqual({ kind: 'text', text: `저장하지 않았습니다. ${TEMP}` });
    expect(iamFailure(undefined, 'create')).toEqual({ kind: 'text', text: `등록하지 않았습니다. ${TEMP}` });
    expect(iamFailure(undefined, 'reset')).toMatchObject({ text: `비밀번호를 초기화하지 않았습니다. ${TEMP}` });
    expect(iamFailure(undefined, 'load')).toMatchObject({ text: `사용자 목록을 불러오지 않았습니다. ${TEMP}` });
  });

  it('5xx domain code는 서버의 원인 · 다음 행동 + 이 동작의 첫 문장', () => {
    const r = domain(500, { code: 'SERVER_AUDIT_FAILED', message: '요청을 처리하지 않았습니다. 감사 기록을 남기지 못했습니다. 잠시 후 다시 시도하세요' });
    expect(iamFailure(r, 'stop')).toEqual({ kind: 'text', text: '사용 중지하지 않았습니다. 감사 기록을 남기지 못했습니다. 잠시 후 다시 시도하세요' });
  });

  it('소문자 · 모르는 code(서버 문구를 받을 수 없음)는 일시적 오류 실패 문구', () => {
    expect(iamFailure(lower(400, 'bad_thing'), 'save')).toEqual({ kind: 'text', text: `저장하지 않았습니다. ${TEMP}` });
    expect(iamFailure(lower(500, 'boom'), 'unlock')).toMatchObject({ text: `잠금을 풀지 않았습니다. ${TEMP}` });
  });

  it('404 NOT_FOUND는 서버 문구(domain)', () => {
    const r = domain(404, { code: 'NOT_FOUND', message: formatMessage('error.notFound') });
    expect(iamFailure(r, 'save')).toEqual({ kind: 'text', text: formatMessage('error.notFound') });
  });
});
