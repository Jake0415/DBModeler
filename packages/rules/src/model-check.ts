import {
  codeGroupLevel,
  modelInputRulesOf,
  privacyEncLevel,
  type CheckPolicy, type Dbms, type ModelCheckBlockedDetail, type ModelCheckGroup, type ModelCheckItem, type ModelCheckLevel, type ModelCheckSyncBasis,
  type ModelInputRules, type StdStatus,
} from '@neodb/domain';
import { fkOf, type DdlAttr, type DdlEntity, type DdlExtra, type DdlModel, type DdlRelation } from './ddl.js';
import { attrRuleProblems, descJudge, entityRuleProblems, firstBlock, josaAlt, noPhys, typeParts, typeStr } from './model-rules.js';
import { STD_NA_RULES, stdNaMatch } from './std-judge.js';
import { ownGet } from './own-keys.js';
import { attrCodeProblem, type CodeGroupLookup } from './dict-code.js';
import { attrPrivacy,privacyEncText, privacyNeedsEncryption, type DomainSecurityLookup } from './privacy.js';

/**
 * 모델 검증(T-P2-602a) — 목업 app.js modelCheck 2023줄. 모델 화면 검증 패널(M-6) · 확정 신청 재검사(§13.1 ②) · 승인 재검사(§13.3)가 같은 함수.
 * 막음(block) 0건이어야 확정 신청. 순수 함수 — 같은 입력이면 같은 items(순서까지 목업과 같음 — 대조 시험 model-check.test.ts).
 *
 * 묶음(grp) · 순서(목업 그대로): 엔터티마다 [std entPhys | entRule] → [name entDef | entDefShort] → [struct noPk] → [struct noRel] →
 *   속성마다 [std attrStd | attrGone · attrRule] → [std xtype] → [std privDirect] → [std privEnc](T-P3-801, 도메인 보안 값을 넘길 때만) → [std codeGone | codeDom](T-P3-901, 코드 그룹 찾기를 넘길 때만) →[name attrDef | attrDefShort] → [name nameDup] → [struct phys] → [struct pkNn];
 *   그다음 관계 [struct fkMiss] 전부 → [struct fkType] 전부 → [struct mn] 전부 → 불변식 [struct dupCol · dupTable · dupEnt] → [sync syncPend].
 *
 * 입력은 @neodb/model-doc 스냅샷의 구조적 부분집합(DdlModel 꼴 — rules는 model-doc에 의존하지 않는다). 지운 항목(del)은 여기서 거르고
 * 참조 사본(ref) 엔터티는 항목을 만들지 않는다(§13.1 304줄 liveItems).
 *
 * 목업과 다른 점(데이터 출처가 없어서 — 보고): 편집 중 행(a.edit) · 새로 그린 엔터티(e.fresh)는 서버 모델에 없어 항목을 만들지 않는다.
 * 엑셀 불일치(xDiff) · FK 후보(fkCand)는 문서에만 있는 경고라 화면이 더한다(apps/web modelCheckPort docOnlyItems — T-P3-011 결정: 막음이 아니어서 서버 재검사와 어긋나지 않고, 여기서 내면 두 번 나온다).
 * 물리 기준(opts.phys)은 마지막 [물리에 반영] 스냅샷(@neodb/db model.phys_bases — T-P3-011)을 model-doc physModelOf로 바꿔 넘긴다.
 * FK 판정은 DDL과 같은 fkOf(관계의 fk 짝) — ‘FK 컬럼 없음’은 그 관계에 짝이 하나도 없을 때(목업은 자식에 FK 컬럼이 하나도 없을 때).
 */

