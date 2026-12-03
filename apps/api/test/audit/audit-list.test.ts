import 'reflect-metadata';
import { HttpException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import type { Actor, Role } from '@neodb/domain';
import { baseCtx } from '../../src/auth/guards.js';
import {
  ACT_KIND,
  AUDIT_LIST_KINDS,
  PURGE_ACT,
  actsOfKind,
  auditorVisibleAct,
  kindOfAct,
} from '../../src/audit/kinds.js';
import {
  AUDIT_LIST_LIMIT_DEFAULT,
  AUDIT_LIST_LIMIT_MAX,
  AUDIT_Q_MAX,
  decodeAuditCursor,
  encodeAuditCursor,
  escapeLike,
  parseAuditListQuery,
  periodRange,
  searchWords,
} from '../../src/audit/query.js';
import { auditViewScope } from '../../src/audit/scope.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';

// T-P1-06 감사 조회 API — 질의 해석 · 종류 대응 · 감리 범위 판정(순수 함수)과 서비스 재검사.
// 통합(실제 파티션 표 · neodb_app 계정)은 test/integration/audit-events.test.ts.

/** HttpException → 상태 · 본문 */
function caught(fn: () => unknown): { status: number; body: { code: string; message: string; field?: string } } {
  try {
    fn();
  } catch (e) {
    if (e instanceof HttpException) return { status: e.getStatus(), body: e.getResponse() as never };
    throw e;
  }
  throw new Error('예외가 나지 않았습니다');
}

describe('질의 해석 — 거부 경로(400 VALIDATION_MALFORMED)', () => {
  it('기본값: 기간 30일 · 종류 없음 · 검색 없음 · 커서 없음 · limit 50', () => {
    expect(parseAuditListQuery({})).toEqual({ period: '30', kind: null, words: [], cursor: null, limit: AUDIT_LIST_LIMIT_DEFAULT });
    expect(AUDIT_LIST_LIMIT_DEFAULT).toBe(50);
  });

  it('기간은 30 · 365 · all 만 — 그 밖(0 · 7 · 빈 값 아닌 글자)은 400 field period', () => {
    expect(parseAuditListQuery({ period: '365' }).period).toBe('365');
    expect(parseAuditListQuery({ period: 'all' }).period).toBe('all');
    for (const bad of ['0', '7', 'ALL', ' 30', ['30', '365']]) {
      const r = caught(() => parseAuditListQuery({ period: bad }));
      expect(r.status).toBe(400);
      expect(r.body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'period' });
    }
  });

  it('알 수 없는 kind는 400 field kind — 목업 칩 7개(self · purge · appr · role · set · dict · model)만 받는다', () => {
    expect(AUDIT_LIST_KINDS).toEqual(['self', 'purge', 'appr', 'role', 'set', 'dict', 'model']);
    for (const k of AUDIT_LIST_KINDS) expect(parseAuditListQuery({ kind: k }).kind).toBe(k);
    expect(parseAuditListQuery({ kind: '' }).kind).toBeNull();
    for (const bad of ['login', 'ROLE', 'role ', 'constructor', '__proto__']) {
      const r = caught(() => parseAuditListQuery({ kind: bad }));
      expect(r.status).toBe(400);
      expect(r.body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'kind' });
    }
  });

  it('limit 상한 200 — 201 · 0 · 음수 · 소수 · 글자는 400 field limit', () => {
    expect(AUDIT_LIST_LIMIT_MAX).toBe(200);
    expect(parseAuditListQuery({ limit: '200' }).limit).toBe(200);
    expect(parseAuditListQuery({ limit: '1' }).limit).toBe(1);
    for (const bad of ['201', '0', '-1', '1.5', 'abc', '', '1e2', '00050000']) {
      const r = caught(() => parseAuditListQuery({ limit: bad }));
      expect(r.status).toBe(400);
      expect(r.body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'limit' });
    }
  });

  it('검색어 — 앞뒤 공백 제거 · 소문자 · 전각 → 반각 · 단어로 나눔, 상한(100자) 넘으면 400 field q', () => {
    expect(parseAuditListQuery({ q: '  로그인  ' }).words).toEqual(['로그인']);
    expect(parseAuditListQuery({ q: '   ' }).words).toEqual([]);
    expect(searchWords('ＴＡＤＭ　실패')).toEqual(['tadm', '실패']);
    expect(parseAuditListQuery({ q: 'a'.repeat(AUDIT_Q_MAX) }).words).toEqual(['a'.repeat(AUDIT_Q_MAX)]);
    const r = caught(() => parseAuditListQuery({ q: 'a'.repeat(AUDIT_Q_MAX + 1) }));
    expect(r.status).toBe(400);
    expect(r.body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'q' });
    expect(AUDIT_Q_MAX).toBe(100);
  });

  it('LIKE 특수 문자(% _ \\)는 글자 그대로 찾게 이스케이프한다', () => {
    expect(escapeLike('100%')).toBe('100\\%');
    expect(escapeLike('a_b')).toBe('a\\_b');
    expect(escapeLike('c:\\x')).toBe('c:\\\\x');
    expect(escapeLike('%_\\')).toBe('\\%\\_\\\\');
    expect(escapeLike('보통')).toBe('보통');
  });
});

