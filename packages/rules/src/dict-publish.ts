import { dictPublishedText, type DictItemOp, type DictKind, type DictLife, type DictPurgeBlock } from '@neodb/domain';
import type { RulesCtx } from './access.js';
import type { NotifyDraft } from './notify.js';
import { sha256Hex } from './snapshot-hash.js';

/** 공표 차수(FB-6) · 사전 항목 생애 · 영구 삭제 조건(MD-12 · 17 · 24) 판정(T-P3-201). 순수 */

/* ---------- 공표 ---------- */

/** 아직 공표되지 않은 변경 한 건(최근 순) — @neodb/db readUnpublished */
export interface PublishTarget { docId: string; itemKey: string; kind: DictKind; itemId: string | null; name: string; act: DictItemOp }
export interface PublishSummary {
  /** 변경 기록 수 */
  changes: number;
  /** 항목 수(같은 항목의 여러 변경은 하나) = adds + chgs + rets */
  items: number;
  adds: number;
  chgs: number;
  rets: number;
}

/**
 * 항목 단위 요약(목업 dictionary.html 454 ~ 459줄) — 마지막 변경이 사용 중지 · 삭제면 ‘사용 중지’, 그 사이 추가가 있으면 ‘추가’, 그 밖은 ‘변경’.
 * 삭제는 목업 요약에 칸이 없어 사용 중지에 센다. rows는 최근 순.
 */
export function publishSummary(rows: readonly PublishTarget[]): PublishSummary {
  const per = new Map<string, PublishTarget[]>();
  for (const r of rows) {
    const k = JSON.stringify([r.kind, r.itemId ?? `${r.docId}/${r.itemKey}`]);
    per.set(k, [...(per.get(k) ?? []), r]);
  }
  const out: PublishSummary = { changes: rows.length, items: per.size, adds: 0, chgs: 0, rets: 0 };
  for (const L of per.values()) {
    const last = L[0]!.act;
    out[last === 'retire' || last === 'delete' ? 'rets' : L.some((r) => r.act === 'add') ? 'adds' : 'chgs'] += 1;
  }
  return out;
}

/** 확인한 대상과 지금 대상이 같은지 견주는 해시 — (문서, 항목 키) 모음, 순서와 상관없다 */
export const publishTargetHash = (rows: ReadonlyArray<Pick<PublishTarget, 'docId' | 'itemKey'>>): string => sha256Hex(JSON.stringify(rows.map((r) => JSON.stringify([r.docId, r.itemKey])).sort()));

/** 공표 알림 — 중지되지 않은 모두(공표한 사람 제외). 업무 키 `publish:<차수>` */
export function dictPublishedNotices(ctx: RulesCtx, round: number, why: string, byId: string): NotifyDraft[] {
  const to = ctx.users.filter((u) => u.status !== 'stopped' && u.id !== byId).map((u) => u.id).sort();
  return to.length ? [{ to, kind: 'sys', target: { t: 'org' }, ...dictPublishedText(round, why) }] : [];
}

/* ---------- 생애 · 삭제 조건 ---------- */

/**
 * 사전 행의 생애 — 삭제 보관(V0)은 **폐기 행 + 반영된 삭제 항목**(appr.doc_items op delete · applied)이다. 011의 ‘연결 끊김’(judgeDictOf)과 같은 원천이라
 * 사전 상태 값을 따로 늘리지 않는다. 폐기된 행을 다시 사용으로 바꾸는 신청은 없으므로(복원 없음) 한 번 삭제 보관이면 영구 삭제까지 그대로다.
 */
export const dictLifeOf = (status: 'active' | 'retired', deleteApplied: boolean): DictLife => (status === 'active' ? 'active' : deleteApplied ? 'archived' : 'retired');

/** 남은 참조 수 — models 모델 사용처(모든 시스템의 최신 작업 모델) · terms 용어 + 엔터티 용어 · archived 삭제 보관 항목(외래 키가 남아 먼저 영구 삭제해야 함) */
export interface DictRefCounts { models: number; terms: number; domains: number; codes: number; archived: number }

/** ‘모델 2곳 · 용어 3개’ — 목업 dictionary.html 858줄 · dictDeps.text */
export const dictRefText = (r: DictRefCounts): string =>
  [r.models && `모델 ${r.models}곳`, r.terms && `용어 ${r.terms}개`, r.domains && `도메인 ${r.domains}개`, r.codes && `코드 ${r.codes}개`, r.archived && `삭제 보관 항목 ${r.archived}개`].filter(Boolean).join(' · ');

/** 삭제 신청을 막는가(목업 app.js delBlock · FB-4) — 단어 · 도메인은 사전 안 참조, 코드는 모델 사용처, 용어는 막지 않는다. 미사용(사용 중지)은 무엇도 막지 않는다(MD-12) */
export function dictRefBlock(kind: DictKind, r: DictRefCounts): boolean {
  if (kind === 'word' || kind === 'domain') return r.terms + r.domains + r.codes > 0;
  return kind === 'code' && r.models > 0;
}

/** 영구 삭제를 막는 이유(없으면 null) — 용어 · 엔터티 용어는 참조가 남아도 지운다(FB-4: 작업본은 연결 끊김, 확정본은 당시 표준 그대로) */
export function purgeBlock(x: { kind: DictKind; life: DictLife; pending: boolean; refs: DictRefCounts }): DictPurgeBlock | null {
  if (x.life !== 'archived') return 'not_archived';
  if (x.pending) return 'pending';
  return x.kind !== 'term' && x.kind !== 'entity-term' && dictRefText(x.refs) !== '' ? 'referenced' : null;
}
