/**
 * 꽂는 자리 값 만들기(T-P2-603w) — /model 화면(406 세션 상태 · 문서 항목)에서 ModelConfirmHost(types.ts)를 채운다.
 * 순수 함수 — ModelPage는 이 결과를 useConfirmCtl에 넘기기만 한다.
 */
import type * as Y from 'yjs';
import type { Area, System } from '@neodb/api-client';
import { liveItems } from '@neodb/model-doc';
import type { SessionState } from '../model/collabPort';
import type { CheckDbms, ModelCheckItems } from './modelCheckPort';
import type { ConfirmEditHost, ConfirmPanelName, ConfirmSyncHost, ModelConfirmHost, ModelSaveState } from './types';

/** 세션 저장 상태 → 신청 보류 판정 입력(목업 submitHold 2212줄) */
export function saveStateOf(st: SessionState, syncPending: number | null = null, seq = 0): ModelSaveState {
  const waiting = st.unsaved > 0 || (st.pending ?? 0) > 0 || st.save.kind === 'run';
  return {
    // seq = 이 화면이 부른 물리 반영의 저장 순번(내 쓰기 — ACK 없이 응답으로 안다)
    serverSeq: Math.max(st.ackSeq ?? 0, seq),
    // 저장 실패 = ‘저장 안 됨’, 보냈지만 ACK 전 = ''(holdReason이 ‘저장 대기’로 씀)
    unsaved: st.save.kind === 'err' ? '저장 안 됨' : waiting ? '' : null,
    // 406w는 보관본 수를 모른다 — 보관 여부(kept)만 있어 1개로 센다(406r이 저장소를 붙이면 수로 바꾼다)
    localCopies: st.kept || st.save.kind === 'kept' ? 1 : 0,
    syncPending,
    offline: st.conn !== 'online',
  };
}

/** 사본 보기(?snap=) 주소의 조회 전용 이유 — 406w 읽기 전용 경로(readOnly)로 편집 도구 · 쓰기를 막는다(TP2603w-02 · BH-model-004) */
export const SNAP_RO = '확정본 · 제출 사본 보기는 조회 전용입니다 — 편집하려면 작업본을 여세요';

/** 세션 실시간 잠금 → 확정 신청을 막는 이유(TP2603w-01) — 잠금이 없으면 null */
export function lockReasonOf(lock: SessionState['lock'], ver: number): string | null {
  if (!lock) return null;
  switch (lock.reason) {
    case 'review':
      return `v${ver}은 확정 신청돼 결재 중입니다 — 이 탭에서는 확정 신청할 수 없습니다`;
    case 'confirmed':
    case 'next':
      return `v${ver}은 확정됐습니다 — 이 탭에서는 확정 신청할 수 없습니다`;
    case 'stale-tab':
      return '다른 탭에서 이 버전을 먼저 저장했습니다 — 새로고침한 뒤 신청하세요';
    case 'revoked':
      return '편집 권한이 바뀌었습니다 — 새로고침한 뒤 확인하세요';
    case 'expired':
      return '사용 기한이 지난 계정입니다 — 확정 신청할 수 없습니다. 사업 담당자나 관리자에게 기한 연장을 요청하세요';
    case 'role-changed':
      return '다른 탭에서 계정 · 역할이 바뀌었습니다 — 새로고침한 뒤 신청하세요';
    case 'area-gone':
      return '이 업무 영역이 삭제되거나 사용 중지되었습니다 — 확정 신청할 수 없습니다';
  }
}

/** 잠금 전환 감지 키 — 원본 사유 + 버전(안내 문구는 표시용, confirmed → next처럼 문구가 같아도 다른 키) */
export const lockKeyOf = (lock: SessionState['lock']): string | null => (lock ? `${lock.reason}:${lock.ver ?? ''}` : null);

/** 주소의 ?snap= — 없으면 null, 빈 값이면 '' */
export const snapOf = (search: string): string | null => new URLSearchParams(search).get('snap');

/**
 * 검증 입력 보충(G6F02) — 화면 읽기(model/docView)는 표준 표시(s · reqDoc · exReason) · fkCand · xDiff 같은 선택 칸을 읽지 않는다.
 * 문서를 받으면 model-doc liveItems로 다시 읽어 넘긴다(BH-model-327 · 338 · 351). 화면 항목 객체마다 한 번만 읽고 같은 객체를 돌려준다
 * (검증 재계산 · 422 리비전 비교가 객체로 한다 — useConfirmCtl).
 */
