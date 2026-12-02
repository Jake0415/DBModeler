import 'reflect-metadata';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, relative } from 'node:path';
import { OPENAPI_FILE, buildOpenApiDocument, serializeDocument } from './document.js';

/** npm run api:export — apps/api/openapi/openapi.json에 쓴다(같은 코드면 같은 글자) */
const doc = await buildOpenApiDocument();
mkdirSync(dirname(OPENAPI_FILE), { recursive: true });
writeFileSync(OPENAPI_FILE, serializeDocument(doc));
const count = Object.values((doc as { paths: Record<string, object> }).paths).reduce((n, item) => n + Object.keys(item).length, 0);
console.log(`OpenAPI 문서를 썼습니다: ${relative(process.cwd(), OPENAPI_FILE)} (operation ${count}개)`);
