import 'reflect-metadata';
import { Controller, Get, HttpException, Module, Post } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Actor } from '@neodb/domain';
import { AppModule } from '../src/app.module.js';
import { AuditController } from '../src/auth/auth.controller.js';
import { AppGuard, Can, Public, PwChangeAllowed } from '../src/auth/guards.js';
import { SessionOnly, readPermMeta } from '../src/auth/perm-meta.js';
import { buildOpenApiDocument } from '../src/openapi/document.js';
import { SCHEMAS } from '../src/openapi/schemas.js';
import { collectRoutes, compareRegistered, comparePerms, configureApp, controllersOf, registeredRoutes, type RegisteredRoute } from '../src/openapi/routes.js';

// T-P1-02b 수정 1 — [TP102b-01] 가드와 내보내기가 같은 읽기 함수 · [TP102b-02] Nest가 실제 등록한 라우트로 대조 · [TP102b-03] 감사 목록 id 문자열. 추적 ID: 없음
type Doc = { paths: Record<string, Record<string, Record<string, unknown>>> };

/** 시험용 가짜 컨트롤러 — 시험 파일은 tsconfig 밖이라 데코레이터 문법 대신 Reflect.decorate로 붙인다 */
function decorateMethods(target: { prototype: object }, handlers: Record<string, MethodDecorator[]>) {
  for (const [name, decorators] of Object.entries(handlers)) {
    Object.defineProperty(target.prototype, name, { value: function handler() {}, writable: true, configurable: true });
    const desc = Object.getOwnPropertyDescriptor(target.prototype, name)!;
    Object.defineProperty(target.prototype, name, (Reflect.decorate(decorators, target.prototype, name, desc) as PropertyDescriptor | undefined) ?? desc);
  }
}
function fakeController(path: string, handlers: Record<string, MethodDecorator[]>): new () => object {
  class Fake {}
  decorateMethods(Fake, handlers);
  Reflect.decorate([Controller(path) as ClassDecorator], Fake);
  return Fake;
}
function fakeModule(controllers: unknown[]): new () => object {
  class FakeModule {}
  Reflect.decorate([Module({ controllers: controllers as never }) as ClassDecorator], FakeModule);
  return FakeModule;
}

const actor = { id: 'u1', name: '시험', roles: [], systems: [], status: 'active' } as unknown as Actor;
type Sess = { actor: Actor; pwChangeOnly: boolean; sessionId: string } | null;
/** 가드 판정 — 통과면 true, 막으면 상태 코드 */
async function guardRun(handler: unknown, controller: unknown, method: string, session: Sess, reflector = new Reflector()) {
  const guard = new AppGuard(reflector, { resolve: async () => session } as never);
  const req = { method, headers: {}, cookies: { neodb_sid: 't' } };
  const ctx = { switchToHttp: () => ({ getRequest: () => req }), getHandler: () => handler, getClass: () => controller } as never;
  try { return await guard.canActivate(ctx); } catch (e) { return (e as HttpException).getStatus(); }
}