/**
 * 캐시 키 = 화면 엔터티 배열 → 관계 배열(F-688 ②). 화면 읽기(docView)는 메모 · 보기만 바뀌면 두 배열을 그대로 두므로
 * 메모 · 보기 편집에는 문서를 다시 읽지 않고 같은 검증 입력(같은 객체 — 422 리비전 비교도 그대로)을 돌려준다.
 */
const FULL = new WeakMap<object, WeakMap<object, ModelCheckItems>>();
export function checkInputOf(doc: Y.Doc | null | undefined, items: ModelCheckItems | null | undefined): ModelCheckItems | null {
  if (!items) return null;
  if (!doc) return items;
  let byRel = FULL.get(items.entities);
  if (!byRel) FULL.set(items.entities, (byRel = new WeakMap()));
  let full = byRel.get(items.relations);
  if (!full) {
    const l = liveItems(doc);
    full = { entities: l.entities, relations: l.relations };
    byRel.set(items.relations, full);
  }
  return full;
}

export interface HostInput {
  area: Area;
  system: System;
  state: SessionState;
  /** 문서 엔터티(참조 사본 포함 — 여기서 뺀다) */
  entities: ReadonlyArray<{ ref: unknown }>;
  search: string;
  /** 지금 작업본(406w docView liveItems) — 화면 모델 검증 입력(603x) */
  items?: ModelCheckItems | null;
  /** 속도 측정 등 예시 화면 — 저장 · 신청하지 않음 */
  demo: boolean;
  onFocus(entityId: string, attrId?: string): void;
  onOpenPanel(name: ConfirmPanelName): void;
  /** ‘처음 표준화’ 진행 띠에 주 버튼이 보이는 중 — 머리 [확정 신청]은 보조(BH-model-498 · TP705f-02). 없으면 false */
  flowbandPrimary?: boolean;
  /** 지금 그리는 문서 — 검증 입력에 표준 표시 칸을 보충(checkInputOf). 없으면 items 그대로 */
  doc?: Y.Doc | null;
  /** 검증 패널 쓰기 손잡이(G6F02) — 편집할 수 없으면 null */
  edit?: ConfirmEditHost | null;
  /** [관계 열기] → 관계 패널(BH-model-465) */
  onOpenRelation?: (relId: string) => void;
  /** 물리 기준(T-P3-015a — 마지막 [물리에 반영]) */
  sync?: ConfirmSyncHost | null;
  /** 사전에서 삭제된 용어 이름(작업 버전만 — BH-model-536) */
  gone?: ReadonlySet<string>;
  /** [시점 비교 열기] → 기준 확정본 상세 비교(F-817) */
  onCompareBase?: () => void;
  /** 도메인 보안 값(T-P3-803) — 화면 모델 검증의 개인정보 항목 */
  privacy?: ModelConfirmHost['privacy'];
  privacyWait?: ModelConfirmHost['privacyWait'];
}

export function confirmHostOf(i: HostInput): ModelConfirmHost {
  return {
    areaId: i.area.id,
    systemCode: i.system.code,
    systemName: i.system.name,
    areaName: i.area.name,
    ver: i.area.version.ver,
    dbms: (i.system.dbms as CheckDbms | undefined) ?? null,
    items: checkInputOf(i.doc, i.items),
    entityCount: i.entities.filter((e) => !e.ref).length,
    save: saveStateOf(i.state, i.sync?.n ?? null, i.sync?.seq ?? 0),
    sync: i.sync ?? null,
    ...(i.gone ? { gone: i.gone } : {}),
    privacy: i.privacy ?? null,
    privacyWait: i.privacyWait ?? null,
    lock: lockReasonOf(i.state.lock, i.area.version.ver),
    lockKey: lockKeyOf(i.state.lock),
    snap: snapOf(i.search),
    onFocus: i.onFocus,
    onOpenPanel: i.onOpenPanel,
    flowbandPrimary: i.flowbandPrimary ?? false,
    demo: i.demo,
    edit: i.edit ?? null,
    ...(i.onOpenRelation ? { onOpenRelation: i.onOpenRelation } : {}),
    ...(i.onCompareBase ? { onCompareBase: i.onCompareBase } : {}),
  };
}
