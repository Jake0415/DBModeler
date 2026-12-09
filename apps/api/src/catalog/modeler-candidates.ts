import { MODELER_CANDIDATES_MAX, type Actor, type ModelerCandidateList } from '@neodb/domain';
import { canUser, type RulesCtx } from '@neodb/rules';

/** 후보 판정에 넣는 사용자 — rules Actor + 소속(users.org) */
export type ModelerCandidateInput = Actor & { org?: string | null };

/**
 * 담당 모델러 자격(T-P2-G6F23 · F-737 — 조각 catalog areasListModelerCandidates): 사용 중지 아님 · 기한 안(rules canUser가 함께 본다) ·
 * canUser(model.edit, { system: 영역 시스템 코드 }) 참. 후보 목록과 areasUpdateInfo · areasCreate의 owner 저장 판정이 같은 함수를 쓴다.
 */
export const isModelerCandidate = (ctx: RulesCtx, u: Actor | undefined, system: string): boolean => !!u && canUser(ctx, u, 'model.edit', { system });

const byName = (a: { id: string; name: string }, b: { id: string; name: string }): number =>
  a.name.localeCompare(b.name, 'ko') || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** 후보 목록 — 이름순(같으면 id순) 앞 MODELER_CANDIDATES_MAX명, 넘으면 truncated. 칸은 id · name · org(없으면 '')만 */
export function modelerCandidatesOf(ctx: RulesCtx, users: Iterable<ModelerCandidateInput>, system: string): ModelerCandidateList {
  const all = [...users].filter((u) => isModelerCandidate(ctx, u, system)).sort(byName);
  return {
    items: all.slice(0, MODELER_CANDIDATES_MAX).map((u) => ({ id: u.id, name: u.name, org: u.org ?? '' })),
    truncated: all.length > MODELER_CANDIDATES_MAX,
  };
}
