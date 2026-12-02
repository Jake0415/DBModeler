import { describe, expect, it } from 'vitest';
import {
  AUDIT_KINDS,
  AUDIT_REDACT_KEYS,
  AUDIT_REDACTED,
  AUDIT_RESULTS,
  AUDIT_TX_RULE,
  auditDiff,
  auditRedact,
  auditTxFor,
  isAuditSecretKey,
  type AuditWriteInput,
  type AuditWriter,
} from '../src/audit.js';
import * as domain from '../src/index.js';

// T-P1-03b 감사 쓰기 계약 — 추적 ID 없음(01-task-list T-P1-03b 행)
describe('감사 쓰기 입력 타입 · 규칙 상수', () => {
  it('관리/업무 구분과 결과 값은 schema.ts audit.events 열과 같다', () => {
    expect(AUDIT_KINDS).toEqual(['admin', 'work']);
    expect(AUDIT_RESULTS).toEqual(['ok', 'denied', 'failed']);
  });

  it('index.ts에서 감사 계약을 내보낸다', () => {
    expect(domain.auditDiff).toBe(auditDiff);
    expect(domain.AUDIT_TX_RULE).toBe(AUDIT_TX_RULE);
  });

  it('입력 타입은 act · target · why · kind · result · actor · for · sysCode · ip · before · after를 받는다', () => {
    const input: AuditWriteInput = {
      act: '역할 변경',
      target: 'kim',
      why: '담당 변경',
      kind: 'admin',
      result: 'ok',
      actor: { id: 'admin', name: '시스템 관리자' },
      for: 'lee',
      sysCode: 'HR',
      ip: '10.0.0.1',
      before: { roles: ['modeler'] },
      after: { roles: ['modeler', 'da'] },
    };
    expect(Object.keys(input).sort()).toEqual(
      ['act', 'actor', 'after', 'before', 'for', 'ip', 'kind', 'result', 'sysCode', 'target', 'why'].sort(),
    );
  });

  it('쓰기 서명은 트랜잭션 핸들을 첫 인자로 받는다(같은 트랜잭션 규칙을 타입으로 고정)', async () => {
    const calls: Array<[string, AuditWriteInput]> = [];
    const writer: AuditWriter<string> = { async write(tx, input) { calls.push([tx, input]); } };
    await writer.write('tx-1', { act: '로그인', actor: { id: 'kim', name: '김' } });
    expect(calls).toEqual([['tx-1', { act: '로그인', actor: { id: 'kim', name: '김' } }]]);
    // @ts-expect-error 트랜잭션 핸들 없이 쓰기는 타입 오류
    expect(() => writer.write({ act: 'x', actor: null })).not.toThrow();
  });

  it('성공(ok)은 업무 변경과 같은 트랜잭션, 거부 · 실패는 커밋되는 상태 변경이 없으면 자체 트랜잭션', () => {
    expect(AUDIT_TX_RULE.ok).toBe('business');
    expect(auditTxFor('ok', { businessCommits: false })).toBe('business');
    // 로그인 실패: 실패 횟수 · 잠금이 같이 커밋된다 → 그 트랜잭션
    expect(auditTxFor('failed', { businessCommits: true })).toBe('business');
    // 권한 거부 · 업무 오류로 롤백: 롤백 안에 쓰면 기록이 사라진다 → 롤백 뒤 자체 트랜잭션
    expect(auditTxFor('denied', { businessCommits: false })).toBe('own');
    expect(auditTxFor('failed', { businessCommits: false })).toBe('own');
  });
});

describe('auditDiff — 바뀐 칸만 담는다', () => {
  it('같은 값 칸은 빼고 바뀐 칸만 전후에 남긴다', () => {
    expect(auditDiff(
      { name: '김', status: 'active', roles: ['modeler'], fails: 0 },
      { name: '김', status: 'stopped', roles: ['modeler'], fails: 0 },
    )).toEqual({ before: { status: 'active' }, after: { status: 'stopped' } });
  });

  it('배열 · 객체는 내용으로 비교한다(순서가 다르면 바뀐 것)', () => {
    expect(auditDiff({ roles: ['a', 'b'], o: { x: 1 } }, { roles: ['a', 'b'], o: { x: 1 } })).toBeNull();
    expect(auditDiff({ roles: ['a', 'b'] }, { roles: ['b', 'a'] }))
      .toEqual({ before: { roles: ['a', 'b'] }, after: { roles: ['b', 'a'] } });
    expect(auditDiff({ o: { x: 1, y: [1] } }, { o: { x: 1, y: [2] } }))
      .toEqual({ before: { o: { x: 1, y: [1] } }, after: { o: { x: 1, y: [2] } } });
    expect(auditDiff({ o: { x: 1 } }, { o: { x: 1, y: 2 } }))
      .toEqual({ before: { o: { x: 1 } }, after: { o: { x: 1, y: 2 } } });
    expect(auditDiff({ v: [1] }, { v: { 0: 1 } })).not.toBeNull();
    expect(auditDiff({ v: null }, { v: {} })).not.toBeNull();
  });

  it('변경이 없으면 null(빈 변경 — 전후를 담지 않는다)', () => {
    expect(auditDiff({ a: 1 }, { a: 1 })).toBeNull();
    expect(auditDiff({}, {})).toBeNull();
    expect(auditDiff(null, null)).toBeNull();
    expect(auditDiff({ a: undefined }, {})).toBeNull();
  });

  it('한쪽에만 있는 칸은 다른 쪽에서 빠진다(추가 · 제거)', () => {
    expect(auditDiff({ a: 1 }, { a: 1, b: 2 })).toEqual({ before: {}, after: { b: 2 } });
    expect(auditDiff({ a: 1, b: 2 }, { a: 1 })).toEqual({ before: { b: 2 }, after: {} });
    expect(auditDiff({ a: null }, { a: 1 })).toEqual({ before: { a: null }, after: { a: 1 } });
  });

  it('새로 만들기는 before null, 지우기는 after null', () => {
    expect(auditDiff(null, { id: 'kim', name: '김' })).toEqual({ before: null, after: { id: 'kim', name: '김' } });
    expect(auditDiff({ id: 'kim', x: undefined }, null)).toEqual({ before: { id: 'kim' }, after: null });
  });

  it('비밀번호 해시 · 토큰 같은 민감 칸은 바뀐 것만 알리고 값은 가린다', () => {
    expect(auditDiff({ pwHash: 'h1', pwTemp: false }, { pwHash: 'h2', pwTemp: true }))
      .toEqual({ before: { pwHash: AUDIT_REDACTED, pwTemp: false }, after: { pwHash: AUDIT_REDACTED, pwTemp: true } });
    expect(auditDiff({ pw_hash: 'h', token: 't' }, { pw_hash: 'h', token: 't' })).toBeNull();
    expect(auditDiff(null, { password: 'p' })).toEqual({ before: null, after: { password: AUDIT_REDACTED } });
  });
});

