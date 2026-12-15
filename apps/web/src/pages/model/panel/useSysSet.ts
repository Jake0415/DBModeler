// 설정 › 시스템 컬럼 세트(T-P5-406 · PH-R05) — 모델 화면이 물리 · 통합 보기에 바로 보인다(33 §3-1). 읽지 못하면 null(표시하지 않음)
// 이미 열린 모델도 바뀐 세트를 따른다(TP5406-07 · BH-model-561): 창으로 돌아오면 다시 읽고, 같은 브라우저의 다른 탭이 상태를 바꿔 쓰면(crossTab — 설정 화면의 추가 · 빼기 포함) 무효화한다.
// 정해진 간격으로 묻지 않는다(useDictLinks와 같은 갱신 경로 — TP315A-04).
import { useEffect, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { SystemColumnSet } from '@neodb/rules';
import { useApi } from '../../../context';
import { onCrossTab } from '../../../shell/crossTab';
import { sysColumnsKey, sysColumnsQuery } from '../../settings/system/SysLife';
import { sysSetOf } from './w2More';

export function useSysSet(): SystemColumnSet | null {
  const api = useApi();
  const qc = useQueryClient();
  const q = useQuery({ ...sysColumnsQuery(api), retry: false, refetchOnWindowFocus: true });
  useEffect(
    () =>
      onCrossTab((m) => {
        if (m.kind === 'state') void qc.invalidateQueries({ queryKey: sysColumnsKey(), exact: true });
      }),
    [qc],
  );
  return useMemo(() => sysSetOf(q.data), [q.data]);
}
