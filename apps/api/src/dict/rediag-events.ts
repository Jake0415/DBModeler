import { DICT_REDIAG_MAX, dictRediagOutbox, type DictRef, type OutboxWrite } from '@neodb/domain';

/** 재진단 outbox(dict.applied) — 다시 진단할 항목을 DICT_REDIAG_MAX개씩 나눈다. 첫 행만 more(반영 본문)를 싣고, 나머지는 업무 키에 :2, :3 … */
export function rediagOutboxes(bizKey: string, items: readonly DictRef[], more: Record<string, unknown> = {}): OutboxWrite[] {
  const out = [dictRediagOutbox(bizKey, items.slice(0, DICT_REDIAG_MAX), more)];
  for (let i = DICT_REDIAG_MAX; i < items.length; i += DICT_REDIAG_MAX) out.push(dictRediagOutbox(`${bizKey}:${out.length + 1}`, items.slice(i, i + DICT_REDIAG_MAX)));
  return out;
}
