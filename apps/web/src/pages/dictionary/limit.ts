/**
 * 동시 요청 상한 — 넘는 일은 줄을 세워 앞 일이 끝나는 대로 차례로 시작한다.
 * 사전 목록 머리 체크(모두 고르기)로 고른 단어 · 도메인의 상세(삭제 가능 여부)를 읽을 때 수백 건이 한꺼번에 나가지 않게 한다(TPG6F34-07).
 * 취소(signal)된 일은 차례가 와도 시작하지 않고 AbortError로 끝난다.
 */
export function makeLimit(max: number) {
  let active = 0;
  const queue: Array<() => void> = [];
  const next = () => {
    if (active >= max) return;
    const run = queue.shift();
    if (run) run();
  };
  return function limit<T>(job: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const start = () => {
        if (signal?.aborted) {
          reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
          next();
          return;
        }
        active++;
        job()
          .then(resolve, reject)
          .finally(() => {
            active--;
            next();
          });
      };
      queue.push(start);
      next();
    });
  };
}

/** 사전 상세(삭제 가능 여부) 읽기 — 동시 6건(브라우저의 한 호스트 연결 수와 같은 수) */
export const DETAIL_LIMIT = 6;
export const detailLimit = makeLimit(DETAIL_LIMIT);
