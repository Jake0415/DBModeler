import 'reflect-metadata';
import { relative } from 'node:path';
import { OPENAPI_FILE, writeOpenApiDocument } from './document.js';

/** npm run api:export — apps/api/openapi/openapi.json에 쓴다(같은 코드면 같은 글자). 내용은 document.ts(시험 대상) */
const count = await writeOpenApiDocument();
console.log(`OpenAPI 문서를 썼습니다: ${relative(process.cwd(), OPENAPI_FILE)} (operation ${count}개)`);
