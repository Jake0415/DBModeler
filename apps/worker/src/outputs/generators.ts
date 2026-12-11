// 산출물 생성기(T-P3-502 · OUT-R04) — 사본 본문 → 시트(순수 함수) · xlsx · html 쓰기. 카드 내용 · 열 순서는 목업 outputs.html compute()(167 ~ 178줄):
//  표준 준수검사 결과(cmp) · 용어 사용 현황(term) · 개인정보 컬럼 목록(sec) · 모델 검토 결과(rev) · 변경 이력(chg). 테이블 정의서(tbl)는 table-def.ts.
// 준수 판정은 API 준수율(outputs.service judgedModel · complianceEntities)과 같은 계산 — 문서 표시(model-doc toDdlExtra)를 본문 extra 위에 덮고 rules complianceOf.
// 선택한 테이블(entity_ids)이 있으면 pickModel로 먼저 거른다 — 모든 시트 · 행이 그 테이블만.
import ExcelJS from 'exceljs';
import { defaultCheckPolicy, type CheckPolicy, type Dbms } from '@neodb/domain';
import { toDdlExtra } from '@neodb/model-doc';
import { complianceAttrOf, complianceJudgeOf, complianceOf, modelCheck, modelDiffCount, typeStr, type CompliancePolicy, type DdlExtra, type DdlModel } from '@neodb/rules';

/* ---------- 입력 모양(스냅샷 본문의 구조적 부분집합) ---------- */

export interface GenAttr { id: string; name: string; phys: string; type: string | null; len: number | null; scale: number | null; pk: boolean; nn: boolean; dom?: string | null; desc?: string; del?: unknown; [k: string]: unknown }
export interface GenEntity { id: string; name: string; phys: string; desc?: string; ref?: unknown; del?: unknown; attrs: GenAttr[]; [k: string]: unknown }
export interface GenRelation { id: string; from: string; to: string; kind: string; name?: string; fk: { parent: string; child: string }[]; del?: unknown; [k: string]: unknown }
export interface GenModel { entities: GenEntity[]; relations: GenRelation[]; extra?: Record<string, unknown> }
export interface GenCtx {
  dbms: 'Oracle' | 'Tibero' | 'PostgreSQL' | 'MySQL';
  /** 도메인 id · 이름 → 표시 이름(없으면 null) */
  domainName: (dom: string) => string | null;
  /** 개인정보 도메인(id · 이름) · 암호화 도메인(id · 이름) → 암호화 방식(사전 encrypt_method, 없으면 null) */
  personal: ReadonlySet<string>;
  encrypted: ReadonlyMap<string, string | null>;
  /** 검수 기준 — 사본을 만든 때의 판(snapshots.check_ver). 없으면 기본 판 */
  policy?: CheckPolicy;
}
/** 시트 하나 — 이름 · 열 머리 · 행(글자). caption은 표지 줄 뒤에 붙는 설명 */
export interface OutSheet { name: string; caption?: string; headers: readonly string[]; rows: string[][] }

/** 목업 미리보기 열 머리 */
export const GEN_HEADERS = {
  compliance: ['엔터티', '대상', '미준수', '예외', '비대상', '준수율'],
  term_usage: ['용어', '물리명', '도메인', '사용 위치 수'],
  pii_cols: ['테이블.컬럼', '개인정보', '암호화', '출처'],
  model_review: ['구분', '위치', '내용'],
  change_log: ['구분', '대상', '변경'],
} as const;

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const liveEnts = (m: GenModel) => m.entities.filter((e) => !e.ref && !e.del).map((e) => ({ ...e, attrs: (e.attrs ?? []).filter((a) => !a.del) }));
const tbl = (e: GenEntity) => e.phys || e.name;

/** 선택한 테이블로 거르기 — null이면 그대로. 관계는 양 끝을 모두 고른 것만 */
export function pickModel(m: GenModel, ids: readonly string[] | null): GenModel {
  if (!ids) return m;
  const want = new Set(ids);
  return { ...m, entities: m.entities.filter((e) => want.has(e.id)), relations: m.relations.filter((r) => want.has(r.from) && want.has(r.to)) };
}

