/**
 * 작업본 기록 포트(T-P2-406r — BH-model-519 ~ 522 · W-4 · W-5 · 확인 필요 1 · D-051).
 * 시점 목록 · 시점 문서 조회 · 시점으로 되돌리기 API가 아직 없다(서버에는 ydoc_checkpoints만 — T-P2-406k가 계약 + BE를 만든다).
 * 화면은 이 포트로만 만나고, 실제 포트가 없으면(checkpointPort() === null) 더 보기 › 작업본 기록 · 패널 탭을 숨긴다.
 * 형(작성자 제안 — 406k가 이 형에 맞추거나 계약이 오면 바꾼다):
 *   list(area, ver) → 시점 요약(종류 · 이름 · 시각 · 사람 · 엔터티/속성/관계 수, 끝에 확정본)
 *   get(id) → 시점 문서(Snapshot)
 *   restore(doc, 행, 고른 키 | 'all', ctx) → 서버가 한 트랜잭션으로(before_restore 시점 · 감사 · 공동 편집자 알림). 가짜 포트는 로컬 transactAtomic으로 흉내낸다.
 */
import type * as Y from 'yjs';
import { MODEL_CHECKPOINT_LISTED, type ModelCheckpointListed } from '@neodb/domain';
import type { LiveItems, Snapshot } from '@neodb/model-doc';
import { applyRows, checkpointRows, type ApplyResult, type Row } from '../recover/compare';

export { checkpointRows };

export type CheckpointKind = ModelCheckpointListed | 'confirmed';
export const CHECKPOINT_KIND_LABEL: Record<CheckpointKind, string> = {
  before_import: '가져오기 직전',
  before_bulk: '일괄 적용 직전',
  before_restore: '되돌리기 직전',
  daily_first: '하루 첫 저장',
  manual: '이름 붙인 시점',
  confirmed: '확정본',
};
export interface CheckpointMeta {
  id: string;
  kind: CheckpointKind;
  /** 종류 배지 — 확정본은 ‘v<n> 확정본’ */
  kindLabel: string;
  label: string;
  at: string | null;
  by: string | null;
  byName: string | null;
  n: { E: number; A: number; R: number };
}
export interface Checkpoint extends CheckpointMeta {
  doc: Snapshot;
}
export interface CheckpointPort {
  list(area: string, ver: number): Promise<CheckpointMeta[]>;
  get(id: string): Promise<Checkpoint | null>;
  /** keys = 고른 행 키 | 'all'(전체 되돌리기 — 두 번 확인 뒤, 남이 바꾼 항목까지) */
  restore(doc: Y.Doc, rows: readonly Row[], keys: readonly string[] | 'all', ctx: { by: string; origin?: unknown; lone?: readonly string[] }): Promise<ApplyResult>;
}

export const countOf = (s: LiveItems) => ({ E: s.entities.length, A: s.entities.reduce((n, e) => n + e.attrs.length, 0), R: s.relations.length });
const listed = new Set<string>(MODEL_CHECKPOINT_LISTED);

export interface MemoryCheckpoint {
  id: string;
  kind: CheckpointKind;
  at: string | null;
  by: string | null;
  byName: string | null;
  label: string;
  doc: Snapshot;
}
/** 가짜 서버(시험 · 화면 확인용) — restored = 받은 되돌리기 요청 */
export function memoryCheckpointPort(seed: MemoryCheckpoint[]): CheckpointPort & { restored: Array<{ keys: string[]; all: boolean }> } {
  const meta = (c: MemoryCheckpoint): Checkpoint => ({ ...c, kindLabel: c.kind === 'confirmed' ? c.label : CHECKPOINT_KIND_LABEL[c.kind], n: countOf(c.doc) });
  const auto = () => seed.filter((c) => listed.has(c.kind)).sort((a, b) => ((a.at ?? '') < (b.at ?? '') ? 1 : -1));
  const port = {
    restored: [] as Array<{ keys: string[]; all: boolean }>,
    async list() {
      return [...auto(), ...seed.filter((c) => c.kind === 'confirmed')].map((c) => {
        const { doc: _d, ...m } = meta(c);
        return m;
      });
    },
    async get(id: string) {
      const c = seed.find((x) => x.id === id);
      return c ? meta(c) : null;
    },
    async restore(doc: Y.Doc, rows: readonly Row[], keys: readonly string[] | 'all', ctx: { by: string; origin?: unknown; lone?: readonly string[] }) {
      const all = keys === 'all';
      const ks = all ? rows.map((r) => r.key) : [...keys];
      port.restored.push({ keys: ks, all });
      return applyRows(doc, rows, ks, { by: ctx.by, origin: ctx.origin, lone: all ? rows.filter((r) => r.kind === 'R').map((r) => r.key) : ctx.lone });
    },
  };
  return port;
}

/* ---------- 지금 쓰는 포트 ---------- */
/** 실제 포트 — 계약(T-P2-406k)이 오기 전에는 없음(null) → 화면은 작업본 기록을 숨긴다 */
let current: CheckpointPort | null = null;
export const checkpointPort = (): CheckpointPort | null => current;
export function installCheckpointPort(p: CheckpointPort | null): () => void {
  const prev = current;
  current = p;
  return () => {
    current = prev;
  };
}
