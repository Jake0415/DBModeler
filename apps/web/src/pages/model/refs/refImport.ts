/**
 * 참조 가져오기(T-P5-105 · DG-R01 · BH-model-110 · 111 · 395 ~ 398 · 415 · BH-_shell-103 — 목업 model.html addRef 3388 ~ 3399 · __importRef 1950 ~ 1960).
 * 트리 끌어 놓기 · 트리 메뉴 ‘지금 영역(<영역>)에 참조 추가’ · 시스템 전체 ERD 공통 카드 [참조로 가져오기]가 이 함수 하나를 쓴다.
 * - 같은 영역 = 지금 보기에 배치(393). 다른 시스템 = 막음(396). 이미 참조 중 = 그 참조로 이동(다른 보기면 그 보기에 배치 — 398).
 * - 후보 · 이유는 서버(modelRefsListCandidates — domain refImportJudge: 확정본 없음 · 확정본에 없음 · 이미 참조 · localId), 내용은 원본 최신 확정본 사본(modelVersionsGetSnapshot).
 * - 쓰기 = model-doc importRefCopies(출처 LOCAL — 한 되돌리기 단위, 토스트 [실행 취소]). 원본을 읽는 사이 막힐 수 있어 쓰기 직전 guard를 다시 본다.
 *   collab은 새 참조 사본이 원본 확정본과 같은지 다시 본다(COLLAB_CHECK_NEW_REFS) — 내용은 확정본 속성 그대로 넣는다(refs.refSource와 같은 칸).
 */
import type { ApiClient } from '@neodb/api-client';
import type * as Y from 'yjs';
import { importRefCopies, liveItems } from '@neodb/model-doc';
import { failureSentence } from '../../../session/failure';
import { getSnapshot } from '../../model-confirm/modelVersionsPort';
import type { ToastAction } from '../../../shell/Toast';

const IMPORT_FAIL = '참조로 가져오지 않았습니다';
import { LOCAL } from '../collabPort';
import { refSource } from './refs';

export const REF_OTHER_SYS = '다른 시스템의 엔터티는 참조할 수 없습니다 — 같은 시스템 안에서만 참조합니다';
/** 시스템 전체 ERD 공통 카드 문구(목업 1959 — 원본 영역 FK 덧붙임 예시는 목업 데모 자료) */
export const CARD_TEXT = (name: string): string => `공통 영역의 ‘${name}’을(를) 참조로 가져왔습니다 — 원본은 공통 영역에서만 수정됩니다`;
const ALL = 'all';

export interface RefImportDeps {
  api: ApiClient;
  doc: Y.Doc;
  /** 지금 영역 id */
  here: string;
  /** 같은 시스템의 업무 영역(다른 시스템 판정) */
  sysAreas: ReadonlyArray<{ id: string; name: string }>;
  viewId: string;
  guard(): boolean;
  toast(text: string, type: 'success' | 'info' | 'danger', actions?: ToastAction[]): void;
  undoAct(): ToastAction;
  /** 그 엔터티를 고르고 보이게 */
  focus(id: string): void;
  select(id: string): void;
  /** 지금 보기에 놓기 — at은 놓은 자리(화면 좌표), 논리 좌표로는 placeHere가 바꾼다 */
  placeHere(id: string, at: { x: number; y: number }): void;
  /** 그 엔터티가 지금 보기에 있나(사용자 보기 — 이미 놓인 참조는 다시 배치하지 않는다, TP5105-06) */
  inView(id: string): boolean;
  /** 놓은 자리(화면 좌표) → 저장할 논리 좌표(통합 보기는 펼친 배치를 되돌림) — 새로 넣을 때 한 번만 */
  logical(at: { x: number; y: number }): { x: number; y: number };
  /** 시스템 전체 ERD 공통 카드에서(문구가 다르다 — 110 · 111) */
  card?: boolean;
}

