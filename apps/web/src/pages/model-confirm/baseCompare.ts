/**
 * ⋯ ‘v<기준> 확정본과 비교’(BH-model-043 — 목업 model.html 2809 ~ 2813줄 · app.js docDiffCount 2186 ~ 2191줄) 문구.
 * 기준 사본(modelVersionsGetSnapshot ver = baseVer)의 본문과 지금 작업본(liveItems)을 rules modelDiffCount(안정 id 짝짓기 — 서버 신청 기록 diffCount와 같은 함수)로 센다.
 * 사본 본문은 model-doc toSnapshot 꼴(엔터티 · 관계 — 지운 항목 없음)이라 작업본과 같은 변환(toDdlExtra)으로 판정 모델을 만든다.
 */
import { toDdlExtra } from '@neodb/model-doc';
import { modelDiffCount, modelDiffText, type ModelCheckModel } from '@neodb/rules';
import type { ModelCheckItems } from './modelCheckPort';

const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

function modelOf(items: ModelCheckItems): ModelCheckModel {
  const entities = items.entities.map((e) => ({ ...e, attrs: arr<(typeof e.attrs)[number]>(e.attrs) }));
  return { entities, relations: items.relations, extra: toDdlExtra({ entities, relations: items.relations }) } as unknown as ModelCheckModel;
}

/**
 * 비교할 수 있는 사본인가(TPG6F35-04) — 0009 이전 판(origin legacy · body.legacy: 원본 본문 없이 빈 모델로 채운 자리 — 마이그레이션 0009 97 ~ 105줄)이나
 * 본문 형식이 다른 사본(entities · relations 배열 아님)은 빈 모델로 세지 않는다 → 부르는 쪽이 목업 2811줄 ‘v<n> 확정본을 읽을 수 없습니다’
 */
export function comparableSnapshot(s: { meta?: { origin?: string } | null; body?: Record<string, unknown> | null }): boolean {
  const b = s.body;
  if (s.meta?.origin !== 'submit' || !b || b.legacy != null) return false;
  return Array.isArray(b.entities) && Array.isArray(b.relations);
}

/** 사본 본문(body) → 작업본 꼴(엔터티 · 관계) */
export function itemsOfBody(body: Record<string, unknown> | null | undefined): ModelCheckItems {
  return { entities: arr(body?.entities), relations: arr(body?.relations) };
}

/** 토스트 문구 — 바뀐 곳이 없으면 ‘v<n> 확정본과 같습니다 — 바뀐 곳이 없습니다’, 있으면 ‘v<n> 확정본 대비: 엔터티 +n · 속성 … · 관계 … · 변경 n’. changed = 바뀐 곳이 있나 */
export function baseCompare(base: number, baseItems: ModelCheckItems, cur: ModelCheckItems): { text: string; changed: boolean } {
  const n = modelDiffCount(modelOf(baseItems), modelOf(cur));
  return { changed: n.total > 0, text: n.total ? `v${base} 확정본 대비: ${modelDiffText(n)}` : `v${base} 확정본과 같습니다 — 바뀐 곳이 없습니다` };
}
