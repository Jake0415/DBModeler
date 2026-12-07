import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { MetadataScanner, Reflector } from '@nestjs/core';
import { ApiHeader } from '@nestjs/swagger';
import { IDEMPOTENCY_HEADER, heartbeatMs, idempotencyConfig, idempotencyScopeCheck, idempotencySpec, storableStatus } from '../src/common/idempotency.interceptor.js';
import { AreasController, CatalogController } from '../src/catalog/catalog.controller.js';
import { buildOpenApiDocument } from '../src/openapi/document.js';
import { operationIdOf } from '../src/openapi/operation-id.js';
import { controllersOf } from '../src/openapi/routes.js';
import { AppModule } from '../src/app.module.js';

// T-P2-011 공용 멱등 키 — 적용 대상 판별(계약 머리 매개변수에서) · 설정값. 요청 흐름은 integration/idempotency.test.ts(실제 DB)
const reflector = new Reflector();

describe('적용 대상 판별 — 계약의 Idempotency-Key 머리에서(하드코딩 목록 없음)', () => {
  // 시험 파일은 데코레이터 문법을 변환하지 않는다 — 데코레이터를 함수로 직접 건다(앱 코드의 @ApiHeader와 같은 결과)
  class DummyController { create() { return null; } optional() { return null; } none() { return null; } }
  class ClassLevelController { make() { return null; } }
  const onMethod = (c: { prototype: object }, m: string, d: MethodDecorator) => d(c.prototype, m, Object.getOwnPropertyDescriptor(c.prototype, m)!);
  onMethod(DummyController, 'create', ApiHeader({ name: 'Idempotency-Key', required: true, schema: { type: 'string', maxLength: 128 } }));
  onMethod(DummyController, 'optional', ApiHeader({ name: 'idempotency-key' }));
  ApiHeader({ name: 'Xyz', required: true })(DummyController);
  ApiHeader({ name: 'Idempotency-Key', required: true })(ClassLevelController);

  it('[F-324] 핸들러 @ApiHeader(필수 · 선택 · 대소문자 무시) · 컨트롤러 @ApiHeader를 읽고, 없으면 null', () => {
    const p = DummyController.prototype;
    expect(idempotencySpec(reflector, p.create, DummyController)).toEqual({ required: true });
    expect(idempotencySpec(reflector, p.optional, DummyController)).toEqual({ required: false });
    expect(idempotencySpec(reflector, p.none, DummyController)).toBeNull();
    expect(idempotencySpec(reflector, ClassLevelController.prototype.make, ClassLevelController)).toEqual({ required: true });
  });

  it('[F-324][F-318] 앱 전체 — 판별한 operation = 내보낸 OpenAPI에서 Idempotency-Key 머리가 있는 operation(지금: 시스템 등록 · 영역 만들기)', async () => {
    const scanner = new MetadataScanner();
    const detected: string[] = [];
    for (const c of controllersOf(AppModule)) {
      const proto = c.prototype as Record<string, object>;
      for (const m of scanner.getAllMethodNames(proto)) if (idempotencySpec(reflector, proto[m]!, c)) detected.push(operationIdOf(c.name, m));
    }
    const doc = (await buildOpenApiDocument()) as { paths: Record<string, Record<string, { operationId: string; parameters?: Array<{ name: string; in: string; required?: boolean }> }>> };
    const inDoc = Object.values(doc.paths).flatMap((item) => Object.values(item))
      .filter((op) => op.parameters?.some((x) => x.in === 'header' && x.name === IDEMPOTENCY_HEADER && x.required === true))
      .map((op) => op.operationId);
    expect(detected.sort()).toEqual(inDoc.sort());
    expect(detected).toEqual(expect.arrayContaining(['catalogCreateSystem', 'areasCreate']));
  });
});

describe('대상 범위 검사 등록(TP2011-01)', () => {
  it('[TP2011-01] 대상 범위가 있는 operation(영역 만들기)은 범위 검사를 등록하고, 대상 없는 operation(시스템 등록)은 등록하지 않는다', () => {
    expect(typeof idempotencyScopeCheck(reflector, AreasController.prototype.create)).toBe('function');
    expect(idempotencyScopeCheck(reflector, CatalogController.prototype.createSystem)).toBeUndefined();
  });
});

describe('저장 · 하트비트(TP2011-02 · 04)', () => {
  it('[TP2011-04] 실제 응답 상태가 2xx일 때만 저장한다', () => {
    expect([200, 201, 204].map(storableStatus)).toEqual([true, true, true]);
    expect([199, 302, 304, 400, 409, 500].map(storableStatus)).toEqual([false, false, false, false, false, false]);
  });
  it('[TP2011-02] 하트비트 주기 = 처리 중 설정값(하한 적용)의 1/3 — 설정값 안에 세 번 갱신', () => {
    expect(heartbeatMs(60_000)).toBe(20_000);
    expect(heartbeatMs(600)).toBe(200);
    expect(heartbeatMs(10)).toBe(166); // 하한(500ms)을 적용한 1/3
  });
});

describe('설정값(05 §1 BE 설정값)', () => {
  it('[F-324] 기본 — 보관 24시간 · 처리 중 다시 차지 60초', () => {
    expect(idempotencyConfig({})).toEqual({ ttlMs: 24 * 3_600_000, staleMs: 60_000 });
  });
  it('환경 변수로 바꾼다 — 비었거나 0 이하 · 숫자가 아니면 기본값', () => {
    expect(idempotencyConfig({ IDEMPOTENCY_TTL_HOURS: '48', IDEMPOTENCY_STALE_SEC: '5' })).toEqual({ ttlMs: 48 * 3_600_000, staleMs: 5_000 });
    expect(idempotencyConfig({ IDEMPOTENCY_TTL_HOURS: '0', IDEMPOTENCY_STALE_SEC: 'abc' })).toEqual({ ttlMs: 24 * 3_600_000, staleMs: 60_000 });
    expect(idempotencyConfig({ IDEMPOTENCY_TTL_HOURS: ' ', IDEMPOTENCY_STALE_SEC: '-1' })).toEqual({ ttlMs: 24 * 3_600_000, staleMs: 60_000 });
  });
});
