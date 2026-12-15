import type { CheckDictEntry, CheckOpenItem, CheckPolicy, Dbms, StdJudgeCode, StdJudgeState, StdReason, StdStatus } from '@neodb/domain';
import { decomposeName } from './dict-check.js';
import type { ModelCheckModel, StdAttrJudge, StdJudgeMap } from './model-check.js';
import { attrRuleProblems, firstBlock, noPhys } from './model-rules.js';
import { ownDict, ownGet } from './own-keys.js';
import type { StdAlignTerm } from './std-align.js';

/**
 * 표준 판정(T-P2-602a) — 목업 app.js stdJudge 1843줄. 엔터티(테이블명이 없을 때) · 속성마다 한 행:
 * 표준 · 사전에 있음 · 조합 가능 · 신청 중 · 미등록 단어 · 검수 기준 위반 · 예외 · 비대상(02-flows 327줄 — @neodb/domain STD_JUDGE_LABEL).
 * 순수 함수(DB · 시각 없음) — 602 확정 신청 재검사(§13.3 ‘원본(스냅샷 · 사전)에서 다시 계산’)와 501 판정 투영이 같은 입력으로 같은 답을 낸다.
 * 단어 분해는 rules decomposeName(사전 신청 검사와 같은 함수), 검수 기준은 model-rules attrRuleProblems.
 *
 * 입력 모양(목업과 다른 점 — 데이터 모양만):
 * - 속성의 저장된 표준 표시(목업 a.s 중 ok · ex · na · req · comb)와 연결 신청 문서는 model.extra.attrs[id].s · reqDoc, 엔터티의 연결 신청은 extra.entities[id].reqDoc
 *   (model-doc에 칸이 생기면 옮긴다 — DdlExtra와 같은 자리).
 * - 사전에 있음(T-HAVE) · 신청 중(T-WAIT, 열린 신청)은 속성 = 용어(term), 엔터티 행 = 엔터티 용어(entity-term)로 찾는다(목업은 둘 다 term — 서버 사전은 엔터티 용어가 따로 있다).
 * - 연결 신청 상태(목업 linkState)는 opts.docs(문서 id → 단계 · 항목별 반려된 이름), 후보 대기열(목업 getCands)은 dict.cands.
 * - 사라진 용어(목업 goneTerms) = 삭제 보관 용어 중 같은 이름의 살아 있는 용어가 없는 것 + dict.purged(영구 삭제 로그).
 */

/** 비대상 규칙 기본 목록(목업 STD_NA_RULES — 용어 자동분석 기본 규칙과 같은 목록) — * = 아무 글자, 대소문자 무시, 물리명 또는 논리명 */
export const STD_NA_RULES: readonly string[] = ['*_TMP', 'FILLER*', 'REG_DT', 'REG_ID', 'MDFCN_DT', 'MDFCN_ID', '등록일시', '수정일시'];

/** 맞는 비대상 규칙(없으면 null) — 목업 stdNaMatch */
export function stdNaMatch(a: { name: string; phys: string }, rules: readonly string[] = STD_NA_RULES): string | null {
  const hit = (v: string) =>
    rules.find((r) => {
      const p = String(r ?? '').trim();
      if (!p) return false;
      const re = new RegExp(`^${p.split('*').map((x) => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`, 'i');
      return re.test(String(v ?? '').trim());
    });
  return hit(a.phys) ?? hit(a.name) ?? null;
}

export interface StdJudgeDict {
  /** 사전 항목(CheckCtxInput.dict 꼴 — 202b dict-check.ctx.ts): 단어 전부 · 모델 이름과 같은 용어 · 엔터티 용어(삭제 보관 포함) */
  entries: readonly CheckDictEntry[];
  /** 결재 진행 중 사전 신청 항목(항목별 반려 제외 — CheckCtxInput.open 꼴) */
  open?: readonly CheckOpenItem[];
  /** 영구 삭제 로그의 용어 이름 */
  purged?: readonly string[];
  /** 후보 대기열 단어 이름 */
  cands?: readonly string[];
}

