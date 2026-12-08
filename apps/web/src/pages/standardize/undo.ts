/**
 * 표준 맞추기 적용 성공 토스트의 [실행 취소](F-608 · 목업 standardize.html 87줄 ap-undo · model.html 2786 undoAction).
 * 적용 결과의 checkpointId(collab bulk가 묶음 직전에 남긴 before_bulk 시점)로 작업본 기록의 전체 되돌리기(406r 경로 — CheckpointPort.restore 'all')를 부른다.
 * baseSeq = 적용 결과 seqTo — 그 뒤 다른 편집이 있으면 서버가 409(저장본 바뀜)로 막고, 화면은 작업본 기록에서 고른 항목만 되돌리라고 알린다.
 * 문서는 서버(collab 묶음 checkpoint_restore)가 바꾸고 공동 편집 갱신으로 반영된다 — 실제 포트는 req.doc를 쓰지 않는다.
 */
import * as Y from 'yjs';
import { CheckpointError, type CheckpointPort } from '../model/history/checkpointPort';

export const UNDO_LABEL = '실행 취소';
/** 그사이 다른 편집이 있어 통째로 되돌릴 수 없음(목업 undoAction 문구 + 이 화면의 대안 — 작업본 기록) */
export const UNDO_AFTER_EDIT = '이후에 다른 편집이 있어 이 작업만 따로 되돌릴 수 없습니다 — 작업본 기록 › 작업본 시점에서 비교해 고른 항목만 되돌리세요';
export const UNDO_NO_POINT = '되돌릴 시점을 찾지 못했습니다 — 작업본 기록에서 확인하세요';

export interface StdUndoReq {
  area: string;
  ver: number;
  checkpointId: string;
  baseSeq: number;
  me: string;
}
export type StdUndoResult = { ok: true; text: string } | { ok: false; text: string; type: 'info' | 'danger' };

export async function undoStdApply(cps: CheckpointPort, q: StdUndoReq): Promise<StdUndoResult> {
  let cp;
  try {
    cp = await cps.get(q.area, q.ver, q.checkpointId);
  } catch (e) {
    return { ok: false, type: 'danger', text: e instanceof CheckpointError ? e.message : UNDO_NO_POINT };
  }
  if (!cp) return { ok: false, type: 'danger', text: UNDO_NO_POINT };
  const r = await cps.restore({ area: q.area, ver: q.ver, cp, baseSeq: q.baseSeq, keys: 'all', doc: new Y.Doc(), by: q.me });
  if (r.ok) return { ok: true, text: `표준 맞추기 실행 취소 — ${r.n}개 항목을 ‘${cp.label}’ 시점으로 되돌렸습니다 · 직전 상태는 작업본 기록에 있습니다` };
  return r.again ? { ok: false, type: 'info', text: UNDO_AFTER_EDIT } : { ok: false, type: 'danger', text: r.why };
}