/** 판정 extra — 본문 extra 위에 문서 표시(toDdlExtra)를 덮는다(API judgedModel · mergeExtra와 같은 규칙) */
export function judgedExtra(m: GenModel): DdlExtra | undefined {
  const doc = toDdlExtra(m as unknown as Parameters<typeof toDdlExtra>[0]) as Record<string, Record<string, object> | undefined>;
  const base = m.extra as Record<string, Record<string, object> | undefined> | undefined;
  if (!Object.keys(doc).length) return base as DdlExtra | undefined;
  const out: Record<string, Record<string, object>> = {};
  for (const k of ['attrs', 'entities', 'relations'] as const) {
    const sec: Record<string, object> = { ...(base?.[k] ?? {}) };
    for (const [id, v] of Object.entries(doc[k] ?? {})) sec[id] = { ...(sec[id] ?? {}), ...v };
    if (Object.keys(sec).length) out[k] = sec;
  }
  return Object.keys(out).length ? (out as DdlExtra) : undefined;
}

const ddlOf = (m: GenModel, extra: DdlExtra | undefined): DdlModel => ({ entities: m.entities, relations: m.relations, ...(extra ? { extra } : {}) }) as unknown as DdlModel;
const attrX = (extra: DdlExtra | undefined, id: string) => ((extra?.attrs as Record<string, Record<string, unknown>> | undefined)?.[id] ?? {});

const ST_LABEL: Record<string, string> = { ok: '표준', ex: '예외', req: '신청 중', comb: '미준수(조합 가능)', unreg: '미준수(미등록)', na: '비대상', rule: '미준수(규칙)', gone: '미준수(용어 사라짐)' };

/* ---------- 표준 준수검사 결과 ---------- */

export function complianceSheets(m: GenModel, c: GenCtx): OutSheet[] {
  const extra = judgedExtra(m);
  const judge = complianceJudgeOf(extra);
  const p = c.policy ?? defaultCheckPolicy();
  const policy: CompliancePolicy = { ver: p.ver, dbms: c.dbms as Dbms, fields: p.fields, naming: p.naming as unknown as Record<string, unknown>, model: p.model as unknown as CompliancePolicy['model'] };
  const all = complianceOf(ddlOf(m, extra), judge, policy);
  const ents = liveEnts(m).sort((a, b) => cmp(a.name, b.name) || cmp(a.id, b.id));
  // 엔터티 하나만 든 모델로 같은 계산(목업 compOf({ E: [e] })) — 엔터티 자신도 대상이라 열의 합이 요약과 같다
  const perEnt = ents.map((e) => {
    const r = complianceOf(ddlOf({ entities: [e], relations: [] }, extra), judge, policy);
    return [e.name, String(r.tot), String(r.bad), String(r.ex), String(r.na), `${r.rate ?? '—'}%`];
  });
  const perAttr: string[][] = [], exc: string[][] = [];
  for (const e of ents) for (const a of e.attrs) {
    const st = complianceAttrOf(a as never, judge, policy) as string;
    const x = attrX(extra, a.id);
    const why = st === 'ex' ? String(x.exReason ?? '') : st === 'na' ? String(x.naReason ?? '') : '';
    perAttr.push([e.name, a.name, a.phys || '—', ST_LABEL[st] ?? st, why]);
    if (st === 'ex') exc.push([e.name, a.name, a.phys || '—', why]);
  }
  const sum = `준수율 ${all.rate ?? '—'}% (미준수 ${all.bad}, 예외 ${all.ex}, 신청 중 ${all.req}, 비대상 ${all.na}${all.off ? `, 미적용 규칙 ${all.off}개` : ''})`;
  return [
    { name: '요약', headers: ['요약'], rows: [[sum], [`대상 ${all.tot} · 검수 기준 v${policy.ver ?? ''} — 모델 화면과 같은 계산`]] },
    { name: '엔터티별', headers: GEN_HEADERS.compliance, rows: perEnt },
    { name: '속성별', headers: ['엔터티', '속성', '물리명', '상태', '사유'], rows: perAttr },
    { name: '예외 사유', headers: ['엔터티', '속성', '물리명', '사유'], rows: exc },
  ];
}

/* ---------- 용어 사용 현황 ---------- */

export function termUsageSheets(m: GenModel, c: GenCtx): OutSheet[] {
  const extra = judgedExtra(m);
  const judge = complianceJudgeOf(extra);
  const terms = new Map<string, { phys: string; dom: string; n: number }>();
  const where: string[][] = [];
  for (const e of liveEnts(m)) for (const a of e.attrs) {
    if (judge[a.id]?.s !== 'ok') continue;
    const t = terms.get(a.name) ?? { phys: a.phys || '—', dom: a.dom ? (c.domainName(a.dom) ?? a.dom) : '—', n: 0 };
    t.n++;
    terms.set(a.name, t);
    where.push([a.name, tbl(e), a.phys || '—']);
  }
  const rows = [...terms].sort((x, y) => y[1].n - x[1].n || cmp(x[0], y[0])).map(([n, t]) => [n, t.phys, t.dom, String(t.n)]);
  where.sort((x, y) => cmp(x[0]!, y[0]!) || cmp(x[1]!, y[1]!) || cmp(x[2]!, y[2]!));
  return [
    { name: '용어 사용 현황', caption: `표준 용어 ${rows.length}`, headers: GEN_HEADERS.term_usage, rows },
    { name: '사용 위치', headers: ['용어', '테이블', '컬럼'], rows: where },
  ];
}

