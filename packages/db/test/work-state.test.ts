import { describe, expect, it } from 'vitest';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { WORK_SET_STS } from '@neodb/domain';
import { modelVersions } from '../src/schema-catalog.js';
import { WORK_STS_DB, workColsOf, workOfRow } from '../src/work-state.js';

// T-P2-G6F12 작성 상태 칸(drizzle 정의 — 마이그레이션 0017이 여기서 생성) · 행 ↔ WorkState 변환. DB 동작은 integration/work-state.integration.ts.
const cfg = getTableConfig(modelVersions);
const col = (name: string) => cfg.columns.find((c) => c.name === name);

describe('model_versions 작성 상태 칸 정의', () => {
  it('[BH-model-528] 칸 다섯 개 — work_st(비움 허용) · work_rev(기본 0) · work_start_at · work_done_at · work_done_by', () => {
    expect(col('work_st')).toMatchObject({ notNull: false, dataType: 'string' });
    expect(col('work_rev')).toMatchObject({ notNull: true, default: 0 });
    for (const n of ['work_start_at', 'work_done_at', 'work_done_by']) expect(col(n), n).toMatchObject({ notNull: false });
    expect(cfg.checks.map((c) => c.name)).toContain('model_versions_work_ck');
  });

  it('[BH-model-530] 저장하는 값 = domain WORK_SET_STS(doing · done) — 작업 전은 기록하지 않는다', () => {
    expect(WORK_STS_DB).toEqual([...WORK_SET_STS]);
    expect(col('work_st')!.enumValues).toEqual([...WORK_SET_STS]);
  });
});

describe('행 ↔ WorkState', () => {
  const T1 = new Date('2026-12-01T00:00:00.000Z');
  const T2 = new Date('2026-12-09T03:00:00.000Z');

  it('[BH-model-528] workOfRow — 기록 없음(work_st null)은 null', () => {
    expect(workOfRow({ ver: 3, workSt: null, workRev: 0, workStartAt: null, workDoneAt: null, workDoneBy: null })).toBeNull();
  });

  it('[BH-model-528] workOfRow — 작업 중은 ver · st · rev · startAt만, 작업 완료는 doneAt · by까지(ISO 시각)', () => {
    expect(workOfRow({ ver: 3, workSt: 'doing', workRev: 1, workStartAt: T1, workDoneAt: null, workDoneBy: null })).toEqual({ ver: 3, st: 'doing', rev: 1, startAt: T1.toISOString() });
    expect(workOfRow({ ver: 3, workSt: 'done', workRev: 2, workStartAt: T1, workDoneAt: T2, workDoneBy: 'tmod' }))
      .toEqual({ ver: 3, st: 'done', rev: 2, startAt: T1.toISOString(), doneAt: T2.toISOString(), by: 'tmod' });
  });

  it('[BH-model-530][BH-model-531] workColsOf — WorkState를 칸 값으로(풀면 완료 칸은 null)', () => {
    expect(workColsOf({ ver: 3, st: 'done', rev: 2, startAt: T1.toISOString(), doneAt: T2.toISOString(), by: 'tmod' }))
      .toEqual({ workSt: 'done', workRev: 2, workStartAt: T1, workDoneAt: T2, workDoneBy: 'tmod' });
    expect(workColsOf({ ver: 3, st: 'doing', rev: 3, startAt: T1.toISOString() })).toEqual({ workSt: 'doing', workRev: 3, workStartAt: T1, workDoneAt: null, workDoneBy: null });
  });

  it('[BH-model-530] workColsOf — 작업 전(todo) · 시작일 없는 기록은 쓰지 않는다(제약 model_versions_work_ck와 같은 규칙)', () => {
    expect(() => workColsOf({ ver: 3, st: 'todo', rev: 1, startAt: T1.toISOString() })).toThrow(/todo/);
    expect(() => workColsOf({ ver: 3, st: 'doing', rev: 1 })).toThrow(/startAt/);
    expect(() => workColsOf({ ver: 3, st: 'done', rev: 1, startAt: T1.toISOString() })).toThrow(/doneAt/);
  });

  it('[BH-model-528] 왕복 — workOfRow(workColsOf(w))는 w', () => {
    const w = { ver: 3, st: 'done' as const, rev: 5, startAt: T1.toISOString(), doneAt: T2.toISOString(), by: 'tmod' };
    expect(workOfRow({ ver: 3, ...workColsOf(w) })).toEqual(w);
  });
});
