// 표준 사전 변경 내역(SC-16 · T-P2-205b) E2E 자료 — 실제 API로 결재를 반영해 변경 행을 만든다(조정자 결정 2026-12-08: DB 직접 넣기 쓰지 않음).
// tmod 신청(approvalsCreate) → 단계마다 결재선 계정이 승인(DA = tda · 업무 = tbiz · 최종 = town) → done 때 203 반영 경로가 사전 항목 · 변경 기록을 남긴다.
// 표지 이름 접두 E2E205B — 사전 이름 규칙(@neodb/domain defaultCheckPolicy: 한글 · 영문 · 숫자만)이 하이픈을 막아 ‘E2E205B-’ 대신 하이픈 없이 쓴다.
//   근거(F-405): packages/domain/src/dict-check.ts defaultCheckPolicy() fields.word.name = RULE({ chars: ['hangul', 'upper', 'lower', 'digit'] })
//   — special 비어 있음 · lvl block → 이름에 ‘-’가 들어간 단어 추가는 차단된다. 205b 지시서(T-P2-205b 30 · 43줄)의 ‘E2E205B-’ 문구는 이 규칙과 어긋나며,
//   하이픈 없는 접두를 조정자가 채택했다(TP2205b-02). 하이픈은 이름이 아닌 곳(결재 basket 키 `${MARK}-<uuid>`)에만 쓴다.
// 지우기는 spec의 resetScenarioBeforeAll(파일 시작 · 끝에 시드 TEMPLATE에서 DB를 다시 만든다)이 한다.
import { randomUUID } from 'node:crypto';
import { request, type APIRequestContext } from '@playwright/test';
import { testPassword } from './dict-data';

export const MARK = 'E2E205B';

type Step = 'da' | 'biz' | 'final';
const APPROVER: Readonly<Record<Step, string>> = { da: 'tda', biz: 'tbiz', final: 'town' };

export interface ReqItem {
  key: string;
  kind: 'word';
  op: 'add' | 'change' | 'retire';
  name: string;
  abbr?: string;
  itemId?: string;
  itemVer?: number;
  after?: Record<string, unknown>;
}

/** 로그인한 API 문맥(웹 서버 프록시 /api 경유) */
export async function apiAs(baseURL: string, id: string): Promise<APIRequestContext> {
  const ctx = await request.newContext({ baseURL });
  const r = await ctx.post('/api/v1/auth/login', { data: { id, password: testPassword() } });
  if (r.status() !== 200) throw new Error(`${id} 로그인 실패 ${r.status()} ${await r.text()}`);
  return ctx;
}

async function json<T>(r: Awaited<ReturnType<APIRequestContext['get']>>, what: string): Promise<T> {
  if (!r.ok()) throw new Error(`${what} 실패 ${r.status()} ${await r.text()}`);
  return (await r.json()) as T;
}

/** tmod 신청 → 결재선을 끝까지 승인(done) — 반환은 신청번호. by로 단계별 승인자를 바꾼다(처리자 검색 자료) */
export async function applyRequest(baseURL: string, title: string, items: ReqItem[], by: Partial<Record<Step, string>> = {}): Promise<string> {
  const ctxs = new Map<string, APIRequestContext>();
  const as = async (id: string) => {
    if (!ctxs.has(id)) ctxs.set(id, await apiAs(baseURL, id));
    return ctxs.get(id)!;
  };
  try {
    const req = await as('tmod');
    const made = await json<{ id: string; rev: number; step: string }>(
      await req.post('/api/v1/approvals', {
        headers: { 'Idempotency-Key': randomUUID() },
        data: { type: 'dict', basket: `${MARK}-${randomUUID()}`, title, why: `${MARK} 변경 내역 시험`, items },
      }),
      `${title} 신청`,
    );
    let doc = { id: made.id, rev: made.rev, step: made.step };
    for (let i = 0; i < 5 && doc.step !== 'done'; i++) {
      const who = by[doc.step as Step] ?? APPROVER[doc.step as Step];
      if (!who) throw new Error(`${doc.id}: 모르는 단계 ${doc.step}`);
      doc = await json<typeof doc>(
        await (await as(who)).post(`/api/v1/approvals/${doc.id}/approve`, { headers: { 'If-Match': String(doc.rev) }, data: {} }),
        `${doc.id} ${doc.step} 승인(${who})`,
      );
    }
    if (doc.step !== 'done') throw new Error(`${doc.id}: 반영되지 않음(${doc.step})`);
    return doc.id;
  } finally {
    for (const c of ctxs.values()) await c.dispose();
  }
}

export interface ChangeRow {
  item: string;
  itemId: string | null;
  act: string;
  ver: number | null;
  docId: string;
}

/** 변경 내역 API로 표지 행 찾기(전체 기간 · 표지 접두 검색) */
export async function markedChanges(baseURL: string): Promise<ChangeRow[]> {
  const ctx = await apiAs(baseURL, 'tda');
  try {
    const p = await json<{ items: ChangeRow[] }>(await ctx.get(`/api/v1/dictionary/changes?per=all&q=${MARK}&limit=200`), '변경 내역');
    return p.items;
  } finally {
    await ctx.dispose();
  }
}

/**
 * 표지 자료 — 문서 둘, 행 넷:
 * ① 추가 두 건(E2E205B고객 · E2E205B주문 — 최종 승인 town2, 처리자 검색이 이 문서만 찾게) ② 고객 설명 변경(기호 든 값 — BH-022) + 주문 사용 중지.
 * 반환: 두 신청번호 · 항목 ID.
 */
export async function seedChanges(baseURL: string) {
  const add = await applyRequest(baseURL, `${MARK} 추가`, [
    { key: 'a1', kind: 'word', op: 'add', name: `${MARK}고객`, abbr: 'QZXA' },
    { key: 'a2', kind: 'word', op: 'add', name: `${MARK}주문`, abbr: 'QZXB' },
  ], { final: 'town2' });
  const rows = await markedChanges(baseURL);
  const idOf = (name: string) => {
    const r = rows.find((x) => x.item === name && x.act === 'add');
    if (!r?.itemId) throw new Error(`반영된 항목 ID 없음: ${name}`);
    return r.itemId;
  };
  const cust = idOf(`${MARK}고객`);
  const ord = idOf(`${MARK}주문`);
  const chg = await applyRequest(baseURL, `${MARK} 변경`, [
    { key: 'c1', kind: 'word', op: 'change', name: `${MARK}고객`, abbr: 'QZXA', itemId: cust, itemVer: 1, after: { description: '<b>고객</b> & "식별"' } },
    { key: 'r1', kind: 'word', op: 'retire', name: `${MARK}주문`, abbr: 'QZXB', itemId: ord, itemVer: 1 },
  ]);
  return { add, chg, cust, ord };
}
