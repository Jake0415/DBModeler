import { describe, expect, it } from 'vitest';
import {
  AUDIT_PARTITION_AHEAD_MONTHS,
  AUDIT_REDACTED,
  AUDIT_SECRET_KEYS,
  auditPartitionFor,
  auditPartitionsToEnsure,
  auditRow,
  isAuditSecretKey,
  redactAuditJson,
} from '../src/audit.js';
import { auditEvents } from '../src/schema.js';
import { getTableConfig } from 'drizzle-orm/pg-core';
import type { AuditWriteInput } from '../../domain/src/audit.js';
import * as domain from '../../domain/src/audit.js';

// T-P1-03b 감사 표 계약 — 추적 ID 없음(01-task-list T-P1-03b 행)
describe('감사 월 파티션 이름 · 범위 (UTC 월 경계)', () => {
  it('달 중간 시각은 그 달 파티션 — 이름 events_yYYYYmMM, 범위 [달 1일 00:00Z, 다음 달 1일 00:00Z)', () => {
    expect(auditPartitionFor(new Date('2026-12-02T09:30:00Z'))).toEqual({
      name: 'events_y2026m12',
      from: '2026-12-01T00:00:00.000Z',
      to: '2027-01-01T00:00:00.000Z',
    });
  });

  it('월말 마지막 순간은 그 달, 다음 달 0시 정각은 다음 달(끝은 열린 범위)', () => {
    expect(auditPartitionFor(new Date('2026-02-28T23:59:59.999Z')).name).toBe('events_y2026m02');
    expect(auditPartitionFor(new Date('2026-03-01T00:00:00.000Z')).name).toBe('events_y2026m03');
    expect(auditPartitionFor(new Date('2028-02-29T12:00:00Z'))).toEqual({
      name: 'events_y2028m02', from: '2028-02-01T00:00:00.000Z', to: '2028-03-01T00:00:00.000Z',
    });
  });

  it('연말은 다음 해 1월로 넘어간다', () => {
    expect(auditPartitionFor(new Date('2026-12-31T23:59:59.999Z'))).toEqual({
      name: 'events_y2026m12', from: '2026-12-01T00:00:00.000Z', to: '2027-01-01T00:00:00.000Z',
    });
    expect(auditPartitionFor(new Date('2027-01-01T00:00:00Z')).name).toBe('events_y2027m01');
  });

  it('지역 시간대가 아니라 UTC로 나눈다 — 서울 1월 1일 08:59는 UTC 12월 31일이라 12월 파티션', () => {
    expect(auditPartitionFor(new Date('2027-01-01T08:59:59+09:00')).name).toBe('events_y2026m12');
    expect(auditPartitionFor(new Date('2027-01-01T09:00:00+09:00')).name).toBe('events_y2027m01');
  });

  it('미리 만들 파티션은 이번 달 + 다음 달(연말이면 다음 해 1월)', () => {
    expect(AUDIT_PARTITION_AHEAD_MONTHS).toBe(1);
    expect(auditPartitionsToEnsure(new Date('2026-12-15T00:00:00Z')).map((p) => p.name))
      .toEqual(['events_y2026m12', 'events_y2027m01']);
    expect(auditPartitionsToEnsure(new Date('2026-01-31T23:00:00Z'), 2).map((p) => p.name))
      .toEqual(['events_y2026m01', 'events_y2026m02', 'events_y2026m03']);
  });

  it('UTC 월초 · 월말 경계 시각도 이번 달 + 다음 달(리뷰 TP103b-01 — SQL 함수와 같은 규칙, 통합 시험이 대조)', () => {
    const names = (iso: string) => auditPartitionsToEnsure(new Date(iso)).map((p) => p.name);
    expect(names('2036-03-01T00:30:00Z')).toEqual(['events_y2036m03', 'events_y2036m04']); // 뉴욕은 아직 2월 29일
    expect(names('2036-01-31T02:00:00Z')).toEqual(['events_y2036m01', 'events_y2036m02']); // 뉴욕 1월 30일
    expect(names('2038-01-31T23:30:00Z')).toEqual(['events_y2038m01', 'events_y2038m02']); // 서울은 이미 2월 1일
  });

  it('잘못된 날짜 · 음수 개월은 거부한다', () => {
    expect(() => auditPartitionFor(new Date('x'))).toThrow(RangeError);
    expect(() => auditPartitionsToEnsure(new Date(), -1)).toThrow(RangeError);
  });
});

