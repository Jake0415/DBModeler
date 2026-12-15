import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  APPR_REVIEW_STEPS, ERROR_CODES, WORK_AUDIT_ACTS, WORK_CHIP_NAME, WORK_LABEL_STS, WORK_NAME, WORK_REVIEW_STEP_NAME, WORK_SET_DENY_REASONS, WORK_SET_STS, WORK_STS,
  WORK_STALE_CODE, checkWorkSetBody, isWorkSetSt, isWorkSt, workAuditAct,
  type ModelVersion, type WorkState,
} from '../src/index.js';

// T-P2-G6F12 작성 상태(FB-3) 계약 — 목업 app.js 697 · 706 ~ 719 · model.html 345 ~ 362 · system.html 39. 판정은 @neodb/rules work-state.
const mock = (file: string): string[] => readFileSync(fileURLToPath(new URL(`../../../docs/ux/mockups/${file}`, import.meta.url)), 'utf8').split(/\r?\n/);
/** 식별자로 그 줄 하나를 찾는다(줄 번호는 목업을 고치면 밀린다 — T-P4-001). 꼭 한 줄이어야 한다 */
const lineWith = (file: string, anchor: string): string => {
  const hits = mock(file).filter((l) => l.includes(anchor));
  expect(hits, `${file}에 ‘${anchor}’ 한 줄`).toHaveLength(1);
  return hits[0]!;
};

/** model.html 작성 상태 감사 경로 — 시작 표지(꼭 한 곳) ~ 그 뒤 첫 끝 표지 사이가 그 경로의 블록 */
type AuditPath = { name: string; st: 'done' | 'doing'; start: string; end: string };
const WORK_AUDIT_PATHS: readonly AuditPath[] = [
  { name: '편집 시작 확인(workAsk) — 풀기', st: 'doing', start: 'const workAsk = ', end: 'return true; };' },
  { name: '[작업 완료 풀기] 버튼', st: 'doing', start: "if (w.st === 'done') { if (workSet(AREA, 'doing'))", end: '\n' },
  { name: '[작업 완료 표시] 버튼 확인 뒤', st: 'done', start: "if (!workSet(AREA, 'done'))", end: 'approversFor(' },
  { name: '작업 완료 뒤 편집 저장(wsPrev) — 풀기', st: 'doing', start: 'let wsPrev = null;', end: 'if (!wrote) { saveFailed' },
];
const pathBlock = (src: string, p: AuditPath): string => {
  const i = src.indexOf(p.start);
  expect(i, `${p.name} 시작 표지`).toBeGreaterThanOrEqual(0);
  expect(src.indexOf(p.start, i + 1), `${p.name} 시작 표지는 한 곳`).toBe(-1);
  const j = src.indexOf(p.end, i + p.start.length);
  expect(j, `${p.name} 끝 표지`).toBeGreaterThan(i);
  return src.slice(i, j);
};
const auditCount = (src: string, st: AuditPath['st']): number => src.split(`pushAudit({ act: '${WORK_AUDIT_ACTS[st]}'`).length - 1;
const auditInPath = (src: string, p: AuditPath): number => auditCount(pathBlock(src, p), p.st);

