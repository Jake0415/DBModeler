/**
 * 엔터티별 속성 쓰기 대기열(TP2406R2-01).
 * - 같은 줄(엔터티) 안에서만 확정한 순서를 지킨다 — 다른 엔터티의 확정은 서로 기다리지 않는다.
 * - 줄이 비어 있으면 그 자리에서 바로 실행한다(조회가 필요 없는 확정은 첫 await 전에 쓰기까지 끝난다).
 * - flush(화면을 떠날 때): 아직 끝나지 않은 일은 조회 결과를 기다리지 않고 fallback으로 지금 반영한다 —
 *   사용자가 확정한 입력이 말없이 사라지지 않게. 그 뒤 늦게 온 응답은 settled()로 알고 쓰지 않는다.
 */
export interface AttrJob {
  /** 조회(필요하면) 뒤 쓰기. 기다린 뒤 settled()가 참이면(이미 fallback으로 반영됨) 쓰지 않는다 */
  run: (settled: () => boolean) => Promise<void>;
  /** 조회 없이 지금 쓸 수 있는 만큼 반영 */
  fallback: () => void;
}

export interface AttrQueue {
  push(lane: string, job: AttrJob): void;
  /** 끝나지 않은 일 수(lane을 주면 그 줄만) */
  pending(lane?: string): number;
  /** 끝나지 않은 일을 줄마다 순서대로 fallback으로 반영하고 그 수를 돌려준다 */
  flush(): number;
}

interface Slot {
  job: AttrJob;
  done: boolean;
}

export function createAttrQueue(): AttrQueue {
  const lanes = new Map<string, { tail: Promise<void>; slots: Slot[] }>();
  const open = (l: { slots: Slot[] }) => l.slots.filter((s) => !s.done).length;
  return {
    push(key, job) {
      let lane = lanes.get(key);
      if (!lane) lanes.set(key, (lane = { tail: Promise.resolve(), slots: [] }));
      const l = lane;
      const slot: Slot = { job, done: false };
      const idle = l.slots.length === 0;
      l.slots.push(slot);
      const run = async (): Promise<void> => {
        try {
          if (!slot.done) await job.run(() => slot.done);
        } catch {
          // 한 일의 실패가 같은 줄의 다음 일을 막지 않게
        } finally {
          slot.done = true;
          l.slots.splice(l.slots.indexOf(slot), 1);
          if (!l.slots.length && lanes.get(key) === l) lanes.delete(key);
        }
      };
      l.tail = idle ? run() : l.tail.then(run);
    },
    pending(key) {
      if (key !== undefined) {
        const l = lanes.get(key);
        return l ? open(l) : 0;
      }
      let n = 0;
      for (const l of lanes.values()) n += open(l);
      return n;
    },
    flush() {
      let n = 0;
      for (const l of lanes.values())
        for (const s of l.slots) {
          if (s.done) continue;
          s.done = true;
          n += 1;
          try {
            s.job.fallback();
          } catch {
            // 다음 줄 · 다음 일은 계속 반영
          }
        }
      return n;
    },
  };
}
