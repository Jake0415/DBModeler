/** api:check · api:generate 공통 — 문서 · 허용 목록 파일 읽기 · 계약 검사 실행 · 경로 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isAbsolute, resolve } from 'node:path';
import { ERROR_CODES, httpStatusOf } from '@neodb/domain';
import { PERM_IDS } from '@neodb/rules';
import { checkContract, parseOpenOperations, type ContractContext, type ContractViolation } from '../contract-check.js';

/** packages/api-client (src/cli · dist/cli 어디서 돌아도 같은 곳) */
export const PACKAGE_ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const REPO_ROOT = resolve(PACKAGE_ROOT, '../..');
/** 기본 입력 — T-P1-02b가 apps/api에서 내보낼 문서 파일 */
export const DEFAULT_INPUT = resolve(REPO_ROOT, 'apps/api/openapi/openapi.json');
/** 공개 · 세션 전용 operation 허용 목록(계약 파일) — docs/arch/05-api-contract.md §1-1 */
export const OPEN_OPERATIONS_FILE = resolve(PACKAGE_ROOT, 'contract/open-operations.json');
/** 생성 출력 */
export const GENERATED_DIR = resolve(PACKAGE_ROOT, 'src/generated');

/** 인자 → 문서 파일 경로. 상대 경로는 npm을 부른 폴더(INIT_CWD) 기준 */
export function resolveInput(args: readonly string[], cwd = process.env.INIT_CWD ?? process.cwd()): string {
  const arg = args[0];
  if (arg === undefined) return DEFAULT_INPUT;
  return isAbsolute(arg) ? arg : resolve(cwd, arg);
}

export type ReadResult = { ok: true; doc: unknown } | { ok: false; message: string };

function readJson(file: string, label: string, hint = ''): ReadResult {
  if (!existsSync(file)) return { ok: false, message: `${label}이 없습니다: ${file}${hint}` };
  try {
    return { ok: true, doc: JSON.parse(readFileSync(file, 'utf8')) };
  } catch (e) {
    return { ok: false, message: `${label}을 JSON으로 읽지 못했습니다: ${file} (${(e as Error).message})` };
  }
}

export const readDoc = (file: string): ReadResult =>
  readJson(file, '문서 파일', file === DEFAULT_INPUT ? ' — apps/api가 문서를 내보내기 전이면(T-P1-02b) 문서 파일 경로를 인자로 주세요' : '');

export type CheckRun =
  | { ok: true; violations: ContractViolation[]; openCount: number; openFile: string }
  | { ok: false; message: string };

/** 허용 목록 파일을 읽어 문맥에 넣고 계약 검사 — 목록 파일이 없거나 JSON이 아니면 ok: false(종료 코드 2), 목록 모양 위반은 violations */
export function runCheck(doc: unknown, openFile = OPEN_OPERATIONS_FILE, input?: string): CheckRun {
  const read = readJson(openFile, '허용 목록 파일');
  if (!read.ok) return read;
  const list = parseOpenOperations(read.doc);
  const ctx: ContractContext = { permIds: PERM_IDS, errorCodes: ERROR_CODES, statusOf: httpStatusOf, openOperations: list.entries };
  const found = checkContract(doc, ctx);
  // T-P3-002가 서버 문서에 헤더 · 409 코드를 내보내면 이 분기를 지운다(D-092 덧붙임 2). C14(행위자 확인)를 빼는 곳은 여기 한 곳 —
  // 입력 파일이 서버 문서(DEFAULT_INPUT)일 때만. 조각 · 시험 문서 · 문맥 값으로는 끄지 못한다
  const serverDoc = input !== undefined && resolve(input) === DEFAULT_INPUT;
  const kept = serverDoc ? found.filter((x) => x.rule !== 'C14') : found;
  return { ok: true, violations: [...list.violations, ...kept], openCount: list.entries.length, openFile };
}

export const USAGE = (cmd: string) => `쓰는 법: npm run ${cmd} -- [OpenAPI 문서 파일(JSON)] — 비우면 ${DEFAULT_INPUT}`;

/** 직접 실행했을 때만 main을 돈다(시험에서 import할 때는 돌지 않음) */
export const isEntry = (metaUrl: string) => process.argv[1] !== undefined && fileURLToPath(metaUrl) === resolve(process.argv[1]);