/**
 * 연결 신청 문서(사전 신청 문서만 — 부르는 쪽이 type = 'dict'로 읽는다) — step = 결재 단계(done · rejected · withdrawn · 그 밖은 진행 중),
 * items = 추가 신청 항목(종류 · 이름 — 부르는 쪽이 사전 항목 변환(toCheckItem · openItemOf)과 같은 이름으로, 반려된 항목은 rejected: true).
 * 연결은 같은 이름 · 종류(속성 = term, 엔터티 행 = entity-term) 항목이 items에 있을 때만 인정한다(TP2602s-01 · D-057) — 없으면 연결 없음(일반 판정).
 * 반려는 그 맞은 항목의 상태로 본다(TP2602s-R1-01) — 맞은 항목이 모두 반려면 끝남(T-ENDED).
 */
export interface StdJudgeDoc { step: string; items?: ReadonlyArray<{ kind: string; name: string; rejected?: boolean }> }

export interface StdJudgeOptions {
  /** 검수 기준(P-RULE — 속성 이름 규칙) */
  policy: CheckPolicy;
  dbms?: Dbms;
  /** 비대상 규칙 — 없으면 STD_NA_RULES, []면 규칙 없이 */
  naRules?: readonly string[];
  /** 제안 용어 — 키 `엔터티명.속성명`(엔터티 행은 `엔터티명.엔터티명`), 없으면 이름 그대로 */
  proposal?: Readonly<Record<string, { term: string }>>;
  /** 연결 신청 문서 상태 — 문서 id → 단계 */
  docs?: Readonly<Record<string, StdJudgeDoc>>;
  /**
   * 엔터티 용어(T-P3-011 · F-711 — judgeDictOf terms 그대로, 엔터티 용어가 아닌 것은 무시). 주면 테이블명이 있는 엔터티도 MD-54로 판정해 행을 낸다:
   * 예외 표시 = X-EX · 엔터티 용어 없음 = E-NAME(entity_term_unset) · 용어 물리명과 다름 = P-RULE(접미만 다르면 class_suffix_mismatch, 아니면 table_ne_entity_term) · 같으면 행 없음.
   * 없으면 예전 그대로(테이블명이 없거나 신청이 연결된 엔터티만). 주는 쪽은 worker countsWithEntities · api judgeCountsNow가 더하던 수를 또 더하지 않는다.
   */
  entityTerms?: readonly StdAlignTerm[];
}

/** 사라진 용어 이름(목업 goneTerms — FB-4) — 삭제 보관 · 영구 삭제된 용어 중 같은 이름의 살아 있는 용어가 없는 것. 준수율 · 화면 표시도 이 집합을 쓴다 */
export function goneTermNames(dict: Pick<StdJudgeDict, 'entries' | 'purged'>): Set<string> {
  const terms = dict.entries.filter((x) => x.kind === 'term');
  const alive = new Set(terms.filter((x) => x.ver > 0 && x.status !== 'archived').map((x) => x.name));
  return new Set([...terms.filter((x) => x.status === 'archived').map((x) => x.name), ...(dict.purged ?? [])].filter((n) => !alive.has(n)));
}

/** 물리명 → [줄기, 분류어 접미] — 마지막 '_' 뒤가 접미 */
const physStem = (phys: string): [string, string] => {
  const p = phys.trim().toUpperCase();
  const i = p.lastIndexOf('_');
  return i < 0 ? [p, ''] : [p.slice(0, i), p.slice(i + 1)];
};

/**
 * 엔터티 용어를 지금 표준으로 쓸 수 있나 — 공표된 판(ver > 0) · 사용 중. 준수율 · 표준 판정(stdJudge entityTerms)과
 * 모델 화면의 사전 연결 상태(api dict-links entityTerms[].active, T-P5-407 F-1685)가 같은 판정을 쓴다.
 */
export const entityTermActive = (t: { ver: number; status: string }): boolean => t.ver > 0 && t.status === 'active';

/** 테이블명이 있는 엔터티의 판정(MD-54) — 문제가 없으면 null */
function entityTermRow(phys: string, term: StdAlignTerm | undefined): Pick<StdJudgeRow, 'st' | 'code' | 's' | 'reason'> | null {
  if (!term) return { st: 'comb', code: 'E-NAME', s: 'comb', reason: 'entity_term_unset' };
  const [ps, px] = physStem(phys), [ts, tx] = physStem(term.abbr);
  if (ps === ts && px === tx) return null;
  return { st: 'rule', code: 'P-RULE', s: 'comb', reason: ps === ts ? 'class_suffix_mismatch' : 'table_ne_entity_term' };
}

