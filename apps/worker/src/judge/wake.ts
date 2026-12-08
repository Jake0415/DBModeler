// 판정 훑기 깨우기(T-P2-502 · D-055 ①) — 런타임 bind에서 시작, unbind에서 멈춘다.
// ① LISTEN neodb_judge_wake(503b 재구축 요청 · 적용의 pg_notify) ② JUDGE_SCAN_INTERVAL_SEC 주기 보내기(기본 5초 — 작업본 저장을 알아채는 길)
// ③ outbox dict.applied 처리기(멱등 — 훑기만 깨움). 안전망 1분 cron은 작업 정의(cron)가 설치 때 등록.
// 훑기는 singletonKey 'scan'(큐 정책 exclusive)이라 대기 · 실행 중이면 새로 보내도 억제된다 — 겹쳐 쌓이지 않는다.
// (지시서의 ‘끝날 때 startAfter로 자기 자신을 다시 넣기’는 exclusive 정책에서 실행 중인 자기 자신 때문에 억제되므로 주기 보내기로 대신한다.)
import type { JobSender } from '../jobs/registry.js';
import type { OutboxHandler } from '../jobs/outbox.js';
import { startExportWake, type ChannelWake } from '../outputs/table-def-wake.js';
import { errText, type Logger } from '../log.js';
import { JUDGE_SCAN, JUDGE_SCAN_KEY, JUDGE_WAKE_CHANNEL } from './scan.js';

export const sendJudgeScan = (s: JobSender): Promise<string | null> => s.send(JUDGE_SCAN, {}, { singletonKey: JUDGE_SCAN_KEY });

export interface JudgeWake { stop(): Promise<void> }

export function startJudgeWake(o: { url: string; sender: JobSender; intervalSec: number; log?: Logger; debounceMs?: number }): JudgeWake {
  const fire = () => sendJudgeScan(o.sender).catch((e: unknown) => { o.log?.warn('판정 훑기 보내기 실패', { err: errText(e) }); return null; });
  const listen: ChannelWake = startExportWake({ url: o.url, channel: JUDGE_WAKE_CHANNEL, label: '판정 투영', appName: 'neodb-worker-judge-wake', onWake: fire, ...(o.log ? { log: o.log } : {}), ...(o.debounceMs !== undefined ? { debounceMs: o.debounceMs } : {}) });
  const timer = setInterval(() => { void fire(); }, o.intervalSec * 1000);
  timer.unref();
  return {
    stop: async () => {
      clearInterval(timer);
      await listen.stop();
    },
  };
}

/** outbox dict.applied 처리기 — 사전 반영 뒤 훑기를 깨운다(멱등: 몇 번 불려도 훑기 하나 — 세대는 트리거가 이미 올렸다) */
export function createJudgeOutboxHandler(getSender: () => JobSender): OutboxHandler {
  return async () => {
    await sendJudgeScan(getSender());
  };
}