/* ---------- 개인정보 컬럼 목록 ---------- */

const ownOf = (a: object, k: string): unknown => (Object.hasOwn(a, k) ? (a as Record<string, unknown>)[k] : undefined);
const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);

/**
 * 개인정보 출처 판정(TP3502-02 — 목업 app.js secL: 도메인 상속 / 직접 지정) — 'dom' = 개인정보 도메인(id · 이름) 상속,
 * 'direct' = 속성 자체 지정(자기 키 sec가 비지 않은 글자 또는 true), 아니면 null. 도메인 상속이 먼저.
 * API 개인정보 집계(apps/api/src/outputs/outputs.sql.ts piiSourceOf · piiColumns)와 같은 규칙 — 두 쪽 시험이 같은 고정 입력(PII_SAME)으로 같은 열을 단언한다.
 */
export function piiSourceOf(a: object, personal: ReadonlySet<string>): 'dom' | 'direct' | null {
  const dom = ownOf(a, 'dom');
  if (typeof dom === 'string' && dom && personal.has(dom)) return 'dom';
  const sec = ownOf(a, 'sec');
  return sec === true || text(sec) ? 'direct' : null;
}

/** 개인정보 컬럼(API piiColumns와 같은 판정 · 같은 이름 꼴 `<테이블>.<컬럼>`) — 암호화 = 도메인 방식(직접 지정은 속성 enc), 출처 = 도메인 상속 / 직접 지정 */
export function piiSheets(m: GenModel, c: GenCtx): OutSheet[] {
  const rows: string[][] = [];
  for (const e of liveEnts(m)) for (const a of e.attrs) {
    const src = piiSourceOf(a, c.personal);
    if (!src) continue;
    const col = `${tbl(e)}.${a.phys || a.name}`;
    const kind = text(ownOf(a, 'sec')) ?? '개인정보';
    if (src === 'dom') {
      const dom = a.dom as string;
      const enc = c.encrypted.has(dom) ? (text(c.encrypted.get(dom)) ?? '암호화') : '없음';
      rows.push([col, '개인정보', enc, `도메인 상속(${c.domainName(dom) ?? dom})`]);
    } else {
      const enc = text(ownOf(a, 'enc'));
      rows.push([col, kind, enc && enc !== '없음' ? enc : '없음', text(ownOf(a, 'secReason')) ? '직접 지정 · 사유 있음' : '직접 지정']);
    }
  }
  return [{ name: '개인정보 컬럼', caption: `개인정보 ${rows.length} · 암호화 ${rows.filter((r) => r[2] !== '없음').length}`, headers: GEN_HEADERS.pii_cols, rows }];
}

/* ---------- 모델 검토 결과 ---------- */

const GRP_LABEL: Record<string, string> = { std: '표준', name: '명칭', struct: '구조', sync: '동기화' };
const CODE_LABEL: Record<string, string> = { mn: '관계', fkMiss: '관계', fkType: '관계', noPk: '식별자', phys: '물리 정보', xtype: '물리 정보', noRel: '관계', entDef: '미입력', attrDef: '미입력' };

/**
 * rules modelCheck(검수 기준 기본값 — 표준 판정 · 동기화 없이) 항목 → [구분, 위치, 내용].
 * TP3502-03 — 검토는 **거르지 않은 전체 사본**으로 돌리고, 선택한 테이블(ids)이 있으면 결과 행을 그 엔터티(item.e)로 거른다
 * (먼저 거르면 범위 밖 테이블과의 관계가 잘려 ‘관계 없음’으로 잘못 보고된다).
 */