export type ModelCheckAttr = DdlAttr;
export type ModelCheckEntity = DdlEntity;
/** 관계 — DdlRelation + 이름 · 자식 쪽 개수 · 부모 쪽 필수(동기화 서명) */
export interface ModelCheckRelation extends DdlRelation { name?: string; card?: string; opt?: string }
export interface ModelCheckModel extends DdlModel {
  relations: readonly ModelCheckRelation[];
  extra?: DdlExtra;
  /**
   * (선택 · F-1212) 엔터티 id → 속성 id → 표준 칸(extra.attrs와 같은 모양). 속성 id는 엔터티 안에서만 고유하다(D-057) — 엔터티끼리 겹친 id는
   * extra.attrs(속성 id만)가 가릴 수 없어 뺀다. 표준 맞추기의 지금 값 · was(alignAttrNow)는 이것을 먼저 읽는다
   */
  attrsBy?: Readonly<Record<string, NonNullable<DdlExtra['attrs']>>>;
}

/** 속성 표준 판정(stdJudgeMap 결과) — s 표준 상태 · gone 연결한 용어가 사전에서 사라짐 · cand 승인 대기 단어 · xt 표준 외 타입 문구 */
export interface StdAttrJudge { s: StdStatus; gone?: boolean; cand?: string | null; xt?: string | null }
/** 엔터티 판정 — req = 엔터티 용어 신청 중 */
export interface StdEntityJudge { req: boolean }
/** attrs = 속성 id → 판정 · byEnt = 엔터티 id → 속성 id → 판정(있으면 modelCheck는 이것으로 찾는다 — 엔터티 간 같은 속성 id가 섞이지 않게, TP2602s-R1-02) */
export interface StdJudgeMap { attrs: Readonly<Record<string, StdAttrJudge>>; entities: Readonly<Record<string, StdEntityJudge>>; byEnt?: Readonly<Record<string, Readonly<Record<string, StdAttrJudge>>>> }

export interface ModelCheckOptions {
  /** 검수 기준(이름 규칙 model.entity · attr · 분류어 · modelInput) — 신청 재검사는 신청 때 판(check_ver) */
  policy: CheckPolicy;
  /** 표준 판정 — 없으면 std 항목을 만들지 않고 stdJudged: false */
  judge?: StdJudgeMap | null;
  /** 마지막 [물리에 반영] 물리 모델 — 없으면 sync 항목 0건 · syncBasis: 'none' */
  phys?: ModelCheckModel | null;
  /** 편집 중(모델 화면) — sync 항목을 warn으로. 신청 · 승인 재검사는 false(block) */
  editing?: boolean;
  /** 예약어 판정 DBMS(없으면 policy.dbms) */
  dbms?: Dbms;
  /** 도메인 보안 값(rules domainSecurityLookup) — 넘기면 개인정보 검사(privEnc · privDirect)를 한다. 없으면 검사하지 않는다 */
  privacy?: DomainSecurityLookup | null;
  /** 코드 그룹 · 도메인 찾기 — 넘기면 컬럼에 연결한 코드 그룹(속성 `codeId` 칸)을 검사한다(codeDom · codeGone). 없으면 검사하지 않는다 */
  codes?: CodeGroupLookup | null;
  /** 비대상 규칙(없으면 STD_NA_RULES) */
  naRules?: readonly string[];
}

export interface ModelCheckResult extends ModelCheckBlockedDetail {
  ok: boolean;
  /** 쓴 모델 입력 규칙(정규화 뒤) */
  rules: ModelInputRules;
  stdJudged: boolean;
  syncBasis: ModelCheckSyncBasis;
}

type LiveModel = { entities: DdlEntity[]; relations: ModelCheckRelation[]; extra: DdlExtra };
const liveOf = (m: ModelCheckModel): LiveModel => ({
  entities: m.entities.filter((e) => e.del == null).map((e) => ({ ...e, attrs: e.attrs.filter((a) => a.del == null) })),
  relations: m.relations.filter((r) => r.del == null),
  extra: m.extra ?? {},
});

/** 자식 속성 id → 그 FK를 만든 관계 id · 부모 속성 id(첫 관계) */
function fkIndex(m: LiveModel): Map<string, { rel: string; parent: string }> {
  const out = new Map<string, { rel: string; parent: string }>();
  for (const r of m.relations) for (const p of r.fk) if (!out.has(p.child)) out.set(p.child, { rel: r.id, parent: p.parent });
  return out;
}