/** 가져오면 넣은 엔터티 id, 아니면 null */
export async function addRef(src: string, id: string, d: RefImportDeps, at?: { x: number; y: number }): Promise<string | null> {
  if (src === d.here) {
    d.placeHere(id, at ?? { x: 80, y: 80 });
    return null;
  }
  if (!d.guard()) return null;
  if (!d.sysAreas.some((a) => a.id === src)) {
    d.toast(REF_OTHER_SYS, 'info');
    return null;
  }
  const items = liveItems(d.doc);
  const already = items.entities.find((e) => e.ref && e.ref.area === src && e.ref.id === id);
  if (already) {
    if (d.card) d.toast('이미 이 영역에서 참조 중입니다', 'info');
    // 사용자 보기에 아직 없을 때만 그 보기에 배치(목업 3391 — curView !== 'all' && !inView). 이미 있으면 안내 + 위치 맞춤
    else if (d.viewId !== ALL && !d.inView(already.id)) d.placeHere(already.id, at ?? { x: 80, y: 80 });
    else {
      d.focus(already.id);
      d.toast(`이미 참조하고 있습니다 — ‘${already.name}’`, 'info');
    }
    return null;
  }
  // 놓은 자리는 놓을 때의 표기 · 배율로 지금 한 번만 논리 좌표로 바꾼다 — 조회 응답 전에 보기를 바꿔도 그대로(TP5105-11 · 목업 3393)
  const dropAt = at ? d.logical(at) : null;
  const cand = await d.api.call('modelRefsListCandidates', { path: { areaId: d.here } }).catch(() => undefined);
  if (!cand?.ok) {
    d.toast(failureSentence(IMPORT_FAIL, cand?.error), 'danger');
    return null;
  }
  const area = cand.data.items.find((a) => a.areaId === src);
  if (!area) {
    d.toast(REF_OTHER_SYS, 'info');
    return null;
  }
  if (area.reason || area.baseVer === null) {
    d.toast(area.msg ?? `${area.name}에는 아직 확정본이 없어 참조할 수 없습니다 — 원본이 확정된 뒤 참조합니다`, 'info');
    return null;
  }
  const row = area.entities.find((e) => e.id === id);
  if (!row) {
    d.toast(`${area.name} v${area.baseVer} 확정본에 이 엔터티가 없습니다 — 작업 중에 새로 만든 엔터티는 확정된 뒤 참조할 수 있습니다`, 'info');
    return null;
  }
  // 시스템 ERD 카드 — 이미 참조 중이거나 이 영역에 같은 엔터티(같은 id · 같은 물리명)가 있으면 가져오지 않는다(목업 1955).
  // 화면이 아직 받지 못한 다른 접속자의 편집도 서버 판정으로 막는다(TP5105-08): already_ref · 같은 id(서버가 다른 localId를 줌)
  if (d.card) {
    if (row.reason === 'already_ref') {
      d.toast('이미 이 영역에서 참조 중입니다', 'info');
      return null;
    }
    const own = items.entities.find((e) => !e.ref && (e.id === id || (!!row.phys && e.phys === row.phys)));
    if (own || (row.ok && row.localId && row.localId !== id)) {
      d.toast(`이 업무 영역에 ‘${own?.name ?? row.name}’이(가) 이미 있어 참조로 가져올 필요가 없습니다`, 'info');
      return null;
    }
  }
  if (!row.ok || !row.localId) {
    d.toast(row.msg ?? '이 엔터티는 참조로 가져올 수 없습니다', 'info');
    return null;
  }
  const snap = await getSnapshot(d.api, src, area.baseVer).catch(() => undefined);
  if (!snap?.ok) {
    d.toast(failureSentence(IMPORT_FAIL, snap?.error), 'danger');
    return null;
  }
  const entity = refSource(snap.data.body, id);
  if (!entity) {
    d.toast(`${area.name} v${area.baseVer} 확정본에 이 엔터티가 없습니다 — 작업 중에 새로 만든 엔터티는 확정된 뒤 참조할 수 있습니다`, 'info');
    return null;
  }
  if (!d.guard()) return null;
  const n = liveItems(d.doc).entities.length;
  const p = dropAt ?? { x: 60 + (n % 5) * 60, y: 60 };
  const r = importRefCopies(
    d.doc,
    // TP5403-03: 서버와 같은 변환 결과 전부(REF_COPY_* — cls · lv · ty · uks · ix · sec · codeId 포함). 원본 속성 id(화면 표시용)만 뺀다
    [{ source: { area: src, id, ver: area.baseVer, entity: { ...entity, attrs: entity.attrs.map(({ id: _id, ...a }) => a) } }, localId: row.localId, x: Math.round(p.x / 8) * 8, y: Math.round(p.y / 8) * 8, ...(d.viewId !== ALL ? { view: d.viewId } : {}) }],
    {},
    LOCAL,
  );
  if (!r.ok) {
    d.toast(r.reason === 'already-ref' ? `이미 참조하고 있습니다 — ‘${entity.name}’` : '그사이 문서가 바뀌어 참조로 가져오지 않았습니다 — 다시 시도하세요', 'info');
    return null;
  }
  const nid = r.ids[0]!;
  d.select(nid);
  d.toast(d.card ? CARD_TEXT(entity.name) : `‘${entity.name}’을(를) ${area.name} v${area.baseVer} 확정본에서 참조로 가져왔습니다 — 관계만 맺을 수 있고, 준수율에는 세지 않습니다`, 'success', [d.undoAct()]);
  return nid;
}
