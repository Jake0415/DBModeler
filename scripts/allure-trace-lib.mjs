// F-069 — Allure 결과의 Playwright trace 첨부를 일반 zip 첨부로 바꾼다(T-P1-11c).
// 왜: allure-playwright 는 이름이 'trace' 인 zip 첨부를 형식 application/vnd.allure.playwright-trace 로 쓰고(바꾸는 설정 없음 — 3.15.0
//   dist/esm/index.js), Allure Awesome 3.33.0 은 그 형식의 첨부에만 'Playwright trace 열기' 버튼을 단다. 그 버튼은 새 창으로
//   https://trace.playwright.dev 를 열고 trace Blob 을 postMessage 로 그 출처에 넘긴다(외부 전송 — 보고서 설정으로 끌 수 없음).
//   형식을 application/zip 으로 바꾸면 버튼이 생기지 않고, 첨부는 일반 파일로 남아 보고서에서 내려받을 수 있다(로컬에서
//   `npx playwright show-trace <파일>` 로 연다). 보고서 묶음(JS)을 고치는 후처리보다 판이 바뀌어도 덜 깨진다(형식 이름은 공개 상수).
// 누가: trace:test(Playwright 실행 직후 — 원본에 남기지 않음) · test:report(보고서 만들기 전 — 다른 곳에서 온 결과도 막고, 남으면 실패).
//
// TP111C-02 · TP111C-09 — Allure 3.33.0 이 결과 폴더를 읽는 방식(설치된 패키지 소스로 확인 — 판이 바뀌면 scripts/test/trace-playwright.test.ts 가 실패한다):
//   @allurereport/core dist/report.js readDirectory: 맨 위 파일만(하위 폴더 · '.tmp' 제외). readResult: 기본 읽개 순서
//   allure1 · allure2 · cucumberjson · cucumberMessages · openTestReporting · junitXml · attachments 로 파일마다 matches → read 를 부르고,
//   read 가 true 면 끝, false · 예외면 다음 읽개로 — 끝내 attachments(나머지 전부를 첨부 파일로)가 받는다.
//   allure2 read 의 갈래 순서: -check.json → -perf.json · performance.json → -result.json → -container.json → -globals.json → history 키 →
//   executor.json → categories.json → environment.properties → environment.xml → 그 밖(-attachment 이름)은 첨부 파일.
// 고치기: 첨부 형식을 { type, source } 꼴로 담는 allure2 JSON(-check · -result · -container · -globals)은 allure2 갈래 순서 그대로 이름을 가려
//   고쳐 쓴다(-attachment 이름 규칙보다 먼저 — 둘 다 해당하면 Allure 는 결과로 읽는다). 읽지 못하면 고치지 않고 '읽지 못함'.
// 검사(본문 글 검색 없음): 설치된 읽개를 core 와 같은 순서 · 같은 규칙으로 실제로 돌려(기록만 하는 방문자) 읽개가 파싱해 넘긴 첨부의
//   형식 필드(contentType · type · mediaType)만 본다 — JSON · XML 이스케이프는 읽개가 푼 값으로, 환경 메모 등의 글은 형식 필드가 아니라 보지 않는다.
//   구조 읽개(allure1 · allure2 결과류 · cucumber · OTR · junit)가 이름으로 받는 파일인데 어느 구조 읽개도 읽지 못해 첨부 파일로 떨어지면
//   '읽지 못함' → 남음(안전한 쪽 — test:report 가 보고서를 만들지 않는다).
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
const HISTORY_FILES = ['history.json', 'history-trend.json', 'duration-trend.json', 'retry-trend.json', 'categories-trend.json'];
const ALLURE2_NAMED = ['performance.json', 'executor.json', 'categories.json', 'environment.properties', 'environment.xml', ...HISTORY_FILES];

/**
 * 결과 폴더 파일 하나의 처리 — allure1 → allure2 갈래 순서 그대로(TP111C-09).
 * 'skip'(Allure 가 읽지 않음 — .tmp) · 'allure2'(첨부 형식 고쳐 쓰기 — -check · -result · -container · -globals) ·
 * 'attachment'(allure2 가 첨부 파일로 받음 — 내용 보지 않음) · 'read'(그 밖 — 읽개 검사만)
 */