/** 판정 한 행 — s · gone = 이 판정을 표준 상태로 옮긴 값(modelCheck judge · complianceOf judge 입력, stdJudgeMap이 쓴다) */
export interface StdJudgeRow {
  /** 엔터티 id · 이름 */
  e: string;
  ent: string;
  /** `엔터티명.속성명`(엔터티 행은 `엔터티명.엔터티명`) */
  key: string;
  /** 속성 이름(엔터티 행은 엔터티 이름) · 속성 id(엔터티 행은 null) */
  a: string;
  ai: string | null;
  entRow?: true;
  st: StdJudgeState;
  code: StdJudgeCode;
  /** 승인 대기 · 후보 · 미등록 단어(W-PEND · W-CAND · W-UNREG — W-UNREG는 F-636, stdJudgeMap에는 넘기지 않음) */
  cand?: string;
  s: StdStatus;
  gone?: true;
  /** 보조 사유 — entityTerms를 준 엔터티 행만(코드로 알 수 없는 테이블명 사유). 없으면 domain stdReasonOf(code, entRow) */
  reason?: StdReason;
}

type Link = { s: 'none' | 'done' | 'ended' | 'live' };

export function stdJudge(model: ModelCheckModel, dict: StdJudgeDict, opts: StdJudgeOptions): StdJudgeRow[] {
  const P = opts.proposal ?? {};
  const NR = opts.naRules ?? STD_NA_RULES;
  const open = dict.open ?? [];
  const cands = dict.cands ?? [];
  const docs = opts.docs ?? {};
  const live = (x: CheckDictEntry) => x.ver > 0 && x.status === 'active';
  const termIn = (name: string, kind: 'term' | 'entity-term') => dict.entries.some((x) => x.kind === kind && x.name === name && live(x));
  // 열린 신청도 행의 항목 종류로 찾는다(속성 = term, 엔터티 행 = entity-term) — 같은 이름의 다른 종류 신청이 판정을 신청 중으로 풀지 않게(02-flows §5.6.1 · §13.3)
  const openTerm = (name: string, kind: 'term' | 'entity-term') => open.some((x) => x.item.kind === kind && x.item.name === name && (x.item.op ?? 'add') === 'add');
  const gone = goneTermNames(dict);
  const entTerms = opts.entityTerms?.filter((t) => t.kind === 'entity-term' && entityTermActive(t));
  const linkState = (docId: string | undefined, name: string, kind: 'term' | 'entity-term'): Link => {
    const d = docId ? docs[docId] : undefined;
    const hit = d?.items?.filter((x) => x.kind === kind && x.name === name) ?? [];
    if (!d || !hit.length) return { s: 'none' };
    if (hit.every((x) => x.rejected)) return { s: 'ended' };
    return { s: d.step === 'done' ? 'done' : d.step === 'rejected' || d.step === 'withdrawn' ? 'ended' : 'live' };
  };
  const linked = (L: Link): Pick<StdJudgeRow, 'st' | 'code' | 's'> =>
    L.s === 'done' ? { st: 'ok', code: 'T-DONE', s: 'ok' } : L.s === 'ended' ? { st: 'comb', code: 'T-ENDED', s: 'comb' } : { st: 'req', code: 'T-WAIT', s: 'req' };
  const ctx = { dict: dict.entries, open };
  const rows: StdJudgeRow[] = [];
  const ex = model.extra ?? {};
  // 같은 속성 id가 두 엔터티 이상에 있으면 extra.attrs[id]가 어느 속성 것인지 모른다 — 그 표시는 쓰지 않는다(TP2602s-04 · R1-02, 본문 extra 병합 경로 포함)
  const seenA = new Set<string>(), dupA = new Set<string>();
  for (const e of model.entities) for (const a of e.attrs) (seenA.has(a.id) ? dupA : seenA).add(a.id);

  for (const e of model.entities) {
    if (e.del != null || e.ref) continue;
    const entKey = `${e.name}.${e.name}`;
    const reqDoc = ex.entities?.[e.id]?.reqDoc;
    const L = reqDoc ? linkState(reqDoc, e.name, 'entity-term') : null;
    const pushE = (o: Pick<StdJudgeRow, 'st' | 'code' | 's' | 'reason'>) => rows.push({ e: e.id, ent: e.name, key: entKey, a: e.name, ai: null, entRow: true, ...o });
    if (L && L.s !== 'none') pushE(linked(L));
    else if (noPhys(e.phys)) {
      const term = P[entKey]?.term ?? e.name;
      pushE(termIn(term, 'entity-term') ? { st: 'okapply', code: 'T-HAVE', s: 'comb' } : openTerm(term, 'entity-term') ? { st: 'req', code: 'T-WAIT', s: 'req' } : { st: 'comb', code: 'E-NAME', s: 'comb', ...(entTerms ? { reason: 'entity_term_unset' as const } : {}) });
    } else if (entTerms) {
      const x = ex.entities?.[e.id];
      const r0 = x?.ex ? ({ st: 'ex', code: 'X-EX', s: 'ex' } as const) : entityTermRow(e.phys, entTerms.find((t) => (x?.term !== undefined ? t.id === x.term : t.name === e.name)));
      // 연결 용어가 없거나(미지정 E-NAME) 연결 용어 물리명 ≠ 테이블명(P-RULE)이면 목업 app.js 1899 ~ 1901 순서: 사전에 같은 이름 사용 중 엔터티 용어 → ‘사전에 있음’(T-HAVE),
      // 아니면 같은 이름 엔터티 용어 신청이 진행 중 → ‘신청 중’(T-WAIT), 아니면 그 판정 그대로(BH-standardize-069 · S-18 ⑤ · G6F4-01 · 02). 예외(X-EX)는 그대로.
      // 열린 신청의 시스템 범위(다른 시스템 전용 제외)는 입력(open)을 만드는 쪽이 거른다(api std-align context · worker judge context — waitItems와 같은 foreignItem)
      const term = P[entKey]?.term ?? e.name;
      const bad = r0?.code === 'E-NAME' || r0?.code === 'P-RULE';
      const r = !bad ? r0
        : termIn(term, 'entity-term') ? ({ st: 'okapply', code: 'T-HAVE', s: 'comb' } as const)
          : openTerm(term, 'entity-term') ? ({ st: 'req', code: 'T-WAIT', s: 'req' } as const) : r0;
      if (r) pushE(r);
    }

    for (const a of e.attrs) {
      if (a.del != null) continue;
      const mark = dupA.has(a.id) ? undefined : ex.attrs?.[a.id];
      // 문서 표시는 확인될 때만 인정한다(D-057 — §13.3 ‘원본(사전 · 신청)에서 다시 계산’). 아니면 표시 없음으로 보고 일반 판정:
      //  ok = 같은 이름의 살아 있는 용어(문서 term이 있으면 그 id) 또는 사라진 용어(T-GONE) · ex = 공백을 뺀 사유 · req = 같은 이름 · 종류 항목을 품은 사전 신청 문서
      const okTerm = dict.entries.some((x) => x.kind === 'term' && x.name === a.name && live(x) && (!mark?.term || x.id === mark.term));
      const L = mark?.s === 'req' ? linkState(mark.reqDoc, a.name, 'term') : null;
      const ms = mark?.s === 'ok' ? (okTerm || gone.has(a.name) ? 'ok' : undefined)
        : mark?.s === 'ex' ? (mark.exReason?.trim() ? 'ex' : undefined)
        : mark?.s === 'req' ? (L && L.s !== 'none' ? 'req' : undefined)
        : mark?.s;
      const push = (o: Omit<StdJudgeRow, 'e' | 'ent' | 'key' | 'a' | 'ai'>) => rows.push({ e: e.id, ent: e.name, key: `${e.name}.${a.name}`, a: a.name, ai: a.id, ...o });
      // F-483: 연결 용어가 사라졌으면(ok) 규칙 위반이어도 gone을 함께 — 목업 app.js 2046줄처럼 modelCheck가 attrGone · attrRule을 순서대로 둘 다 낸다
      if ((ms === 'ok' || ms === 'req') && firstBlock(attrRuleProblems(a, opts.policy, opts.dbms ?? opts.policy.dbms))) { push({ st: 'rule', code: 'P-RULE', s: ms, ...(ms === 'ok' && gone.has(a.name) ? { gone: true as const } : {}) }); continue; }
      if (ms === 'ok') { push(gone.has(a.name) ? { st: 'comb', code: 'T-GONE', s: 'ok', gone: true } : { st: 'ok', code: 'OK', s: 'ok' }); continue; }
      if (ms === 'ex') { push({ st: 'ex', code: 'X-EX', s: 'ex' }); continue; }
      if (ms === 'na') { push({ st: 'na', code: 'X-NA', s: 'na' }); continue; }
      if (ms === 'req' && L) { push(linked(L)); continue; }
      if (stdNaMatch(a, NR)) { push({ st: 'na', code: 'X-NA-RULE', s: 'na' }); continue; }
      const dc = decomposeName(a.name, ctx, []);
      const unknown = dc.parts.filter((p) => p.unknown);
      const pending = dc.parts.filter((p) => !p.unknown && !p.ok);
      const term = P[`${e.name}.${a.name}`]?.term ?? a.name;
      if ((!unknown.length && !pending.length) || ms === 'comb') {
        push(termIn(term, 'term') ? { st: 'okapply', code: 'T-HAVE', s: 'comb' } : openTerm(term, 'term') ? { st: 'req', code: 'T-WAIT', s: 'req' } : { st: 'comb', code: dc.sus ? 'T-SUS' : 'T-COMB', s: 'comb' });
        continue;
      }
      const w = (unknown[0] ?? pending[0])?.w ?? a.name;
      const c = cands.find((x) => x === w || (pending[0] !== undefined && x === pending[0].w));
      if (pending[0]) push({ st: 'unreg', code: 'W-PEND', s: 'unreg', cand: pending[0].w });
      else if (c) push({ st: 'unreg', code: 'W-CAND', s: 'unreg', cand: c });
      else push({ st: 'unreg', code: 'W-UNREG', s: 'unreg', cand: w }); // F-636 — 미등록 단어(목업 표 ‘‘w’ 미등록’)
    }
  }
  return rows;
}

