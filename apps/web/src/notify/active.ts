/**
 * 사람이 쓰고 있을 때만 다시 읽기(T-P3-703) — SSE 연결은 세션 유휴 시각을 늘리지 않지만, 신호를 받아 부르는 조회(GET)는 늘린다.
 * 켜 두기만 한 탭이 남의 변경 신호로 세션을 끝없이 잇지 않게, 탭이 보이고 5분 안에 입력이 있었을 때만 바로 부르고 아니면 다음 입력까지 미룬다.
 */
export const ACTIVE_MS = 5 * 60_000;

let last = Date.now();
const waiting = new Map<string, () => void>();
const inputs = new Map<string, () => void>();

export const isActive = (): boolean => document.visibilityState !== 'hidden' && Date.now() - last <= ACTIVE_MS;

function run(m: Map<string, () => void>): void {
  const fns = [...m.values()];
  m.clear();
  for (const f of fns) f();
}
function flush(): void {
  if (waiting.size && isActive()) run(waiting);
}

if (typeof document !== 'undefined') {
  for (const t of ['pointerdown', 'keydown', 'wheel'] as const)
    document.addEventListener(
      t,
      () => {
        last = Date.now();
        run(inputs);
        flush();
      },
      { capture: true, passive: true },
    );
  document.addEventListener('visibilitychange', flush);
}

/** 지금 쓰고 있으면 바로, 아니면 다음 입력 때 한 번(같은 name은 마지막 것 하나) */
export function whenActive(name: string, fn: () => void): void {
  if (isActive()) fn();
  else waiting.set(name, fn);
}

/** 다음 입력 때 한 번 — 조금 전에 입력이 있었어도, 탭이 다시 보이기만 해도 부르지 않는다 */
export function onNextInput(name: string, fn: () => void): void {
  inputs.set(name, fn);
}

/** 미룬 일을 버린다 — 로그아웃 · 계정 바뀜 */
export function dropWhenActive(): void {
  waiting.clear();
  inputs.clear();
}
