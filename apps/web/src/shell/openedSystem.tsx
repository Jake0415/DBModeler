/**
 * 화면이 실제로 연 시스템(목업 curSys — app.js 984 · 2965 · 3132) — 시스템 홈(주소에 시스템이 없으면 목록 첫 시스템) · ?area=로 연 모델 · DDL · 산출물 · 엑셀 가져오기가
 * 확정한 시스템 코드를 셸에 알리고, 모델 트리의 [시스템 바꾸기]가 그 항목을 지금 시스템(강조 · aria-current)으로 보인다.
 * 셸이 마운트된 동안 마지막 값을 유지한다(목업도 시스템이 없는 화면에서 마지막 시스템을 유지).
 */
import { createContext, useContext, useEffect } from 'react';
import { useMeData } from '../context';
import { useSystems } from '../pages/system/useCatalog';
import { readTree } from './treeStore';

export const OpenedSystemContext = createContext<(code: string) => void>(() => {});
/** 셸이 들고 있는 마지막으로 연 시스템 코드(없으면 null) */
export const OpenedSystemCodeContext = createContext<string | null>(null);

/** 화면이 연 시스템을 셸에 알린다 — code가 정해졌을 때만 */
export function useOpenedSystem(code: string | null | undefined): void {
  const set = useContext(OpenedSystemContext);
  useEffect(() => {
    if (code) set(code);
  }, [code, set]);
}

/**
 * 지금 시스템(목업 curSys()) — 화면이 연 시스템, 없으면 모델 트리에 마지막으로 연 시스템, 그것도 없으면 목록 첫 시스템.
 * 시스템이 없는 화면(사전 엑셀 가져오기 등)의 can('model.edit', { system: curSys().code }) 판정에 쓴다(TP4003-04). 목록을 읽기 전이면 null
 *
 * 출처는 셸 값 하나 = 가장 최근에 연 시스템(TP4003-R11): 시스템을 여는 화면은 모두 열 때 셸에 알린다 — 시스템 홈 · 모델 엑셀 가져오기,
 * 영역 화면(모델 · DDL · 산출물 · 표준 맞추기 · 용어 마법사)은 useAreaSystem으로. 모델 트리가 기록하는 시스템(treeStore.sys)도 셸 값 · 연 화면에서 나오므로
 * 같은 탭에서 셸보다 새로울 수 없다 — 셸이 아직 없을 때(새로 읽은 뒤)만 그 기록을 쓴다. 앱 안 이동 경로는 p4-003-cur-sys.test.ts · BH-excel-import-139 E2E
 */
export function useCurrentSystem(): string | null {
  const opened = useContext(OpenedSystemCodeContext);
  const me = useMeData();
  const systems = useSystems(true, { passive: true }).data;
  if (!systems) return null;
  const known = (c: string | null | undefined): c is string => !!c && systems.some((x) => x.code === c);
  if (known(opened)) return opened;
  const last = readTree(me.id).sys;
  return known(last) ? last : (systems[0]?.code ?? null);
}