// 리뷰 TP103b-03 — 최상위 칸만 가리던 것을 깊이 · 배열 · 키 변형까지
describe('민감 칸 가림 — 깊이 · 배열 · 키 변형', () => {
  it('민감 키는 대소문자 · _ · - 변형과 접미(accessToken · clientSecret · newPassword)까지 알아본다', () => {
    expect(AUDIT_REDACT_KEYS).toEqual(['pwHash', 'password', 'passwordHash', 'token', 'secret']);
    for (const k of ['pwHash', 'pw_hash', 'PW_HASH', 'PwHash', 'password', 'Password', 'PASSWORD', 'passwordHash', 'password_hash',
      'token', 'Token', 'accessToken', 'refresh_token', 'secret', 'clientSecret', 'api-secret', 'newPassword']) {
      expect(isAuditSecretKey(k), k).toBe(true);
    }
    for (const k of ['pwTemp', 'pwAt', 'name', 'tokenExpiresAt', 'secretary', 'roles', 'hash', '']) {
      expect(isAuditSecretKey(k), k).toBe(false);
    }
  });

  it('auditRedact는 깊이 상관없이 · 배열 안 객체까지 가리고 입력은 바꾸지 않는다', () => {
    const v = {
      name: '김',
      profile: { pwHash: 'h', nested: { Token: 't', ok: 1 } },
      sessions: [{ id: 's1', token: 'a' }, { id: 's2', refresh_token: 'b' }],
      list: [[{ secret: 'x' }], 'plain'],
      password: { old: 'p1', new: 'p2' },
    };
    const copy = structuredClone(v);
    expect(auditRedact(v)).toEqual({
      name: '김',
      profile: { pwHash: AUDIT_REDACTED, nested: { Token: AUDIT_REDACTED, ok: 1 } },
      sessions: [{ id: 's1', token: AUDIT_REDACTED }, { id: 's2', refresh_token: AUDIT_REDACTED }],
      list: [[{ secret: AUDIT_REDACTED }], 'plain'],
      password: AUDIT_REDACTED,
    });
    expect(v).toEqual(copy);
    expect([auditRedact(null), auditRedact('token'), auditRedact(3)]).toEqual([null, 'token', 3]);
  });

  it('auditDiff는 중첩된 민감 칸도 가린다 — 만들기 · 수정 · 지우기 · 키 변형', () => {
    expect(auditDiff(null, { id: 'kim', auth: { pwHash: 'h' } }))
      .toEqual({ before: null, after: { id: 'kim', auth: { pwHash: AUDIT_REDACTED } } });
    expect(auditDiff({ auth: { pwHash: 'h1', temp: true } }, { auth: { pwHash: 'h2', temp: false } }))
      .toEqual({ before: { auth: { pwHash: AUDIT_REDACTED, temp: true } }, after: { auth: { pwHash: AUDIT_REDACTED, temp: false } } });
    expect(auditDiff({ keys: [{ name: 'k', secret: 's' }] }, null))
      .toEqual({ before: { keys: [{ name: 'k', secret: AUDIT_REDACTED }] }, after: null });
    expect(auditDiff({ PW_HASH: 'a', accessToken: 'x' }, { PW_HASH: 'b', accessToken: 'y' })).toEqual({
      before: { PW_HASH: AUDIT_REDACTED, accessToken: AUDIT_REDACTED },
      after: { PW_HASH: AUDIT_REDACTED, accessToken: AUDIT_REDACTED },
    });
    // 가린 뒤 값이 같아 보여도 원래 값이 바뀌었으면 바뀐 칸으로 남는다
    expect(auditDiff({ auth: { token: 'a' } }, { auth: { token: 'b' } })).not.toBeNull();
  });
});
