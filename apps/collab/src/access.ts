// 접속 판정(권한 영향 ② ③ · §13.2) — 세션이 유효한 뒤, 문서(업무 영역 · 버전)를 볼 수 있는가 · 쓸 수 있는가. 메모리 판정(await 없음).
//  ② model.view(roles * · scope view): 범위 밖 · 없는 영역 · 지운 영역 · 없는 버전 → 모두 not-found(존재 숨김 — 403을 따로 두지 않는다)
//  ③ 쓰기 = model.edit(modeler · biz, scope sys — 담당 시스템만) 그리고 버전 state = edit. 아니면 조회 전용 연결.
// review 전환 · 결재선 아닌 연결 끊기(§13.2)는 T-P2-602c — freeze/service.ts(알림 반응) · server.ts verifyFresh(새 접속 review-hidden).
import type { Actor } from '@neodb/domain';
import type { DocState } from '@neodb/model-doc';
import { canUser, type RulesCtx } from '@neodb/rules';

export interface DocTarget { systemCode: string; state: DocState }
export type AccessVerdict = { deny: 'not-found' } | { readOnly: boolean };

/** model.view · model.edit 판정에 쓰는 문맥 — 결재 정책 · 사용자 목록은 이 두 권한에 쓰이지 않는다(api baseCtx와 같은 기본) */
export const rulesCtx = (today: string): RulesCtx => ({ today, org: { finalDict: true, finalModel: {} }, users: [], systemOfArea: () => null });

export function canView(actor: Actor, systemCode: string, today: string): boolean {
  return canUser(rulesCtx(today), actor, 'model.view', { system: systemCode });
}

export function canEdit(actor: Actor, target: DocTarget, today: string): boolean {
  return target.state === 'edit' && canUser(rulesCtx(today), actor, 'model.edit', { system: target.systemCode });
}

export function judgeAccess(actor: Actor, target: DocTarget | null, today: string): AccessVerdict {
  if (target === null || !canView(actor, target.systemCode, today)) return { deny: 'not-found' };
  return { readOnly: !canEdit(actor, target, today) };
}