export function modelCheck(model: ModelCheckModel, opts: ModelCheckOptions): ModelCheckResult {
  const pol = opts.policy;
  const ir = modelInputRulesOf(pol);
  const dbms = opts.dbms ?? pol.dbms;
  const judge = opts.judge ?? null;
  const encLvl = privacyEncLevel(pol);
  const codeLvl = codeGroupLevel(pol);
  const NR = opts.naRules ?? STD_NA_RULES;
  const m = liveOf(model);
  const E = m.entities;
  const byId = new Map(E.map((e) => [e.id, e]));
  const fks = fkIndex(m);
  const items: ModelCheckItem[] = [];
  const add = (grp: ModelCheckGroup, code: string, lvl: ModelCheckLevel, e: DdlEntity, a: DdlAttr | null, msg: string, rel?: string) => {
    const it: ModelCheckItem = { grp, code, lvl, e: e.id, en: e.name, a: a ? a.name : null, ai: a ? a.id : null, msg };
    if (rel !== undefined) it.rel = rel;
    items.push(it);
  };
  const defOf = (desc: string, name: string) => { const v = descJudge(name, desc, ir.minLen); return v === 'ok' ? '' : v; };

  const nameCnt = new Map<string, number>();
  for (const e of E) {
    const seen = new Set<string>();
    for (const a of e.attrs) { if (fks.has(a.id) || seen.has(a.name)) continue; seen.add(a.name); nameCnt.set(a.name, (nameCnt.get(a.name) ?? 0) + 1); }
  }
  const linked = new Set<string>();
  for (const r of m.relations) { linked.add(r.from); linked.add(r.to); }

  for (const e of E) {
    if (e.ref) continue;
    if (judge) {
      if (noPhys(e.phys)) add('std', 'entPhys', 'block', e, null, ownGet(judge.entities, e.id)?.req ? '엔터티 용어 신청 중' : '엔터티 용어 미정');
      else { const rp = firstBlock(entityRuleProblems(e, pol, dbms)); if (rp) add('std', 'entRule', 'block', e, null, rp.msg); }
    }
    const ed = defOf(e.desc, e.name);
    if (ed === 'empty') add('name', 'entDef', ir.defEmpty, e, null, '정의가 비어 있음');
    else if (ed && ir.defShort !== 'off') add('name', 'entDefShort', ir.defShort, e, null, ed === 'same' ? '정의가 이름과 같음' : `정의가 ${ir.minLen}자 미만`);
    if (!e.attrs.some((a) => a.pk)) add('struct', 'noPk', 'block', e, null, 'PK 지정 필요');
    if (!linked.has(e.id)) add('struct', 'noRel', 'warn', e, null, '다른 엔터티와 관계 없음');

    for (const a of e.attrs) {
      // 자기 키만 읽는다 — 상속 속성(constructor · toString …)을 판정으로 쓰지 않는다(TP2602s-R2-01)
      const j = judge ? (judge.byEnt ? ownGet(ownGet(judge.byEnt, e.id), a.id) : ownGet(judge.attrs, a.id)) : undefined;
      const s = j?.s;
      const naR = s === 'comb' || s === 'unreg' ? stdNaMatch(a, NR) : null;
      if (judge) {
        if ((s === 'comb' || s === 'unreg') && !naR) add('std', 'attrStd', 'block', e, a, s === 'comb' ? '조합 가능 — 용어 신청' : j?.cand ? `단어 ‘${j.cand}’ 승인 대기` : '미등록 단어');
        else if (s === 'ok' || s === 'req') {
          if (s === 'ok' && j?.gone) add('std', 'attrGone', 'block', e, a, `표준 연결 끊김 — 사전에서 삭제된 용어 ‘${a.name}’ · 다른 용어로 다시 연결하거나 예외로`);
          const rp = firstBlock(attrRuleProblems(a, pol, dbms));
          if (rp) add('std', 'attrRule', 'block', e, a, rp.msg);
        }
        if (j?.xt) add('std', 'xtype', 'warn', e, a, `${j.xt} · ${typeStr(a)} — 위반 아님 · 검수 보고서에서 따로 셈`);
      }
      if (opts.privacy) {
        const { security: p, oldNoWhy } = attrPrivacy(a, opts.privacy);
        const lvl = oldNoWhy ? 'warn' : 'block';
        if (p.issue === 'why') add('std', 'privDirect', lvl, e, a, '개인정보 보호조치를 도메인과 다르게 정한 사유가 없음 — 사유를 적으세요');
        else if (p.issue === 'conflict') add('std', 'privDirect', lvl, e, a, '고유식별정보와 민감정보는 속성에서 서로 바꿀 수 없음 — 도메인을 고치거나 직접 지정을 지우세요');
        if (encLvl !== 'off' && privacyNeedsEncryption(p)) add('std', 'privEnc', encLvl, e, a, privacyEncText(p.kind));
      }
      if (opts.codes && codeLvl !== 'off') {
        const p = attrCodeProblem(a, opts.codes, ownGet(m.extra.attrs ?? {}, a.id)?.term);
        if (p) add('std', p.code, codeLvl, e, a, p.msg);
      }
      const ad = defOf(a.desc, a.name);
      if (ad === 'empty') add('name', 'attrDef', ir.defEmpty, e, a, '설명이 비어 있음');
      else if (ad && ir.defShort !== 'off') add('name', 'attrDefShort', ir.defShort, e, a, ad === 'same' ? '설명이 이름과 같음' : `설명이 ${ir.minLen}자 미만`);
      if (!fks.has(a.id) && (nameCnt.get(a.name) ?? 0) > 1) add('name', 'nameDup', 'warn', e, a, 'FK가 아닌데 이름이 같음');
      if (s !== 'na' && !naR) {
        const um = noPhys(a.phys);
        const t = typeParts(a).t;
        const tn = t === '—' || !t;
        if (um || tn) add('struct', 'phys', 'warn', e, a, [um ? '미매핑(물리명 없음)' : '', tn ? '타입 미정' : ''].filter(Boolean).join(' · '));
      }
      if (a.pk && !a.nn) add('struct', 'pkNn', 'block', e, a, 'PK인데 필수(NOT NULL)가 꺼져 있음');
    }
  }

  const pair = (r: ModelCheckRelation) => { const p = byId.get(r.from); const c = byId.get(r.to); return p && c ? { p, c } : null; };
  for (const r of m.relations) {
    if (r.kind === 'mn') continue;
    const pc = pair(r);
    if (!pc || pc.c.ref) continue;
    const f = fkOf(r, byId, m.extra);
    if (f.st === 'miss' && !noPhys(pc.p.phys) && !noPhys(pc.c.phys) && pc.p.attrs.some((a) => a.pk))
      add('struct', 'fkMiss', 'block', pc.c, null, `${pc.p.name} → ${pc.c.name}${r.name ? ` (${r.name})` : ''} — ${f.why}`, r.id);
  }
  for (const r of m.relations) {
    if (r.kind === 'mn') continue;
    const pc = pair(r);
    if (!pc || pc.c.ref) continue;
    const f = fkOf(r, byId, m.extra);
    if (f.st !== 'ok') continue;
    f.ca.forEach((x, i) => {
      const k = f.pa[i];
      const tk = k ? typeStr(k) : '';
      if (k && tk && tk !== '—' && typeStr(x) !== tk) add('struct', 'fkType', 'warn', pc.c, x, `${typeStr(x) || '타입 없음'} — 부모 키 ${josaAlt(`${pc.p.name}.${k.name}`, '은/는')} ${tk}`, r.id);
    });
  }
  for (const r of m.relations) {
    if (r.kind !== 'mn') continue;
    const pc = pair(r);
    if (pc) add('struct', 'mn', 'warn', pc.p, null, `${pc.p.name} ↔ ${pc.c.name} — 교차 엔터티 필요`, r.id);
  }

  for (const v of modelCheckInvariants(model)) items.push({ grp: 'struct', code: v.code, lvl: 'block', e: v.e, en: v.en, a: v.a, ai: v.ai, msg: v.msg });

  const syncBasis: ModelCheckSyncBasis = opts.phys ? 'phys' : 'none';
  if (opts.phys) {
    for (const d of syncDiff(model, opts.phys)) items.push({ grp: 'sync', code: 'syncPend', lvl: opts.editing ? 'warn' : 'block', e: d.e, en: d.en, a: d.a, ai: d.ai, msg: d.msg, sync: d.key });
  }
  const block = items.filter((x) => x.lvl === 'block').length;
  return { items, block, warn: items.length - block, ok: block === 0, rules: ir, stdJudged: judge !== null, syncBasis };
}