describe('[TP102b-01] 가드와 내보내기가 같은 읽기 함수(readPermMeta)', () => {
  /** 읽은 메타데이터 키를 순서대로 적는 Reflector — 가드와 readPermMeta가 같은 키를 같은 순서로 읽는지 본다 */
  class KeyLog extends Reflector {
    keys: string[] = [];
    override getAllAndOverride<T>(key: unknown, targets: never): T {
      this.keys.push(String(key));
      return super.getAllAndOverride(key as never, targets) as T;
    }
  }

  it('가드는 readPermMeta가 읽는 키를 같은 순서로 그대로 읽는다(가드만 다른 키를 읽으면 실패)', async () => {
    const C = fakeController('k', { a: [Can('audit.view'), Get('a')], b: [SessionOnly(), Get('b')], c: [Public(), Post('c')], d: [Get('d')] });
    for (const name of ['a', 'b', 'c', 'd']) {
      const handler = (C.prototype as Record<string, unknown>)[name];
      const viaMeta = new KeyLog();
      readPermMeta(viaMeta, [handler as never, C as never]);
      const viaGuard = new KeyLog();
      await guardRun(handler, C, 'GET', { actor, pwChangeOnly: false, sessionId: 's' }, viaGuard);
      expect(viaGuard.keys, name).toEqual(viaMeta.keys);
    }
  });

  describe('가드 판정은 지금과 같다 — 표시 조합별', () => {
    const C = fakeController('g', {
      pub: [Public(), Post('pub')],
      pubCan: [Public(), Can('audit.view'), Get('pubCan')], // 공개가 앞선다
      can: [Can('audit.view'), Get('can')],
      canPw: [PwChangeAllowed(), Can('audit.view'), Get('canPw')],
      sess: [SessionOnly(), Get('sess')],
      sessPw: [PwChangeAllowed(), SessionOnly(), Post('sessPw')],
      sessCan: [SessionOnly(), Can('dict.view'), Get('sessCan')], // 권한 id가 세션 표시보다 앞선다(dict.view는 누구나)
      none: [Get('none')], // 권한 표시 빠짐 — 가드는 세션만 확인한다
    });
    const h = (n: string) => (C.prototype as Record<string, unknown>)[n];
    const live: Sess = { actor, pwChangeOnly: false, sessionId: 's' };
    const pwOnly: Sess = { actor, pwChangeOnly: true, sessionId: 's' };
    // [세션 없음, 권한 없는 세션, 변경 전용 세션]
    const cases: Record<string, [true | number, true | number, true | number]> = {
      pub: [true, true, true],
      pubCan: [true, true, true],
      can: [401, 403, 403],
      canPw: [401, 403, 403],
      sess: [401, true, 403],
      sessPw: [401, true, true],
      sessCan: [401, true, 403],
      none: [401, true, 403],
    };
    for (const [name, [noSess, plain, pw]] of Object.entries(cases)) {
      it(`${name}: 세션 없음 ${noSess} · 권한 없는 세션 ${plain} · 변경 전용 세션 ${pw}`, async () => {
        expect(await guardRun(h(name), C, 'GET', null)).toBe(noSess);
        expect(await guardRun(h(name), C, 'GET', live)).toBe(plain);
        expect(await guardRun(h(name), C, 'GET', pwOnly)).toBe(pw);
      });
    }
    it('권한 id가 있는 역할이면 통과(admin → audit.view)', async () => {
      const admin = { ...actor, roles: ['admin'] } as unknown as Actor;
      expect(await guardRun(h('can'), C, 'GET', { actor: admin, pwChangeOnly: false, sessionId: 's' })).toBe(true);
    });
  });

  it('@SessionOnly 누락 = ‘권한 표시 없음’ — 가드는 세션만으로 통과시키지만(지금 동작) 대조 시험은 따로 실패시킨다', async () => {
    const C = fakeController('m', { x: [Get('x')] });
    const r = collectRoutes([C]);
    expect(r[0]!.perm).toBeUndefined();
    expect(await guardRun((C.prototype as Record<string, unknown>).x, C, 'GET', { actor, pwChangeOnly: false, sessionId: 's' })).toBe(true);
    expect(comparePerms(r, { paths: { '/api/v1/m/x': { get: {} } } })).toEqual([
      'GET /api/v1/m/x: 권한 표시 없음 — @Public · @Can · @SessionOnly 중 하나를 붙이세요(가드는 지금 세션만 확인합니다)',
    ]);
  });

  it('x-perm은 단일 값 — 권한 id 배열(05 §1-1 OR 판정)은 가드가 지원하기 전이라 문서에 배열이 있으면 다름으로 잡는다', () => {
    const C = fakeController('one', { x: [Can('audit.view'), Get()] });
    const r = collectRoutes([C]);
    expect(r[0]!.perm).toBe('audit.view');
    expect(comparePerms(r, { paths: { '/api/v1/one': { get: { 'x-perm': 'audit.view' } } } })).toEqual([]);
    expect(comparePerms(r, { paths: { '/api/v1/one': { get: { 'x-perm': ['audit.view'] } } } })).toHaveLength(1);
  });
});

