import 'reflect-metadata';
import { afterEach, describe, expect, it, vi } from 'vitest';

// T-P1-17b — 문서 내보내기(npm run api:export)는 DB에 붙지 않는다. DATABASE_URL이 없는 환경(호스팅 CI · .env 없는 셸)에서도 문서가 나와야 한다.
// 앱 시작 경로가 DATABASE_URL 없이 멈추는 것(리뷰 TP117-01)은 test/integration/db-url.test.ts가 본다. 추적 ID: 없음
describe('OpenAPI 문서 생성 — DATABASE_URL 없이도 DB 연결 없이 만든다(T-P1-17b)', () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

  it('DATABASE_URL · DATABASE_OWNER_URL이 없어도 문서 생성이 성공한다', async () => {
    vi.stubEnv('DATABASE_URL', undefined);
    vi.stubEnv('DATABASE_OWNER_URL', undefined);
    vi.resetModules();
    const { buildOpenApiDocument } = await import('../src/openapi/document.js');
    const doc = (await buildOpenApiDocument()) as { openapi: string; paths: Record<string, unknown> };
    expect(doc.openapi).toBe('3.1.0');
    expect(Object.keys(doc.paths).length).toBeGreaterThan(0);
  }, 30_000); // 모듈을 처음부터 다시 읽는다(resetModules) — 병렬 실행에서 5초 기본값을 넘는 일이 있다(T-P2-302 모듈 추가 뒤)
});
