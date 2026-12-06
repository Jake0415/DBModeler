import 'reflect-metadata';
import { Controller, Get, Module, NotFoundException } from '@nestjs/common';
import { APP_FILTER, NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Logger } from '@nestjs/common';
import { apiError } from '@neodb/domain';
import { DomainErrorFilter, toDomainError } from '../src/common/error.filter.js';
import { fail } from '../src/common/errors.js';
import { REQUEST_ID, newRequestId, requestIdOf } from '../src/common/request-id.js';
import { configureApp } from '../src/openapi/routes.js';
import { adapterOptions } from '../src/trust-proxy.js';

// T-P1-16f — 요청 ID(인프라 03 §관측 · 설계 01 구조화 로그): 받은 X-Request-Id가 안전한 꼴이면 그대로, 아니면 새로(E-<YYYYMMDD>-<16진 8자리>)
describe('[T-P1-16f] 요청 ID 꼴 · 검사', () => {
  it('새 ID는 목업 표기와 같은 꼴 E-<YYYYMMDD>-<16진 8자리>(UTC 날짜)', () => {
    const id = newRequestId(new Date('2026-11-18T03:00:00Z'));
    expect(id).toMatch(/^E-20261118-[0-9A-F]{8}$/);
    expect(newRequestId()).not.toBe(newRequestId());
  });
  it('안전한 꼴(영숫자 · - · _, 1 ~ 64자)이면 받은 값을 그대로 쓴다 — nginx $request_id(32자 16진)도', () => {
    expect(requestIdOf('E-20261206-0A1B2C3D')).toBe('E-20261206-0A1B2C3D');
    expect(requestIdOf('9f86d081884c7d659a2feaa0c55ad015')).toBe('9f86d081884c7d659a2feaa0c55ad015');
    expect(requestIdOf('a'.repeat(64))).toBe('a'.repeat(64));
  });
  it('로그 주입 · 너무 긴 값 · 다른 글자 · 여러 값 · 빈 값은 버리고 새로 만든다', () => {
    for (const bad of ['abc\nreqId=evil', 'a b', 'a'.repeat(65), '<script>', 'id=1', '', undefined, ['a', 'b']]) {
      expect(requestIdOf(bad as string | string[] | undefined), String(bad)).toMatch(REQUEST_ID);
      expect(requestIdOf(bad as string | string[] | undefined)).toMatch(/^E-\d{8}-[0-9A-F]{8}$/);
    }
  });
});

describe('[T-P1-16f] 오류 본문의 requestId — 5xx에만', () => {
  it('처리하지 못한 예외(500)는 본문에 requestId = 요청 id, 원인은 계속 싣지 않는다', () => {
    const r = toDomainError(new Error('select * from secret'), { error: vi.fn() }, { reqId: 'E-20261206-0A1B2C3D' });
    expect(r.status).toBe(500);
    expect(r.body).toMatchObject({ code: 'SERVER_INTERNAL', requestId: 'E-20261206-0A1B2C3D' });
    expect(JSON.stringify(r.body)).not.toMatch(/secret|stack/);
  });
  it('[TP116F-01] 5xx AppError(감사 실패 500 · 준비 점검 503)도 본문 requestId + 오류 로그 reqId — 코드 · 문구는 그대로', () => {
    for (const [code, params] of [['SERVER_AUDIT_FAILED', { verb: '저장하지' }], ['SERVER_UNAVAILABLE', undefined]] as const) {
      const log = { error: vi.fn() };
      const e = fail(code, params);
      const r = toDomainError(e, log, { reqId: 'E-20261206-0A1B2C3D', path: '/readyz' });
      expect(r.status).toBeGreaterThanOrEqual(500);
      expect(r).toEqual({ status: e.getStatus(), body: { ...apiError(code, params), requestId: 'E-20261206-0A1B2C3D' } });
      expect(log.error).toHaveBeenCalledTimes(1);
      const line = String(log.error.mock.calls[0]![0]);
      expect(line).toContain('reqId=E-20261206-0A1B2C3D');
      expect(line).toContain(`code=${code}`);
      expect(line.startsWith(String(e.getStatus()))).toBe(true);
      // AppError의 원본 응답 객체는 바꾸지 않는다(다음 요청에 이전 요청 ID가 새지 않게)
      expect(e.getResponse()).not.toHaveProperty('requestId');
    }
  });
  it('[TP116F-01] 4xx AppError는 본문 · 로그 그대로', () => {
    const log = { error: vi.fn() };
    expect(toDomainError(fail('NOT_FOUND'), log, { reqId: 'E-20261206-0A1B2C3D' })).toEqual({ status: 404, body: apiError('NOT_FOUND') });
    expect(log.error).not.toHaveBeenCalled();
  });
  it('4xx 본문에는 싣지 않는다(헤더로만) — 기존 오류 계약 그대로', () => {
    expect(toDomainError(new NotFoundException(), undefined, { reqId: 'E-20261206-0A1B2C3D' }).body).not.toHaveProperty('requestId');
  });
});

// 데코레이터 문법 대신 함수로(이 저장소 vitest 변환 — auth.login.test.ts와 같은 방식)
class BoomController {
  boom(): never { throw new Error('select password from users'); }
  ok() { return { ok: true }; }
}
Controller('t')(BoomController);
for (const m of ['boom', 'ok'] as const) Get(m)(BoomController.prototype, m, Object.getOwnPropertyDescriptor(BoomController.prototype, m)!);
class BoomModule {}
Module({ controllers: [BoomController], providers: [{ provide: APP_FILTER, useClass: DomainErrorFilter }] })(BoomModule);

describe('[T-P1-16f][MS-error-7] API 조립(main.ts와 같은 adapterOptions · configureApp) — 헤더 · 로그 · 본문이 같은 값', () => {
  let app: NestFastifyApplication;
  beforeAll(async () => {
    app = await NestFactory.create<NestFastifyApplication>(BoomModule, new FastifyAdapter(adapterOptions({})), { logger: false });
    await configureApp(app);
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });
  afterAll(() => app.close());

  it('성공 응답에도 X-Request-Id — 안전한 값은 그대로 돌려준다', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/t/ok', headers: { 'x-request-id': 'abc-123_X' } });
    expect(res.statusCode).toBe(200);
    expect(res.headers['x-request-id']).toBe('abc-123_X');
  });
  it('위험한 값은 새로 만든다', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/t/ok', headers: { 'x-request-id': 'x'.repeat(80) } });
    expect(String(res.headers['x-request-id'])).toMatch(/^E-\d{8}-[0-9A-F]{8}$/);
  });
  it('500 — 본문 requestId = 응답 헤더 = 오류 로그의 reqId, 스택 · SQL 없음', async () => {
    const spy = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    try {
      const res = await app.inject({ method: 'GET', url: '/api/v1/t/boom' });
      expect(res.statusCode).toBe(500);
      const rid = String(res.headers['x-request-id']);
      expect(rid).toMatch(/^E-\d{8}-[0-9A-F]{8}$/);
      expect(res.json()).toMatchObject({ code: 'SERVER_INTERNAL', requestId: rid });
      expect(res.body).not.toMatch(/password|users|at /);
      expect(spy.mock.calls.map((c) => String(c[0])).join('\n')).toContain(`reqId=${rid}`);
    } finally { spy.mockRestore(); }
  });
  it('404 — 헤더는 있고 본문에는 requestId 없음', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/t/none' });
    expect(res.statusCode).toBe(404);
    expect(res.headers['x-request-id']).toBeTruthy();
    expect(res.json()).not.toHaveProperty('requestId');
  });
});
