import { afterEach, describe, expect, it, vi } from 'vitest';

// 리뷰 TP117-01 — API가 실제로 부르는 연결 경로(src/common/db.provider.ts의 DB 제공자) 그대로 본다. 추적 ID 없음.
// 예전에는 DATABASE_URL이 없으면 개발 DB 슈퍼유저(neodb) 기본값으로 붙어, 감사 행 수정 · 삭제 방지(I-03) 밖에서 돌 수 있었다.
// Docker가 필요 없지만 앱 소스(@neodb/db → packages/db/src)를 그대로 불러야 해서 통합 설정(별칭)에서 돈다.

describe('API 시작 경로 — DATABASE_URL이 없으면 슈퍼유저 기본값으로 붙지 않고 멈춘다(리뷰 TP117-01)', () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

  // T-P1-04가 연결 풀 · 회수 알림 수신 연결을 ‘앱 인스턴스마다 하나’(Nest 제공자)로 바꿨다 — 주소는 제공자를 만들 때(앱이 뜰 때) 읽는다.
  // 그래서 멈추는 때가 ‘모듈을 불러올 때’에서 ‘앱을 띄울 때’로 옮겨졌다. 이유 문구 · 기본값 없음은 그대로다.
  it('DATABASE_URL 없이 앱을 띄우면(DB 제공자 생성) 연결 풀을 만들지 않고 한국어 이유로 실패한다', async () => {
    vi.stubEnv('DATABASE_URL', undefined);
    vi.resetModules();
    const m = await import('../../src/common/db.provider.ts');
    const { NestFactory } = await import('@nestjs/core');
    await expect(NestFactory.createApplicationContext(m.DbModule, { logger: false, abortOnError: false })).rejects.toThrow(
      /DATABASE_URL이 없습니다 — 앱\(api · worker · collab\)은 앱 계정\(neodb_app\) 주소로만 붙습니다\. 개발 DB 슈퍼유저 기본값으로 넘어가지 않습니다/);
  });

  it('회수 알림 수신 연결도 같은 주소 규칙이다 — DATABASE_URL 없이는 연결 함수를 만들지 못한다', async () => {
    vi.stubEnv('DATABASE_URL', undefined);
    vi.resetModules();
    const m = await import('../../src/common/db.provider.ts');
    expect(() => m.pgSessRevConnect()).toThrow(/DATABASE_URL이 없습니다/);
  });

  it('DATABASE_URL이 없어도 문서 내보내기는 된다 — DB에 붙지 않는다(제공자를 만들지 않는 preview)', async () => {
    vi.stubEnv('DATABASE_URL', undefined);
    vi.resetModules();
    const { buildOpenApiDocument } = await import('../../src/openapi/document.ts');
    const doc = (await buildOpenApiDocument()) as { paths: Record<string, unknown> };
    expect(Object.keys(doc.paths).length).toBeGreaterThan(0);
  });

  it('DATABASE_URL이 있으면 그 주소로 모듈이 준비된다(연결은 첫 질의 때)', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://neodb_app:x@localhost:1/neodb_none');
    vi.resetModules();
    const m = await import('../../src/common/db.provider.ts');
    expect(m.DbModule).toBeTypeOf('function');
    expect(typeof m.DB).toBe('symbol');
  });
});
