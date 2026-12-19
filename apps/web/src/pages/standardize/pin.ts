/**
 * 흐름 행 고정 규칙(T-P2-504r · D-064) — 미리보기 · 신청 · 적용 흐름이 시작될 때 그 흐름이 다루는 행 전체(목록 행 객체 전부 + 지금 입력)를
 * 깊은 사본(Pin)으로 잡고, 요청을 보내기 직전마다(미리보기 · 신청 · 재미리보기 · 적용) 최신 목록의 같은 행 + 지금 입력과 깊은 비교한다(pinGate).
 * - 하나라도 다르면(삭제 제외) 보내지 않고 stale — 화면은 ‘처리 선택이 그사이 바뀐 행’ 안내로 다시 고르게 한다.
 * - 최신 목록에서 사라진 행은 재검토(gone)로 올리고 보내지 않는다(markGone · livePicks — TP2504-R2-01).
 * - 목록이 판정 생성 중(building — 계약 std-align.openapi.json: 빈 목록)이면 삭제 판정 · 요청을 모두 보류(hold)한다(R5-04).
 * - 보내는 본문은 언제나 사본에서 만든다(pinPicks) → 제안 · 신청 문서 짝이 어긋날 수 없다(R5-01 ~ 03).
 * 예외: 결과 불명 재시도(TP2504-04)는 보관한 본문 · 키 그대로(flow.ts runApply).
 */
import type { StdAlignAction, StdAlignItemKind } from '@neodb/domain';
import { markGone, sigOf, type FlowGate, type FlowState } from './flow';
import { rowKey, type StdAlignPick, type StdAlignRow } from './port';
import { isRequest } from './rules';

/** 한 행의 사용자 입력 — 처리 방법 · 행 사유(기록한 예외 · 비대상) · 다른 용어로 연결의 고른 용어와 입력 글 */
export interface PinInput {
  action: StdAlignAction;
  /** 행 자체 사유 — 없으면(null) ‘예외로 유지’는 창의 공통 사유(Pin.exWhy)를 쓴다 */
  why: string | null;
  link: { id: string; name: string } | null;
  typed: string | null;
}
export interface PinEntry {
  row: StdAlignRow;
  input: PinInput;
}
export interface PinRow extends PinEntry {
  /** 신청 중 용어로 맞춤 — 사본 행의 진행 중 신청 문서 id(StdAlignRow.doc — F-610). 볼 수 없으면(doc 없음) null → 서버가 no_doc로 건너뜀(R5-01) */
  docId: string | null;
}
export interface Pin {
  /** 열쇠 = rowKey(종류, 엔터티, 항목 — F-1212) */
  rows: ReadonlyMap<string, PinRow>;
  /** ‘예외로 유지’ 공통 사유(ap-exwhy) */
  exWhy: string;
  /** 공통 사유를 이 사본에 고정했는가 — 창을 연 미리보기는 고정하지 않고(창에서 받는 입력), [적용]을 누를 때 고정한다 */
  exFixed: boolean;
}

/** 흐름 시작 — 행 전체를 깊은 사본으로 잡는다(목록 · 입력이 나중에 바뀌어도 사본은 그대로) */
export function pinRows(entries: Iterable<readonly [string, PinEntry]>, exWhy: string): Pin {
  return { rows: new Map([...entries].map(([id, e]) => [id, { ...structuredClone(e), docId: e.row.doc ?? null }] as const)), exWhy, exFixed: false };
}

/** [적용] — 창에서 받은 공통 사유를 사본에 고정한다(그 뒤로는 바뀌면 멈춤) */
export const pinExWhy = (pin: Pin, exWhy: string): Pin => ({ ...pin, exWhy, exFixed: true });

const usesExWhy = (i: PinInput): boolean => i.action === 'keep_ex' && !i.why;

/** 보낼 picks — 보내는 본문은 언제나 고정 사본에서 만든다(최신 목록 · 지금 입력에서 다시 만들지 않음) */
export function pinPicks(pin: Pin): StdAlignPick[] {
  return [...pin.rows.values()].map(({ row: r, input: i, docId }) => {
    // F-1212 — 대상 엔터티를 늘 싣는다(속성 id는 엔터티 안에서만 고유 — 서버는 (entityId, itemId) 쌍으로 찾는다). 엔터티 행은 자기 id.
    // 사본 열쇠는 rowKey — 항목 id · 엔터티는 사본 행에서 읽는다(TP6G7A2-01)
    const pk: StdAlignPick = { itemId: r.itemId, kind: r.kind, entityId: r.kind === 'entity' ? r.itemId : r.entityId, action: i.action };
    if (i.action === 'apply_term' && r.proposal?.termId) pk.termId = r.proposal.termId;
    if (i.action === 'relink' && i.link) pk.termId = i.link.id;
    if (i.action === 'wait_term' && docId) pk.docId = docId;
    if ((isRequest(i.action) || i.action === 'wait_term') && r.proposal) pk.proposal = { name: r.proposal.name, phys: r.proposal.phys, ...(r.proposal.domainId ? { domainId: r.proposal.domainId } : {}) };
    const why = i.why ?? (usesExWhy(i) ? pin.exWhy : '');
    if (why) pk.why = why;
    return pk;
  });
}

/** 보내기 직전의 지금 상태 */
export interface PinNow {
  /** 판정 생성 중(building)인가 — 목록이 비어 있으니 사라짐을 판정하지 않는다 */
  building: boolean;
  /** 최신 목록 */
  rows: ReadonlyMap<string, StdAlignRow>;
  /** 그 행의 지금 입력 — 지금 고르지 않았으면 null */
  input(id: string): PinInput | null;
  /** 지금 고른 행 모임 — null이면 보지 않음(승인 띠 — 행은 띠가 정함) */
  picked: Iterable<string> | null;
  exWhy: string;
}
export type PinCheck = { kind: 'ok'; gone: Array<{ itemId: string; kind: StdAlignItemKind; entityId: string }> } | Exclude<FlowGate, null>;

/** 사본 ↔ 지금 깊은 비교 — 판정 생성 중이면 hold, 행 · 입력이 하나라도 다르거나 새로 고른 행이 있으면 stale, 아니면 사라진 행 목록 */
export function checkPin(pin: Pin, now: PinNow): PinCheck {
  if (now.building) return { kind: 'hold' };
  const gone: Array<{ itemId: string; kind: StdAlignItemKind; entityId: string }> = [];
  const bad = new Set<string>();
  for (const [id, p] of pin.rows) {
    const row = now.rows.get(id);
    if (!row) {
      gone.push({ itemId: p.row.itemId, kind: p.row.kind, entityId: p.row.entityId });
      continue;
    }
    const input = now.input(id);
    if (!input || sigOf({ row, input }) !== sigOf({ row: p.row, input: p.input })) bad.add(id);
    else if (pin.exFixed && usesExWhy(p.input) && now.exWhy !== pin.exWhy) bad.add(id);
  }
  if (now.picked) for (const id of now.picked) if (!pin.rows.has(id)) bad.add(id);
  return bad.size ? { kind: 'stale', ids: [...bad] } : { kind: 'ok', gone };
}

/** 보내기 직전마다 지나는 문 — 통과면 null(사라진 행은 재검토 gone으로 올림), 아니면 멈출 까닭 */
export function pinGate(st: FlowState, pin: Pin, now: PinNow): FlowGate {
  const c = checkPin(pin, now);
  if (c.kind !== 'ok') return c;
  markGone(st, c.gone.filter((x) => st.review.get(rowKey(x))?.why !== 'gone'));
  return null;
}
