/**
 * npm run api:check -- [문서 파일] — OpenAPI 문서가 계약 규칙(docs/arch/05-api-contract.md §3)을 지키는지.
 * 공개 · 세션 전용 표시는 허용 목록(contract/open-operations.json)과 맞춰 본다.
 * 종료 코드: 0 통과 · 1 계약 위반(어느 operation · 무엇) · 2 쓰는 법 · 파일 오류
 */
import { formatViolations, listOperations } from '../contract-check.js';
import { isEntry, readDoc, resolveInput, runCheck, USAGE } from './shared.js';

/** opts.openOperationsFile — 허용 목록 파일(비우면 저장소 목록). 시험이 시험용 조각의 목록을 넣는다 */
export async function main(args: readonly string[], opts: { openOperationsFile?: string } = {}): Promise<number> {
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
  const run = runCheck(read.doc, opts.openOperationsFile, file);
  if (!run.ok) {
    console.error(run.message);
    return 2;
  }
  if (run.violations.length > 0) {
    console.error(`${formatViolations(run.violations)}\n문서: ${file}\n허용 목록: ${run.openFile}`);
    return 1;
  }
  console.log(`계약 검사 통과 — operation ${listOperations(read.doc).length}개 · 공개 · 세션 전용 ${run.openCount}개(허용 목록과 같음)\n문서: ${file}\n허용 목록: ${run.openFile}`);
  return 0;
}

if (isEntry(import.meta.url)) process.exitCode = await main(process.argv.slice(2));
