import { describe, expect, it } from 'vitest';
import { JUDGE_RULES_VER } from '@neodb/domain';
import { decideTarget, headDirty, type DirtyRef, type ScanHead, type ScanTarget } from '../../src/judge/plan.js';
import { JUDGE_DEFAULTS, loadJudgeConfig } from '../../src/config.js';

const G = { dict: 5, type: 3, policy: 2 };
const head = (o: Partial<ScanHead> = {}): ScanHead => ({ srcKind: 'work', srcSeq: 10, snapHash: null, dictGen: 5, typeGen: 3, policyGen: 2, rulesVer: JUDGE_RULES_VER, state: 'fresh', ...o });
const work = (o: Partial<ScanTarget> = {}): ScanTarget => ({ areaId: 'A', ver: 1, state: 'edit', snapHash: null, maxSeq: 10, head: head(), ...o });
const HASH = 'a'.repeat(64);
const snap = (o: Partial<ScanTarget> = {}): ScanTarget => ({ areaId: 'A', ver: 1, state: 'review', snapHash: HASH, maxSeq: 0, head: head({ srcKind: 'snap', srcSeq: null, snapHash: HASH }), ...o });
const d = (kind: DirtyRef['kind'], gen: number, refKind: string, refKey: string): DirtyRef => ({ kind, gen, refKind, refKey });
const decide = (t: ScanTarget, dirty: DirtyRef[] = [], affected = 0) => decideTarget(t, G, dirty, affected, JUDGE_RULES_VER);

describe('[ARCH-13.3] 할 일 고르기(judge.scan)', () => {
  it('[ARCH-13.3] 머리 없음 → full', () => {
    expect(decide(work({ head: null }))).toMatchObject({ action: 'build', mode: 'full', reason: 'new' });
    expect(decide(snap({ head: null }))).toMatchObject({ action: 'build', mode: 'full', reason: 'new' });
  });
  it('[ARCH-13.3] 작업본 최신 순번이 머리 src_seq보다 앞섬 → full · 같으면 할 일 없음', () => {
    expect(decide(work({ maxSeq: 11 }))).toMatchObject({ action: 'build', mode: 'full', reason: 'source' });
    expect(decide(work())).toEqual({ action: 'none' });
  });
  it('[ARCH-13.3] 작업본인데 머리가 확정본(반려 뒤) → full · 확정본인데 머리가 작업본(제출 뒤) → full', () => {
    expect(decide(work({ head: head({ srcKind: 'snap', srcSeq: null, snapHash: HASH }) }))).toMatchObject({ mode: 'full', reason: 'source' });
    expect(decide(snap({ head: head() }))).toMatchObject({ mode: 'full', reason: 'source' });
  });
  it('[ARCH-13.3] 확정본 · 제출본 해시가 머리 snap_hash와 다름 → full', () => {
    expect(decide(snap({ snapHash: 'b'.repeat(64) }))).toMatchObject({ mode: 'full', reason: 'source' });
    expect(decide(snap())).toEqual({ action: 'none' });
  });
  it('[ARCH-13.3] 머리 stale · failed · building → full(재구축 요청 · 실패 재시도 · 끝나지 않은 첫 구축)', () => {
    for (const state of ['stale', 'failed', 'building'] as const) expect(decide(work({ head: head({ state }) }))).toMatchObject({ mode: 'full', reason: 'state', markStale: false });
  });
  it('[ARCH-13.3] rules_ver가 JUDGE_RULES_VER보다 낮음 → full', () => {
    expect(decide(work({ head: head({ rulesVer: JUDGE_RULES_VER - 1 }) }))).toMatchObject({ mode: 'full', reason: 'rules' });
  });
  it('[G6F4-03] 엔터티 행 판정이 바뀌어(테이블명 있는 엔터티의 T-HAVE · T-WAIT · 시스템 범위) rules_ver 6으로 지은 기존 투영은 전체 재구축', () => {
    expect(decide(work({ head: head({ rulesVer: 6 }) }))).toMatchObject({ action: 'build', mode: 'full', reason: 'rules' });
  });
  it('[ARCH-13.3][MD-51] 세대 앞섬 + 영향 항목 있음 → items(머리 stale 표시) · 영향 0 → 세대만 올림(mark)', () => {
    const t = work({ head: head({ dictGen: 4 }) });
    const dirty = [d('dict', 5, 'word', 'name:고객')];
    expect(decide(t, dirty, 3)).toEqual({ action: 'build', mode: 'items', reason: 'gens', markStale: true });
    expect(decide(t, dirty, 0)).toEqual({ action: 'mark' });
  });
  it('[ARCH-13.3] policy 또는 * 키(종류 전체 · type_map *) → 해당 머리 full', () => {
    const t = work({ head: head({ dictGen: 4, typeGen: 2, policyGen: 1 }) });
    expect(decide(t, [d('policy', 2, 'policy', '*')], 0)).toMatchObject({ mode: 'full', reason: 'all', markStale: true });
    expect(decide(t, [d('type', 3, 'type_map', '*')], 0)).toMatchObject({ mode: 'full', reason: 'all' });
    expect(decide(t, [d('dict', 5, 'term', '*')], 0)).toMatchObject({ mode: 'full', reason: 'all' });
    // type_map sys: 은 항목 단위(그 시스템 속성)
    expect(decide(t, [d('type', 3, 'type_map', 'sys:ERP')], 2)).toMatchObject({ mode: 'items' });
  });
  it('[MD-51] 머리 세대보다 뒤의 바뀐 참조만 그 머리에 든다(이미 반영한 세대 · 다른 종류 제외)', () => {
    const h = head({ dictGen: 4, typeGen: 3, policyGen: 2 });
    const all = [d('dict', 4, 'word', 'name:옛'), d('dict', 5, 'word', 'name:새'), d('type', 3, 'type_map', 'sys:X'), d('policy', 2, 'policy', '*')];
    expect(headDirty(h, all)).toEqual([d('dict', 5, 'word', 'name:새')]);
    // 옛 세대의 policy * 는 이미 반영 — full로 가지 않는다
    expect(decide(work({ head: h }), all, 1)).toMatchObject({ mode: 'items' });
  });
  it('[ARCH-13.3] 원본이 바뀌었고 세대도 앞섬 → full · 머리가 fresh였으면 stale 표시', () => {
    expect(decide(work({ maxSeq: 12, head: head({ dictGen: 4 }) }), [d('dict', 5, 'word', 'name:x')], 1)).toMatchObject({ mode: 'full', reason: 'source', markStale: true });
  });
});

describe('판정 설정', () => {
  it('JUDGE_SCAN_INTERVAL_SEC — 기본 5, 1 ~ 3600 정수만', () => {
    expect(loadJudgeConfig({})).toEqual({ scanIntervalSec: JUDGE_DEFAULTS.scanIntervalSec });
    expect(JUDGE_DEFAULTS.scanIntervalSec).toBe(5);
    expect(loadJudgeConfig({ JUDGE_SCAN_INTERVAL_SEC: ' 30 ' })).toEqual({ scanIntervalSec: 30 });
    for (const bad of ['0', '3601', '1.5', 'x', '-1']) expect(() => loadJudgeConfig({ JUDGE_SCAN_INTERVAL_SEC: bad })).toThrow(/JUDGE_SCAN_INTERVAL_SEC=.* 1 ~ 3600/);
  });
});
