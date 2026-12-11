/**
 * 꽂는 자리 계약(T-P2-603 ↔ T-P2-406 · 406c · 406w — 조정자 결정 D-042 ③).
 * /model 화면(406 몫 — pages/model/**)이 이 값을 채워 603 부품을 꽂는다:
 *  - 머리 `#confirm-btn` 자리: <ConfirmButton ctl={ctl} />  (+ ⋯ 메뉴 안: <ConfirmMoreItems ctl={ctl} />)
 *  - 머리 버전 배지 `#ver` 자리: <SnapBadge ctl={ctl} fallback="v5 작업 중" />
 *  - 캔버스 위 잠금 띠 `#ban-lock` 자리: <SnapBanner ctl={ctl} />  — 읽을 사본 본문은 ctl.view.snapshot?.body(view.kind가 snap · review · confirmed · reviewHidden일 때,
 *    406 캔버스가 조회 전용으로 그림). view.kind가 bad · hidden · unknown이면 캔버스를 비운다(작업본으로 대신하지 않음)
 *  - 오른쪽 패널: ctl.panel === 'check' → <CheckPanel ctl={ctl} />, 'confirm' → <ConfirmPanel ctl={ctl} />  (회수 창은 ConfirmButton이 띄운다)
 *  ctl = useConfirmCtl(host). 603 시험은 고정 값(fixture host)으로 그린다.
 */
import type * as Y from 'yjs';
import type { EntitySnap, RelationSnap } from '@neodb/model-doc';
import type { DomainSecurityLookup } from '@neodb/rules';
import type { CheckDbms, ModelCheckItems } from './modelCheckPort';

/** 저장 상태 — 제출 직전 검사 · 보류 이유(목업 submitHold 2212줄) */
export interface ModelSaveState {
  /** 서버 저장이 확인된 마지막 순번 — 신청 본문 expectedSeq */
  serverSeq: number;
  /** 서버에 저장되지 않은 편집의 이유(예: ‘저장 대기’) — 없으면 null */
  unsaved: string | null;
  /** 이 버전의 브라우저 보관본 수 */
  localCopies: number;
  /** 물리에 반영하지 않은 논리 변경 수 — 모르면 null */
  syncPending: number | null;
  /**
   * 신청을 보류할 연결 상태인가 — 406 collab 연결 상태(connecting · online · offline) 중 online이 아니면 true
   * (연결 중 · 끊김 모두 서버 저장 확인 전이라 보류 — 목업 submitHold ‘연결이 끊겨 있습니다 …’)
   */
  offline: boolean;
}

/** 오른쪽 패널 이름 — null = 603 패널 닫기(406은 엔터티 패널로 돌아가거나 접는다, BH-model-349) */
export type ConfirmPanelName = 'check' | 'confirm' | null;

/** PN-38 수치 — 계약에 없다(406이 화면에서 계산해 주면 그리고, 없으면 ‘—’) */
export interface ConfirmStats {
  /** 준수율(%) */
  rate?: number;
  /** 표준 예외 — 항목(엔터티.속성) · 물리명 · 사유 */
  ex?: Array<{ item: string; phys: string; why: string }>;
  /** 확정본 대비 비교 글(예: ‘엔터티 +2 · 변경 5’) */
  diff?: string;
}

/**
 * 검증 패널의 쓰기 손잡이(G6F02 — [예외…] 기록 · [입력] 정의 저장 · PK 필수 자동 켜기). 편집할 수 없는 사람(조회 전용)에게는 null — [입력] · [예외…]를 그리지 않는다(BH-model-453).
 */
export interface ConfirmEditHost {
  /** 세션 문서(쓰기는 model 화면의 LOCAL 출처로 — 되돌리기 대상) */
  doc: Y.Doc;
  /** 쓰기 전 확인 — 막히면 이유 토스트를 띄우고 false(406 guard) */
  guard(): boolean;
  /** 토스트 없이 지금 쓸 수 있나(자동 고침용) */
  writable(): boolean;
  /** 실행 취소 단추가 붙은 편집 토스트(406 edited) */
  edited(text: string): void;
  /** 이 영역에 model.edit이 있나 — false(담당 시스템 밖 · 사용 중지 · 권한 회수)면 ‘한 번에 처리’를 숨긴다. 검토 중 · 확정은 true(흐리게 + 이유) */
  canEditArea?: boolean;
  /** 되돌리기 · 다시 실행한 횟수 — 바뀌면 ‘처리하지 못한 FK 후보’ 목록을 비운다(목업 undo · redoFn의 mcBulk = []) */
  undoSeq?: number;
}

