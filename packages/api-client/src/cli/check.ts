/**
 * npm run api:check -- [문서 파일] — OpenAPI 문서가 계약 규칙(docs/arch/05-api-contract.md §3)을 지키는지.
 * 종료 코드: 0 통과 · 1 계약 위반(어느 operation · 무엇) · 2 쓰는 법 · 파일 오류
 */
import { checkContract, formatViolations, listOperations } from '../contract-check.js';
import { defaultContext, isEntry, readDoc, resolveInput, USAGE } from './shared.js';

export async function main(args: readonly string[]): Promise<number> {
  if (args.length > 1) {
    console.error(USAGE('api:check'));
    return 2;
  }
  const file = resolveInput(args);
  const read = readDoc(file);
  if (!read.ok) {
    console.error(read.message);
    return 2;
  }
  const violations = checkContract(read.doc, defaultContext());
  if (violations.length > 0) {
    console.error(`${formatViolations(violations)}\n문서: ${file}`);
    return 1;
  }
  console.log(`계약 검사 통과 — operation ${listOperations(read.doc).length}개 (${file})`);
  return 0;
}

if (isEntry(import.meta.url)) process.exitCode = await main(process.argv.slice(2));
