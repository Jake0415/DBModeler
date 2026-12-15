import 'reflect-metadata';
import { HttpException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import type { Actor, Role } from '@neodb/domain';
import { baseCtx } from '../../src/auth/guards.js';
import {
  ACT_KIND,
  AUDIT_LIST_KINDS,
  actsOfKind,
  auditorVisibleAct,
  kindOfAct,
} from '../../src/audit/kinds.js';
import {
  AUDIT_DAY_TZ,
  AUDIT_LIST_LIMIT_DEFAULT,
  AUDIT_LIST_LIMIT_MAX,
  AUDIT_Q_MAX,
  auditFilterFingerprint,
  decodeAuditCursor,
  encodeAuditCursor,
  escapeLike,
  parseAuditListQuery,
  periodStart,
} from '../../src/audit/query.js';
import { searchNorm } from '../../src/audit/search-norm.js';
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
    expect(parseAuditListQuery({})).toEqual({ period: '30', kind: null, words: [], act: null, target: null, cursor: null, limit: AUDIT_LIST_LIMIT_DEFAULT });
    expect(AUDIT_LIST_LIMIT_DEFAULT).toBe(50);
  });

  it('[F-1529] act · target 정확 일치 — 글자 그대로(공백 · 대소문자 유지), 빈 값 · 상한 넘음 · NUL은 400, 지문에 들어가 다른 필터 커서를 거른다', () => {
    expect(parseAuditListQuery({ act: '사용자 삭제', target: ' 홍길동 (Hong) ' })).toMatchObject({ act: '사용자 삭제', target: ' 홍길동 (Hong) ' });
    for (const [k, v] of [['act', ''], ['act', 'x'.repeat(201)], ['target', 'x'.repeat(501)], ['target', 'a\u0000b']] as const) {
      expect(caught(() => parseAuditListQuery({ [k]: v })), `${k}=${v.length}`).toMatchObject({ status: 400, body: { code: 'VALIDATION_MALFORMED', field: k } });
    }
    expect(auditFilterFingerprint({ period: '30', kind: null, words: [] })).toBe(auditFilterFingerprint({ period: '30', kind: null, words: [], act: null, target: null }));
    expect(auditFilterFingerprint({ period: '30', kind: null, words: [], act: '사용자 삭제', target: null })).not.toBe(auditFilterFingerprint({ period: '30', kind: null, words: [] }));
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
    expect(searchNorm.words('ＴＡＤＭ　실패')).toEqual(['tadm', '실패']);
    expect(parseAuditListQuery({ q: 'a'.repeat(AUDIT_Q_MAX) }).words).toEqual(['a'.repeat(AUDIT_Q_MAX)]);
    const r = caught(() => parseAuditListQuery({ q: 'a'.repeat(AUDIT_Q_MAX + 1) }));
    expect(r.status).toBe(400);
    expect(r.body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'q' });
    expect(AUDIT_Q_MAX).toBe(100);
  });

  it('(TP106-05) NUL(U+0000)이 든 검색어는 400 field q — PostgreSQL text가 담지 못한다. 다른 제어 문자는 글자 그대로 · 공백 제어 문자는 단어 구분', () => {
    for (const bad of ['\u0000', 'kim\u0000', '\u0000 로그인', ' \u0000 ']) {
      const r = caught(() => parseAuditListQuery({ q: bad }));
      expect(r.status, JSON.stringify(bad)).toBe(400);
      expect(r.body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'q' });
    }
    expect(parseAuditListQuery({ q: 'a\u0001b' }).words).toEqual(['a\u0001b']);
    expect(parseAuditListQuery({ q: '야간\t점검\r\n' }).words).toEqual(['야간', '점검']);
  });

  it('LIKE 특수 문자(% _ \\)는 글자 그대로 찾게 이스케이프한다', () => {
    expect(escapeLike('100%')).toBe('100\\%');
    expect(escapeLike('a_b')).toBe('a\\_b');
    expect(escapeLike('c:\\x')).toBe('c:\\\\x');
    expect(escapeLike('%_\\')).toBe('\\%\\_\\\\');
    expect(escapeLike('보통')).toBe('보통');
  });
});

