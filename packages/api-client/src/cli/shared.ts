/** api:check · api:generate 공통 — 문서 파일 읽기 · 기본 검사 문맥 · 경로 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isAbsolute, resolve } from 'node:path';
import { ERROR_CODES, httpStatusOf } from '@neodb/domain';
import { PERM_IDS } from '@neodb/rules';
import type { ContractContext } from '../contract-check.js';

/** packages/api-client (src/cli · dist/cli 어디서 돌아도 같은 곳) */
export const PACKAGE_ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const REPO_ROOT = resolve(PACKAGE_ROOT, '../..');
/** 기본 입력 — T-P1-02b가 apps/api에서 내보낼 문서 파일 */
export const DEFAULT_INPUT = resolve(REPO_ROOT, 'apps/api/openapi/openapi.json');
/** 생성 출력 */
export const GENERATED_DIR = resolve(PACKAGE_ROOT, 'src/generated');

export const defaultContext = (): ContractContext => ({ permIds: PERM_IDS, errorCodes: ERROR_CODES, statusOf: httpStatusOf });

/** 인자 → 문서 파일 경로. 상대 경로는 npm을 부른 폴더(INIT_CWD) 기준 */
export function resolveInput(args: readonly string[], cwd = process.env.INIT_CWD ?? process.cwd()): string {
  const arg = args[0];
  if (arg === undefined) return DEFAULT_INPUT;
  return isAbsolute(arg) ? arg : resolve(cwd, arg);
}

export type ReadResult = { ok: true; doc: unknown } | { ok: false; message: string };

export function readDoc(file: string): ReadResult {
  if (!existsSync(file)) {
    const hint = file === DEFAULT_INPUT ? ' — apps/api가 문서를 내보내기 전이면(T-P1-02b) 문서 파일 경로를 인자로 주세요' : '';
    return { ok: false, message: `문서 파일이 없습니다: ${file}${hint}` };
  }
  try {
    return { ok: true, doc: JSON.parse(readFileSync(file, 'utf8')) };
  } catch (e) {
    return { ok: false, message: `문서 파일을 JSON으로 읽지 못했습니다: ${file} (${(e as Error).message})` };
  }
}

export const USAGE = (cmd: string) => `쓰는 법: npm run ${cmd} -- [OpenAPI 문서 파일(JSON)] — 비우면 ${DEFAULT_INPUT}`;

/** 직접 실행했을 때만 main을 돈다(시험에서 import할 때는 돌지 않음) */
export const isEntry = (metaUrl: string) => process.argv[1] !== undefined && fileURLToPath(metaUrl) === resolve(process.argv[1]);