describe('[TP102b-02] Nest가 Fastify에 실제 등록한 라우트 ↔ 문서 operation', () => {
  let registered: RegisteredRoute[];
  let doc: Doc;
  beforeAll(async () => {
    registered = await registeredRoutes(AppModule);
    doc = (await buildOpenApiDocument()) as Doc;
  });

  it('등록된 라우트(운영 점검 · HEAD 자동 라우트 제외 목록 밖)와 문서 operation이 하나하나 같다', () => {
    expect(registered.map((r) => `${r.method} ${r.path}`)).toEqual(expect.arrayContaining(['GET /healthz', 'HEAD /api/v1/auth/me', 'POST /api/v1/auth/login']));
    expect(compareRegistered(registered, doc)).toEqual([]);
  });

  it('Fastify에만 있는 라우트(문서에 없음)를 더하면 실패', async () => {
    const extra = await registeredRoutes(AppModule, async (app: NestFastifyApplication) => {
      await configureApp(app);
      app.getHttpAdapter().getInstance().get('/api/v1/extra', async () => ({ ok: true }));
    });
    expect(compareRegistered(extra, doc)).toEqual(['GET /api/v1/extra: Fastify에 등록됐는데 문서에 없습니다']);
  });

  it('문서에만 있는 operation(등록 안 됨)도 실패', () => {
    const d: Doc = { paths: { ...doc.paths, '/api/v1/ghost': { delete: { operationId: 'ghost' } } } };
    expect(compareRegistered(registered, d)).toEqual(['DELETE /api/v1/ghost: 문서에 있는데 Fastify에 등록되지 않았습니다']);
  });

  describe('상속 핸들러 — 부모 클래스의 @Get도 Nest는 등록한다', () => {
    class Base {}
    decorateMethods(Base, { list: [SessionOnly(), Get('items')] });
    class Child extends Base {}
    decorateMethods(Child, { one: [Can('audit.view'), Get('items/:id')] });
    Reflect.decorate([Controller('child') as ClassDecorator], Child);
    const M = fakeModule([Child]);
    let reg: RegisteredRoute[];
    let d: Doc;
    beforeAll(async () => {
      reg = await registeredRoutes(M);
      d = (await buildOpenApiDocument(M)) as Doc;
    });

    it('등록 · 문서 · 가드 메타데이터가 모두 상속 핸들러를 포함하고 서로 같다', () => {
      expect(reg.map((r) => `${r.method} ${r.path}`).sort()).toEqual(['GET /api/v1/child/items', 'GET /api/v1/child/items/{id}', 'HEAD /api/v1/child/items', 'HEAD /api/v1/child/items/{id}']);
      const routes = collectRoutes(controllersOf(M));
      expect(routes.map((r) => `${r.method} ${r.path} ${String(r.perm)}`).sort()).toEqual(['GET /api/v1/child/items @session', 'GET /api/v1/child/items/{id} audit.view']);
      expect(compareRegistered(reg, d)).toEqual([]);
      expect(comparePerms(routes, d)).toEqual([]);
    });
  });
});

describe('[TP102b-03] 감사 목록 id는 문자열(05 §1)', () => {
  it('문서 스키마 AuditEvent.id는 string', () => {
    expect(SCHEMAS.AuditEvent.properties.id).toEqual({ type: 'string' });
  });

  it('GET /api/v1/audit 응답의 id를 문자열로 직렬화한다(DB bigserial 숫자 → "42") — 나머지 칸은 그대로', async () => {
    const at = new Date('2026-12-01T00:00:00Z');
    const rows = [{ id: 42, at, actorId: 'u1', actorName: '시험', forId: null, act: '로그인', target: '', why: '', sysCode: null, kind: 'admin', result: 'ok', ip: null, before: null, after: null }];
    const chain = { select: () => chain, from: () => chain, orderBy: () => chain, limit: async () => rows };
    const got = await new AuditController(chain as never).listEvents();
    expect(got).toEqual([{ ...rows[0], id: '42' }]);
    expect(typeof JSON.parse(JSON.stringify(got))[0].id).toBe('string');
  });
});