/**
 * 모델 머리 · 확정 신청 버튼의 수(T-P3-011 · F-689 · BH-model-525 — 목업 model.html 503줄): todo ‘신청 전 풀 것’ = 막음 + 편집 중이라 경고로 내려간 물리 반영 대기,
 * warn ‘경고’ = 나머지 경고, sync = 물리 반영 대기 전부(신청 재검사에서는 이미 막음에 들어 있어 더하지 않는다).
 */
export function modelCheckHead(r: Pick<ModelCheckResult, 'items'>): { todo: number; warn: number; sync: number } {
  const sync = r.items.filter((x) => x.grp === 'sync');
  const block = r.items.filter((x) => x.lvl === 'block').length;
  const soft = sync.filter((x) => x.lvl !== 'block').length;
  return { todo: block + soft, warn: r.items.length - block - soft, sync: sync.length };
}

/* ---------- 불변식(목업 modelInvariants 1912줄 — 게이트 B와 같은 목록) ---------- */

export interface ModelCheckInvariant { code: 'dupCol' | 'dupTable' | 'dupEnt'; e: string; en: string; a: string | null; ai: string | null; msg: string }

/**
 * 모델이 가질 수 없는 것 — 엔터티 안 컬럼 물리명 중복 · 영역 안 테이블 물리명 중복(둘 다 대소문자 무시) · 엔터티명 중복. 지운 항목 · 참조 사본 제외.
 * model-doc modelInvariants(invariants.ts)와 같은 판정(코드 이름 · 문구는 목업 — 골든 시험이 두 곳의 대상 id를 맞춘다).
 */
