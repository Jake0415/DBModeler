// F-069 — Allure 결과의 Playwright trace 첨부를 일반 zip 첨부로 바꾼다(T-P1-11c).
// 왜: allure-playwright 는 이름이 'trace' 인 zip 첨부를 형식 application/vnd.allure.playwright-trace 로 쓰고(바꾸는 설정 없음 — 3.15.0
//   dist/esm/index.js), Allure Awesome 3.33.0 은 그 형식의 첨부에만 'Playwright trace 열기' 버튼을 단다. 그 버튼은 새 창으로
//   https://trace.playwright.dev 를 열고 trace Blob 을 postMessage 로 그 출처에 넘긴다(외부 전송 — 보고서 설정으로 끌 수 없음).
//   형식을 application/zip 으로 바꾸면 버튼이 생기지 않고, 첨부는 일반 파일로 남아 보고서에서 내려받을 수 있다(로컬에서
//   `npx playwright show-trace <파일>` 로 연다). 보고서 묶음(JS)을 고치는 후처리보다 판이 바뀌어도 덜 깨진다(형식 이름은 공개 상수).
// 누가: trace:test(Playwright 실행 직후 — 원본에 남기지 않음) · test:report(보고서 만들기 전 — 다른 곳에서 온 결과도 막고, 남으면 실패).
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const PW_TRACE_TYPE = 'application/vnd.allure.playwright-trace';
export const NEUTRAL_TYPE = 'application/zip';
const RESULT_FILE = /-(result|container)\.json$/;
const isTrace = (t) => typeof t === 'string' && t.split(';')[0].trim().toLowerCase() === PW_TRACE_TYPE;

/** 결과 · 묶음 JSON 의 첨부(attachments — 단계 · befores · afters 중첩 포함) 중 trace 형식을 zip 으로 바꾼 사본과 바꾼 수. */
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
 * 폴더의 *-result.json · *-container.json 을 고쳐 쓴다(바뀐 파일만). 첨부 파일 자체는 건드리지 않는다. 다시 돌려도 같다.
 * 반환: { files: 고친 파일 수, attachments: 바꾼 첨부 수, remaining: 고친 뒤에도 trace 형식 첨부가 남은 파일 수(읽지 못한 JSON 은 형식 글이 있으면 남은 것으로),
 *   unreadable: 읽지 못한 JSON 이름 }
 */
export function neutralizeTraceDir(dir) {
  const r = { files: 0, attachments: 0, remaining: 0, unreadable: [] };
  if (!existsSync(dir)) return r;
  for (const name of readdirSync(dir).filter((n) => RESULT_FILE.test(n)).sort()) {
    const p = join(dir, name);
    const text = readFileSync(p, 'utf8');
    let json;
    try { json = JSON.parse(text); } catch { r.unreadable.push(name); if (text.toLowerCase().includes(PW_TRACE_TYPE)) r.remaining++; continue; }
    const { value, count } = neutralizeTraceTypes(json);
    if (count) { writeFileSync(p, JSON.stringify(value)); r.files++; r.attachments += count; }
    // 남은 것은 첨부 형식으로만 센다(다시 읽어서) — 시험 · 단계 이름에 든 형식 글은 버튼을 만들지 않는다
    if (traceTypeCount(JSON.parse(readFileSync(p, 'utf8')))) r.remaining++;
  }
  return r;
}
