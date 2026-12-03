import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { afterEach, describe, expect, it, vi } from 'vitest';

// 리뷰 TP117-01 — API가 실제로 부르는 연결 경로(src/common/db.provider.ts의 DbModule 제공자 → createDb()) 그대로 본다. 추적 ID 없음.
// 예전에는 DATABASE_URL이 없으면 개발 DB 슈퍼유저(neodb) 기본값으로 붙어, 감사 행 수정 · 삭제 방지(I-03) 밖에서 돌 수 있었다.
// T-P1-17b — 연결은 모듈을 불러올 때가 아니라 제공자를 만들 때(앱 시작) 만든다. 문서 내보내기는 test/openapi-no-db.test.ts.
// Docker가 필요 없지만 앱 소스(@neodb/db → packages/db/src)를 그대로 불러야 해서 통합 설정(별칭)에서 돈다.

const REASON = /DATABASE_URL이 없습니다 — 앱\(api · worker · collab\)은 앱 계정\(neodb_app\) 주소로만 붙습니다\. 개발 DB 슈퍼유저 기본값으로 넘어가지 않습니다/;

describe('API 시작 경로 — DATABASE_URL이 없으면 슈퍼유저 기본값으로 붙지 않고 멈춘다(리뷰 TP117-01)', () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

  it('DATABASE_URL 없이 DbModule을 만들면(앱 시작) 연결 풀을 만들지 않고 한국어 이유로 실패한다', async () => {
    vi.stubEnv('DATABASE_URL', undefined);
    vi.resetModules();
    const { DbModule } = await import('../../src/common/db.provider.ts');
    await expect(NestFactory.createApplicationContext(DbModule, { logger: false, abortOnError: false })).rejects.toThrow(REASON);
  });

  it('DATABASE_URL 없이 AppModule을 만들어도(main.ts와 같은 모듈) 같은 이유로 실패한다', async () => {
    vi.stubEnv('DATABASE_URL', undefined);
    vi.resetModules();
    const { AppModule } = await import('../../src/app.module.ts');
    await expect(NestFactory.createApplicationContext(AppModule, { logger: false, abortOnError: false })).rejects.toThrow(REASON);
  });

  // T-P1-04 — 회수 알림 수신 전용 연결(SESS_REV_CONNECT 제공자)도 요청 풀과 같은 주소 규칙을 쓴다
  it('DATABASE_URL 없이는 회수 알림 수신 연결 함수도 만들지 못하고 같은 이유로 실패한다', async () => {
    vi.stubEnv('DATABASE_URL', undefined);
    vi.resetModules();
    const m = await import('../../src/common/db.provider.ts');
    expect(() => m.pgSessRevConnect()).toThrow(REASON);
  });

  it('DATABASE_URL이 있으면 그 주소로 모듈이 준비된다(연결은 첫 질의 때)', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://neodb_app:x@localhost:1/neodb_none');
    vi.resetModules();
    const m = await import('../../src/common/db.provider.ts');
    const ctx = await NestFactory.createApplicationContext(m.DbModule, { logger: false, abortOnError: false });
    expect(ctx.get(m.DB)).toBeTruthy();
    expect(ctx.get(m.POOL)).toBeTruthy();
    await ctx.close();
  });
});
