// F-069 — Allure 결과의 Playwright trace 첨부를 일반 zip 첨부로 바꾼다(T-P1-11c).
// 왜: allure-playwright 는 이름이 'trace' 인 zip 첨부를 형식 application/vnd.allure.playwright-trace 로 쓰고(바꾸는 설정 없음 — 3.15.0
//   dist/esm/index.js), Allure Awesome 3.33.0 은 그 형식의 첨부에만 'Playwright trace 열기' 버튼을 단다. 그 버튼은 새 창으로
//   https://trace.playwright.dev 를 열고 trace Blob 을 postMessage 로 그 출처에 넘긴다(외부 전송 — 보고서 설정으로 끌 수 없음).
//   형식을 application/zip 으로 바꾸면 버튼이 생기지 않고, 첨부는 일반 파일로 남아 보고서에서 내려받을 수 있다(로컬에서
//   `npx playwright show-trace <파일>` 로 연다). 보고서 묶음(JS)을 고치는 후처리보다 판이 바뀌어도 덜 깨진다(형식 이름은 공개 상수).
// 누가: trace:test(Playwright 실행 직후 — 원본에 남기지 않음) · test:report(보고서 만들기 전 — 다른 곳에서 온 결과도 막고, 남으면 실패).
//
// TP111C-02 — Allure 3.33.0 이 결과 폴더에서 읽는 파일(설치된 패키지 소스로 확인 — 판이 바뀌면 scripts/test/trace-playwright.test.ts 가 실패한다):
//   @allurereport/core dist/report.js readDirectory: 맨 위 파일만(하위 폴더 · '.tmp' 제외). 기본 읽개 순서 allure1 · allure2 · cucumberjson ·
//   cucumberMessages · openTestReporting · junitXml · attachments(나머지 전부 — 첨부 파일로).
//   allure2(dist/allure2/index.js matchesAllure2File): -result · -container · -globals · -check · -perf .json, performance.json, executor.json,
//   categories.json, history(-trend) · duration/retry/categories-trend .json, environment.properties · environment.xml, *-attachment(.확장자) 첨부.
// 첨부 형식을 { type, source } 꼴로 담는 allure2 JSON(-result · -container · -globals · -check)은 고쳐 쓴다. 그 밖에 Allure 가 읽고 첨부 형식을
// 글로 담을 수 있는 파일(XML · cucumber JSON · .jsonl/.ndjson · 그 밖)은 안전하게 고칠 수 없으니 trace 형식 글이 있으면 '남음'으로 센다
// (test:report 가 보고서를 만들지 않는다). 첨부 파일(*-attachment*)의 내용은 형식을 정하지 않으므로 보지 않는다.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const PW_TRACE_TYPE = 'application/vnd.allure.playwright-trace';
export const NEUTRAL_TYPE = 'application/zip';
export const ALLURE2_ATTACHMENT_JSON = ['-result.json', '-container.json', '-globals.json', '-check.json'];
const isTrace = (t) => typeof t === 'string' && t.split(';')[0].trim().toLowerCase() === PW_TRACE_TYPE;
// allure2 읽개의 첨부 파일 이름 규칙(isAllure2AttachmentFileName 과 같음)
const isAttachmentFile = (name) => {
  const i = name.lastIndexOf('-attachment');
  if (i < 0) return false;
  const rest = name.slice(i + '-attachment'.length);
  return rest === '' || rest.startsWith('.');
};

/** 결과 폴더 파일 하나의 처리 — 'allure2'(첨부 형식 고쳐 쓰기) · 'attachment'(첨부 내용 — 보지 않음) · 'skip'(Allure 가 읽지 않음) · 'text'(형식 글 검사) */
export function allureFileKind(name) {
  if (name.endsWith('.tmp')) return 'skip';
  if (isAttachmentFile(name)) return 'attachment';
  if (ALLURE2_ATTACHMENT_JSON.some((x) => name.endsWith(x))) return 'allure2';
  return 'text';
}

/** 결과 · 묶음 · 전역 JSON 의 첨부(attachments — 단계 · befores · afters 중첩 포함) 중 trace 형식을 zip 으로 바꾼 사본과 바꾼 수. */
export function neutralizeTraceTypes(value) {
  let count = 0;
  const walk = (v) => {
    if (Array.isArray(v)) return v.map(walk);
    if (!v || typeof v !== 'object') return v;
    const out = {};
    for (const [k, x] of Object.entries(v)) out[k] = walk(x);
    if (isTrace(out.type) && 'source' in out) { out.type = NEUTRAL_TYPE; count++; }
    return out;
  };
  return { value: walk(value), count };
}

/** 남은 trace 형식 첨부 수 */
export const traceTypeCount = (value) => neutralizeTraceTypes(value).count;

/**
 * 폴더(맨 위 파일 — Allure 가 읽는 범위)의 allure2 첨부 JSON(-result · -container · -globals · -check)을 고쳐 쓴다(바뀐 파일만). 첨부 파일 자체는
 * 건드리지 않는다. 다시 돌려도 같다. 그 밖에 Allure 가 읽는 파일(XML · 기타 JSON · .jsonl …)은 trace 형식 글이 있으면 남은 것으로 센다.
 * 반환: { files: 고친 파일 수, attachments: 바꾼 첨부 수, remaining: 고친 뒤에도 trace 형식이 남은 파일 수(읽지 못한 JSON 은 형식 글이 있으면 남은 것으로),
 *   unreadable: 읽지 못한 allure2 JSON 이름, remainingFiles: 남은 파일 이름 }
 */
export function neutralizeTraceDir(dir) {
  const r = { files: 0, attachments: 0, remaining: 0, unreadable: [], remainingFiles: [] };
  if (!existsSync(dir)) return r;
  const left = (name) => { r.remaining++; r.remainingFiles.push(name); };
  for (const name of readdirSync(dir).sort()) {
    const kind = allureFileKind(name);
    if (kind === 'skip' || kind === 'attachment') continue;
    const p = join(dir, name);
    if (!statSync(p).isFile()) continue;
    const text = readFileSync(p, 'utf8');
    if (kind === 'text') { if (text.toLowerCase().includes(PW_TRACE_TYPE)) left(name); continue; }
    let json;
    try { json = JSON.parse(text); } catch { r.unreadable.push(name); if (text.toLowerCase().includes(PW_TRACE_TYPE)) left(name); continue; }
    const { value, count } = neutralizeTraceTypes(json);
    if (count) { writeFileSync(p, JSON.stringify(value)); r.files++; r.attachments += count; }
    // 남은 것은 첨부 형식으로만 센다(다시 읽어서) — 시험 · 단계 이름에 든 형식 글은 버튼을 만들지 않는다
    if (traceTypeCount(JSON.parse(readFileSync(p, 'utf8')))) left(name);
  }
  return r;
}

/** test:report 관문 — 바꾼 뒤에도 trace 형식이 남았으면 그 이유(보고서를 만들지 않는다), 없으면 null. 반환: { fix, problem } */
export function traceGate(dir) {
  const fix = neutralizeTraceDir(dir);
  const problem = fix.remaining
    ? `Playwright trace 형식 첨부가 남았다(파일 ${fix.remaining}개: ${fix.remainingFiles.slice(0, 5).join(' · ')} — 외부 trace 뷰어 버튼이 생긴다)`
    : null;
  return { fix, problem };
}