describe('작성 상태 값 · 이름', () => {
  it('[BH-model-528] 상태 = todo · doing · done, 이름은 목업 WORK_NAME(app.js 697)과 글자까지 같다', () => {
    expect(WORK_STS).toEqual(['todo', 'doing', 'done']);
    expect(WORK_NAME).toEqual({ todo: '작업 전', doing: '작업 중', done: '작업 완료' });
    const line = lineWith('assets/app.js', 'window.WORK_NAME =');
    expect(line).toContain(`window.WORK_NAME = { todo: '${WORK_NAME.todo}', doing: '${WORK_NAME.doing}', done: '${WORK_NAME.done}' }`);
    expect(isWorkSt('doing')).toBe(true);
    expect(isWorkSt('review')).toBe(false);
    expect(isWorkSt(1)).toBe(false);
  });

  it('[BH-model-530] 바꿀 수 있는 값은 doing · done뿐(작업 전은 기록 없음에서만 나온다 — workSet은 todo를 쓰지 않는다)', () => {
    expect(WORK_SET_STS).toEqual(['doing', 'done']);
    expect(isWorkSetSt('done')).toBe(true);
    expect(isWorkSetSt('todo')).toBe(false);
    expect(isWorkSetSt(null)).toBe(false);
  });

  it('[BH-system-019][BH-system-077] 합친 이름 다섯 값 + 상태 칩 이름 — system.html 39줄 칩(전체 + 5개)과 글자까지 같다', () => {
    expect(WORK_LABEL_STS).toEqual(['todo', 'doing', 'done', 'review', 'confirmed']);
    expect(WORK_CHIP_NAME).toEqual({ todo: '작업 전', doing: '작업 중', done: '작업 완료 · 결재 전', review: '검토 중', confirmed: '확정' });
    const line = lineWith('system.html', '<button class="chip on" data-ws="">전체</button>');
    expect(line).toContain('<button class="chip on" data-ws="">전체</button>');
    for (const st of WORK_LABEL_STS) expect(line, st).toContain(`data-ws="${st}">${WORK_CHIP_NAME[st]}</button>`);
    expect(line.match(/class="chip/g)).toHaveLength(WORK_LABEL_STS.length + 1);
  });

  it('[BH-system-019] 검토 단계 이름 — 목업 STEP_NAME(app.js 212)의 결재 단계와 같다', () => {
    expect(Object.keys(WORK_REVIEW_STEP_NAME)).toEqual([...APPR_REVIEW_STEPS]);
    const line = lineWith('assets/app.js', 'window.STEP_NAME =');
    for (const s of APPR_REVIEW_STEPS) expect(line, s).toContain(`${s}: '${WORK_REVIEW_STEP_NAME[s]}'`);
  });
});

describe('작성 상태 기록 · 요청 · 감사', () => {
  it('[BH-model-528] WorkState 칸 — ver · st · rev 필수, startAt · doneAt · by 선택. 모델 버전은 work(없으면 null = 기록 없음)를 싣는다', () => {
    const w: WorkState = { ver: 3, st: 'done', rev: 2, startAt: '2026-12-01T00:00:00.000Z', doneAt: '2026-12-09T01:00:00.000Z', by: 'tmod' };
    const bare: WorkState = { ver: 1, st: 'doing', rev: 1 };
    const v: ModelVersion = { areaId: 'a', ver: 3, state: 'edit', baseVer: 2, rev: 5, work: w };
    const old: ModelVersion = { areaId: 'a', ver: 1, state: 'confirmed', baseVer: null, rev: 2 };
    expect(v.work?.st).toBe('done');
    expect(old.work ?? null).toBeNull();
    expect(Object.keys(bare)).toEqual(['ver', 'st', 'rev']);
  });

  it('[BH-model-531][BH-model-533] 요청 본문 검사 — { st: doing | done, expectRev: 0 이상 정수 }만', () => {
    expect(checkWorkSetBody({ st: 'done', expectRev: 0 })).toEqual({ ok: true, value: { st: 'done', expectRev: 0 } });
    expect(checkWorkSetBody({ st: 'doing', expectRev: 7 })).toEqual({ ok: true, value: { st: 'doing', expectRev: 7 } });
    const bad: Array<[unknown, string]> = [
      [null, 'body'], ['done', 'body'], [[], 'body'],
      [{ st: 'todo', expectRev: 0 }, 'st'], [{ expectRev: 0 }, 'st'], [{ st: 'review', expectRev: 0 }, 'st'],
      [{ st: 'done' }, 'expectRev'], [{ st: 'done', expectRev: -1 }, 'expectRev'], [{ st: 'done', expectRev: 1.5 }, 'expectRev'], [{ st: 'done', expectRev: '1' }, 'expectRev'],
      [{ st: 'done', expectRev: Number.MAX_SAFE_INTEGER + 1 }, 'expectRev'],
      [{ st: 'done', expectRev: 0, by: 'x' }, 'by'],
    ];
    for (const [body, field] of bad) expect(checkWorkSetBody(body), JSON.stringify(body)).toEqual({ ok: false, field });
  });

  it('[BH-model-534] 감사 act — 작업 완료 표시 · 작업 완료 풀기(model.html 경로 넷 — 편집 시작 · 풀기 버튼 · 표시 버튼 · 편집 저장 — 각 블록의 pushAudit 문구 그대로, 줄 번호가 아니라 경로 내용으로 찾는다)', () => {
    expect(WORK_AUDIT_ACTS).toEqual({ done: '작업 완료 표시', doing: '작업 완료 풀기' });
    expect(workAuditAct('done')).toBe('작업 완료 표시');
    expect(workAuditAct('doing')).toBe('작업 완료 풀기');
    const html = mock('model.html').join('\n');
    // 경로마다 그 블록(시작 표지 ~ 끝 표지)을 찾아 그 안에 해당 act의 pushAudit가 꼭 하나 있는지 본다(TP5001-07 — 한 경로를 빼도 다른 경로로 통과하지 않게)
    for (const p of WORK_AUDIT_PATHS) expect(auditInPath(html, p), p.name).toBe(1);
    expect(auditCount(html, 'done'), 'model.html 전체 작업 완료 표시').toBe(1);
    expect(auditCount(html, 'doing'), 'model.html 전체 작업 완료 풀기').toBe(3);
    // 시험이 약하지 않은지: 경로 하나에서만 pushAudit를 뺀 사본은 그 경로에서 실패한다
    for (const p of WORK_AUDIT_PATHS) {
      const cut = html.replace(pathBlock(html, p), pathBlock(html, p).replace(`pushAudit({ act: '${WORK_AUDIT_ACTS[p.st]}'`, 'void ({ act: \'x\''));
      expect(auditInPath(cut, p), `${p.name} 빼면`).toBe(0);
      for (const q of WORK_AUDIT_PATHS) if (q !== p) expect(auditInPath(cut, q), `${p.name} 빼도 ${q.name}`).toBe(1);
    }
  });

  it('[BH-model-532] 거부 이유 · 오류 코드 — 삭제 · 보관 · 결재 중 · 확정, rev 다름은 CONFLICT_STALE_REVISION(이미 있는 코드)', () => {
    expect(WORK_SET_DENY_REASONS).toEqual(['deleted', 'archived', 'review', 'confirmed']);
    expect(WORK_STALE_CODE).toBe('CONFLICT_STALE_REVISION');
    expect(ERROR_CODES as readonly string[]).toContain(WORK_STALE_CODE);
  });
});
