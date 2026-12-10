import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ACTOR_MISMATCH_CODE, ERRORS, MESSAGES, placeholdersOf, formatMessage, type ActorMismatchDetail, type ErrorCode } from '@neodb/domain';
import { AppModule } from '../app.module.js';
import { actorChecked, collectRoutes, configureApp, controllersOf, errorStatuses } from './routes.js';
import { operationIdOf } from './operation-id.js';
import { ACTOR_ID_PARAM, SCHEMAS } from './schemas.js';

/** 내보낸 문서 위치 — `npm run api:check` · `api:generate`의 기본 입력(05 §4) */
export const OPENAPI_FILE = fileURLToPath(new URL('../../openapi/openapi.json', import.meta.url));

const pkg = createRequire(import.meta.url)('../../package.json') as { version: string };


/** operationId 규칙은 operation-id.ts 한 곳 — 기존 import 경로를 위해 다시 내보낸다 */
export { operationIdOf };

/** 오류 예시 — 문구는 domain 문구 그대로, 자리표시는 `{이름}`으로 남긴다(값은 상황마다 다르다) */
function errorExample(code: ErrorCode) {
  const key = ERRORS[code].key;
  const params = Object.fromEntries(placeholdersOf(MESSAGES[key].text).map((n) => [n, `{${n}}`]));
  // 행위자 확인 거절은 detail.reason이 필수(계약 SessionActorMismatchError) — 예시도 그 모양으로
  const detail = code === ACTOR_MISMATCH_CODE ? { detail: { reason: 'mismatch' } satisfies ActorMismatchDetail } : {};
  return { value: { code, message: formatMessage(key, params), ...detail } };
}

/** 행위자 헤더 parameter 참조 — 계약 조각 `#/components/parameters/ActorId`와 같은 이름 · 같은 정의(schemas.ts ACTOR_ID_PARAM) */
const ACTOR_PARAM_REF = { $ref: '#/components/parameters/ActorId' };

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

const API_ERROR_REF = '#/components/schemas/ApiError';

/** 키를 글자 순으로 — 데코레이터 · 등록 순서가 바뀌어도 같은 글자(배열 순서는 그대로) */
function sortKeys(v: unknown): Json {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === 'object') {
    return Object.fromEntries(Object.keys(v).sort().filter((k) => (v as Record<string, unknown>)[k] !== undefined).map((k) => [k, sortKeys((v as Record<string, unknown>)[k])]));
  }
  return v as Json;
}

/**
 * 앱 모듈에서 OpenAPI 3.1 문서를 만든다 — 포트를 열지 않고 provider도 만들지 않는다(preview). 모듈은 기본 AppModule.
 * x-perm은 가드 메타데이터(readPermMeta)에서만, x-errors · 오류 응답 칸은 가드 메타데이터 + 핸들러 @Errors에서만 붙인다(05 §4-1).
 */
export async function buildOpenApiDocument(module: object = AppModule): Promise<Json> {
  const app = await NestFactory.create<NestFastifyApplication>(module, new FastifyAdapter(), { preview: true, logger: false, abortOnError: false });
  await configureApp(app);
  const config = new DocumentBuilder()
    .setOpenAPIVersion('3.1.0')
    .setTitle('NeoDB API')
    .setDescription('apps/api에서 내보낸 문서(npm run api:export) — 손으로 고치지 않는다. 규칙 docs/arch/05-api-contract.md')
    .setVersion(pkg.version)
    .build();
  const doc = SwaggerModule.createDocument(app, config, { operationIdFactory: operationIdOf });
  await app.close();

  const paths = doc.paths as Record<string, Record<string, Record<string, unknown>>>;
  for (const r of collectRoutes(controllersOf(module))) {
    if (r.excluded) continue;
    const op = paths[r.path]?.[r.method.toLowerCase()];
    if (!op) continue; // 문서에 없는 라우트 — 대조 시험이 잡는다
    if (r.perm !== undefined) op['x-perm'] = r.perm;
    op['x-errors'] = r.errors;
    // 행위자 확인(F-721) 대상 쓰기 — 필수 header parameter(가드가 보는 것과 같은 판정 actorChecked)
    if (actorChecked(r.method, r.perm, r.path)) op.parameters = [...((op.parameters as unknown[] | undefined) ?? []), ACTOR_PARAM_REF];
    const responses = (op.responses ??= {}) as Record<string, unknown>;
    const byStatus = new Map<number, ErrorCode[]>();
    for (const c of r.errors) for (const st of errorStatuses(c, r.method)) byStatus.set(st, [...(byStatus.get(st) ?? []), c]);
    for (const [status, codes] of byStatus) {
      // 예시는 domain 상태가 이 칸인 code만 — 413 · 415의 VALIDATION_MALFORMED(판정 ④, domain 상태 400)는 설명 · 스키마로만 적는다(api-client 계약 검사가 예시 code의 상태를 domain 상태와 대조한다)
      const sampled = codes.filter((c) => ERRORS[c].status === status);
      // 핸들러가 @ApiResponse로 이 상태의 오류 스키마를 명시했으면(계약 조각의 ApiError 확장 — 예: 422 ModelCheckBlockedError) 그 스키마를 지킨다(TP2602-03)
      const prev = (responses[String(status)] as { content?: Record<string, { schema?: { $ref?: string } }> } | undefined)?.content?.['application/json']?.schema;
      const schema = prev?.$ref && prev.$ref !== API_ERROR_REF ? prev : { $ref: API_ERROR_REF };
      responses[String(status)] = {
        description: `오류 — ${codes.join(' · ')}`,
        content: { 'application/json': { schema,...(sampled.length ? { examples: Object.fromEntries(sampled.map((c) => [c, errorExample(c)])) } : {}) } },
      };
    }
  }
  doc.components = {
    ...doc.components,
    schemas: { ...doc.components?.schemas, ...(SCHEMAS as Record<string, object>) },
    parameters: { ...doc.components?.parameters, ActorId: ACTOR_ID_PARAM },
  };
  return sortKeys(doc);
}

/** JSON 2칸 들여쓰기 · 끝 줄바꿈 */
export const serializeDocument = (doc: unknown) => `${JSON.stringify(doc, null, 2)}\n`;

/** 문서를 만들어 파일에 쓴다 — operation 수를 돌려준다 */
export async function writeOpenApiDocument(file = OPENAPI_FILE): Promise<number> {
  const doc = await buildOpenApiDocument();
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, serializeDocument(doc));
  return Object.values((doc as { paths: Record<string, object> }).paths).reduce<number>((n, item) => n + Object.keys(item).length, 0);
}
