import type { WorkSetSt, WorkState } from '@neodb/domain';

/**
 * 작성 상태(FB-3 · T-P2-G6F12) — model.model_versions work_* 칸 ↔ @neodb/domain WorkState 변환(순수).
 * 칸 정의 · 제약(model_versions_work_ck)은 schema-catalog.ts modelVersions, 판정은 @neodb/rules work-state.
 */

/** 저장하는 값(제약 model_versions_work_ck — domain WORK_SET_STS와 같다. 작업 전은 기록하지 않는다) */
export const WORK_STS_DB = ['doing', 'done'] as const satisfies readonly WorkSetSt[];

/** 버전 행에서 읽는 칸 */
export interface WorkRow {
  ver: number;
  workSt: WorkSetSt | null;
  workRev: number;
  workStartAt: Date | null;
  workDoneAt: Date | null;
  workDoneBy: string | null;
}

/** 버전 행에 쓰는 칸(update set) */
export type WorkCols = Omit<WorkRow, 'ver'>;

/** 행 → 기록. 기록 없음(work_st 비어 있음)은 null */
export function workOfRow(row: WorkRow): WorkState | null {
  if (row.workSt === null) return null;
  return {
    ver: row.ver,
    st: row.workSt,
    rev: row.workRev,
    ...(row.workStartAt ? { startAt: row.workStartAt.toISOString() } : {}),
    ...(row.workDoneAt ? { doneAt: row.workDoneAt.toISOString() } : {}),
    ...(row.workDoneBy !== null ? { by: row.workDoneBy } : {}),
  };
}

/** 기록(@neodb/rules nextWork · workTouch 결과) → 칸 값. 제약과 같은 규칙을 먼저 본다 — 어긋나면 던진다(잘못된 기록을 DB 오류로 미루지 않는다) */
export function workColsOf(w: WorkState): WorkCols {
  if (w.st === 'todo') throw new Error('작성 상태 todo는 기록하지 않는다(doing · done만)');
  if (!w.startAt) throw new Error('작성 상태 기록에 startAt이 없다');
  if (w.st === 'done' && (!w.doneAt || !w.by)) throw new Error('작업 완료 기록에 doneAt · by가 없다');
  const done = w.st === 'done';
  return {
    workSt: w.st,
    workRev: w.rev,
    workStartAt: new Date(w.startAt),
    workDoneAt: done ? new Date(w.doneAt!) : null,
    workDoneBy: done ? w.by! : null,
  };
}
