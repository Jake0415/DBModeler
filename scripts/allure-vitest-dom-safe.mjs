// trace:test 전용 설정 파일(scripts/allure-vitest-reporter.mjs 가 allure 설정 파일 바로 뒤에 붙인다) — 일반 `npm test` 에는 없다.
// 왜(T-P2-G6F33 · D-091): allure-vitest 는 작업 프로세스에서 expect 단언을 모두 감싸고, 단언이 실패하면 실제값 · 기대값을
//   깊이 제한 없이 JSON.stringify 한다(allure-js-commons serialize — 순환은 조상만 검사). 값이 DOM 노드면 React 가 붙인
//   열거 가능 속성(__reactFiber$ · __reactProps$)으로 파이버 그래프 전체를 공유 경로마다 다시 걸어 지수적으로 커진다 —
//   로그인 화면에서 실패한 `expect(document.activeElement).toBe(칸)` 하나가 11초, 큰 화면은 `RangeError: Invalid string length`,
//   waitFor 가 되풀이하면 작업 프로세스가 몇 시간 CPU 100%(G6 1회차 login.test 멈춤).
// 처리: 열거되지 않는 Node.prototype.toJSON — **Allure 의 직렬화가 부를 때만** 노드를 짧은 글(태그 · id · class)로 바꾼다.
//   그 밖의 JSON.stringify(시험 코드 · vitest 실패 진단 등)에는 노드 자신을 그대로 돌려준다 — toJSON 이 없을 때와 같은 결과(TPG6F33-02).
const describeNode = (n) => {
  if (n.nodeType === 1) {
    const id = n.id ? `#${n.id}` : '';
    const cls = typeof n.className === 'string' && n.className.trim() ? `.${n.className.trim().split(/\s+/).join('.')}` : '';
    return `<${n.nodeName.toLowerCase()}${id}${cls}>`;
  }
  if (n.nodeType === 3) return `#text ${JSON.stringify(String(n.nodeValue).slice(0, 80))}`;
  return n.nodeName;
};

/** Allure 패키지(allure-js-commons · allure-vitest) 경로 */
const ALLURE_FRAME = /[\\/]allure-(?:js-commons|vitest)[\\/]/;

let stackChecks = 0;
/** 호출 스택을 만든 횟수(시험용 — 직렬화 한 번에 최대 한 번인지 확인, F-800) */
export const stackCheckCount = () => stackChecks;

/** 호출 스택 글의 첫 틀(이 파일 · JSON.stringify 틀을 뺀 것)이 Allure 코드인가 */
const allureFirstFrame = (stack) => {
  stackChecks += 1;
  // 0: "Error" · 이 파일의 틀(calledFromAllure · toJSON · 감싼 stringify) · JSON.stringify · 그다음이 부른 쪽
  const frames = String(stack ?? '').split('\n').slice(1).filter((l) => !l.includes('allure-vitest-dom-safe') && !l.includes('JSON.stringify'));
  return frames.length > 0 && ALLURE_FRAME.test(frames[0]);
};

/** toJSON 을 부른 JSON.stringify 의 호출자가 Allure 코드인가 — toJSON · JSON.stringify(본래 · 감싼 것) 다음 틀만 본다 */
export const calledFromAllure = () => {
  const limit = Error.stackTraceLimit;
  Error.stackTraceLimit = 6;
  const stack = new Error().stack ?? '';
  Error.stackTraceLimit = limit;
  return allureFirstFrame(stack);
};

// 직렬화 경계(JSON.stringify 한 번)에서 한 번만 판별한다(F-800, T-P3-020) — 예전에는 DOM 노드마다 호출 스택을 만들었다.
// JSON.stringify 를 얇게 감싸 호출마다 판별 칸을 비우고(중첩 호출은 바깥 값을 되살림), 그 안에서 처음 만난 노드의 toJSON 이
// 한 번 판별해 칸에 담는다 — 노드가 없는 직렬화는 스택을 만들지 않는다. 결과 · 예외는 본래 JSON.stringify 그대로.
// F-853(TP3020-04): 판별은 **이 stringify 를 부른 쪽**(호출 위치)으로 한다 — 예전에는 처음 불린 toJSON 의 호출자로 판별해,
//   값 안의 사용자 toJSON 이 node.toJSON() 을 먼저 직접 부르면 ‘Allure 아님’이 캐시돼 같은 직렬화의 뒤 노드 축약을 건너뛰었다.
//   호출 위치는 stringify 시작 때 원시 틀만 잡아 두고(Error.captureStackTrace — 글로 바꾸는 비싼 일은 미룸), 노드를 처음 만날 때 글로 읽는다.
const UNDECIDED = Symbol('undecided');
let fromAllure = UNDECIDED;
/** @type {{ stack?: string } | null} 지금 감싼 stringify 의 호출 위치 */
let site = null;
let depth = 0; // 감싼 stringify 안인가
const WRAPPED = Symbol.for('neodb.allure-vitest-dom-safe.stringify');
if (!JSON.stringify[WRAPPED]) {
  const original = JSON.stringify;
  const stringify = function stringify(value, replacer, space) {
    const outer = fromAllure;
    const outerSite = site;
    const here = {};
    const limit = Error.stackTraceLimit;
    Error.stackTraceLimit = 1;
    Error.captureStackTrace(here, stringify); // 이 함수 틀은 빼고 바로 부른 쪽 한 틀만
    Error.stackTraceLimit = limit;
    site = here;
    fromAllure = UNDECIDED;
    depth += 1;
    try {
      return original.call(JSON, value, replacer, space);
    } finally {
      fromAllure = outer;
      site = outerSite;
      depth -= 1;
    }
  };
  Object.defineProperty(stringify, WRAPPED, { value: true });
  JSON.stringify = stringify;
}

if (typeof globalThis.Node === 'function' && !Object.prototype.hasOwnProperty.call(globalThis.Node.prototype, 'toJSON')) {
  Object.defineProperty(globalThis.Node.prototype, 'toJSON', {
    value() {
      // 감싼 stringify 밖(다른 경로가 직접 toJSON 을 부름)에서는 그때마다 판별한다
      if (depth === 0) return calledFromAllure() ? describeNode(this) : this;
      if (fromAllure === UNDECIDED) fromAllure = allureFirstFrame(`Error\n${String(site?.stack ?? '').split('\n').slice(1).join('\n')}`);
      return fromAllure ? describeNode(this) : this;
    },
    configurable: true,
    writable: true,
    enumerable: false,
  });
}