/**
 * 판정 행 → modelCheck judge(StdJudgeMap). attrs = 속성 id → { s, gone?, cand?, xt? }(complianceOf judge로도 그대로), entities = 엔터티 id → { req }.
 * byEnt = 엔터티 id → 속성 id → 판정 — 같은 속성 id가 여러 엔터티에 있어도 각 속성 판정이 그 속성에만(modelCheck가 이것으로 찾는다, TP2602s-R1-02 · F-594).
 * xt = 표준 외 타입 표시(속성 id → 문구 — 타입 규칙 판정은 이 함수 밖, 있으면 xtype 경고).
 */
export function stdJudgeMap(rows: readonly StdJudgeRow[], o: { xt?: Readonly<Record<string, string>> } = {}): StdJudgeMap {
  // 프로토타입 없는 사전 · 자기 키만 — 엔터티 · 속성 id가 __proto__ · constructor여도 섞임 · 오염 없음(TP2602s-R2-01)
  const attrs = ownDict<StdAttrJudge>();
  const byEnt = ownDict<Record<string, StdAttrJudge>>();
  const entities = ownDict<{ req: boolean }>();
  for (const r of rows) {
    if (r.entRow) { entities[r.e] = { req: r.st === 'req' }; continue; }
    if (r.ai === null) continue;
    const j: StdAttrJudge = { s: r.s };
    if (r.gone) j.gone = true;
    // cand는 승인 대기 · 후보 단어만(modelCheck 문구 ‘단어 ‘w’ 승인 대기’) — W-UNREG의 미등록 단어는 넘기지 않는다(F-636)
    if (r.cand && r.code !== 'W-UNREG') j.cand = r.cand;
    const xt = ownGet(o.xt, r.ai);
    if (xt) j.xt = xt;
    attrs[r.ai] = j;
    (ownGet(byEnt, r.e) ?? (byEnt[r.e] = ownDict<StdAttrJudge>()))[r.ai] = j;
  }
  return { attrs, entities, byEnt };
}
