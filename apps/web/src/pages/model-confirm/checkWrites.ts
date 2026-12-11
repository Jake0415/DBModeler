/**
 * 모델 검증 패널의 문서 쓰기(G6F02) — 꽂는 자리의 쓰기 손잡이(host.edit)로만 쓴다.
 * - [예외 기록](목업 exr-go 1246줄): 누르는 순간 이름으로 다시 찾아 s = ex · 사유, 후보 연결(cand)은 지움 — 못 찾으면 쓰지 않음(BH-model-327 · 328)
 * - [입력] 정의 · 설명 저장(목업 saveDef — BH-model-449 · 453)
 * - PK 필수 자동 켜기(BH-model-466): 편집할 수 있는 작업본을 열면 PK인데 필수가 꺼진 속성을 켠다 — 사람의 되돌리기 대상이 아니게 별도 출처로
 */
import type { ModelCheckItem } from '@neodb/domain';
import { attrsOf, entitiesMap, liveItems, setAttrStd, transactAtomic } from '@neodb/model-doc';
import type * as Y from 'yjs';
import { LOCAL } from '../model/collabPort';
import * as ed from '../model/edits';
import { fieldNow, movedField } from './fieldEdits';
import type { ModelCheckItems } from './modelCheckPort';

/** 예외로 둘 속성을 이름으로 다시 찾아 기록 — 쓴 속성 id, 못 찾으면 null */
export function recordException(doc: Y.Doc, entityId: string, attrName: string, reason: string): string | null {
  const e = liveItems(doc).entities.find((x) => x.id === entityId);
  const a = e?.attrs.find((x) => x.name === attrName);
  if (!e || !a) return null;
  transactAtomic(doc, (w) => setAttrStd(w, entityId, a.id, { s: 'ex', exReason: reason.trim(), cand: null }), LOCAL);
  return a.id;
}

/** 정의(엔터티) · 설명(속성) 저장 — 바뀌었나 */
export function saveDesc(doc: Y.Doc, entityId: string, attrId: string | null, v: string): boolean {
  return attrId ? ed.setAttr(doc, entityId, attrId, { desc: v }) : ed.setEntityDesc(doc, entityId, v);
}

/** 저장하지 않은 칸 — 동료가 그사이 바꿨다(now = 지금 값, 지워졌으면 null) */
export interface DescMoved {
  e: string;
  ai: string | null;
  now: string | null;
}

/** 정의 · 설명 여러 건을 갱신 하나로([표로 한 번에 입력] — BH-model-485). 사용자가 본 값(was)과 지금 값이 다르면 쓰지 않고 돌려준다 */
export function saveDescs(doc: Y.Doc, list: ReadonlyArray<{ e: string; ai: string | null; v: string; was: string }>): { n: number; moved: DescMoved[] } {
  const items = liveItems(doc);
  const todo: typeof list[number][] = [], moved: DescMoved[] = [];
  for (const x of list) {
    const now = fieldNow(items, { ...x, f: 'desc' });
    if (now === x.v) continue; // 동료가 같은 값을 적었다
    if (movedField(items, { ...x, f: 'desc' })) moved.push({ e: x.e, ai: x.ai, now });
    else todo.push(x);
  }
  if (todo.length)
    transactAtomic(
      doc,
      (w) => {
        for (const x of todo) (x.ai ? attrsOf(w, x.e)?.get(x.ai) : entitiesMap(w).get(x.e))?.set('desc', x.v);
      },
      LOCAL,
    );
  return { n: todo.length, moved };
}

/** [부모 키 타입으로 맞추기](BH-model-484) — 검증 항목의 관계가 짝지은 부모 키 그대로(이름으로 다시 찾지 않음). 바꾼 속성 수 */
export function fixFkTypes(doc: Y.Doc, list: readonly ModelCheckItem[]): number {
  const { entities, relations } = liveItems(doc);
  const todo = list.flatMap((x) => {
    const r = relations.find((y) => y.id === x.rel);
    const k = r && entities.find((e) => e.id === r.from)?.attrs.find((a) => a.pk && a.id === r.fk.find((f) => f.child === x.ai)?.parent);
    return r && k && x.ai ? [{ eid: r.to, aid: x.ai, patch: { type: k.type, len: k.len, scale: k.scale, dom: k.dom } }] : [];
  });
  return ed.setAttrs(doc, todo);
}

/** PK인데 필수가 꺼진 속성(참조 사본 · 지운 항목 제외) */
export function pkNnOff(items: ModelCheckItems | null | undefined): Array<{ e: string; a: string }> {
  const out: Array<{ e: string; a: string }> = [];
  for (const e of items?.entities ?? []) {
    if (e.ref) continue;
    for (const a of e.attrs) if (a.pk && !a.nn) out.push({ e: e.id, a: a.id });
  }
  return out;
}

/** 자동 고침 출처 — 되돌리기(LOCAL만 추적)에 들어가지 않는다 */
export const AUTO_FIX = { tab: 'auto-fix' } as const;

/** PK 필수 자동 켜기 — 켠 속성 수 */
export function fixPkNn(doc: Y.Doc, list: ReadonlyArray<{ e: string; a: string }>): number {
  let n = 0;
  transactAtomic(
    doc,
    (w) => {
      for (const x of list) {
        const a = attrsOf(w, x.e)?.get(x.a);
        if (!a || a.get('del') || !a.get('pk') || a.get('nn')) continue;
        a.set('nn', true);
        n++;
      }
    },
    AUTO_FIX,
  );
  return n;
}
