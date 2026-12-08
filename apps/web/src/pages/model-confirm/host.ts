/**
 * 꽂는 자리 값 만들기(T-P2-603w) — /model 화면(406 세션 상태 · 문서 항목)에서 ModelConfirmHost(types.ts)를 채운다.
 * 순수 함수 — ModelPage는 이 결과를 useConfirmCtl에 넘기기만 한다.
 */
import type { Area, System } from '@neodb/api-client';
import type { SessionState } from '../model/collabPort';
import type { ConfirmPanelName, ModelConfirmHost, ModelSaveState } from './types';

/** 세션 저장 상태 → 신청 보류 판정 입력(목업 submitHold 2212줄) */
export function saveStateOf(st: SessionState): ModelSaveState {
  const waiting = st.unsaved > 0 || (st.pending ?? 0) > 0 || st.save.kind === 'run';
  return {
    serverSeq: st.ackSeq ?? 0,
    // 저장 실패 = ‘저장 안 됨’, 보냈지만 ACK 전 = ''(holdReason이 ‘저장 대기’로 씀)
    unsaved: st.save.kind === 'err' ? '저장 안 됨' : waiting ? '' : null,
    // 406w는 보관본 수를 모른다 — 보관 여부(kept)만 있어 1개로 센다(406r이 저장소를 붙이면 수로 바꾼다)
    localCopies: st.kept || st.save.kind === 'kept' ? 1 : 0,
    syncPending: null,
    offline: st.conn !== 'online',
  };
}

/** 주소의 ?snap= — 없으면 null, 빈 값이면 '' */
export const snapOf = (search: string): string | null => new URLSearchParams(search).get('snap');

export interface HostInput {
  area: Area;
  system: System;
  state: SessionState;
  /** 문서 엔터티(참조 사본 포함 — 여기서 뺀다) */
  entities: ReadonlyArray<{ ref: unknown }>;
  search: string;
  /** 속도 측정 등 예시 화면 — 저장 · 신청하지 않음 */
  demo: boolean;
  onFocus(entityId: string, attrId?: string): void;
  onOpenPanel(name: ConfirmPanelName): void;
}

export function confirmHostOf(i: HostInput): ModelConfirmHost {
  return {
    areaId: i.area.id,
    systemCode: i.system.code,
    systemName: i.system.name,
    areaName: i.area.name,
    ver: i.area.version.ver,
    entityCount: i.entities.filter((e) => !e.ref).length,
    save: saveStateOf(i.state),
    snap: snapOf(i.search),
    onFocus: i.onFocus,
    onOpenPanel: i.onOpenPanel,
    flowbandPrimary: false,
    demo: i.demo,
  };
}
