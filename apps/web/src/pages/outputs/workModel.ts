/**
 * 작업본 미리보기 자료(TP4005-01 · BH-outputs-014) — 작업본은 공동 편집 문서에만 있다(edit 사본은 404).
 * 트리와 같은 방법(treeSource — 사용자 정보 없이 잠깐 붙어 한 번 받고 끊는다, 편집하지 않음)으로 엔터티 · 관계를 읽는다.
 */
import type { Area } from '@neodb/api-client';
import { readWorkItems } from '../../shell/treeSource';
import type { PreviewModel } from './previewRows';

export async function readWorkModel(area: Area, signal: AbortSignal): Promise<PreviewModel> {
  const it = await readWorkItems(area, signal);
  return { entities: it.entities, relations: it.relations };
}
