/**
 * 산출물 부록(OUT-R05 · BH-outputs-034 ~ 038) · 같은 결과 옵션 중복 제거 표시(OUT-R03) · 표준 준수검사 결과 미리보기의 엔터티별 행(BH-outputs-013).
 * 목업 outputs.html drawApx · w2ApxWhy · w2Unmapped · P.cmp. 판정은 모두 @neodb/rules 한 곳 — 넣지 않는 이유 exportAppendixWhy(API exportAppendixEffective와 같은 판정),
 * 준수율 complianceOf · 미매핑 complianceUnmapped(worker 부록 시트 · 준수검사 엔터티별 시트와 같은 입력: 판정 extra + 엔터티별 판정 byEnt + 검수 기준). 화면에 계산식을 따로 두지 않는다.
 */
import { EXPORT_APPENDIX_KINDS, EXPORT_APPENDIX_WHY, UNMAPPED_REASON_NAME, defaultCheckPolicy, type CheckPolicy, type Dbms, type ExportAppendixKind } from '@neodb/domain';
import { complianceJudgeByEnt, complianceOf, complianceUnmapped, exportAppendixWhy, type ComplianceEntityTerms, type CompliancePolicy, type DdlModel } from '@neodb/rules';
import type { Export } from '@neodb/api-client';
import { complianceSummaryOf, kindOfCard, type CardKey } from './outputsRules';
import { judgedExtra, type JudgeDict, type PreviewModel } from './previewRows';

export type ApxPick = Readonly<Record<ExportAppendixKind, boolean>>;
export const APX_NONE: ApxPick = { rate: false, unmap: false };

/** 그 칸을 넣지 않는 이유(목업 w2ApxWhy) — 없으면 '' */
export const apxWhyOf = (card: CardKey, fmt: string, k: ExportAppendixKind): string => {
  const w = exportAppendixWhy(kindOfCard(card), fmt, k);
  return w ? EXPORT_APPENDIX_WHY[w] : '';
};
/** 부록 칸 아래 이유 줄 — 칸마다 이유를 겹치지 않게 ‘ · ’로(목업 o-apx-why) */
export const apxWhyLineOf = (card: CardKey, fmt: string): string => [...new Set(EXPORT_APPENDIX_KINDS.map((k) => apxWhyOf(card, fmt, k)).filter(Boolean))].join(' · ');
/** 실제로 넣을 부록 — 고른 칸 중 이유가 없는 것(목업 apxOn) */
export const apxOnOf = (card: CardKey, fmt: string, pick: ApxPick): ExportAppendixKind[] => EXPORT_APPENDIX_KINDS.filter((k) => pick[k] && !apxWhyOf(card, fmt, k));
/** 만들기 요청의 부록 칸(ExportCreate.appendix) — 넣을 것이 없으면 칸을 싣지 않는다(처음엔 꺼짐) */
export const apxBodyOf = (on: readonly ExportAppendixKind[]): { appendix?: Partial<Record<ExportAppendixKind, true>> } =>
  on.length ? { appendix: Object.fromEntries(on.map((k) => [k, true])) as Partial<Record<ExportAppendixKind, true>> } : {};

/** 결과 토스트 끝 부록 이름(목업 209줄 — ‘표준 준수율’ · ‘미매핑 목록’) */
const TOAST_NAME: Readonly<Record<ExportAppendixKind, string>> = { rate: '표준 준수율', unmap: '미매핑 목록' };
/** 결과 토스트 끝 ‘ · 부록: …’ — 서버가 만든 행에 넣은 부록만(뺀 것 dropped는 넣지 않았다) */
export const apxToastOf = (a: Export['appendix'] | undefined): string => {
  const on = a ? EXPORT_APPENDIX_KINDS.filter((k) => a[k]) : [];
  return on.length ? ` · 부록: ${on.map((k) => TOAST_NAME[k]).join(' · ')}` : '';
};

/** 준수율 요약 값(서버 준수율 조회 · rules complianceOf 결과) */
export interface CompSum {
  rate: number | null;
  bad: number;
  ex: number;
  req: number;
  na: number;
  off?: number;
}
const rateText = (r: number | null) => (r === null ? '미산정' : `${r}%`);
/** 부록 미리보기 머리(목업 drawApx) — 고른 차례대로 A · B. unmapN = 미매핑 목록 전체 수 */
export function apxHeadsOf(on: readonly ExportAppendixKind[], c: CompSum, unmapN: number): Partial<Record<ExportAppendixKind, string>> {
  const letter = (k: ExportAppendixKind) => String.fromCharCode(65 + on.indexOf(k));
  return {
    ...(on.includes('rate') ? { rate: `부록 ${letter('rate')} · 표준 준수율 — ${rateText(c.rate)} (미준수 ${c.bad} · 예외 ${c.ex} · 신청 중 ${c.req} · 비대상 ${c.na}) · 모델 화면과 같은 계산` } : {}),
    ...(on.includes('unmap') ? { unmap: `부록 ${letter('unmap')} · 미매핑 목록 — ${unmapN}건` } : {}),
  };
}

/** 표준 준수검사 결과 미리보기 머리(목업 P.cmp · BH-outputs-013) — 검수 기준 판을 모르면(읽기 전) 판 없이 */
export const cmpHeadOf = (c: CompSum, polVer: number | null): string => `${complianceSummaryOf(c)} — 모델 화면과 같은 계산${polVer === null ? '' : ` · 검수 기준 v${polVer}`}`;

