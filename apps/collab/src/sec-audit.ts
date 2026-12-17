// 보안 속성 직접 지정 · 도메인으로 되돌림 감사(T-P5-407 F-1688 — 33 §3-3 · @neodb/domain ATTR_SECURITY_AUDIT).
// 화면이 따로 보내는 요청에 기대지 않고, 서버가 받은 공동 편집 갱신에서 바뀐 속성 `sec` 칸을 찾아 그 갱신의 저장(store.saveBatch)과
// 한 트랜잭션에 감사 행을 넣는다 — 갱신이 저장되면 감사도 남고, 감사를 못 넣으면 갱신도 저장되지 않는다(다시 시도).
//  · 대상: 이미 있던 속성의 `sec` 칸이 이 트랜잭션에서 바뀐 것 + 이 트랜잭션에서 새로 생긴 속성(엔터티)의 저장되는 보안 값이 도메인 상속(없음)이 아닌 것
//    (수정 1 TP5407-01 — 오프라인에서 만들고 지정한 두 편집이 재연결 때 한 갱신으로 합쳐져도 빠지지 않게. 붙여 넣기로 값과 함께 온 속성도 직접 지정으로 남긴다).
//    같은 뜻의 값 다시 쓰기는 빼고, 지운(del) 엔터티 · 속성도 뺀다.
//    수정 2 TP5407-06 — 복사로 승계한 값은 직접 지정이 아니다: 서버가 원본 확정본과 대조한 새 참조 사본(COLLAB_CHECK_NEW_REFS 켬)의 속성 ·
//    서버 묶음이 새로 만든 속성(가져오기 · 이동 · 복원)은 뺀다. 서버가 검증할 수 없는 복사(클라이언트 표시)는 우회가 되므로 직접 지정으로 남긴다.
//  · 서버 묶음(ORIGIN.batch — 체크포인트 되돌림 · 가져오기 등)은 묶음 저장 거래(batch/tx.ts)가 묶음 전후 상태를 비교(secChangesBetween)해 같은 거래에 남긴다(TP5407-02).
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

/** 참조 사본 엔터티(ref = 다른 영역 원본) */
const isRefCopy = (ent: Y.Map<unknown>): boolean => {
  const r = ent.get('ref');
  return typeof r === 'object' && r !== null;
};

export interface SecTxOptions {
  /**
   * 수정 2 TP5407-06 — 새 참조 사본의 속성 보안 값을 승계로 보고 빼도 되는가. 서버가 그 사본을 원본 확정본과 대조했을 때만 켠다
   * (doc-ctl = COLLAB_CHECK_NEW_REFS). 꺼져 있으면 사본 내용을 클라이언트가 마음대로 넣을 수 있어 빼면 감사 우회가 되므로 직접 지정으로 남긴다.
   */
  trustRefCopies?: boolean;
}

/**
 * 트랜잭션 하나가 바꾼 보안 칸(afterTransaction 안에서 부른다 — 이전 값은 그 트랜잭션의 지운 항목에서 읽는다).
 * 순서: 엔터티 id · 속성 id.
 */
export function secChangesOfTransaction(tr: Y.Transaction, opts: SecTxOptions = {}): SecChange[] {
  const out = new Map<string, SecChange>();
  const ents = tr.doc.getMap('entities');
  // 이 트랜잭션에서 만든 타입 — 그 안의 칸 바뀜은 changed에 따로 오지 않는다(부모 쪽 키로만, 수정 1 TP5407-01)
  const isNew = (t: unknown): t is Y.Map<unknown> =>
    t instanceof Y.Map && !!t._item && t._item.id.clock >= (tr.beforeState.get(t._item.id.client) ?? 0);
  /** 새로 생긴 속성 — 저장되는 보안 값이 있으면(도메인 상속이 아니면) 직접 지정(이전 = 없음) */
  const fresh = (ent: Y.Map<unknown>, entityId: string, attr: unknown, attrId: string): void => {
    if (!(attr instanceof Y.Map) || !live(attr) || !live(ent)) return;
    // 수정 2 TP5407-06 — 서버가 원본 확정본과 대조한 새 참조 사본(참조 가져오기 = 복사)의 속성 값은 승계 — 직접 지정이 아니다
    if (opts.trustRefCopies && isRefCopy(ent) && isNew(ent)) return;
    const after = attrSecurityFrom(attr.get('sec'));
    if (after) out.set(`${entityId}\u0000${attrId}`, change(ent, entityId, attr, attrId, null, after));
  };
  const freshAll = (ent: Y.Map<unknown>, entityId: string, attrs: unknown): void => {
    if (attrs instanceof Y.Map) attrs.forEach((a, aid) => fresh(ent, entityId, a, aid));
  };
  for (const [type, subs] of tr.changed) {
    const m: unknown = type;
    // 새 엔터티(그 속성 전부)
    if (m === ents) {
      for (const eid of subs) if (eid !== null && isNew(ents.get(eid))) { const ent = ents.get(eid) as Y.Map<unknown>; freshAll(ent, eid, ent.get('attrs')); }
      continue;
    }
    if (m instanceof Y.Map && m._item && m._item.parentSub !== null) {
      // 이미 있던 엔터티의 속성 맵을 새로 둠
      if (m._item.parent === ents && subs.has('attrs')) {
        const attrs: unknown = m.get('attrs');
        if (isNew(attrs)) freshAll(m, m._item.parentSub, attrs);
      }
      // 이미 있던 속성 맵에 새 속성
      if (m._item.parentSub === 'attrs') {
        const ent: unknown = m._item.parent;
        if (ent instanceof Y.Map && ent._item?.parent === ents && ent._item.parentSub !== null) {
          const entityId = ent._item.parentSub;
          for (const aid of subs) if (aid !== null && isNew(m.get(aid))) fresh(ent, entityId, m.get(aid), aid);
        }
        continue;
      }
    }
    if (!subs.has('sec')) continue;
    const at = attrPath(tr.doc, type);
    if (!at) continue;
    const attr = type as unknown as Y.Map<unknown>;
    // 여기 온 것은 이미 있던 속성(새 속성은 위에서)
    if (!live(attr) || !live(at.ent)) continue;
    const ev = new Y.YMapEvent(attr, tr, new Set(['sec']));
    const ch = ev.keys.get('sec');
    if (!ch) continue;
    const before = attrSecurityFrom(ch.action === 'add' ? undefined : ch.oldValue);
    const after = attrSecurityFrom(attr.get('sec'));
    if (canonicalize(before) === canonicalize(after)) continue;
    out.set(`${at.entityId}\u0000${at.attrId}`, change(at.ent, at.entityId, attr, at.attrId, before, after));
  }
  return sortChanges([...out.values()]);
}

