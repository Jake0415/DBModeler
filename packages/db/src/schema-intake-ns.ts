import { pgSchema } from 'drizzle-orm/pg-core';

/**
 * intake 스키마 객체 하나 — 정의서 가져오기(schema-intake) · 사전 엑셀 일괄(schema-dict-batch)이 같이 쓴다.
 * 다른 모듈을 import하지 않는다: schema.ts ↔ schema-appr ↔ schema-dict-batch 순환 import에서도 먼저 초기화되게(T-P3-101).
 */
export const intake = pgSchema('intake');
