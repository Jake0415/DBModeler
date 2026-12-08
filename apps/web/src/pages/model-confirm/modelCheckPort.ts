/**
 * 모델 검증 규칙 포트(D-042 ④ · T-P2-603x). 머리 배지 · 모델 검증 패널 · 제출 직전 검사가 부르는 곳을 여기 하나로 모은다.
 * 지금 작업본(406w 세션 문서의 liveItems) → @neodb/rules modelCheck(검수 기준 = domain defaultCheckPolicy — 서버 policyForCheckVer 기본값과 같음).
 * 표준 판정(judge)은 화면에 판정 사전이 없어 부르지 않는다(구조 · 이름 · 정의 검사만 — entDef · noPk · noRel 등).
 * 표준 차단(entPhys · attrStd)은 신청 때 서버 422 VALIDATION_MODEL_CHECK detail.items가 기준(useConfirmCtl.setServerItems).
 * 작업본이 없으면(꽂는 자리가 items를 주지 않음) null — 패널은 ‘검증 규칙 준비 중’.
 */
import { defaultCheckPolicy, type ModelCheckItem } from '@neodb/domain';
import { toDdlExtra, type EntitySnap, type RelationSnap } from '@neodb/model-doc';
import { modelCheck as rulesModelCheck, type ModelCheckModel } from '@neodb/rules';

/** 검사할 작업본 — 살아 있는 항목(liveItems)만 */
export interface ModelCheckItems {
  entities: readonly EntitySnap[];
  relations: readonly RelationSnap[];
}

export interface ModelCheckInput {
  areaId: string;
  ver: number;
  items?: ModelCheckItems | null;
}

/** 지금 작업본의 검증 항목 — null = 검사할 작업본이 없음 */
export type ModelCheckPort = (input: ModelCheckInput) => ModelCheckItem[] | null;

const POLICY = defaultCheckPolicy();

export const modelCheck: ModelCheckPort = (i) => {
  if (!i.items) return null;
  const model: ModelCheckModel = { entities: i.items.entities, relations: i.items.relations, extra: toDdlExtra(i.items) };
  return rulesModelCheck(model, { policy: POLICY, judge: null, phys: null, editing: true }).items;
};

/** 차단 · 경고 수 */
export function checkCounts(items: readonly ModelCheckItem[]): { block: number; warn: number } {
  const block = items.filter((x) => x.lvl === 'block').length;
  return { block, warn: items.length - block };
}