export function allureFileKind(name) {
  if (name.endsWith('.tmp')) return 'skip';
  if (name.endsWith('-testsuite.xml')) return 'read'; // allure1 이 먼저(읽지 못하면 allure2 이하로 — 검사가 실제 읽개로 본다)
  if (name.endsWith('-check.json')) return 'allure2';
  if (name.endsWith('-perf.json') || name === 'performance.json') return 'read';
  if (['-result.json', '-container.json', '-globals.json'].some((x) => name.endsWith(x))) return 'allure2';
  if (ALLURE2_NAMED.includes(name)) return 'read';
  if (isAttachmentFile(name)) return 'attachment';
  return 'read';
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

const MIME_KEYS = new Set(['contentType', 'type', 'mediaType', 'mime_type', 'mimeType']);
/** 읽개가 넘긴 값에서 trace 형식인 형식 필드 수 — 결과 파일 객체(ResultFile)는 내용이 아니라 건너뛴다 */
export function parsedTraceMimeCount(value) {
  let n = 0;
  const seen = new Set();
  const walk = (v) => {
    if (!v || typeof v !== 'object' || seen.has(v)) return;
    seen.add(v);
    if (typeof v.getOriginalFileName === 'function') return;
    if (Array.isArray(v)) { v.forEach(walk); return; }
    for (const [k, x] of Object.entries(v)) {
      if (MIME_KEYS.has(k) && isTrace(x)) n++;
      else walk(x);
    }
  };
  walk(value);
  return n;
}

/** 설치된 Allure 읽개 — core 의 기본 순서(판이 바뀌면 시험이 실패) */
export async function allureReaders() {
  const r = await import('@allurereport/reader');
  const { PathResultFile } = await import('@allurereport/reader-api');
  return { readers: [r.allure1, r.allure2, r.cucumberjson, r.cucumberMessages, r.openTestReporting, r.junitXml, r.attachments], PathResultFile };
}

/**
 * 파일 하나를 core readResult 와 같은 순서 · 규칙으로 읽는다(기록만 하는 방문자). 반환: { readerId(읽은 읽개), structured(구조 읽개가 이름으로 받았는가), traceMime(파싱된 trace 형식 수) }
 */
export async function readLikeAllure(path, name, { readers, PathResultFile }) {
  let calls = [];
  const visitor = new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : async (...args) => { calls.push(args); }) });
  const data = new PathResultFile(path, name);
  let structured = false;
  // 읽개의 'error parsing' 출력(node:console 을 직접 쓴다) — 출력 대신 결과로 판정한다
  const quiet = process.stderr.write;
  process.stderr.write = () => true;
  try {
    for (const reader of readers) {
      try {
        if (reader.matches && !(await reader.matches(data))) continue;
        const id = reader.readerId();
        if (id !== 'attachments' && !(id === 'allure2' && allureFileKind(name) === 'attachment')) structured = true;
        calls = [];
        if (await reader.read(visitor, data)) {
          return { readerId: id, structured, traceMime: parsedTraceMimeCount(calls) };
        }
      } catch {
        // core 와 같이 다음 읽개로(ExpressionError 는 core 가 보고서를 멈춘다 — 아래 '읽지 못함'으로 센다)
      }
    }
  } finally {
    process.stderr.write = quiet;
  }
  return { readerId: null, structured, traceMime: 0 };
}

/**
 * 폴더(맨 위 파일 — Allure 가 읽는 범위)의 allure2 첨부 JSON(-check · -result · -container · -globals)을 고쳐 쓴 뒤(바뀐 파일만, 다시 돌려도 같다)
 * 모든 파일을 설치된 읽개로 실제로 읽어 남은 trace 형식 첨부를 센다. 첨부 파일 자체는 건드리지 않는다.
 * 반환: { files: 고친 파일 수, attachments: 바꾼 첨부 수, remaining: 남은 파일 수(파싱된 trace 형식 첨부가 있거나 읽지 못한 읽기 대상),
 *   unreadable: 읽지 못한 읽기 대상 이름, remainingFiles: 남은 파일 이름 }
 */
export async function neutralizeTraceDir(dir) {
  const r = { files: 0, attachments: 0, remaining: 0, unreadable: [], remainingFiles: [] };
  if (!existsSync(dir)) return r;
  const left = (name) => { r.remaining++; r.remainingFiles.push(name); };
  const names = readdirSync(dir).sort().filter((name) => allureFileKind(name) !== 'skip' && statSync(join(dir, name)).isFile());
  for (const name of names) {
    if (allureFileKind(name) !== 'allure2') continue;
    const p = join(dir, name);
    let json;
    try { json = JSON.parse(readFileSync(p, 'utf8')); } catch { continue; } // 읽개 검사가 '읽지 못함'으로 센다
    const { value, count } = neutralizeTraceTypes(json);
    if (count) { writeFileSync(p, JSON.stringify(value)); r.files++; r.attachments += count; }
  }
  const lib = await allureReaders();
  for (const name of names) {
    if (allureFileKind(name) === 'attachment') continue; // allure2 가 첨부 파일로 받는다 — 형식을 정하지 않는다
    const got = await readLikeAllure(join(dir, name), name, lib);
    const unread = got.readerId === null || (got.structured && got.readerId === 'attachments');
    if (unread) r.unreadable.push(name);
    if (unread || got.traceMime) left(name);
  }
  return r;
}

/** test:report 관문 — 바꾼 뒤에도 trace 형식이 남았거나 읽지 못한 읽기 대상이 있으면 그 이유(보고서를 만들지 않는다), 없으면 null. 반환: { fix, problem } */
export async function traceGate(dir) {
  const fix = await neutralizeTraceDir(dir);
  const problem = fix.remaining
    ? `Playwright trace 형식 첨부가 남았거나 읽지 못한 결과 파일이 있다(파일 ${fix.remaining}개: ${fix.remainingFiles.slice(0, 5).join(' · ')}${fix.unreadable.length ? ` — 읽지 못함 ${fix.unreadable.slice(0, 5).join(' · ')}` : ''} — 외부 trace 뷰어 버튼이 생길 수 있다)`
    : null;
  return { fix, problem };
}