describe('커서 — 불투명 문자열(at · id · 필터 지문), 깨진 값 · 위조 · 다른 필터는 400', () => {
  const at = '2026-12-01T03:04:05.123456Z';
  /** 기본 필터(30일 · 종류 없음 · 검색 없음)의 지문 */
  const f0 = auditFilterFingerprint({ period: '30', kind: null, words: [] });
  const b = (v: unknown) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');
  const rejects = (raw: Record<string, unknown>, label: string) => {
    const r = caught(() => parseAuditListQuery(raw));
    expect(r.status, label).toBe(400);
    expect(r.body, label).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'cursor' });
  };

  it('만든 커서를 다시 읽으면 같은 위치 · 같은 지문', () => {
    const c = encodeAuditCursor({ at, id: '42', f: f0 });
    expect(c).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeAuditCursor(c)).toEqual({ at, id: '42', f: f0 });
    expect(parseAuditListQuery({ cursor: c }).cursor).toEqual({ at, id: '42', f: f0 });
  });

  it('깨진 값(base64 아님 · JSON 아님 · 모양 다름 · 날짜 아님 · 없는 날 · id 숫자 아님 · 덧붙인 칸 · 지문 없음 · 너무 긺)은 400 field cursor', () => {
    const bads = [
      '!!!', 'abc', b('not json'), b([at, '1', f0]), b({ at, f: f0 }), b({ at, id: 1, f: f0 }), b({ at, id: 'x1', f: f0 }), b({ at: 'yesterday', id: '1', f: f0 }),
      b({ at: '2026-02-30T00:00:00.000000Z', id: '1', f: f0 }), b({ at: '2026-12-01T03:04:05Z', id: '1', f: f0 }), b({ at, id: '1', f: f0, extra: true }),
      b({ at, id: '1' }), b({ at, id: '1', f: 'short' }), b({ at, id: '1', f: 7 }), `${encodeAuditCursor({ at, id: '1', f: f0 })}=`, 'A'.repeat(300),
    ];
    for (const bad of bads) rejects({ cursor: bad }, bad);
  });

  it('(TP106-01) 커서 at은 PostgreSQL timestamptz 범위 안 · 유한 · 있는 시각만 — 연도 0 · 24시 · 60분 · 60초 · 무한대는 400(DB 변환까지 가지 않는다)', () => {
    for (const bad of ['0000-01-01T00:00:00.000000Z', '0000-12-31T23:59:59.999999Z', '2026-01-01T24:00:00.000000Z', '2026-01-01T10:60:00.000000Z',
      '2026-01-01T10:00:60.000000Z', 'infinity', '-infinity', '+012026-01-01T00:00:00.000000Z', '10000-01-01T00:00:00.000000Z']) {
      rejects({ cursor: b({ at: bad, id: '1', f: f0 }) }, bad);
    }
    // 범위 끝 · 서버 시각보다 뒤(미래 시각 행이 페이지 끝에 오면 그 위치가 커서가 된다 — 서버 시각 상한은 두지 않는다)
    for (const ok of ['0001-01-01T00:00:00.000000Z', '9999-12-31T23:59:59.999999Z', '2999-06-30T12:00:00.000001Z']) {
      expect(parseAuditListQuery({ cursor: encodeAuditCursor({ at: ok, id: '1', f: f0 }) }).cursor?.at, ok).toBe(ok);
    }
  });

  it('(TP106-01 · TP106-04) 커서 id는 1 이상 PostgreSQL bigint 범위(19자리까지) — 문자열 그대로, 2^53을 넘어도 바뀌지 않는다', () => {
    for (const bad of ['0', '01', '-1', '1e3', ' 1', '9223372036854775808', '9999999999999999999', '10000000000000000000']) {
      rejects({ cursor: b({ at, id: bad, f: f0 }) }, bad);
    }
    for (const ok of ['1', '9007199254740993', '9223372036854775807', '1111111111111111111']) {
      expect(parseAuditListQuery({ cursor: encodeAuditCursor({ at, id: ok, f: f0 }) }).cursor?.id, ok).toBe(ok);
    }
  });

  it('(TP106-01) 다른 필터(기간 · 종류 · 검색어)에서 얻은 커서는 400 — 정규화가 같은 검색어(대소문자 · 전각 · 띄어쓰기)는 같은 필터', () => {
    const fk = auditFilterFingerprint({ period: '30', kind: 'role', words: ['kim'] });
    const c = encodeAuditCursor({ at, id: '7', f: fk });
    expect(parseAuditListQuery({ kind: 'role', q: 'kim', cursor: c }).cursor).toEqual({ at, id: '7', f: fk });
    expect(parseAuditListQuery({ kind: 'role', q: '  ＫＩＭ　', cursor: c }).cursor?.id).toBe('7');
    const others: [Record<string, string>, string][] = [
      [{ q: 'kim', cursor: c }, '종류 없음'], [{ kind: 'set', q: 'kim', cursor: c }, '종류 다름'], [{ kind: 'role', cursor: c }, '검색어 없음'],
      [{ kind: 'role', q: 'lee', cursor: c }, '검색어 다름'], [{ kind: 'role', q: 'kim lee', cursor: c }, '단어 더'],
      [{ period: '365', kind: 'role', q: 'kim', cursor: c }, '기간 다름'], [{ period: 'all', kind: 'role', q: 'kim', cursor: c }, '전체 기간'],
    ];
    for (const [raw, label] of others) rejects(raw, label);
    // 지문은 기간 · 종류 · 단어 나눔 · 순서까지 가른다
    expect(auditFilterFingerprint({ period: '30', kind: null, words: ['a', 'b'] })).not.toBe(auditFilterFingerprint({ period: '30', kind: null, words: ['b', 'a'] }));
    expect(auditFilterFingerprint({ period: '30', kind: null, words: ['ab'] })).not.toBe(auditFilterFingerprint({ period: '30', kind: null, words: ['a', 'b'] }));
    expect(f0).toMatch(/^[A-Za-z0-9_-]{16}$/);
  });
});