describe('커서 — 불투명 문자열(at · id), 깨진 값 · 위조는 400', () => {
  const at = '2026-12-01T03:04:05.123456Z';

  it('만든 커서를 다시 읽으면 같은 위치', () => {
    const c = encodeAuditCursor({ at, id: '42' });
    expect(c).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeAuditCursor(c)).toEqual({ at, id: '42' });
    expect(parseAuditListQuery({ cursor: c }).cursor).toEqual({ at, id: '42' });
  });

  it('깨진 값(base64 아님 · JSON 아님 · 모양 다름 · 날짜 아님 · 없는 날 · id 숫자 아님 · 덧붙인 칸 · 너무 긺)은 400 field cursor', () => {
    const b = (v: unknown) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');
    const bads = [
      '!!!', 'abc', b('not json'), b([at, '1']), b({ at }), b({ at, id: 1 }), b({ at, id: 'x1' }), b({ at: 'yesterday', id: '1' }),
      b({ at: '2026-02-30T00:00:00.000000Z', id: '1' }), b({ at: '2026-12-01T03:04:05Z', id: '1' }), b({ at, id: '1', extra: true }),
      b({ at, id: '1'.repeat(19) }), `${encodeAuditCursor({ at, id: '1' })}=`, 'A'.repeat(300),
    ];
    for (const bad of bads) {
      const r = caught(() => parseAuditListQuery({ cursor: bad }));
      expect(r.status, bad).toBe(400);
      expect(r.body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'cursor' });
    }
  });
});

describe('기간 범위 — 서버 시각 기준', () => {
  const now = new Date('2026-12-15T12:00:00.000Z');
  it('30일 · 365일은 [now − n일, now + 허용 오차), 전체는 아래 경계 없음', () => {
    const r30 = periodRange('30', now);
    expect(r30.from?.toISOString()).toBe('2026-11-15T12:00:00.000Z');
    expect(r30.to.getTime()).toBeGreaterThan(now.getTime());
    expect(r30.to.getTime() - now.getTime()).toBeLessThanOrEqual(5 * 60_000);
    expect(periodRange('365', now).from?.toISOString()).toBe('2025-12-15T12:00:00.000Z');
    expect(periodRange('all', now).from).toBeNull();
  });
});