export function modelCheckInvariants(model: ModelCheckModel): ModelCheckInvariant[] {
  const out: ModelCheckInvariant[] = [];
  const E = liveOf(model).entities.filter((e) => !e.ref);
  const up = (x: string) => String(x ?? '').trim().toUpperCase();
  for (const e of E) {
    const seen = new Map<string, DdlAttr>();
    for (const a of e.attrs) {
      if (noPhys(a.phys)) continue;
      const k = up(a.phys);
      const s = seen.get(k);
      if (s) out.push({ code: 'dupCol', e: e.id, en: e.name, a: a.name, ai: a.id, msg: `컬럼 물리명 ${a.phys} — ‘${s.name}’(${s.phys})과 같음(대소문자 무시)` });
      else seen.set(k, a);
    }
  }
  const byP = new Map<string, DdlEntity>();
  const byN = new Set<string>();
  for (const e of E) {
    if (!noPhys(e.phys)) {
      const k = up(e.phys);
      const s = byP.get(k);
      if (s) out.push({ code: 'dupTable', e: e.id, en: e.name, a: null, ai: null, msg: `테이블 물리명 ${e.phys} — ‘${s.name}’과 같음(대소문자 무시)` });
      else byP.set(k, e);
    }
    const n = String(e.name ?? '').trim();
    if (n) {
      if (byN.has(n)) out.push({ code: 'dupEnt', e: e.id, en: e.name, a: null, ai: null, msg: '같은 이름의 엔터티가 이 영역에 또 있음' });
      else byN.add(n);
    }
  }
  return out;
}

