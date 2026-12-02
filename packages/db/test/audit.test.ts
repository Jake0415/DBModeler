import { describe, expect, it } from 'vitest';
import {
  AUDIT_PARTITION_AHEAD_MONTHS,
  auditPartitionFor,
  auditPartitionsToEnsure,
  auditRow,
} from '../src/audit.js';
import { auditEvents } from '../src/schema.js';
import { getTableConfig } from 'drizzle-orm/pg-core';
import type { AuditWriteInput } from '../../domain/src/audit.js';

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