describe('감사 입력 → audit.events 행', () => {
  it('입력 칸을 열로 옮기고 빈 값은 기본값으로 채운다', () => {
    expect(auditRow({ act: '로그인 실패', actor: null, result: 'failed', ip: '10.0.0.9' })).toEqual({
      act: '로그인 실패', target: '', why: '', kind: 'work', result: 'failed',
      actorId: null, actorName: null, forId: null, sysCode: null, ip: '10.0.0.9', before: null, after: null,
    });
  });

  it('실행자 · 대리 · 시스템 · 전후 값을 그대로 담는다', () => {
    expect(auditRow({
      act: '사용 중지', target: 'kim', why: '퇴사', kind: 'admin', actor: { id: 'admin', name: '관리자' },
      for: 'lee', sysCode: 'HR', before: { status: 'active' }, after: { status: 'stopped' },
    })).toEqual({
      act: '사용 중지', target: 'kim', why: '퇴사', kind: 'admin', result: 'ok',
      actorId: 'admin', actorName: '관리자', forId: 'lee', sysCode: 'HR', ip: null,
      before: { status: 'active' }, after: { status: 'stopped' },
    });
  });

  it('@neodb/domain AuditWriteInput을 그대로 받는다(구조 타입 일치)', () => {
    const input: AuditWriteInput = { act: '비밀번호 변경', actor: { id: 'kim', name: '김' }, before: { pwTemp: true }, after: { pwTemp: false } };
    expect(auditRow(input)).toMatchObject({ act: '비밀번호 변경', actorId: 'kim', before: { pwTemp: true }, after: { pwTemp: false } });
  });

  it('스키마: 전후 값 jsonb(null 허용) · 기본 키 (id, at)', () => {
    const cfg = getTableConfig(auditEvents);
    const col = (n: string) => cfg.columns.find((c) => c.name === n)!;
    expect(cfg.schema).toBe('audit');
    expect([col('before').getSQLType(), col('before').notNull]).toEqual(['jsonb', false]);
    expect([col('after').getSQLType(), col('after').notNull]).toEqual(['jsonb', false]);
    expect(cfg.primaryKeys.map((pk) => pk.columns.map((c) => c.name))).toEqual([['id', 'at']]);
    expect(col('id').primary).toBe(false);
  });
});

// 리뷰 TP103b-03 — 저장 경계(auditRow · insertAudit)에서 깊이 상관없이 민감 칸을 가린다(auditDiff를 거치지 않은 직접 입력도)
describe('저장 경계 민감 칸 가림 — auditRow', () => {
  const actor = { id: 'admin', name: '관리자' };

  it('만들기(before null): 중첩 객체 · 배열 안 객체의 민감 칸을 가린다', () => {
    const row = auditRow({
      act: '사용자 만들기', actor, before: null,
      after: { id: 'kim', auth: { pwHash: '$argon2id$v=19$abc', pwTemp: true }, sessions: [{ id: 's1', token: 'tok-1' }] },
    });
    expect(row.before).toBeNull();
    expect(row.after).toEqual({ id: 'kim', auth: { pwHash: AUDIT_REDACTED, pwTemp: true }, sessions: [{ id: 's1', token: AUDIT_REDACTED }] });
  });

  it('수정: before · after 둘 다 가린다', () => {
    const row = auditRow({ act: '비밀번호 변경', actor, before: { auth: { pwHash: 'h1' } }, after: { auth: { pwHash: 'h2' } } });
    expect([row.before, row.after]).toEqual([{ auth: { pwHash: AUDIT_REDACTED } }, { auth: { pwHash: AUDIT_REDACTED } }]);
  });

  it('지우기(after null): before를 가린다', () => {
    const row = auditRow({ act: '키 지우기', actor, before: { keys: [{ name: 'ci', secret: 's-1' }] }, after: null });
    expect([row.before, row.after]).toEqual([{ keys: [{ name: 'ci', secret: AUDIT_REDACTED }] }, null]);
  });

  it('auditDiff를 거치지 않은 직접 입력 · 키 변형(대소문자 · _ · -, 접미)도 가리고 입력은 바꾸지 않는다', () => {
    const after = {
      PW_HASH: 'a', Password: 'b', password_hash: 'c', accessToken: 'd', 'client-secret': 'e',
      deep: [[{ Refresh_Token: 'f', keep: 'g' }]], pwTemp: false, tokenExpiresAt: '2026-12-31',
    };
    const copy = structuredClone(after);
    expect(auditRow({ act: '직접', actor: null, after }).after).toEqual({
      PW_HASH: AUDIT_REDACTED, Password: AUDIT_REDACTED, password_hash: AUDIT_REDACTED, accessToken: AUDIT_REDACTED,
      'client-secret': AUDIT_REDACTED, deep: [[{ Refresh_Token: AUDIT_REDACTED, keep: 'g' }]], pwTemp: false, tokenExpiresAt: '2026-12-31',
    });
    expect(after).toEqual(copy);
  });

  it('db의 민감 칸 판정 · 가림은 @neodb/domain과 같다(목록 · 키 · 깊은 값)', () => {
    expect(AUDIT_REDACTED).toBe(domain.AUDIT_REDACTED);
    expect(AUDIT_SECRET_KEYS).toEqual(domain.AUDIT_REDACT_KEYS);
    for (const k of ['pwHash', 'PW_HASH', 'pw-hash', 'passwordHash', 'newPassword', 'accessToken', 'clientSecret', 'pwTemp', 'secretary', 'hash', 'tokenAt']) {
      expect(isAuditSecretKey(k), k).toBe(domain.isAuditSecretKey(k));
    }
    const v = { a: { token: 'x', b: [{ Secret: 'y' }, 1, null] }, password: { x: 1 }, n: 'ok' };
    expect(redactAuditJson(v)).toEqual(domain.auditRedact(v));
  });
});
