import type { AuditWriteInput } from './audit.js';
import type { OutboxWrite } from './approval.js';
import { DICT_KINDS, type DictKind } from './dict.js';
import { INT4_MAX } from './idempotency.js';
import type { NotifyText } from './notify.js';

/**
 * 공표 차수(FB-6) · 영구 삭제(MD-24) · 연관 재진단(MD-35) 계약(T-P3-201) — 형 · 파서 · 문구. 순수.
 * 조각 = contract/fragments/dict-publish.openapi.json, 판정 = @neodb/rules dict-publish · dict-life · dict-related, 표 = @neodb/db schema-publications(0029).
 */
type Check<T> = { ok: true; value: T } | { ok: false; field: string };
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const WHY_MAX = 1000;
const whyOk = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= WHY_MAX;
const extra = (o: Record<string, unknown>, keys: readonly string[]): string | undefined => Object.keys(o).find((k) => !keys.includes(k));

/* ---------- 공표 ---------- */

export interface DictPublishBody { why: string; targetHash: string }
/** POST /publications 본문 — targetHash = 공표 창을 열 때 받은 대상 해시(그사이 새 승인이 반영됐는지 견준다) */
export function checkDictPublishBody(v: unknown): Check<DictPublishBody> {
  const o = obj(v);
  if (!o || !whyOk(o.why)) return { ok: false, field: 'why' };
  if (typeof o.targetHash !== 'string' || !/^[0-9a-f]{64}$/.test(o.targetHash)) return { ok: false, field: 'targetHash' };
  const x = extra(o, ['why', 'targetHash']);
  return x ? { ok: false, field: x } : { ok: true, value: { why: o.why.trim(), targetHash: o.targetHash } };
}

/** If-Match(공표의 rev = 지금 차수, 한 번도 공표하지 않았으면 0) · 쿼리 pub — 정수로, 아니면 null */
export function parsePublishRound(v: string | undefined): number | null {
  const m = /^(?:W\/)?"?(\d{1,10})"?$/.exec(v ?? '');
  return m && Number(m[1]) <= INT4_MAX ? Number(m[1]) : null;
}

/** 409 detail.reason — round 그사이 다른 공표 · targets 대상이 바뀜(둘 다 CONFLICT_STALE_REVISION) · empty 대상 없음(CONFLICT_STATE) */
export const DICT_PUBLISH_CONFLICTS = ['round', 'targets', 'empty'] as const;

/** 변경 내역의 공표 행 이름 · 감사 target */
export const dictPublishRowName = (round: number): string => `제정 ${round}차 공표`;
export const DICT_PUBLISH_ACT = '사전 공표';
/** 모두에게(공표한 사람 제외) — 목업 dictionary.html 476줄 */
export const dictPublishedText = (round: number, why: string): NotifyText => ({ title: `기관 사전 제정 ${round}차 공표`, body: why, href: `/dict-history?pub=${round}` });

/* ---------- 생애 · 영구 삭제 ---------- */

/** active 사용 · retired 사용 중지(미사용) · archived 삭제 보관(V0 — 복원 없음) */
export const DICT_LIFES = ['active', 'retired', 'archived'] as const;
export type DictLife = (typeof DICT_LIFES)[number];
export const DICT_LIFE_NAME: Readonly<Record<DictLife, string>> = { active: '유효', retired: '사용 중지', archived: '삭제 보관' };

export interface DictPurgeBody { confirmName: string; why: string }
/** POST /dictionary/{kind}/{id}/purge 본문 — confirmName은 항목 이름과 글자 그대로 같아야 한다(다듬지 않는다) */
export function checkDictPurgeBody(v: unknown): Check<DictPurgeBody> {
  const o = obj(v);
  if (!o || typeof o.confirmName !== 'string' || !o.confirmName) return { ok: false, field: 'confirmName' };
  if (!whyOk(o.why)) return { ok: false, field: 'why' };
  const x = extra(o, ['confirmName', 'why']);
  return x ? { ok: false, field: x } : { ok: true, value: { confirmName: o.confirmName, why: o.why.trim() } };
}

/** 막는 이유(409 CONFLICT_STATE detail.reason) — not_archived 삭제 보관이 아님 · pending 진행 중 신청 · referenced 참조가 남음 */
export const DICT_PURGE_BLOCKS = ['not_archived', 'pending', 'referenced'] as const;
export type DictPurgeBlock = (typeof DICT_PURGE_BLOCKS)[number];

/** 감사 행(실행자 · IP는 부르는 쪽) — 목업 dictionary.html 868줄 */
export function dictPurgeAudit(x: { kind: DictKind; id: string; name: string; ver: number; why: string; docId: string | null }): Omit<AuditWriteInput, 'actor'> {
  return { act: '영구 삭제', target: `${x.name} (${x.id})`, why: x.why, before: { kind: x.kind, id: x.id, name: x.name, ver: x.ver, docId: x.docId }, after: null };
}

/* ---------- 연관 재진단 ---------- */

export interface DictRef { kind: DictKind; id: string }
/** 작업 하나가 받는 바뀐 항목 수 상한 — 넘으면 나눠 쓴다 */
export const DICT_REDIAG_MAX = 500;

/**
 * 재진단 작업 — 새 topic을 만들지 않고 dict.applied 본문에 rediag(바뀐 항목)를 더한다(판정 훑기를 깨우는 기존 처리기는 본문을 보지 않는다).
 * 업무 키: 결재 반영 = 기존 `dict.applied:<문서>`, 영구 삭제 = `dict.purged:<종류>:<id>`.
 */
export const dictRediagOutbox = (bizKey: string, items: readonly DictRef[], more: Record<string, unknown> = {}): OutboxWrite => ({ bizKey, topic: 'dict.applied', payload: { ...more, rediag: items.map((x) => ({ kind: x.kind, id: x.id })) } });

/** dict.applied 본문 → 다시 진단할 항목(목록이 없으면 빈 목록 — 0029 전에 쓴 행), 모양이 틀리면 null */
export function parseDictRediagPayload(payload: unknown): DictRef[] | null {
  const o = obj(payload);
  if (!o) return null;
  if (o.rediag === undefined) return [];
  if (!Array.isArray(o.rediag) || o.rediag.length > DICT_REDIAG_MAX) return null;
  const out: DictRef[] = [];
  for (const x of o.rediag) {
    const r = obj(x);
    const kind = DICT_KINDS.find((k) => k === r?.kind);
    if (!kind || typeof r!.id !== 'string' || !r!.id) return null;
    out.push({ kind, id: r!.id });
  }
  return out;
}