/* ---------- 논리 · 물리 동기화(목업 syncSig · syncDiff 1928 ~ 1948줄) ---------- */

/**
 * 물리 모델(DDL)을 정하는 논리 값의 서명 — 'E:<엔터티 id>' → [이름, 테이블명, UK] · 'A:<엔터티 id>:<속성 id>' → [이름, 타입, PK, 필수, FK, FK 관계, FK 부모 컬럼, 엔터티 이름, 컬럼명, 기본값] ·
 * 'R:<관계 id>' → [부모, 자식, 유형, 부모 쪽 필수, 자식 쪽 개수, 삭제 규칙, 보장 UK, 부모 이름, 자식 이름]. 빈 물리명은 '—'(목업 표기).
 */
export function syncSig(model: ModelCheckModel): Record<string, string> {
  const m = liveOf(model);
  const out: Record<string, string> = {};
  const fks = fkIndex(m);
  const physOf = new Map<string, string>();
  for (const e of m.entities) for (const a of e.attrs) physOf.set(a.id, a.phys || '—');
  const nm = (id: string) => m.entities.find((x) => x.id === id)?.name || id;
  for (const e of m.entities) {
    if (e.ref) continue;
    const uk = (m.extra.entities?.[e.id]?.uks ?? []).map((g) => g.join('+')).join('|');
    out[`E:${e.id}`] = JSON.stringify([e.name || '', e.phys || '—', uk]);
    for (const a of e.attrs) {
      const fk = fks.get(a.id);
      // F-1137 — 속성 자신의 기본값이 먼저(ddl defOf와 같은 규칙). extra는 속성 id 열쇠라 두 엔터티가 같은 id면 한 값만 담는다
      const def = a.defaultValue ?? m.extra.attrs?.[a.id]?.def;
      out[`A:${e.id}:${a.id}`] = JSON.stringify([
        a.name || '', typeStr(a) || '', a.pk ? 1 : 0, a.nn || a.pk ? 1 : 0, fk ? 1 : 0, fk?.rel ?? '', fk ? physOf.get(fk.parent) ?? '—' : '', e.name || '', a.phys || '—', def == null ? '' : String(def),
      ]);
    }
  }
  for (const r of m.relations) {
    out[`R:${r.id}`] = JSON.stringify([r.from, r.to, r.kind, r.kind === 'id' ? 'must' : r.opt || '', r.card || '', r.onDelete || 'none', '', nm(r.from), nm(r.to)]);
  }
  return out;
}

export interface SyncDiffItem { key: string; op: 'add' | 'del' | 'chg'; kind: 'E' | 'A' | 'R'; e: string; en: string; a: string | null; ai: string | null; msg: string }

const KN: Readonly<Record<string, string>> = { nonid: '1:N 비식별', id: '1:N 식별', one: '1:1', mn: 'M:N' };
const CN: Readonly<Record<string, string>> = { '0n': '0개 이상', '1n': '1개 이상', '01': '0~1개', '1': '정확히 1개' };

