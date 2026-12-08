// 물리 값 문맥 — 시스템 DBMS · 명명 템플릿(useSystem 값 = ctx.system) + 타입 매핑(useTypeMap)
import { useMemo } from 'react';
import { useTypeMap } from '../../system/useCatalog';
import type { ModelCtx } from '../registry';
import type { PhysCtx } from './physView';

export function usePhysCtx(ctx: ModelCtx): PhysCtx {
  const q = useTypeMap(ctx.system.code);
  const map = q.data ?? null;
  // 매핑을 읽는 동안은 물리 · 통합으로 가지 않는다(타입 미정으로 잘못 세지 않게)
  const ready = !q.isPending;
  return useMemo(() => ({ dbms: map?.dbms ?? ctx.system.dbms, naming: ctx.system.naming, map, ready }), [map, ready, ctx.system.dbms, ctx.system.naming]);
}
