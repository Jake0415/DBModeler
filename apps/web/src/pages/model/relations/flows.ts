/**
 * 406c 화면 흐름(문맥 ctx를 받는 함수) — 관계 만들기(makeRel) · 해소 창 열기(startDup) · 논리/물리/통합 전환(enterMode) · PK 켜기/끄기 · 지움(keyFlow).
 * 문서 쓰기는 relEdits · keys(transactAtomic) · applyFkPlan으로만. 문구는 목업 그대로.
 */
import { applyFkPlan, liveItems, type AttrSnap, type EntitySnap } from '@neodb/model-doc';
import { LOCAL } from '../collabPort';
import { deleteKeyAttr, dropPlain, kidsNote, pkKids, pkOff, pkOn, pkSeeds, type Kid } from '../keys';
import { gateA } from '../phys/gateA';
import { modeKey, type Mode, type PhysCtx } from '../phys/physView';
import type { ModelCtx } from '../registry';
import { createOpts, createdToast, issueText, needRows, planFk, relationCreate, statsOf, toFkPlan, type RelType } from './relOps';
import { XOR_BAD, XOR_HINT, XOR_NEXT, XOR_OFF, canXor, groupXor, ungroupXor } from './relEdits';
import { relState, setRel, type DupSpec } from './relStore';

const josa = (w: string, a: string, b: string) => {
  const c = w.charCodeAt(w.length - 1);
  return c >= 0xac00 && c <= 0xd7a3 ? ((c - 0xac00) % 28 ? a : b) : `${a}(${b})`;
};
export const eul = (w: string) => `${w}${josa(w, '을', '를')}`;
export const jo = (w: string) => josa(w, '을', '를');
const nameOf = (ctx: ModelCtx, id: string) => ctx.items.entities.find((e) => e.id === id)?.name ?? '';

/** 만든 관계를 고르고 패널 제목으로 초점(F-011) */
export function focusRel(ctx: ModelCtx, id: string) {
  ctx.actions.select(id);
  ctx.actions.openPanel();
  requestAnimationFrame(() => {
    const h = document.getElementById('rp-title');
    if (!h) return;
    h.setAttribute('tabindex', '-1');
    h.focus();
  });
}
export const focusNode = (id: string) =>
  requestAnimationFrame(() => {
    const el = id.startsWith('#') ? document.querySelector<HTMLElement>(id) : document.getElementById(`n-${id}`);
    if (!el) return;
    if (!id.startsWith('#')) el.tabIndex = -1;
    el.focus();
  });

/** 해소 창 — 겹침이 없으면 묻지 않고 바로 done, 순환이면 막음, 있으면 창(1건 팝오버 · 2건 이상 모달) */
export function startDup(ctx: ModelCtx, spec: DupSpec) {
  const p = planFk(ctx.items, spec.seeds, new Map(), spec.opts);
  if (p.fail) {
    ctx.actions.toast(p.fail, 'danger');
    spec.cancel?.();
    return;
  }
  if (!needRows(p.rows).length) {
    const issues = spec.done(p.rows);
    if (issues?.length) ctx.actions.toast(issueText(issues[0]!), 'danger');
    return;
  }
  setRel({ dup: spec, picker: null });
}

/** 관계 만들기(목업 makeRel) — 부모 → 자식 · 종류 */
export function makeRel(ctx: ModelCtx, from: string, to: string, kind: RelType) {
  if (!ctx.actions.guard()) return;
  const o = relationCreate(ctx.items, from, to, kind);
  if (!o) return;
  const pn = nameOf(ctx, from), cn = nameOf(ctx, to);
  if (o.t === 'ref-child') return ctx.actions.toast(o.msg, 'info');
  if (o.t === 'loop') return ctx.actions.toast(o.msg, 'danger');
  if (o.t === 'mn' || o.t === 'nokey') {
    applyFkPlan(ctx.doc, { relations: [o.rel], rows: [] }, LOCAL);
    focusRel(ctx, o.rel.id);
    if (o.t === 'mn') return ctx.actions.edited(`${pn} ↔ ${cn} M:N 관계를 만들었습니다 — 관계 패널의 [M:N 해소]로 교차 엔터티를 만드세요`);
    return ctx.actions.editedActs(`‘${pn}’에 식별자가 없어 FK를 만들지 않았습니다(FK 대기) — 식별자를 정하면 FK가 채워집니다`, [{ label: '식별자 지정', fn: () => ctx.actions.select(from) }]);
  }
  startDup(ctx, {
    seeds: o.seeds,
    opts: createOpts(o),
    twin: o.twin,
    anchor: to,
    back: from,
    cancelLabel: '연결 취소',
    cancelMsg: '연결을 취소했습니다 — 모델은 그대로입니다',
    done: (rows) => {
      if (!ctx.actions.guard()) return null;
      const r = applyFkPlan(ctx.doc, toFkPlan(ctx.doc, rows, [o.rel]), LOCAL);
      if (!r.ok) return r.issues;
      focusRel(ctx, o.rel.id);
      ctx.actions.edited(createdToast(pn, cn, statsOf(rows), o.rel.kind === 'id', kind === 'one' && o.rel.kind === 'one'));
      return null;
    },
  });
}