export function modelReviewSheets(m: GenModel, c: GenCtx, ids: readonly string[] | null = null): OutSheet[] {
  const r = modelCheck({ ...(ddlOf(m, judgedExtra(m)) as object), relations: m.relations } as never, { policy: c.policy ?? defaultCheckPolicy() });
  const want = ids ? new Set(ids) : null;
  const rows = r.items.filter((i) => !want || (i.e != null && want.has(i.e))).map((i) => [
    CODE_LABEL[i.code] ?? GRP_LABEL[i.grp] ?? i.grp,
    i.en ? `${i.en}${i.a ? `.${i.a}` : ''}` : '—',
    `${i.code === 'mn' ? 'M:N 미해소 — ' : ''}${i.msg}${i.lvl === 'block' ? ' (막음)' : ''}`,
  ]);
  return [{ name: '모델 검토 결과', caption: rows.length ? `확인 필요 ${rows.length}` : '확인할 항목 없음', headers: GEN_HEADERS.model_review, rows }];
}

/* ---------- 변경 이력 ---------- */

const ENT_F: [string, string][] = [['name', '논리명'], ['phys', '물리명'], ['desc', '설명']];
const ATTR_F: [string, string][] = [['name', '논리명'], ['phys', '물리명'], ['type', '타입'], ['pk', 'PK'], ['nn', '필수'], ['dom', '도메인'], ['desc', '설명']];
/** extra.attrs[id] 칸 중 변경 이력에 이름으로 적는 것(테이블 정의서 ‘기본값’ 열과 같은 칸) */
const ATTR_XF: [string, string][] = [['def', '기본값']];
const show = (v: unknown) => (v === true ? 'Y' : v === false ? 'N' : v == null || v === '' ? '—' : String(v));
const attrVal = (a: GenAttr, k: string) => (k === 'type' ? (a.type == null ? null : typeStr(a)) : a[k]);
type Sec = 'attrs' | 'entities' | 'relations';
const xOf = (x: DdlExtra | undefined, sec: Sec, id: string) => ((x as Record<string, Record<string, Record<string, unknown>> | undefined> | undefined)?.[sec]?.[id]);
const xOne = (x: DdlExtra | undefined, sec: Sec, id: string) => { const v = xOf(x, sec, id); return v ? { [sec]: { [id]: v } } : {}; };
type DiffIn = Parameters<typeof modelDiffCount>[0];
const diffOf = (a: unknown, b: unknown) => modelDiffCount(a as DiffIn, b as DiffIn);

/**
 * prev(비교 기준 확정본) → cur 변경 — 안정 id로 짝(rules modelDiffCount와 같은 규칙: 지운 항목 · 어느 쪽에서든 참조인 엔터티 제외).
 * TP3502-04 — ‘바뀌었는가’는 짝마다 rules modelDiffCount(공용 비교 기준 — 모든 칸 · extra(기본값 등) · 타입 정규화)로 판정하고,
 * 이름이 있는 칸(논리명 · 타입 · 기본값 …)은 그 칸 변경을 적는다. 이름 없는 칸만 바뀌었으면 ‘속성 변경’ 한 줄. prev 없으면 안내 한 줄.
 */