/** 검수 기준 → 준수율 정책(apps/api outputs compliancePolicy와 같은 변환) — 읽기 전이면 기본 판 */
export function compPolicyOf(p: CheckPolicy | null, dbms: Dbms): CompliancePolicy {
  const x = p ?? defaultCheckPolicy();
  return { ver: x.ver, dbms, fields: x.fields, naming: x.naming as unknown as Record<string, unknown>, model: x.model as unknown as CompliancePolicy['model'] };
}

type Marks = Record<string, Record<string, unknown> & { term?: string }>;
/**
 * 연결한 엔터티 용어 — apps/api outputs linkedEntityTerms와 같은 판정(TP5302-02): 지금 사전(dict-links entityTerms)에 그 용어가 없거나
 * 사용 중이 아니면(active=false — rules entityTermActive, stdJudge entityTerms와 같다, F-1685) 열쇠 없음(삭제된 용어),
 * 물리명이 테이블명과 다르면(대소문자 · 앞뒤 공백 무시 — rules stdJudge entityTermRow) ‘≠ 물리명’, 같으면 테이블명 그대로. 엔터티마다 자기 id를 열쇠로 바꾼다
 */
function linkedEntityTerms(model: DdlModel, dict: JudgeDict): { model: DdlModel; entityTerms: ComplianceEntityTerms } {
  const marks = (model.extra?.entities ?? {}) as Marks;
  const phys = new Map(dict.entityTerms.filter((t) => t.active).map((t) => [t.id, t.phys.trim().toUpperCase()]));
  const ents: Marks = Object.assign(Object.create(null), marks);
  const out = Object.create(null) as Record<string, { phys: string }>;
  for (const e of model.entities) {
    if (e.ref || e.del || !Object.hasOwn(marks, e.id) || !marks[e.id]?.term) continue;
    const t = phys.get(marks[e.id]!.term!);
    ents[e.id] = { ...marks[e.id], term: e.id };
    if (t !== undefined) out[e.id] = { phys: t === (e.phys ?? '').trim().toUpperCase() ? e.phys : `≠ ${e.phys}` };
  }
  return { model: { ...model, extra: { ...model.extra, entities: ents } } as DdlModel, entityTerms: out };
}

/**
 * 판정 입력 — apps/api complianceInput · worker complianceInputs와 같다: 판정 extra(본문 extra + 문서 표시) · 엔터티별 판정(같은 속성 id가 두 엔터티에 있으면 어느 쪽에도 쓰지 않음 — F-599).
 * 판정은 전체 모델로 만들고(TP5301-03) 집계 모델은 고른 테이블만(ids — null = 전체, TP5302-03). 편집 중 작업본이면 지금 사전(m.dict — 삭제된 용어 · 엔터티 용어)을 같이(TP5302-02)
 */
function inputsOf(m: PreviewModel, ids: readonly string[] | null) {
  const extra = judgedExtra(m);
  const full = { entities: m.entities, relations: [], ...(extra ? { extra } : {}) } as unknown as DdlModel;
  const byEnt = complianceJudgeByEnt(full, m.dict ? new Set(m.dict.gone) : undefined);
  const linked = m.dict ? linkedEntityTerms(full, m.dict) : { model: full, entityTerms: undefined };
  const model = ids ? { ...linked.model, entities: linked.model.entities.filter((e) => ids.includes(e.id)) } : linked.model;
  return { model, byEnt, entityTerms: linked.entityTerms };
}
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** 요약(준수율 · 미준수 · 예외 · 신청 중 · 비대상 · 미적용 규칙) — 고른 테이블만 셀 때(서버 준수율 조회는 영역 전체). 파일 부록 A · 준수검사 ‘요약’ 시트와 같은 계산 */
export function compSumOf(m: PreviewModel, policy: CompliancePolicy, ids: readonly string[] | null = null): CompSum {
  const { model, byEnt, entityTerms } = inputsOf(m, ids);
  const r = complianceOf(model, {}, policy, entityTerms, { byEnt });
  return { rate: r.rate, bad: r.bad, ex: r.ex, req: r.req, na: r.na, off: r.off };
}

/** 엔터티별 행(목업 P.cmp — 엔터티 하나만 든 모델로 같은 complianceOf, worker 엔터티별 시트와 같은 이름 순) — [엔터티, 대상, 미준수, 예외, 비대상, 준수율] */
export function compEntRowsOf(m: PreviewModel, policy: CompliancePolicy, ids: readonly string[] | null = null): string[][] {
  const { model, byEnt, entityTerms } = inputsOf(m, ids);
  return model.entities
    .filter((e) => !e.ref && !e.del)
    .sort((a, b) => cmp(a.name, b.name) || cmp(a.id, b.id))
    .map((e) => {
      const r = complianceOf({ ...model, entities: [e] }, {}, policy, entityTerms, { byEnt });
      return [e.name, String(r.tot), String(r.bad), String(r.ex), String(r.na), rateText(r.rate)];
    });
}

/** 미매핑 목록(목업 w2Unmapped · 부록 B) — [엔터티.속성(엔터티는 ‘<이름> (엔터티)’), 물리명, 상태, 비고(후보 있음)] */
export function unmappedRowsOf(m: PreviewModel, policy: CompliancePolicy, ids: readonly string[] | null = null): string[][] {
  const { model, byEnt, entityTerms } = inputsOf(m, ids);
  return complianceUnmapped(model, {}, policy, entityTerms, { byEnt }).map((r) => [r.label, r.phys, UNMAPPED_REASON_NAME[r.reason], r.cand ? '후보 있음' : '']);
}

export { pagesOf } from './outputsRules';