/* ---------- 배타 관계 묶기(목업 2137 ~ 2145줄) ---------- */
/** 배타 도구 켜기 — 관계 버튼이 켜진 채(목업 1642줄) 안내만 바뀐다(BH-model-092) */
export function startXor(ctx: ModelCtx) {
  if (!ctx.actions.guard()) return;
  ctx.actions.setTool('rel');
  setRel({ menu: false, parent: null, xor: [] });
  ctx.actions.setHint(XOR_HINT);
}
/** 배타 도구로 관계선 클릭 — 첫 선 = 고름 표시 + 안내(208), 둘째 선 = 묶기(209) 또는 다시 고르기(210) */
export function pickXor(ctx: ModelCtx, id: string) {
  const picked = relState().xor ?? [];
  if (picked.includes(id)) return;
  if (!picked.length) {
    setRel({ xor: [id] });
    ctx.actions.setHint(XOR_NEXT);
    return;
  }
  const cur = liveItems(ctx.doc);
  const a = cur.relations.find((r) => r.id === picked[0]), b = cur.relations.find((r) => r.id === id);
  if (!canXor(a, b)) {
    ctx.actions.toast(XOR_BAD, 'danger');
    setRel({ xor: [] });
    ctx.actions.setHint(XOR_HINT);
    return;
  }
  if (!ctx.actions.guard()) return;
  groupXor(ctx.doc, a!.id, b!.id);
  const pn = cur.entities.find((e) => e.id === a!.from)?.name ?? '';
  setRel({ xor: null });
  ctx.actions.setTool('select');
  ctx.actions.setHint('');
  ctx.actions.edited(`‘${pn}’에서 나가는 관계 2개를 배타 관계로 묶었습니다 — 한 행은 둘 중 하나와만 관계를 가집니다`);
}
/** 관계 패널 [배타 해제](BH-model-313) */
export function xorOff(ctx: ModelCtx, xg: string) {
  if (!ctx.actions.guard()) return;
  if (ungroupXor(ctx.doc, liveItems(ctx.doc), xg)) ctx.actions.edited(XOR_OFF);
}

/* ---------- 논리 · 물리 · 통합(목업 setMode · enterMode 2186 ~ 2204) ---------- */
export const MODE_TOAST: Record<Mode, string> = {
  L: '논리 캔버스',
  P: '물리 캔버스 — 배치는 논리와 따로 저장됩니다',
  A: '논리 · 물리 통합를 함께 봅니다 · 배치는 논리 배치를 펼쳐 보여 줍니다',
};
export function setMode(ctx: ModelCtx, m: Mode, quiet = false) {
  ctx.actions.setLayout(m);
  try {
    localStorage.setItem(modeKey(ctx.me.id, ctx.area.id), m);
  } catch {
    /* 기억 못 해도 바뀐다 */
  }
  if (!quiet) ctx.actions.toast(MODE_TOAST[m], 'info');
}
/** 처음 물리로 갈 때 경고가 있으면 바로 바꾸지 않고 게이트 A 점검 패널(100) — 통합은 묻지 않음(102) */
export function enterMode(ctx: ModelCtx, m: Mode, pc: PhysCtx) {
  const st = relState();
  if (st.sys || m === ctx.layout || (m !== 'L' && pc.ready === false)) return;
  if (m === 'P' && !st.gateSeen) {
    if (gateA(ctx.items, pc).count) {
      setRel({ gate: { label: '경고 확인 후 계속', live: true } });
      ctx.actions.openPanel();
      requestAnimationFrame(() => document.getElementById('gate-go')?.focus());
      return;
    }
    setRel({ gateSeen: true });
  }
  setMode(ctx, m);
}