export function changeLogSheets(prev: GenModel | null, cur: GenModel, fromVer: number | null): OutSheet[] {
  if (!prev) return [{ name: '변경 이력', caption: '비교할 이전 확정본 없음', headers: GEN_HEADERS.change_log, rows: [['—', '—', '비교할 이전 확정본 없음']] }];
  const xA = judgedExtra(prev), xB = judgedExtra(cur);
  const refs = new Set([...prev.entities, ...cur.entities].filter((e) => e.ref && !e.del).map((e) => e.id));
  const ents = (m: GenModel) => new Map(liveEnts(m).filter((e) => !refs.has(e.id)).map((e) => [e.id, e] as const));
  const A = ents(prev), B = ents(cur);
  const rows: string[][] = [];
  for (const [id, e] of B) {
    const p = A.get(id);
    if (!p) { rows.push(['추가', e.name, '엔터티 추가']); continue; }
    if (diffOf({ entities: [{ ...p, attrs: [] }], relations: [], extra: xOne(xA, 'entities', id) }, { entities: [{ ...e, attrs: [] }], relations: [], extra: xOne(xB, 'entities', id) }).chgE) {
      const pv = (k: string) => show((p as Record<string, unknown>)[k]), ev = (k: string) => show((e as Record<string, unknown>)[k]);
      const n = rows.length;
      for (const [k, l] of ENT_F) if (pv(k) !== ev(k)) rows.push(['변경', e.name, `${l} ${pv(k)} → ${ev(k)}`]);
      if (rows.length === n) rows.push(['변경', e.name, '엔터티 변경']);
    }
    const pa = new Map(p.attrs.map((a) => [a.id, a] as const));
    for (const a of e.attrs) {
      const o = pa.get(a.id);
      if (!o) { rows.push(['추가', `${e.name}.${a.name}`, '속성 추가']); continue; }
      const shell = { ...e, attrs: [] };
      if (!diffOf({ entities: [{ ...shell, attrs: [o] }], relations: [], extra: xOne(xA, 'attrs', a.id) }, { entities: [{ ...shell, attrs: [a] }], relations: [], extra: xOne(xB, 'attrs', a.id) }).chgA) continue;
      const at = `${e.name}.${a.name}`;
      const n = rows.length;
      for (const [k, l] of ATTR_F) if (show(attrVal(o, k)) !== show(attrVal(a, k))) rows.push(['변경', at, `${l} ${show(attrVal(o, k))} → ${show(attrVal(a, k))}`]);
      for (const [k, l] of ATTR_XF) {
        const was = show(xOf(xA, 'attrs', a.id)?.[k]), now = show(xOf(xB, 'attrs', a.id)?.[k]);
        if (was !== now) rows.push(['변경', at, `${l} ${was} → ${now}`]);
      }
      if (rows.length === n) rows.push(['변경', at, '속성 변경']);
    }
    const now = new Set(e.attrs.map((a) => a.id));
    for (const o of p.attrs) if (!now.has(o.id)) rows.push(['삭제', `${e.name}.${o.name}`, '속성 삭제']);
  }
  for (const [id, p] of A) if (!B.has(id)) rows.push(['삭제', p.name, '엔터티 삭제']);
  const nameOf = (id: string) => B.get(id)?.name ?? A.get(id)?.name ?? id;
  const rels = (m: GenModel) => new Map(m.relations.filter((r) => !r.del && !refs.has(r.from) && !refs.has(r.to)).map((r) => [r.id, r] as const));
  const RA = rels(prev), RB = rels(cur);
  const relName = (r: GenRelation) => `${nameOf(r.from)} → ${nameOf(r.to)}${r.name ? ` (${r.name})` : ''}`;
  for (const [id, r] of RB) {
    const p = RA.get(id);
    if (!p) rows.push(['추가', relName(r), '관계 추가']);
    else if (diffOf({ entities: [], relations: [p], extra: xOne(xA, 'relations', id) }, { entities: [], relations: [r], extra: xOne(xB, 'relations', id) }).chgR) rows.push(['변경', relName(r), '관계 변경']);
  }
  for (const [id, p] of RA) if (!RB.has(id)) rows.push(['삭제', relName(p), '관계 삭제']);
  return [{ name: '변경 이력', caption: `${fromVer ? `v${fromVer} 확정본` : '직전 확정본'} 대비 ${rows.length}건`, headers: GEN_HEADERS.change_log, rows }];
}

/* ---------- 쓰기 ---------- */

/** xlsx — 시트마다 1줄 표지(제목 — 검토용이면 ‘검토용 — 승인 전’이 들어 있다) · 2줄 열 머리 · 행. 스트리밍(행마다 commit) */
export async function writeSheetsXlsx(file: string, o: { title: string; sheets: readonly OutSheet[] }): Promise<void> {
  const wb = new ExcelJS.stream.xlsx.WorkbookWriter({ filename: file, useStyles: true, useSharedStrings: false });
  wb.creator = 'NeoDB';
  for (const s of o.sheets) {
    const ws = wb.addWorksheet(s.name.slice(0, 31));
    ws.addRow([s.caption ? `${o.title} · ${s.caption}` : o.title]).commit();
    const h = ws.addRow([...s.headers]);
    h.font = { bold: true };
    h.commit();
    for (const r of s.rows) ws.addRow(r).commit();
    ws.commit();
  }
  await wb.commit();
}

const esc = (v: string) => v.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

/** html(변경 이력 html · PDF의 원본) — 글자는 모두 이스케이프, 외부 자원 없음 */
export function sheetsHtml(o: { title: string; sheets: readonly OutSheet[] }): string {
  const body = o.sheets.map((s) => `<section><h2>${esc(s.name)}${s.caption ? ` <small>${esc(s.caption)}</small>` : ''}</h2><table><thead><tr>${s.headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${
    s.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${s.headers.length}">항목 없음</td></tr>`}</tbody></table></section>`).join('\n');
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(o.title)}</title><style>
body{font-family:'Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif;font-size:10pt;margin:16px}h1{font-size:14pt}h2{font-size:12pt;margin-top:18px}small{color:#666;font-weight:normal}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #bbb;padding:3px 6px;text-align:left;vertical-align:top}th{background:#eee}section{page-break-inside:auto}tr{page-break-inside:avoid}
</style></head><body><h1>${esc(o.title)}</h1>
${body}
</body></html>`;
}
