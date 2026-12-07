// [TP2601-02] 컴파일 시험 입력 — model-doc의 실제 Snapshot 형(타입 전용, 실행하지 않음)을 snapshotHash · submissionOf에 그대로 넘긴다.
// rules는 model-doc에 의존하지 않는다(잠금 파일 변경 없음) — 이 파일은 시험이 TypeScript 컴파일러로만 읽는다.
import type { Snapshot } from '../../../model-doc/src/schema.js';
import { snapshotHash, submissionOf } from '../../src/snapshot-hash.js';

declare const snap: Snapshot;
export const h: string = snapshotHash(snap);
export const sub = submissionOf(snap);
