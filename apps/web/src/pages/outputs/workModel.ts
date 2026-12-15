/**
 * 작업본 미리보기 자료(TP4005-01 · BH-outputs-014) — 작업본은 공동 편집 문서에만 있다(edit 사본은 404).
 * 트리와 같은 방법(treeSource — 사용자 정보 없이 잠깐 붙어 한 번 받고 끊는다, 편집하지 않음)으로 엔터티 · 관계를 읽는다.
 * 표준 상태도 모델 트리와 같게 서버 판정(std-align) 우선, 없으면 문서 표시(s) — 용어 사용 현황의 표준 용어 집계(목업 outputs.html:169 · TP4005-R1).
 * 판정을 입힌 엔터티는 termEntities로 따로 — 모델 검토 · 변경 이력(직전 확정본 비교)은 문서의 원래 값(entities)으로(TP4005-R21).
 */
import type { ApiClient, Area } from '@neodb/api-client';
import { judgedOf, readWorkItems } from '../../shell/treeSource';
import { withJudged } from '../../shell/objTreeRows';
import type { JudgeDict, PreviewModel } from './previewRows';

export async function readWorkModel(api: ApiClient, area: Area, signal: AbortSignal, withDict = false): Promise<PreviewModel> {
  const [it, judged, dict] = await Promise.all([readWorkItems(area, signal), judgedOf(api, area, signal), withDict ? dictOf(api, area, signal) : undefined]);
  return { entities: it.entities, relations: it.relations, termEntities: withJudged(it.entities, judged), ...(dict ? { dict } : {}) };
}

/**
 * 지금 사전의 연결 상태(modelVersionsGetDictLinks — 모델 화면과 같은 조회) — 준수 판정의 삭제된 용어 · 엔터티 용어 물리명(TP5302-02).
 * 준수율 조회(apps/api complianceAt)가 편집 중 작업본에 견주는 사전과 같은 값. 읽지 못하면 오류(미리보기가 [다시 시도] — 다른 수를 보이지 않게)
 */
async function dictOf(api: ApiClient, area: Area, signal: AbortSignal): Promise<JudgeDict> {
  const r = await api.call('modelVersionsGetDictLinks', { path: { areaId: area.id, ver: area.version.ver }, signal });
  if (!r.ok) throw new Error(r.error.message);
  return { gone: r.data.goneTerms, entityTerms: r.data.entityTerms };
}
