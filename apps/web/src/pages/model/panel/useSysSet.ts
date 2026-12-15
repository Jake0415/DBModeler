// 설정 › 시스템 컬럼 세트(T-P5-406 · PH-R05) — 모델 화면이 물리 · 통합 보기에 바로 보인다(33 §3-1). 읽지 못하면 null(표시하지 않음)
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { SystemColumnSet } from '@neodb/rules';
import { useApi } from '../../../context';
import { sysColumnsQuery } from '../../settings/system/SysLife';
import { sysSetOf } from './w2More';

export function useSysSet(): SystemColumnSet | null {
  const api = useApi();
  const q = useQuery({ ...sysColumnsQuery(api), retry: false });
  return useMemo(() => sysSetOf(q.data), [q.data]);
}
