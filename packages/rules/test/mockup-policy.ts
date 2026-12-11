import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** 목업 검수 기준 원본 실행기(T-P3-301 대조 시험용) — app.js의 정책 구역(POLICY_DEFAULT ~ offRules) 소스를 잘라 그대로 돌린다. 옮겨 쓴 사본이 아니다 */
const APP = readFileSync(fileURLToPath(new URL('../../../docs/ux/mockups/assets/app.js', import.meta.url)), 'utf8');
const cut = (from: string, to: string): string => {
  const a = APP.indexOf(from), b = APP.indexOf(to, a);
  if (a < 0 || b < 0) throw new Error(`목업 app.js에서 찾지 못함: ${from}`);
  return APP.slice(a, b);
};
const SRC = [cut('window.josa = ', '\n'), cut('const RULE = o =>', 'window.offRulesHtml = ')].join('\n');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = Record<string, any>;
export interface MockPolicy {
  POLICY_DEFAULT(): Any;
  policyFrom(raw: unknown): Any;
  policyConflicts(p: Any): Any[];
  offRules(p: Any): string[];
  ruleProblems(k: string, f: string, v: unknown, p: Any): Any[];
  itemRuleProblems(it: Any, p: Any): Any[];
  ruleCharsText(r: Any): string;
  ruleExtraText(r: Any): string;
  joinAbbr(parts: string[], p: Any): string;
  splitAbbr(a: string, n: number, p: Any): string[] | null;
}
/** 목업 domName 원본 — types = 축약명 · 길이 인자, scaleSep = 지금 정책의 소수점 기호 */
export function mockupDomName(types: ReadonlyArray<{ ab: string; arg: string }>, scaleSep: string): (cls: string, ab: string, len: string, sc: string) => string {
  const win: Any = { typeOf: (ab: string) => types.find((t) => t.ab === ab), getPolicy: () => ({ naming: { scaleSep } }) };
  new Function('window', `with (window) { ${cut('window.domName = ', '\n')} }`)(win);
  return win.domName as (cls: string, ab: string, len: string, sc: string) => string;
}
export function mockupPolicy(): MockPolicy {
  const win: Any = {};
  const run = new Function('window', 'store', 'J', 'S', 'clone', `with (window) { ${SRC} }`);
  run(win, { get: () => 'null' }, () => null, () => undefined, (o: unknown) => JSON.parse(JSON.stringify(o)) as unknown);
  return win as unknown as MockPolicy;
}
