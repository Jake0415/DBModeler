import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { CheckPolicy, ModelCheckItem } from '@neodb/domain';
import type { ModelCheckModel, StdJudgeMap } from '@neodb/rules';

/**
 * 목업 modelCheck 원본 실행기(T-P2-602a 대조 시험용) — docs/ux/mockups/assets/app.js에서 modelCheck와 그것이 부르는 함수의 **원본 소스**를 잘라
 * 가짜 window 위에서 그대로 돌린다(mockup-check.ts와 같은 방식). 바꾸는 것은 데이터 모양뿐:
 *   서버 모델(엔터티 · 속성 · 관계 — DdlModel 꼴) + 판정 맵(StdJudgeMap) → 목업 모델(E · R · a.s · a.cand · a.xt · e.st · pm · editing).
 *   FK 속성 = 관계 fk 짝의 자식 속성(a.fk · fkg = 관계 id · fkp = 부모 속성 물리명), 물리명 빈칸 = '—'.
 * 결과 items의 ai(목업 = 속성 순번)는 속성 id로 바꿔 돌려준다(@neodb/domain ModelCheckItem).
 */
const APP = readFileSync(fileURLToPath(new URL('../../../docs/ux/mockups/assets/app.js', import.meta.url)), 'utf8');
const LINES = APP.split('\n');

function grab(marker: string): string {
  const start = LINES.findIndex((l) => l.startsWith(`  ${marker}`));
  if (start < 0) throw new Error(`목업 app.js에서 찾지 못함: ${marker}`);
  const out = [LINES[start]!];
  for (let i = start + 1; i < LINES.length; i++) {
    const l = LINES[i]!;
    if (/^ {4,}\S/.test(l)) out.push(l);
    else {
      if (/^ {2}\}/.test(l)) out.push(l);
      break;
    }
  }
  return out.join('\n');
}

const MARKERS = [
  'const RULE = ', 'const PHYS = ', 'window.POLICY_DEFAULT = ', 'window.josa = ', 'window.josaAlt = ', 'window.POL_FIELD = ', 'window.POL_CHARS = ',
  'const isSym = ', 'window.polRule = ', 'window.ruleCharsText = ', 'const RESERVED = ', 'window.isReserved = ', 'window.ruleProblems = ',
  'window.polSep = ', 'window.entitySuffixes = ', 'window.entitySuffixRe = ', 'window.attrRuleProblems = ', 'window.entRuleProblems = ',
  'const isDel = ', 'window.isDel = ', 'window.liveItems = ', 'window.liveModel = ', 'window.typeParts = ', 'window.typeStr = ', 'window.relId = ',
  'window.fkOf = ', 'window.STD_NA_RULES = ', 'window.stdNaMatch = ', 'window.MODEL_INPUT_RULES0 = ', 'const mirNorm = ', 'window.descJudge = ',
  'window.getModelInputRules = ', 'window.modelInvariants = ', 'const SIG_A = ', 'window.syncSig = ', 'const baseSig = ', 'window.syncDiff = ',
  'window.MODEL_CHECK_CODES = ', 'window.modelCheck = ',
];
export const MOCKUP_MODEL_CHECK_SOURCE = MARKERS.map(grab).join('\n');

type W = Record<string, unknown>;
type MAttr = W & { id: string };
type MEnt = W & { id: string; a: MAttr[] };