describe('기간 하한 — 한국 시간 날짜 기준 (오늘 − N일)의 0시(TP106-02 · 목업 since())', () => {
  const start = (iso: string, p: '30' | '365' | 'all' = '30') => periodStart(p, new Date(iso))?.toISOString() ?? null;

  it('기준 시간대는 상수 한 곳 — Asia/Seoul(UTC+9, 일광 절약 없음)', () => {
    expect(AUDIT_DAY_TZ).toEqual({ name: 'Asia/Seoul', offsetMs: 9 * 3_600_000 });
  });

  it('(TP106-02) 서버 시각의 시 · 분과 상관없이 경계일 0시(KST)부터 — 같은 한국 날짜 안에서는 하한이 같다', () => {
    // 2026-03-10 KST 하루 안(00:00 ~ 23:59:59.999) — 하한은 2026-02-08 00:00 KST = 2026-02-07T15:00Z
    for (const now of ['2026-03-09T15:00:00.000Z', '2026-03-10T00:00:00.000Z', '2026-03-10T12:00:00.000Z', '2026-03-10T14:59:59.999Z']) {
      expect(start(now), now).toBe('2026-02-07T15:00:00.000Z');
    }
    expect(start('2026-03-10T12:00:00.000Z', '365')).toBe('2025-03-09T15:00:00.000Z'); // 2025-03-10 00:00 KST
    expect(start('2026-03-10T12:00:00.000Z', 'all')).toBeNull();
  });

  it('(TP106-02) UTC 날짜와 한국 날짜가 다른 시각(15:30 UTC = 다음 날 00:30 KST)은 한국 날짜로 센다', () => {
    expect(start('2026-03-10T15:30:00.000Z')).toBe('2026-02-08T15:00:00.000Z'); // 오늘 = 2026-03-11 KST → 2026-02-09 00:00 KST
    expect(start('2026-03-31T20:00:00.000Z')).toBe('2026-03-01T15:00:00.000Z'); // 오늘 = 2026-04-01 KST → 2026-03-02 00:00 KST
    expect(start('2026-01-01T14:59:59.999Z', '365')).toBe('2024-12-31T15:00:00.000Z'); // 2026-01-01 KST → 2025-01-01 00:00 KST
  });

  it('목업 since()와 같은 날짜 — 오늘(한국 날짜)에서 N일 전 날짜의 0시, 그 1ms 전은 전날', () => {
    // 목업: new Date(TODAY − n × 864e5).toISOString().slice(0, 10) — 날짜를 한국 날짜로 읽은 값과 같아야 한다
    const kstDate = (d: Date) => new Date(d.getTime() + 9 * 3_600_000).toISOString().slice(0, 10);
    for (const iso of ['2026-02-28T16:00:00.000Z', '2026-12-31T23:00:00.000Z', '2028-02-29T03:00:00.000Z']) {
      const now = new Date(iso);
      for (const n of [30, 365] as const) {
        const today = new Date(`${kstDate(now)}T00:00:00.000Z`);
        const want = new Date(today.getTime() - n * 864e5).toISOString().slice(0, 10);
        const got = periodStart(String(n) as '30' | '365', now)!;
        expect(kstDate(got), `${iso} · ${n}`).toBe(want);
        expect(new Date(got.getTime() + 9 * 3_600_000).toISOString().slice(11), `${iso} · ${n} 0시`).toBe('00:00:00.000Z');
        expect(kstDate(new Date(got.getTime() - 1)), `${iso} · ${n} 전날`).not.toBe(want);
      }
    }
  });
});