/** 마지막 [물리에 반영] 물리 모델(phys) 이후 바뀐 것 — 순서: 기준에 있던 키 순서, 그다음 새로 생긴 키(목업과 같음) */
export function syncDiff(model: ModelCheckModel, phys: ModelCheckModel): SyncDiffItem[] {
  const pb = syncSig(phys);
  const cur = syncSig(model);
  const E = liveOf(model).entities;
  const P = (s: string): Array<string | number> => { try { return JSON.parse(s) as Array<string | number>; } catch { return []; } };
  const out: SyncDiffItem[] = [];
  for (const key of new Set([...Object.keys(pb), ...Object.keys(cur)])) {
    const was = key in pb ? P(pb[key]!) : null;
    const now = key in cur ? P(cur[key]!) : null;
    if (was && now && pb[key] === cur[key]) continue;
    const op = !was ? 'add' : !now ? 'del' : 'chg';
    const kind = key[0] as 'E' | 'A' | 'R';
    const parts = key.split(':');
    const eid = parts[1]!;
    const e = E.find((x) => x.id === eid);
    const v = (now ?? was)!;
    const S = (x: unknown) => String(x ?? '');
    if (kind === 'E') {
      const what = op === 'chg' ? [
        was![0] !== now![0] ? `엔터티명 ${S(was![0])} → ${S(now![0])}` : '',
        was![1] !== now![1] ? `테이블명 ${S(was![1]) || '없음'} → ${S(now![1]) || '없음'}` : '',
        S(was![2]) !== S(now![2]) ? `UK ${S(was![2]) || '없음'} → ${S(now![2]) || '없음'}` : '',
      ].filter(Boolean).join(' · ') : '';
      if (op === 'chg' && !what) continue;
      out.push({ key, op, kind, e: eid, en: S(v[0]), a: null, ai: null, msg: op === 'add' ? '엔터티 추가 — 물리에 반영 대기' : op === 'del' ? '엔터티 삭제 — 물리에 반영 대기' : `${what} — 물리에 반영 대기` });
      continue;
    }
    if (kind === 'A') {
      const aid = parts.slice(2).join(':');
      const what = op === 'add' ? '속성 추가' : op === 'del' ? '속성 삭제' : [
        was![0] !== now![0] ? `논리명 ${S(was![0])} → ${S(now![0])}` : '',
        was![1] !== now![1] ? `타입 ${S(was![1]) || '없음'} → ${S(now![1]) || '없음'}` : '',
        was![2] !== now![2] ? (now![2] ? '식별자(PK)로 지정' : '식별자(PK)에서 뺌') : '',
        was![3] !== now![3] ? (now![3] ? '필수로' : '필수 해제') : '',
        was![4] !== now![4] || was![5] !== now![5] || was![6] !== now![6] ? 'FK · FK 짝 변경' : '',
        S(was![8]) !== S(now![8]) ? `컬럼명 ${S(was![8]) || '없음'} → ${S(now![8]) || '없음'}` : '',
        S(was![9]) !== S(now![9]) ? `기본값 ${S(was![9]) || '없음'} → ${S(now![9]) || '없음'}` : '',
      ].filter(Boolean).join(' · ');
      if (!what) continue;
      out.push({ key, op, kind, e: eid, en: e ? e.name : S(v[7]), a: S(v[0]), ai: e && e.attrs.some((x) => x.id === aid) ? aid : null, msg: `${what} — 물리에 반영 대기` });
      continue;
    }
    const what = op === 'add' ? '추가' : op === 'del' ? '삭제' : [
      was![2] !== now![2] ? `유형 ${KN[S(was![2])] || S(was![2])} → ${KN[S(now![2])] || S(now![2])}` : '',
      was![3] !== now![3] ? `부모 쪽 ${was![3] === 'may' ? '없어도 됨' : '반드시'} → ${now![3] === 'may' ? '없어도 됨' : '반드시'}(FK 필수)` : '',
      was![4] !== now![4] ? `자식 쪽 개수 ${CN[S(was![4])] || '—'} → ${CN[S(now![4])] || '—'}` : '',
      was![5] !== now![5] ? `부모 행 삭제 시 ${S(was![5])} → ${S(now![5])}` : '',
      was![6] !== now![6] ? '보장 UK 변경' : '',
    ].filter(Boolean).join(' · ') || '관계 변경';
    const child = S(v[1]);
    out.push({ key, op, kind: 'R', e: child, en: E.find((x) => x.id === child)?.name || S(v[8]), a: null, ai: null, msg: `관계 ${S(v[7])} → ${S(v[8])} ${what} — 물리에 반영 대기` });
  }
  return out;
}
