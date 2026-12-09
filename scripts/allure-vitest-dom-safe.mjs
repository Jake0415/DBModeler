// trace:test 전용 설정 파일(scripts/allure-vitest-reporter.mjs 가 allure 설정 파일 뒤에 붙인다) — 일반 `npm test` 에는 없다.
// 왜(T-P2-G6F33 · D-091): allure-vitest 는 작업 프로세스에서 expect 단언을 모두 감싸고, 단언이 실패하면 실제값 · 기대값을
//   깊이 제한 없이 JSON.stringify 한다(allure-js-commons serialize — 순환은 조상만 검사). 값이 DOM 노드면 React 가 붙인
//   열거 가능 속성(__reactFiber$ · __reactProps$)으로 파이버 그래프 전체를 공유 경로마다 다시 걸어 지수적으로 커진다 —
//   로그인 화면에서 실패한 `expect(document.activeElement).toBe(칸)` 하나가 11초, 큰 화면은 `RangeError: Invalid string length`,
//   waitFor 가 되풀이하면 작업 프로세스가 몇 시간 CPU 100%(G6 1회차 login.test 멈춤).
// 처리: DOM 노드의 JSON 표현을 짧은 글(태그 · id · class)로 — 열거되지 않는 toJSON. 단언 판정 · vitest 오류 메시지는 그대로다.
const describeNode = (n) => {
  if (n.nodeType === 1) {
    const id = n.id ? `#${n.id}` : '';
    const cls = typeof n.className === 'string' && n.className.trim() ? `.${n.className.trim().split(/\s+/).join('.')}` : '';
    return `<${n.nodeName.toLowerCase()}${id}${cls}>`;
  }
  if (n.nodeType === 3) return `#text ${JSON.stringify(String(n.nodeValue).slice(0, 80))}`;
  return n.nodeName;
};

if (typeof globalThis.Node === 'function' && !Object.prototype.hasOwnProperty.call(globalThis.Node.prototype, 'toJSON')) {
  Object.defineProperty(globalThis.Node.prototype, 'toJSON', {
    value() {
      return describeNode(this);
    },
    configurable: true,
    writable: true,
    enumerable: false,
  });
}
