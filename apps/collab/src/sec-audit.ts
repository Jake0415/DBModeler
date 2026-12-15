// 보안 속성 직접 지정 · 도메인으로 되돌림 감사(T-P5-407 F-1688 — 33 §3-3 · @neodb/domain ATTR_SECURITY_AUDIT).
// 화면이 따로 보내는 요청에 기대지 않고, 서버가 받은 공동 편집 갱신에서 바뀐 속성 `sec` 칸을 찾아 그 갱신의 저장(store.saveBatch)과
// 한 트랜잭션에 감사 행을 넣는다 — 갱신이 저장되면 감사도 남고, 감사를 못 넣으면 갱신도 저장되지 않는다(다시 시도).
//  · 대상: 이미 있던 속성의 `sec` 칸이 이 트랜잭션에서 바뀐 것만. 새로 만든 속성(붙여 넣기 · 가져오기)에 함께 온 값 · 같은 뜻의 값 다시 쓰기는 빼고,
//    지운(del) 엔터티 · 속성도 뺀다. 서버 묶음(ORIGIN.batch — 체크포인트 되돌림 · 가져오기 등)은 그 묶음이 자기 감사를 남기므로 부르는 쪽이 넣지 않는다.
//  · 행위: 새 값이 있으면 set(‘보안 속성 직접 지정’), 없으면 reset(‘보안 속성 도메인으로 되돌림’). 사유 = 새 값의 사유(되돌림은 빈 글).
import * as Y from 'yjs';
import { ATTR_SECURITY_AUDIT, attrSecurityFrom, type AttrSecurity } from '@neodb/domain';
import { canonicalize } from '@neodb/model-doc';
import type { AuditRowInput } from '@neodb/db';

type YType = Y.Transaction['changed'] extends Map<infer K, unknown> ? K : never;
type AuditJson = NonNullable<AuditRowInput['after']>;

export interface SecChange {
  entityId: string;
  attrId: string;
  entity: { name: string; phys: string };
  attr: { name: string; phys: string };
  before: AttrSecurity | null;
  after: AttrSecurity | null;
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const live = (m: Y.Map<unknown>): boolean => m.get('del') === undefined || m.get('del') === null;

/** 속성 맵이면 [엔터티 맵, 엔터티 id, 속성 id] — entities.<eid>.attrs.<aid> 경로가 아니면 null */
function attrPath(doc: Y.Doc, type: YType): { ent: Y.Map<unknown>; entityId: string; attrId: string } | null {
  if (!(type instanceof Y.Map)) return null;
  const it = type._item;
  if (!it || it.parentSub === null) return null;
  const attrs = it.parent as YType;
  if (!attrs._item || attrs._item.parentSub !== 'attrs') return null;
  const ent = attrs._item.parent as YType;
  if (!(ent instanceof Y.Map) || !ent._item || ent._item.parentSub === null) return null;
  if (ent._item.parent !== doc.getMap('entities')) return null;
  return { ent, entityId: ent._item.parentSub, attrId: it.parentSub };
}

/**
 * 트랜잭션 하나가 바꾼 보안 칸(afterTransaction 안에서 부른다 — 이전 값은 그 트랜잭션의 지운 항목에서 읽는다).
 * 순서: 엔터티 id · 속성 id.
 */
export function secChangesOfTransaction(tr: Y.Transaction): SecChange[] {
  const out: SecChange[] = [];
  for (const [type, subs] of tr.changed) {
    if (!subs.has('sec')) continue;
    const at = attrPath(tr.doc, type);
    if (!at) continue;
    const attr = type as unknown as Y.Map<unknown>;
    // 이 트랜잭션에서 만든 속성은 changed에 따로 오지 않는다(부모 쪽 키로만) — 여기 온 것은 이미 있던 속성
    if (!live(attr) || !live(at.ent)) continue;
    const ev = new Y.YMapEvent(attr, tr, new Set(['sec']));
    const ch = ev.keys.get('sec');
    if (!ch) continue;
    const before = attrSecurityFrom(ch.action === 'add' ? undefined : ch.oldValue);
    const after = attrSecurityFrom(attr.get('sec'));
    if (canonicalize(before) === canonicalize(after)) continue;
    out.push({
      entityId: at.entityId, attrId: at.attrId,
      entity: { name: str(at.ent.get('name')), phys: str(at.ent.get('phys')) },
      attr: { name: str(attr.get('name')), phys: str(attr.get('phys')) },
      before, after,
    });
  }
  return out.sort((a, b) => (a.entityId === b.entityId ? (a.attrId < b.attrId ? -1 : a.attrId > b.attrId ? 1 : 0) : a.entityId < b.entityId ? -1 : 1));
}

export interface SecAuditCtx {
  areaId: string;
  areaName: string;
  ver: number;
  /** 그 갱신의 반영 순번 */
  seq: number;
  sysCode: string;
  actor: { id: string; name: string };
}

/** 감사 행 입력(행마다 한 속성) — 대상 ‘영역 › 엔터티 › 속성(컬럼)’, 이전 → 새 값은 before · after의 sec */
export function secAuditInputs(changes: readonly SecChange[], c: SecAuditCtx): AuditRowInput[] {
  return changes.map((x) => {
    const at = { areaId: c.areaId, ver: c.ver, entityId: x.entityId, attrId: x.attrId, column: x.attr.phys };
    return {
      act: x.after ? ATTR_SECURITY_AUDIT.set : ATTR_SECURITY_AUDIT.reset,
      kind: 'work' as const,
      actor: c.actor,
      sysCode: c.sysCode,
      ip: null,
      target: `${c.areaName} › ${x.entity.name} › ${x.attr.name}(${x.attr.phys})`,
      why: x.after?.why ?? '',
      before: { ...at, sec: x.before } as unknown as AuditJson,
      after: { ...at, sec: x.after, seq: c.seq } as unknown as AuditJson,
    };
  });
}