/* ---------- PK 켜기 · 끄기 · 지움(keyFlow) ---------- */
const alsoDel = (ctx: ModelCtx, kids: Kid[]) => {
  const L = kids.filter((k) => !k.attr.pk).map((k) => ({ eid: k.ent.id, aid: k.attr.id }));
  return L.length ? { label: '이 컬럼도 지우기', fn: () => dropLeft(ctx, L) } : null;
};
/** [이 컬럼도 지우기] — 누르는 순간 다시 확인(447 · 323) */
export function dropLeft(ctx: ModelCtx, L: Array<{ eid: string; aid: string }>) {
  if (!ctx.actions.guard()) return;
  const r = dropPlain(ctx.doc, liveItems(ctx.doc), L, ctx.me.id);
  if (!r.n) return ctx.actions.toast('남긴 컬럼이 그사이 PK · FK가 됐거나 이미 없어져 지우지 않았습니다', 'info');
  ctx.actions.edited(`남긴 컬럼 ${r.n}개를 지웠습니다${r.skip ? ` · ${r.skip}개는 그사이 PK · FK가 됐거나 없어져 그대로 둡니다` : ''}`);
}

/** PK 켜기 — 자식에 FK 전파, 겹치면 해소 창(444 · 445) */
export function pkTurnOn(ctx: ModelCtx, e: EntitySnap, a: AttrSnap) {
  const seeds = pkSeeds(ctx.items, e.id, a.id);
  const done = (rows: Parameters<DupSpec['done']>[0]) => {
    if (!ctx.actions.guard()) return null;
    const r = pkOn(ctx.doc, e.id, a.id, rows);
    if (!r.ok) return r.issues;
    const st = statsOf(rows);
    ctx.actions.edited(
      `‘${a.name}’${josa(a.name, '을', '를')} 식별자(PK)로 지정했습니다 — 필수가 켜졌습니다${st.n ? ` · 자식 엔터티 FK ${st.n}개${st.use ? `(기존 속성 사용 ${st.use})` : ' 추가'}${st.neu ? ` · 새 이름 ${st.neu}개` : ''}` : ''}`,
    );
    return null;
  };
  if (!seeds.length) return void done([]);
  startDup(ctx, {
    seeds,
    opts: {},
    twin: null,
    anchor: seeds[0]!.rel.to,
    back: `#rp-body tr[data-a="${a.id}"] input[type=checkbox]`,
    cancelLabel: 'PK 지정 취소',
    cancelMsg: `‘${a.name}’ PK 지정을 취소했습니다 — 모델은 그대로입니다`,
    done,
  });
}
export function pkTurnOff(ctx: ModelCtx, e: EntitySnap, a: AttrSnap) {
  const cur = liveItems(ctx.doc);
  const ce = cur.entities.find((x) => x.id === e.id), ca = ce?.attrs.find((x) => x.id === a.id);
  if (!ce || !ca) return ctx.actions.toast('확인하던 속성을 찾지 못했습니다 — 이미 바뀌었거나 삭제됐습니다', 'danger');
  if (!ctx.actions.guard()) return;
  const kids = pkOff(ctx.doc, cur, e.id, a.id);
  ctx.actions.editedActs(`‘${a.name}’${josa(a.name, '을', '를')} 식별자에서 뺐습니다${kidsNote(kids)}`, [alsoDel(ctx, kids)]);
}
export function removeKeyAttr(ctx: ModelCtx, e: EntitySnap, a: AttrSnap, opt: 'del' | 'rel') {
  if (!ctx.actions.guard()) return;
  const cur = liveItems(ctx.doc);
  if (!cur.entities.find((x) => x.id === e.id)?.attrs.some((x) => x.id === a.id)) return ctx.actions.toast('확인하던 속성을 찾지 못했습니다 — 이미 바뀌었거나 삭제됐습니다', 'danger');
  const isFk = cur.relations.some((r) => r.to === e.id && r.kind !== 'mn' && r.fk.some((f) => f.child === a.id));
  const r = deleteKeyAttr(ctx.doc, cur, e.id, a.id, ctx.me.id, opt);
  ctx.actions.selectAttr(null);
  ctx.actions.editedActs(
    `‘${a.name}’${josa(a.name, '을', '를')} 삭제했습니다${kidsNote(r.kids)}${r.rels ? ` · 관계 ${r.rels}개 삭제${r.freed ? `(남은 FK ${r.freed}개는 일반 속성)` : ''}` : isFk ? ' · 관계는 FK 누락으로 남습니다' : ''}`,
    [alsoDel(ctx, r.kids)],
  );
}
/** PK를 받은 자식 FK가 있나 */
export const hasKids = (ctx: ModelCtx, e: EntitySnap, a: AttrSnap) => pkKids(ctx.items, e.id, a.id).length > 0;
