/**
 * npm run api:generate -- [문서 파일] — 계약 검사를 통과한 OpenAPI 문서로 src/generated/를 새로 만든다.
 * 위반이 있으면 생성하지 않는다. 종료 코드: 0 생성 · 1 계약 위반 · 2 쓰는 법 · 파일 오류
 */
import { relative } from 'node:path';
import { generateClient } from '../codegen.js';
import { formatViolations, listOperations } from '../contract-check.js';
import { GENERATED_DIR, isEntry, readDoc, REPO_ROOT, resolveInput, runCheck, USAGE } from './shared.js';

export { DEFAULT_INPUT, resolveInput } from './shared.js';

/** opts.outDir — 출력 폴더(비우면 src/generated) · opts.openOperationsFile — 허용 목록 파일(비우면 저장소 목록) */
export async function main(args: readonly string[], opts: { outDir?: string; openOperationsFile?: string } = {}): Promise<number> {
  if (args.length > 1) {
    console.error(USAGE('api:generate'));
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
    console.error(`${formatViolations(run.violations)}\n문서: ${file}\n허용 목록: ${run.openFile}\n생성하지 않았습니다.`);
    return 1;
  }
  const outDir = opts.outDir ?? GENERATED_DIR;
  await generateClient(read.doc as object, outDir);
  console.log(`생성함 — operation ${listOperations(read.doc).length}개 → ${relative(REPO_ROOT, outDir) || outDir} (문서: ${file})`);
  return 0;
}

if (isEntry(import.meta.url)) process.exitCode = await main(process.argv.slice(2));
