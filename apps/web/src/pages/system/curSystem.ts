/**
 * 지금 보는 시스템(목업 app.js 253 curSys) — 모델 트리가 기억한 마지막 시스템.
 * 목록(catalogListSystems)에는 사용 중이고 볼 수 있는 시스템만 온다. 마지막 시스템이 중지 · 삭제됐거나 볼 수 없게 되어 목록에 없으면
 * 담당하는 사용 중 시스템으로, 담당이 없으면 볼 수 있는 첫 시스템으로 바꾼다.
 */
import type { Me, System } from '@neodb/api-client';
import { canUser, inScope } from '@neodb/rules';
import { meToActor, rulesCtxFor } from '../../session/access';
import { readTree } from '../../shell/treeStore';
import { useSystems } from './useCatalog';

export function curSystemOf(systems: readonly System[], last: string, me: Pick<Me, 'systems'>): System | null {
  return systems.find((s) => s.code === last) ?? systems.find((s) => inScope(me, s.code)) ?? systems[0] ?? null;
}

/** 지금 보는 시스템에서 모델을 편집할 수 있나(목업 approvals.html 678줄 can('model.edit', { system: curSys().code })). 시스템 목록을 읽기 전 · 못 읽으면 false */
export function useCurSystemEdit(me: Me, today: string, enabled: boolean): boolean {
  const systems = useSystems(enabled).data;
  const cur = enabled && systems ? curSystemOf(systems, readTree(me.id).sys, me) : null;
  if (!cur) return false;
  const actor = meToActor(me);
  return canUser(rulesCtxFor(actor, today), actor, 'model.edit', { system: cur.code });
}