/** 물리 기준(T-P3-015a · BH-model-500 · 501 · 525) */
export interface ConfirmSyncHost {
  /** 마지막 [물리에 반영] 본문 — 없으면(반영한 적 없음 · 읽는 중) null */
  base: { entities: readonly EntitySnap[]; relations: readonly RelationSnap[] } | null;
  /** 반영 대기 건수 */
  n: number;
  /** 이 화면이 부른 물리 반영의 저장 순번 — 없으면 0 */
  seq?: number;
  /** 지금 반영할 수 없는 이유 */
  why: string | null;
  /** [물리에 반영] */
  apply(): void;
}

export interface ModelConfirmHost {
  sync?: ConfirmSyncHost | null;
  /** 사전에서 삭제된 용어 이름(작업 버전만 — BH-model-536) */
  gone?: ReadonlySet<string>;
  /** 도메인 보안 값(T-P3-803 — 화면 모델 검증의 privEnc · privDirect). 아직 모르면 null */
  privacy?: DomainSecurityLookup | null;
  /** 도메인 보안 값을 아직 다 읽지 못함(TP3803-01) — 통과 표시 · 신청을 보류한다. 없으면(null) 다 읽음 */
  privacyWait?: { state: 'pending' | 'failed'; retry(): void } | null;
  areaId: string;
  systemCode: string;
  systemName: string;
  areaName: string;
  /** 지금 화면의 작업 버전 */
  ver: number;
  /** 이 시스템의 DBMS — 화면 검증의 예약어 판정(서버와 같은 값, TPG6F02-03). 모르면 기본 정책 */
  dbms?: CheckDbms | null;
  /** 지금 작업본(살아 있는 항목) — 화면 모델 검증 입력(603x). 문서가 바뀔 때만 새 객체(같은 객체면 검사 결과 재사용). 없으면 검증 규칙 준비 중 */
  items?: ModelCheckItems | null;
  /** 참조 사본을 뺀 엔터티 수 — 0이면 [확정 신청] 흐리게(BH-model-494) */
  entityCount: number;
  save: ModelSaveState;
  /** 세션 실시간 잠금(406w lock — 검토 중 · 확정 · 다른 탭 저장 · 권한 회수 · 영역 없음)의 확정 신청 막는 이유 — 없으면 null(TP2603w-01) */
  lock?: string | null;
  /** 세션 잠금의 원본 값(사유 + 버전, 예: ‘next:5’) — 잠금 전환 감지용(문구가 같은 전환도 구분, TP2603w-01). 없으면 null */
  lockKey?: string | null;
  /** 주소의 ?snap= — 없으면 null, 빈 값이면 '' */
  snap: string | null;
  /** 검증 항목 이름 → 캔버스에서 그 엔터티(속성) 선택(BH-model-343) */
  onFocus(entityId: string, attrId?: string): void;
  /** 오른쪽 패널 열기 · 닫기 — 406이 패널 자리를 갖고 ctl.panel로 무엇을 그릴지 정한다 */
  onOpenPanel(name: ConfirmPanelName): void;
  /** ‘처음 표준화’ 띠가 이 단계의 주 버튼을 갖고 있나 — 그러면 [확정 신청]은 보조 버튼(BH-model-498) */
  flowbandPrimary: boolean;
  /** 예시 화면(?state= · ?big=) — 저장 · 신청하지 않음 */
  demo?: boolean;
  /** PN-38 수치(선택) */
  stats?: ConfirmStats;
  /** [새로고침](BH-model-360 — 그사이 남이 저장) — 없으면 페이지 새로 고침 */
  onReload?: () => void;
  /** 검증 패널 쓰기 손잡이 — 편집할 수 없으면 null(G6F02) */
  edit?: ConfirmEditHost | null;
  /** [관계 열기](목업 drawCheck data-ckrel — BH-model-465) → 그 관계 패널 */
  onOpenRelation?: (relId: string) => void;
  /** ‘v<기준> 확정본과 비교’ 토스트의 [시점 비교 열기](BH-model-043 · F-817) — 작업본 시점 포트가 없으면 없음 */
  onCompareBase?: () => void;
}
