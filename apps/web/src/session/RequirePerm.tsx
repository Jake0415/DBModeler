/**
 * 경로 진입 가드(F-190) — 지금 이 권한을 못 하면(숨김 · 흐리게 모두) 화면 · API 호출 없이 403 오류 화면으로 replace(목업 audit.html 45줄 `!can()`).
 * 판정은 access.ts canNow(@neodb/rules canUser) 하나로. need · what은 오류 화면이 글자로만 그린다.
 */
import type { ReactNode } from 'react';
import { Navigate } from 'react-router';
import type { PermId } from '@neodb/rules';
import { useMeData, useToday } from '../context';
import { canNow } from './access';
import { forbiddenPath } from './authRedirect';

export function RequirePerm(props: { perm: PermId; need: string; what: string; children: ReactNode }) {
  const me = useMeData();
  const today = useToday();
  if (!canNow(me, props.perm, today)) return <Navigate to={forbiddenPath(props.need, props.what)} replace />;
  return <>{props.children}</>;
}
