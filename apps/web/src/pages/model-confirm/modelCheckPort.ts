/**
 * 모델 검증 규칙 포트(D-042 ④ · T-P2-603x). 머리 배지 · 모델 검증 패널 · 제출 직전 검사가 부르는 곳을 여기 하나로 모은다.
 * 지금 작업본(406w 세션 문서의 liveItems) → @neodb/rules modelCheck(검수 기준 = 저장된 판(useRulePolicy — T-P3-304), 읽기 전 · 읽지 못하면 domain 기본값).
 * 표준 판정(judge)은 서버 판정 투영을 바꾼 StdJudgeMap(stdJudgePort — G6F02)을 넘겨받는다. 없으면 표준 항목 없이(패널 ‘표준 판정 준비 중’).
 * 신청 때는 서버 422 VALIDATION_MODEL_CHECK detail.items가 기준(useConfirmCtl.setServerItems).
 * 작업본이 없으면(꽂는 자리가 items를 주지 않음) null — 패널은 ‘검증 규칙 준비 중’.
 */
import { defaultCheckPolicy, type CheckPolicy, type ModelCheckItem } from '@neodb/domain';
import { physModelOf, toDdlExtra, type EntitySnap, type RelationSnap } from '@neodb/model-doc';
import { modelCheck as rulesModelCheck, type CodeGroupLookup, type DomainSecurityLookup, type ModelCheckModel, type ModelCheckOptions, type StdJudgeMap } from '@neodb/rules';

/** 검사할 작업본 — 살아 있는 항목(liveItems)만 */
export interface ModelCheckItems {
  entities: readonly EntitySnap[];
  relations: readonly RelationSnap[];
}

export interface ModelCheckInput {
  areaId: string;
  ver: number;
  items?: ModelCheckItems | null;
  /** 표준 판정(투영) — 없으면 표준 항목 없음 */
  judge?: StdJudgeMap | null;
  /** 이 시스템의 DBMS(예약어 판정 — 서버 runModelCheck와 같은 값, TPG6F02-03). 없으면 기본 정책(Oracle) */
  dbms?: CheckDbms | null;
  /** 저장된 검수 기준(checkPolicyOf) — 없으면 기본값 */
  policy?: CheckPolicy | null;
  /** 마지막 [물리에 반영] 본문(T-P3-015a) — 없으면 동기화 항목 없음 */
  phys?: ModelCheckItems | null;
  /** 코드 그룹 · 도메인 · 용어 찾기(T-P3-903 — model/code/codeLookup) — 없으면 코드 그룹을 검사하지 않음 */
  codes?: CodeGroupLookup | null;
  /** 도메인 보안 값(T-P3-803) — 서버 검증과 같은 범위. 아직 모르면 개인정보 항목 없음(신청 때 서버가 다시 본다) */
  privacy?: DomainSecurityLookup | null;
}
/** rules modelCheck가 받는 DBMS 값(시스템 응답의 dbms 그대로) */
export type CheckDbms = NonNullable<ModelCheckOptions['dbms']>;

/** 지금 작업본의 검증 항목 — null = 검사할 작업본이 없음 */
export type ModelCheckPort = (input: ModelCheckInput) => ModelCheckItem[] | null;

/** 저장된 기준을 읽기 전 · 읽지 못했을 때 */
export const DEFAULT_POLICY = defaultCheckPolicy();

/**
 * 문서에만 있는 경고(G6F02 — 목업 app.js modelCheck 2040 · 2056줄): 엑셀 가져오기가 남긴 엔터티 xDiff(행마다 달랐던 논리명 · 설명)와
 * 관계 없는 FK 후보 컬럼(fkCand). rules modelCheck는 이 둘을 만들지 않는다(model-check.ts 22줄 — 서버 모델에 출처 없음)
 * — 화면은 문서 칸에서 바로 만든다. 둘 다 경고라 서버 제출 재검사(막음 기준)와 어긋나지 않는다.
 */
export function docOnlyItems(items: ModelCheckItems): ModelCheckItem[] {
  const out: ModelCheckItem[] = [];
  const fkChild = new Set<string>();
  for (const r of items.relations) for (const p of r.fk ?? []) fkChild.add(`${r.to}|${p.child}`);
  for (const e of items.entities) {
    if (e.ref) continue;
    const n = e.xDiff?.n ?? [], d = e.xDiff?.d ?? [];
    if (n.length || d.length)
      out.push({ grp: 'name', code: 'xDiff', lvl: 'warn', e: e.id, en: e.name, ai: null, a: null, msg: `${[n.length ? `엔터티명 ${n.join(' / ')}` : '', d.length ? `설명 ${d.length}가지` : ''].filter(Boolean).join(' · ')} — 엑셀 행마다 달랐음` });
    for (const a of e.attrs)
      if (a.fkCand && !fkChild.has(`${e.id}|${a.id}`))
        out.push({ grp: 'struct', code: 'fkCand', lvl: 'warn', e: e.id, en: e.name, ai: a.id, a: a.name, msg: `참조 ${a.fkCand.table || '?'}.${a.fkCand.column || '?'} — 관계가 없어 FK가 아님` });
  }
  return out;
}

export const modelCheck: ModelCheckPort = (i) => {
  if (!i.items) return null;
  const model: ModelCheckModel = { entities: i.items.entities, relations: i.items.relations, extra: toDdlExtra(i.items) };
  return [...rulesModelCheck(model, { policy: i.policy ?? DEFAULT_POLICY, judge: i.judge ?? null, phys: i.phys ? (physModelOf(i.phys) as unknown as ModelCheckModel) : null, privacy: i.privacy ?? null, codes: i.codes ?? null, editing: true, ...(i.dbms ? { dbms: i.dbms } : {}) }).items, ...docOnlyItems(i.items)];
};

/** 막음 · 경고 수 */
export function checkCounts(items: readonly ModelCheckItem[]): { block: number; warn: number } {
  const block = items.filter((x) => x.lvl === 'block').length;
  return { block, warn: items.length - block };
}