describe('act → 종류(kind 칩) 대응 — apps/api 한 곳', () => {
  // 지금 감사를 쓰는 곳(grep 'audit.write' · 'insert(auditEvents)'): auth.controller.ts 로그인 · 로그인 실패 · 계정 잠김 · 비밀번호 변경,
  // packages/db seed.ts 최초 관리자 발급, test-accounts.ts 시험 계정 재생성
  const RECORDED_ACTS = ['로그인', '로그인 실패', '계정 잠김', '비밀번호 변경', '최초 관리자 발급', '시험 계정 재생성'];

  it('지금 기록되는 act는 빠짐없이 종류가 있다(계정 · 인증 = 역할·권한)', () => {
    for (const act of RECORDED_ACTS) expect(kindOfAct(act), act).toBe('role');
  });

  it('[MD-24] 표의 종류는 모두 목업 칩 값이고, 영구 삭제 = purge · 사전 공표 = dict(목업 공표 행) · 사전 변경 내역 내려받기 = set(목업 F2 기본)', () => {
    for (const k of Object.values(ACT_KIND)) expect(AUDIT_LIST_KINDS).toContain(k);
    expect(actsOfKind('purge')).toEqual(['영구 삭제']);
    expect(kindOfAct('사전 공표')).toBe('dict');
    expect(kindOfAct('내려받기 — 사전 변경 내역')).toBe('set');
    // [TPG6F11-03][BH-approvals-107] 자기 승인 = self 칩(목업 audit.html 29줄) — 결재(appr) 칩과 따로
    expect(actsOfKind('self')).toEqual(['자기 승인']);
    expect(actsOfKind('appr')).not.toContain('자기 승인');
    expect(actsOfKind('role')).toEqual(expect.arrayContaining(RECORDED_ACTS));
  });

  it('[TP4102f-02] 이름 · 부서 수정 요청 결정 · 취소 감사 = 설정(set) 칩 — 목업 audit.html 62줄 F2 기본값', () => {
    const PROFILE_ACTS = ['이름 · 부서 수정(본인 요청 승인)', '이름 · 부서 수정 요청 거절', '이름 · 부서 수정 요청 적용 안 함 — 값이 바뀜', '이름 · 부서 수정 요청 취소'];
    for (const act of PROFILE_ACTS) expect(kindOfAct(act), act).toBe('set');
    expect(actsOfKind('set')).toEqual(expect.arrayContaining(PROFILE_ACTS));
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