/** 서버 모델 → 목업 모델(E · R) */
export function toMockModel(m: ModelCheckModel, judge?: StdJudgeMap | null): { E: MEnt[]; R: W[] } {
  const live = <T extends { del?: unknown }>(xs: readonly T[]) => xs.filter((x) => x.del == null);
  const ents = live(m.entities).map((e) => ({ ...e, attrs: live(e.attrs) }));
  const rels = live(m.relations);
  const byAttr = new Map<string, { rel: string; parent: string }>();
  for (const r of rels) for (const p of r.fk) if (!byAttr.has(p.child)) byAttr.set(p.child, { rel: r.id, parent: p.parent });
  const physOf = (id: string) => { for (const e of ents) for (const a of e.attrs) if (a.id === id) return a.phys || '—'; return '—'; };
  const E = ents.map((e): MEnt => {
    const ej = judge?.entities[e.id];
    const uks = m.extra?.entities?.[e.id]?.uks;
    return {
      id: e.id, n: e.name, p: e.phys || '—', desc: e.desc, ...(e.ref ? { ref: e.ref } : {}), ...(ej?.req ? { st: '신청' } : {}), ...(uks ? { uk: uks.map((g) => g.join('+')) } : {}),
      a: e.attrs.map((a): MAttr => {
        const j = judge?.attrs[a.id];
        const fk = byAttr.get(a.id);
        const def = m.extra?.attrs?.[a.id]?.def;
        return {
          id: a.id, n: a.name, p: a.phys || '—', t: a.type ?? '', len: a.len, scale: a.scale, pk: a.pk, nn: a.nn, desc: a.desc,
          ...(def != null ? { def } : {}),
          ...(j ? { s: j.s } : {}), ...(j?.cand ? { cand: true, candWord: j.cand } : {}), ...(j?.xt ? { xt: j.xt } : {}),
          ...(fk ? { fk: true, fkg: fk.rel, fkp: physOf(fk.parent) } : {}),
        };
      }),
    };
  });
  const R = rels.map((r) => ({
    id: r.id, f: r.from, t: r.to, k: r.kind, name: r.name ?? '', ...(r.opt ? { opt: r.opt } : {}), ...(r.card ? { card: r.card } : {}),
    del: r.onDelete || 'none', ...(r.fk.length ? { g: r.id } : {}), ...(m.extra?.relations?.[r.id]?.noFk ? { noFk: m.extra.relations[r.id]!.noFk } : {}),
  }));
  return { E, R };
}

/** 목업 modelCheck(model, policy)를 그대로 돌린다 — 판정 맵의 a.s, 사라진 용어 목록, 마지막 물리 반영본(pm), 편집 중 여부 */
export function mockupModelCheck(
  m: ModelCheckModel,
  o: { policy: CheckPolicy; judge?: StdJudgeMap | null; phys?: ModelCheckModel | null; editing?: boolean; gone?: readonly string[] },
): { items: ModelCheckItem[]; block: number; warn: number } {
  const w: W = {};
  w.window = w;
  w.getPolicy = () => JSON.parse(JSON.stringify(o.policy)) as unknown;
  const gone = new Set(o.gone ?? Object.entries(o.judge?.attrs ?? {}).filter(([, j]) => j.gone).map(([id]) => {
    for (const e of m.entities) for (const a of e.attrs) if (a.id === id) return a.name;
    return id;
  }));
  w.goneTerms = () => gone;
  new Function('W', `with (W) {\n${MOCKUP_MODEL_CHECK_SOURCE}\n}`)(w);
  const mm: W & { E: MEnt[] } = { ...toMockModel(m, o.judge), ...(o.phys ? { pm: toMockModel(o.phys) } : {}), ...(o.editing ? { editing: true } : {}) };
  const r = (w.modelCheck as (x: W, p: unknown) => { items: Array<W & { e: string; ai: number | null }>; block: number; warn: number })(mm, w.getPolicy());
  const items = r.items.map((it) => {
    const ent = mm.E.find((e) => e.id === it.e);
    const ai = it.ai == null || !ent ? null : ent.a[it.ai]?.id ?? null;
    const x: ModelCheckItem = { grp: it.grp as ModelCheckItem['grp'], code: it.code as string, lvl: it.lvl as ModelCheckItem['lvl'], e: it.e ?? null, en: (it.en as string) ?? null, a: (it.a as string) ?? null, ai, msg: it.msg as string };
    if (typeof it.sync === 'string') x.sync = it.sync;
    if (typeof it.rel === 'number') x.rel = (mm as unknown as { R: Array<{ id: string }> }).R[it.rel]!.id;
    return x;
  });
  return { items, block: r.block, warn: r.warn };
}