describe('act → 종류(kind 칩) 대응 — apps/api 한 곳', () => {
  // 지금 감사를 쓰는 곳(grep 'audit.write' · 'insert(auditEvents)'): auth.controller.ts 로그인 · 로그인 실패 · 로그인 잠김 · 비밀번호 변경,
  // packages/db seed.ts 최초 관리자 발급, test-accounts.ts 시험 계정 재생성
  const RECORDED_ACTS = ['로그인', '로그인 실패', '로그인 잠김', '비밀번호 변경', '최초 관리자 발급', '시험 계정 재생성'];

  it('지금 기록되는 act는 빠짐없이 종류가 있다(계정 · 인증 = 역할·권한)', () => {
    for (const act of RECORDED_ACTS) expect(kindOfAct(act), act).toBe('role');
  });

  it('표의 종류는 모두 목업 칩 값이고, 영구 삭제는 표에 없다(목록에서 빠짐 — purge는 영구 삭제 기록 표가 생기면)', () => {
    for (const k of Object.values(ACT_KIND)) expect(AUDIT_LIST_KINDS).toContain(k);
    expect(Object.keys(ACT_KIND)).not.toContain(PURGE_ACT);
    expect(actsOfKind('purge')).toEqual([]);
    expect(actsOfKind('role')).toEqual(expect.arrayContaining(RECORDED_ACTS));
  });

  it('대응 없는 act는 종류 없음(null — 전체에서만 보인다)', () => {
    expect(kindOfAct('새로 생긴 기록')).toBeNull();
    expect(kindOfAct('constructor')).toBeNull();
    expect(kindOfAct('toString')).toBeNull();
  });

  it('감리 범위 act — 목업 audOnly /^내려받기|공표|사전 반영/와 같다', () => {
    const mock = (a: string) => /^내려받기|공표|사전 반영/.test(a);
    for (const a of ['내려받기', '내려받기 · DDL', '공표', '제정 3차 공표', '사전 반영', '용어 사전 반영', '로그인', '설정 변경', '역할 부여', '영구 삭제', 'DDL 내려받기']) {
      expect(auditorVisibleAct(a), a).toBe(mock(a));
    }
  });
});

describe('[R-15] 감사 로그 보기 범위 — 역할별(@neodb/rules canUser)', () => {
  const actor = (roles: Role[], extra: Partial<Actor> = {}): Actor => ({ id: 'u', name: 'u', roles, systems: ['ERP'], status: 'active', ...extra });
  const ctx = baseCtx();

  it('[R-15] DA · Admin · 기관 담당자는 전체, 감리는 좁은 범위, 모델러 · 조회만은 없음', () => {
    expect(auditViewScope(ctx, actor(['da']))).toBe('all');
    expect(auditViewScope(ctx, actor(['admin']))).toBe('all');
    expect(auditViewScope(ctx, actor(['owner']))).toBe('all');
    expect(auditViewScope(ctx, actor(['auditor'], { kind: 'aud', until: '2999-12-31' }))).toBe('auditor');
    expect(auditViewScope(ctx, actor(['modeler']))).toBe('none');
    expect(auditViewScope(ctx, actor(['biz']))).toBe('none');
    expect(auditViewScope(ctx, actor([]))).toBe('none');
  });

  it('여러 역할(감리 + DA 등)은 넓은 쪽 — 감리 아닌 역할이 audit.view를 주면 전체', () => {
    expect(auditViewScope(ctx, actor(['auditor', 'da']))).toBe('all');
    expect(auditViewScope(ctx, actor(['auditor', 'owner']))).toBe('all');
    expect(auditViewScope(ctx, actor(['auditor', 'modeler'], { until: '2999-12-31' }))).toBe('auditor');
  });

  it('사용 중지 · 기한 지난 계정은 역할이 있어도 없음', () => {
    expect(auditViewScope(ctx, actor(['da'], { status: 'stopped' }))).toBe('none');
    expect(auditViewScope(ctx, actor(['auditor'], { until: '2000-01-01' }))).toBe('none');
  });
});

describe('서비스 재검사 — 가드를 지나도 서비스가 다시 본다', () => {
  // DB 핸들은 쓰이면 안 된다 — 권한 판정이 질의보다 먼저인지 본다
  const noDb = new Proxy({}, { get: () => { throw new Error('권한 없는 요청이 DB에 닿았습니다'); } });
  const svc = new AuditLogService(noDb as never);

  it('audit.view가 없으면 403 FORBIDDEN(DB에 닿지 않음)', async () => {
    const me: Actor = { id: 'tmod', name: '시험 모델러', roles: ['modeler'], systems: ['ERP'], status: 'active' };
    const err = await svc.list(me, parseAuditListQuery({})).then(() => null, (e: unknown) => e);
    expect(err).toBeInstanceOf(HttpException);
    expect((err as HttpException).getStatus()).toBe(403);
    expect((err as HttpException).getResponse()).toMatchObject({ code: 'FORBIDDEN' });
    expect(((err as HttpException).getResponse() as { message: string }).message).toContain('감사 로그');
  });
});
