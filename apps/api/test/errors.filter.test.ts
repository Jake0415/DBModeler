import 'reflect-metadata';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BadRequestException, Logger, NotFoundException, PayloadTooLargeException } from '@nestjs/common';
import { DrizzleQueryError } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';
import { DDL_LIMITS, apiError, isErrorCode } from '@neodb/domain';
import { DomainErrorFilter, toDomainError } from '../src/common/error.filter.js';
import { DDL_BODY_LIMIT, DDL_PASTE_NAME } from '../src/model-imports/ddl-body.js';
import { AppError, fail } from '../src/common/errors.js';

// T-P1-F138 — 전역 예외 필터(표 16 · 17)와 오류 만들기 한 곳(AppError · fail)
describe('toDomainError — 어떤 예외든 domain 오류 응답 하나로', () => {
  it('AppError는 상태 · 본문 그대로', () => {
    const e = fail('AUTH_PASSWORD_WEAK', { problems: '공백 불가' }, { field: 'next', detail: { rules: ['whitespace'] } });
    expect(toDomainError(e)).toEqual({ status: 400, body: apiError('AUTH_PASSWORD_WEAK', { problems: '공백 불가' }, { field: 'next', detail: { rules: ['whitespace'] } }) });
  });

  it('Nest 404 · 400 · Fastify 본문 해석 오류(statusCode)는 상태에 맞는 domain 코드', () => {
    expect(toDomainError(new NotFoundException('Cannot GET /x'))).toEqual({ status: 404, body: apiError('NOT_FOUND') });
    expect(toDomainError(new BadRequestException('Unexpected token'))).toEqual({ status: 400, body: apiError('VALIDATION_MALFORMED') });
    const fst = Object.assign(new Error("Body is not valid JSON but content-type is set to 'application/json'"), { code: 'FST_ERR_CTP_INVALID_JSON', statusCode: 400 });
    expect(toDomainError(fst)).toEqual({ status: 400, body: apiError('VALIDATION_MALFORMED') });
  });

  it('413 · 415는 상태 그대로 + VALIDATION_MALFORMED + detail.reason(판정 ④)', () => {
    expect(toDomainError(new PayloadTooLargeException())).toEqual({ status: 413, body: apiError('VALIDATION_MALFORMED', undefined, { detail: { reason: 'body_too_large' } }) });
    const media = Object.assign(new Error('Unsupported Media Type: application/xml'), { code: 'FST_ERR_CTP_INVALID_MEDIA_TYPE', statusCode: 415 });
    expect(toDomainError(media)).toEqual({ status: 415, body: apiError('VALIDATION_MALFORMED', undefined, { detail: { reason: 'unsupported_media_type' } }) });
  });

  it('DDL 올리기 경로의 본문 한도 413은 계약 코드 VALIDATION_FILE_TOO_LARGE(field sql · maxBytes), 다른 경로는 그대로', () => {
    const big = Object.assign(new Error('Request body is too large'), { code: 'FST_ERR_CTP_BODY_TOO_LARGE', statusCode: 413 });
    expect(toDomainError(big, undefined, { path: '/api/v1/systems/ERP/model-imports/ddl' })).toEqual({
      status: 413, body: apiError('VALIDATION_FILE_TOO_LARGE', { file: DDL_PASTE_NAME }, { field: 'sql', detail: { maxBytes: DDL_LIMITS.maxBytes } }),
    });
    expect(toDomainError(big, undefined, { path: '/api/v1/systems/ERP/model-imports' }).body.code).toBe('VALIDATION_MALFORMED');
    expect(toDomainError(big, undefined, { path: '/api/v1/systems/ERP/model-imports/ddl/x' }).body.code).toBe('VALIDATION_MALFORMED');
  });

  it('DDL 본문 한도는 sql 상한의 JSON 이스케이프 최악(제어 문자 \\u00XX = 6배) + 다른 칸 여유', () => {
    expect(DDL_BODY_LIMIT).toBeGreaterThanOrEqual(DDL_LIMITS.maxBytes * 6 + 64 * 1024);
  });

  it('처리하지 못한 예외는 500 SERVER_INTERNAL — 원인은 로그에만, 본문에 없다', () => {
    const log = { error: vi.fn() };
    const r = toDomainError(new Error('select * from secret_table at C:/srv/app.js'), log);
    expect(r).toEqual({ status: 500, body: apiError('SERVER_INTERNAL') });
    expect(JSON.stringify(r.body)).not.toMatch(/secret_table|C:\//);
    // 로그에는 허용한 메타데이터만(TPF138-03) — 메시지 원문(SQL · 경로)은 남기지 않는다
    expect(String(log.error.mock.calls[0]![0])).toContain('name=Error');
    expect(String(log.error.mock.calls[0]![0])).not.toMatch(/secret_table|C:\//);
    // Error가 아닌 값 · 5xx 상태를 가진 값도 500
    expect(toDomainError('boom', log).body).toEqual(apiError('SERVER_INTERNAL'));
    expect(toDomainError({ statusCode: 502 }).status).toBe(500);
  });
});

describe('[TPF138-03] 500 로그 — 허용한 메타데이터(오류 이름 · SQLSTATE · 요청 id · 경로)만, 바인딩 값 · SQL 원문 · cause 메시지는 없다', () => {
  const SECRET = '$argon2id$v=19$m=19456,t=2,p=1$c2VjcmV0LXNhbHQ$SECRETHASHVALUE';
  const pgErr = () => Object.assign(new Error(`duplicate key value violates unique constraint — Key (pw_hash)=(${SECRET}) already exists`), {
    code: '23505', detail: `Key (pw_hash)=(${SECRET}) already exists.`, where: `params ${SECRET}`,
  });
  const drizzleErr = () => new DrizzleQueryError('update "iam"."users" set "pw_hash" = $1 where "id" = $2', [SECRET, 'user-1'], pgErr());
  const lines = (calls: unknown[][]) => calls.map((c) => c.map(String).join(' ')).join('\n');

  it('바인딩 값을 가진 DrizzleQueryError — 로그 한 줄에 이름 · SQLSTATE · 요청 id · 경로만 있다', () => {
    const log = { error: vi.fn() };
    const r = toDomainError(drizzleErr(), log, { reqId: 'req-7', path: '/api/v1/auth/password' });
    expect(r).toEqual({ status: 500, body: { ...apiError('SERVER_INTERNAL'), requestId: 'req-7' } }); // 5xx 본문의 요청 ID(T-P1-16f)
    expect(log.error).toHaveBeenCalledTimes(1);
    const line = lines(log.error.mock.calls);
    expect(line).toContain('DrizzleQueryError');
    expect(line).toContain('23505');
    expect(line).toContain('req-7');
    expect(line).toContain('/api/v1/auth/password');
    expect(line).not.toContain('SECRETHASHVALUE');
    expect(line).not.toMatch(/pw_hash|update|Failed query|user-1|params/);
  });

  it('cause가 여러 겹이어도 SQLSTATE만 꺼낸다 · SQLSTATE 모양이 아닌 code(ECONNREFUSED 등)는 이름만', () => {
    const log = { error: vi.fn() };
    toDomainError(new Error('outer', { cause: drizzleErr() }), log);
    const line = lines(log.error.mock.calls);
    expect(line).toContain('sqlstate=23505');
    expect(line).not.toMatch(/SECRETHASHVALUE|outer/);
    log.error.mockClear();
    toDomainError(Object.assign(new Error(`connect ECONNREFUSED ${SECRET}`), { code: 'ECONNREFUSED' }), log);
    expect(lines(log.error.mock.calls)).not.toMatch(/SECRETHASHVALUE|sqlstate/);
  });

  it('DomainErrorFilter — 요청 id와 질의 문자열을 뺀 경로를 넘긴다(질의 원문은 로그에 없다)', () => {
    const spy = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    try {
      const send = vi.fn();
      const reply = { sent: false, status: vi.fn(() => ({ send })) };
      const host = { switchToHttp: () => ({ getResponse: () => reply, getRequest: () => ({ id: 'req-9', url: `/api/v1/auth/login?token=${SECRET}` }) }) } as never;
      new DomainErrorFilter().catch(drizzleErr(), host);
      expect(reply.status).toHaveBeenCalledWith(500);
      const line = lines(spy.mock.calls);
      expect(line).toContain('req-9');
      expect(line).toContain('/api/v1/auth/login');
      expect(line).not.toMatch(/SECRETHASHVALUE|token=/);
    } finally { spy.mockRestore(); }
  });
});

describe('DomainErrorFilter — 응답을 한 번만 보낸다', () => {
  const hostOf = (reply: object) => ({ switchToHttp: () => ({ getResponse: () => reply }) }) as never;
  it('보내지 않은 응답이면 상태 · 본문을 보낸다', () => {
    const send = vi.fn();
    const reply = { sent: false, status: vi.fn(() => ({ send })) };
    new DomainErrorFilter().catch(new NotFoundException(), hostOf(reply));
    expect(reply.status).toHaveBeenCalledWith(404);
    expect(send).toHaveBeenCalledWith(apiError('NOT_FOUND'));
  });
  it('이미 보낸 응답이면 아무것도 하지 않는다', () => {
    const reply = { sent: true, status: vi.fn() };
    new DomainErrorFilter().catch(fail('NOT_FOUND'), hostOf(reply));
    expect(reply.status).not.toHaveBeenCalled();
  });
});

describe('소스 검사 — apps/api/src에 domain이 아닌 오류 code가 없다(F-138 전수)', () => {
  const src = fileURLToPath(new URL('../src/', import.meta.url));
  const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') ? [p] : [];
  });

  it('AppError · fail의 code 자리와 code: 문자열 리터럴은 모두 domain 코드다(소문자 0)', () => {
    const bad: string[] = [];
    for (const f of files(src)) {
      const text = readFileSync(f, 'utf8');
      const patterns = [/new AppError\([^,]+,\s*'([^']+)'/g, /\bfail\(\s*'([^']+)'/g, /\bcode:\s*'([^']+)'/g];
      for (const re of patterns) {
        for (const m of text.matchAll(re)) if (!isErrorCode(m[1]!)) bad.push(`${f.slice(src.length)}: ${m[0]}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('옛 도우미(denied · unauth · bad)는 없다 — AppError의 code 칸은 ErrorCode 타입이다', () => {
    const text = readFileSync(join(src, 'common', 'errors.ts'), 'utf8');
    expect(text).not.toMatch(/export const (denied|unauth|bad)\b/);
    expect(text).toMatch(/constructor\(status: number, code: ErrorCode,/);
    expect(new AppError(403, 'FORBIDDEN', 'x').getResponse()).toEqual({ code: 'FORBIDDEN', message: 'x' });
  });
});

// T-P1-F138 수정 2 — TPF138-08: 오류 이름은 알려진 유형만 고정 이름으로, 나머지는 Error(사용자 정의 예외 · cause 이름에 값이 섞일 수 있다)
describe('[TPF138-08] 500 로그의 오류 이름 — 알려진 유형만 그 이름, 나머지는 Error', () => {
  const SECRET = 'pw=Hunter2!secret';
  const lineOf = (err: unknown) => { const log = { error: vi.fn() }; toDomainError(err, log); return log.error.mock.calls.map((c) => c.map(String).join(' ')).join('\n'); };

  it('[TPF138-08] 이름에 비밀 문자열을 넣은 사용자 정의 오류 · cause — 로그에 그 문자열이 없고 Error로 남는다', () => {
    class Leaky extends Error { override name = `LeakyError(${SECRET})`; }
    const Dyn = { [`Dyn_${SECRET.replace(/\W/g, '_')}`]: class extends Error {} };
    const DynClass = Object.values(Dyn)[0]!;
    const named = Object.assign(new Error('x'), { name: SECRET });
    for (const err of [new Leaky('m'), new DynClass('m'), named, new Error('outer', { cause: new Leaky('inner') }), new TypeError('t', { cause: named })]) {
      const line = lineOf(err);
      expect(line).not.toContain('Hunter2');
      expect(line).not.toMatch(/Leaky|Dyn_/);
      expect(line).toMatch(/^500 name=(Error|TypeError)(<Error)*$/);
    }
  });

  it('[TPF138-08] 알려진 유형(내장 오류 · DrizzleQueryError · pg 오류)은 고정 이름 그대로', () => {
    expect(lineOf(new TypeError('a'))).toBe('500 name=TypeError');
    expect(lineOf(new RangeError('a', { cause: new SyntaxError('b') }))).toBe('500 name=RangeError<SyntaxError');
    expect(lineOf(new DrizzleQueryError('select 1', [SECRET], Object.assign(new Error('e'), { name: 'DatabaseError', code: '23505' })))).toBe('500 name=DrizzleQueryError<DatabaseError sqlstate=23505');
    expect(lineOf('문자열')).toBe('500 name=string');
  });
});
