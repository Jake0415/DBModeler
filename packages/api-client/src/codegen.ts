/**
 * api-client 생성 — OpenAPI 문서(객체) → `src/generated/`.
 * - types.gen.ts · index.ts: @hey-api/openapi-ts(타입 플러그인만 — 런타임 코드 없음)
 * - operations.gen.ts: 이 파일 — operationId별 메서드 · 주소 · 권한 id(x-perm) · 오류 코드(x-errors) 표와 타입 표
 * 결정성: 문서를 파일 경로가 아닌 객체로 넘긴다(경로가 생성물에 새지 않게) · 표는 operationId 순 · 서식 도구(postProcess) 없음.
 * 규칙: docs/arch/05-api-contract.md
 */
import { createClient } from '@hey-api/openapi-ts';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { listOperations } from './contract-check.js';

export const GENERATED_HEADER = [
  '// 생성물 — 손으로 고치지 않는다. 다시 만들기: npm run api:generate -- <OpenAPI 문서 파일>',
  '// 규칙: docs/arch/05-api-contract.md · 생성: @hey-api/openapi-ts(타입) + packages/api-client/src/codegen.ts(operations 표)',
];

/** 문서를 검사한 뒤 부른다(검사는 contract-check). outDir은 비우고 새로 쓴다 */
export async function generateClient(doc: object, outDir: string): Promise<void> {
  await createClient({
    input: structuredClone(doc) as Record<string, unknown>,
    output: { path: outDir, header: GENERATED_HEADER, postProcess: [], tsConfigPath: null, module: { extension: '.js' }, clean: true },
    plugins: ['@hey-api/typescript'],
    logs: { level: 'silent', file: false },
  });
  writeFileSync(join(outDir, 'operations.gen.ts'), renderOperations(doc));
}

const pascal = (id: string) => id.charAt(0).toUpperCase() + id.slice(1);
const lit = (v: unknown) => JSON.stringify(v);
const fmtPerm = (perm: unknown) => (Array.isArray(perm) ? `[${perm.map(lit).join(', ')}]` : lit(perm));

/** operations.gen.ts 내용 — operationId 순 */
export function renderOperations(doc: object): string {
  const ops = listOperations(doc)
    .filter((o) => typeof o.op.operationId === 'string')
    .map((o) => ({ ...o, id: o.op.operationId as string }))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const typeNames = ops.flatMap((o) => [`${pascal(o.id)}Data`, `${pascal(o.id)}Responses`]);
  return [
    ...GENERATED_HEADER,
    '',
    "import type { ErrorCode } from '@neodb/domain';",
    "import type { PermId } from '@neodb/rules';",
    `import type { ${typeNames.join(', ')} } from './types.gen.js';`,
    '',
    '/** 권한 표시(x-perm) — 권한 id · 권한 id 배열(그중 하나면 됨, 서비스가 다시 판정) · 공개 · 로그인만 */',
    "export type OperationPerm = PermId | readonly PermId[] | '@public' | '@session';",
    '',
    'export interface OperationMeta {',
    "  readonly method: 'GET' | 'PUT' | 'POST' | 'DELETE' | 'OPTIONS' | 'HEAD' | 'PATCH' | 'TRACE';",
    '  readonly url: string;',
    '  readonly perm: OperationPerm;',
    '  /** 이 operation이 돌려줄 수 있는 오류 코드(x-errors) */',
    '  readonly errors: readonly ErrorCode[];',
    '}',
    '',
    '/** operationId → 메서드 · 주소 · 권한 · 오류 코드 */',
    'export const OPERATIONS = {',
    ...ops.map(
      (o) =>
        `  ${o.id}: { method: ${lit(o.method)}, url: ${lit(o.path)}, perm: ${fmtPerm(o.op['x-perm'])}, errors: [${((o.op['x-errors'] as unknown[]) ?? []).map(lit).join(', ')}] },`,
    ),
    '} as const satisfies Record<string, OperationMeta>;',
    '',
    'export type OperationId = keyof typeof OPERATIONS;',
    '',
    '/** operationId → 요청(Data) · 응답(Responses, 상태 → 본문) 타입 */',
    'export interface OperationTypes {',
    ...ops.map((o) => `  ${o.id}: { data: ${pascal(o.id)}Data; responses: ${pascal(o.id)}Responses };`),
    '}',
    '',
  ].join('\n');
}
