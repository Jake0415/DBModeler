/**
 * 모델 검증 규칙 포트(D-042 ④ · T-P2-603x). 머리 배지 · 모델 검증 패널 · 제출 직전 검사가 부르는 곳을 여기 하나로 모은다.
 * 지금 작업본(406w 세션 문서의 liveItems) → @neodb/rules modelCheck(검수 기준 = domain defaultCheckPolicy — 서버 policyForCheckVer 기본값과 같음).
 * 표준 판정(judge)은 서버 판정 투영을 바꾼 StdJudgeMap(stdJudgePort — G6F02)을 넘겨받는다. 없으면 표준 항목 없이(패널 ‘표준 판정 준비 중’).
 * 신청 때는 서버 422 VALIDATION_MODEL_CHECK detail.items가 기준(useConfirmCtl.setServerItems).
 * 작업본이 없으면(꽂는 자리가 items를 주지 않음) null — 패널은 ‘검증 규칙 준비 중’.
 */
import { defaultCheckPolicy, modelInputRulesOf, type ModelCheckItem } from '@neodb/domain';
import { toDdlExtra, type EntitySnap, type RelationSnap } from '@neodb/model-doc';
import { modelCheck as rulesModelCheck, type ModelCheckModel, type StdJudgeMap } from '@neodb/rules';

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
}

/** 지금 작업본의 검증 항목 — null = 검사할 작업본이 없음 */
export type ModelCheckPort = (input: ModelCheckInput) => ModelCheckItem[] | null;

const POLICY = defaultCheckPolicy();

export const modelCheck: ModelCheckPort = (i) => {
  if (!i.items) return null;
  const model: ModelCheckModel = { entities: i.items.entities, relations: i.items.relations, extra: toDdlExtra(i.items) };
  return rulesModelCheck(model, { policy: POLICY, judge: i.judge ?? null, phys: null, editing: true }).items;
};

/** 정의 · 설명 기준(목업 drawCheck 아래 안내 — 비어 있음 · 이름과 같음 · n자 미만의 등급) */
export const CHECK_RULES = modelInputRulesOf(POLICY);

/** 막음 · 경고 수 */
export function checkCounts(items: readonly ModelCheckItem[]): { block: number; warn: number } {
  const block = items.filter((x) => x.lvl === 'block').length;
  return { block, warn: items.length - block };
}