function change(ent: Y.Map<unknown>, entityId: string, attr: Y.Map<unknown>, attrId: string, before: AttrSecurity | null, after: AttrSecurity | null): SecChange {
  return {
    entityId, attrId,
    entity: { name: str(ent.get('name')), phys: str(ent.get('phys')) },
    attr: { name: str(attr.get('name')), phys: str(attr.get('phys')) },
    before, after,
  };
}

const sortChanges = (xs: SecChange[]): SecChange[] =>
  xs.sort((a, b) => (a.entityId === b.entityId ? (a.attrId < b.attrId ? -1 : a.attrId > b.attrId ? 1 : 0) : a.entityId < b.entityId ? -1 : 1));

/** 문서의 속성마다 보안 값 — 키 = 엔터티 id · 속성 id. alive = 엔터티 · 속성이 살아 있는가(지운 것도 넣는다 — 되살림 비교용) */
function secIndex(doc: Y.Doc): Map<string, { ent: Y.Map<unknown>; entityId: string; attr: Y.Map<unknown>; attrId: string; sec: AttrSecurity | null; alive: boolean }> {
  const out = new Map<string, { ent: Y.Map<unknown>; entityId: string; attr: Y.Map<unknown>; attrId: string; sec: AttrSecurity | null; alive: boolean }>();
  doc.getMap('entities').forEach((ent, entityId) => {
    if (!(ent instanceof Y.Map)) return;
    const attrs = ent.get('attrs');
    if (!(attrs instanceof Y.Map)) return;
    attrs.forEach((attr, attrId) => {
      if (attr instanceof Y.Map) out.set(`${entityId}\u0000${attrId}`, { ent, entityId, attr, attrId, sec: attrSecurityFrom(attr.get('sec')), alive: live(ent) && live(attr) });
    });
  });
  return out;
}

/**
 * 두 문서 상태 사이의 보안 값 바뀜(수정 1 TP5407-02 — 서버 묶음: 체크포인트 되돌림 · 가져오기 등이 저장 거래에서 부른다).
 * 뒤 상태에 살아 있는 속성만 · 같은 뜻은 뺀다. 지운 속성은 뺀다.
 * 수정 2 TP5407-06 — 앞 상태에 없던 속성(묶음이 새로 만든 것 — 가져오기 · 이동 · 복원 사본)의 보안 값은 승계라 뺀다(묶음 자체의 감사 행에 맡김).
 * 앞에서 지워져 있던 속성을 되살렸으면 지우기 전 값과 견준다(같은 값으로 되살림은 바뀜 아님).
 */
export function secChangesBetween(before: Y.Doc, after: Y.Doc): SecChange[] {
  const b = secIndex(before);
  const out: SecChange[] = [];
  for (const [k, x] of secIndex(after)) {
    if (!x.alive) continue;
    const was = b.get(k);
    if (!was) continue;
    const prev = was.sec;
    if (canonicalize(prev) === canonicalize(x.sec)) continue;
    out.push(change(x.ent, x.entityId, x.attr, x.attrId, prev, x.sec));
  }
  return sortChanges(out);
}

/** 이동 감사에 남기는 승계 보안 값 하나(F-1701) */
export interface InheritedSec { entityId: string; attrId: string; column: string; before: AttrSecurity | null; after: AttrSecurity | null }

/**
 * (F-1701) 묶음이 다른 영역에서 승계한 엔터티(inherited — 예: 영역 이동이 대상 참조 사본을 실체화하며 기존 속성 ID를 재사용)의 보안 값 바뀜을 가른다.
 * 그 값은 원본에서 따라온 것이라 속성마다 보안 감사(직접 지정 · 되돌림)가 아니라 묶음(이동) 감사 행에만 남긴다 — direct만 secAuditInputs로.
 */
export function splitInheritedSec(changes: readonly SecChange[], inherited: readonly string[] | undefined): { direct: SecChange[]; inherited: InheritedSec[] } {
  if (!inherited || inherited.length === 0) return { direct: [...changes], inherited: [] };
  const ids = new Set(inherited);
  const direct: SecChange[] = [], moved: InheritedSec[] = [];
  for (const c of changes) {
    if (ids.has(c.entityId)) moved.push({ entityId: c.entityId, attrId: c.attrId, column: c.attr.phys, before: c.before, after: c.after });
    else direct.push(c);
  }
  return { direct, inherited: moved };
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
