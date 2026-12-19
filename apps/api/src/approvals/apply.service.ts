import { Inject, Injectable } from '@nestjs/common';
import { and, eq, notInArray, sql } from 'drizzle-orm';
import { insertAudit, schema, writeOutbox, type DbTx } from '@neodb/db';
import { DICT_KIND_NAME, SSE_DICT_ID, type DictCodeValueIn, type DictRef, type OutboxWrite } from '@neodb/domain';
import { fail } from '../common/errors.js';
import { sendEventsSignal } from '../notify/signal.js';
import { rediagOutboxes } from '../dict/rediag-events.js';
import { loadCheckPolicy } from '../rules-policy/policy-read.js';
import type { ApplyInput, ApplyItem, ApplyProblem, ApplyRecheck, ApplyResult, ApprApplyPort } from './apply.port.js';
import { computeFinals, factKey, itemCheckInputs, lockPlan, lockPlanCovers, mergeCheckProblems, NEW_REF, recheckApply, type ApplyImpact, type RecheckItem } from './apply-recheck.js';
import { APPR_ITEM_KIND_NAME, CLASS_ID_LOCK, applyClassItem, classApplyLocks, isDictItem, orderItems, prepareClassApply, type BasketItem } from './class-items.js';
import { APPR_ITEM_CHECK, type ItemCheckPort } from './item-check.port.js';
import type { DictRequestItemInput } from './approvals-input.js';
import { AFTER_SERVER_KEYS, addValues, allocOrgIds, applyBizKey, changeSet, codeValueRows, DICT_TABLES, loadFacts, lockApply, lockRows, pickAfter, snap, type ApplyRefs } from './apply.sql.js';

const I = schema.docItems, R = schema.itemReservations, D = schema.documents, CV = schema.codeValues;
const OP_NAME = { add: '추가', change: '변경', retire: '사용 중지', delete: '삭제' } as const;

/** 반영 outbox(dict.applied) — 반영 본문 + 다시 진단할 항목(T-P3-202b) */
export const rediagEvents = (docId: string, items: readonly DictRef[], more: Record<string, unknown>): OutboxWrite[] => rediagOutboxes(applyBizKey(docId), items, more);

const recheckInputOfClass = (x: ApplyItem): DictRequestItemInput => ({
  key: x.key, kind: x.kind, op: x.op, name: x.name, abbr: '', ...(x.itemId ? { itemId: x.itemId } : {}), ...(x.itemVer ? { itemVer: x.itemVer } : {}), ...(x.after ? { after: x.after } : {}), ...(x.why ? { why: x.why } : {}),
});

export type ApplyOk = Extract<ApplyResult, { ok: true }>;
/** 재검사에 쓴 검수 기준 판 — 기준을 읽기 전에 막혔으면 칸이 없다 */
const verOf = (rulesVer: number | undefined) => (rulesVer === undefined ? {} : { rulesVer });

/**
 * 반영 포트 구현(T-P2-203 — APPR_APPLY, 설계 §5.1 · §13.4 · §13.5). 사전 문서 마지막 승인의 ‘재검사 · 반영 · 변경 내역 · 예약 해제 · 감사 · outbox’.
 *
 * 전제 조건(apply.port.ts 머리 — 이 포트를 부르는 곳은 approvals.service act() 하나뿐, 다른 경로를 만들지 않는다):
 *   같은 트랜잭션(tx — 열거나 커밋하지 않는다) · 문서 행 FOR UPDATE · 실행자 재검사와 apprTransition(마지막 승인 허용)이 끝남 · 권한 판정을 여기서 다시 하지 않는다.
 *
 * 한 트랜잭션 안 순서:
 *   202: 문서 잠금 → 실행자 재검사 → apprTransition ┐
 *   203: ① pending 항목 basketOrder 정렬 → ② 재검사(수정 대상 행 FOR UPDATE · 막으면 아무것도 쓰지 않고 recheck_fail) → ③ 사전 반영(새 행 V1 · 기존 행 ver + 1)
 *        → ④ 항목 applied · before · after · item_ver → ⑤ 예약 해제 → ⑥ 반영 감사 → ⑦ outbox dict.applied
 *   202: 문서 step = done · done_at · rev + 1 · 승인 이력 · 승인 감사 · appr.notify outbox ┘ — 어디서 던져도 전부 롤백.
 * 변경 내역(W1 — dict.changes 표는 P3): ④의 doc_items(status applied · before · after · item_ver) + documents.done_at이 원천(apply.sql appliedHistory).
 */
@Injectable()
export class ApplyService implements ApprApplyPort {
  constructor(@Inject(APPR_ITEM_CHECK) private readonly itemCheck: ItemCheckPort) {}

  /** 재검사만 — 마지막이 아닌 승인(DA · 업무 검토)용. 반영 · 감사 · outbox 없음(같은 잠금 · 같은 판정) */
  async recheck(tx: DbTx, input: ApplyInput): Promise<ApplyRecheck> {
    const { problems, rulesVer } = await this.prepare(tx, input);
    return { problems, ...verOf(rulesVer) };
  }

  async applyFinal(tx: DbTx, input: ApplyInput): Promise<ApplyResult> {
    const { doc, actor } = input;
    const p = await this.prepare(tx, input);
    if (p.problems.length) return { ok: false, reason: 'recheck_fail', problems: p.problems, ...verOf(p.rulesVer) };
    return { ...(await this.write(tx, input, doc, actor, p)), ...verOf(p.rulesVer) };
  }

  /** ① 반영 대상 정렬 → ② 재검사(잠금 · DB 사실 · 신청 검사) — 문제 목록과 반영에 쓸 값 */
  private async prepare(tx: DbTx, input: ApplyInput) {
    const { doc, actor } = input;
    // ① 반영 대상 — 항목별 반려(rejected)는 빼고 의존 순서(MD-14)
    const pending = input.items.filter((x) => x.status === 'pending');
    const byKey = new Map(pending.map((x) => [x.key, x]));
    const all = orderItems([...pending].sort((a, b) => a.seq - b.seq).map((x): BasketItem => ({ key: x.key, kind: x.kind, op: x.op, name: x.name, abbr: x.abbr })))
      .map((b, i): ApplyItem => ({ ...byKey.get(b.key)!, seq: i + 1 }));
    // 분류(class)는 표 · 칸이 달라 재검사 · 반영을 class-items가 한다
    const classes = all.filter((x) => x.kind === 'class');
    const ordered = all.filter(isDictItem).map((x): RecheckItem => ({ key: x.key, seq: x.seq, kind: x.kind, op: x.op, itemId: x.itemId, itemVer: x.itemVer, name: x.name, abbr: x.abbr, after: x.after }));

    // ② 재검사 — DB 사실(수정 대상 행 잠금) + 신청 검사 포트(APPR_ITEM_CHECK — rules checkItem, T-P2-203b · F-378: 같은 트랜잭션 · 같은 잠금 뒤 · 최종 값 · 지금 ctx)
    // 잠금 순서 규칙(apply.sql lockApply 머리): ① 권고 잠금(채번 · 반영 뒤 최종 키, 정렬) → ② 사전 행((종류, id) 순) → ③ 쓰기.
    // 최종 값(이름 · 약어 · 참조 ID · scope · targetSystem)을 잠금 전 사실로 한 번 계산해 잠금 목록을 정하고, 잠근 뒤 다시 계산한 값이 그 잠금 안에 있어야 진행(R1 원칙 · R1-03)
    const pre = await loadFacts(tx, ordered);
    const preFinals = computeFinals(ordered, pre.facts);
    const held = lockPlan(ordered, preFinals);
    await lockApply(tx, [...held.keys, ...(await classApplyLocks(tx, all, preFinals)), ...(classes.some((x) => x.op === 'add') ? [CLASS_ID_LOCK] : [])]);
    // 그룹 → 분류 → 사전 행
    const cls = await prepareClassApply(tx, classes);
    await lockRows(tx, held.rows);
    const { facts, rows } = await loadFacts(tx, ordered);
    const finals = computeFinals(ordered, facts);
    if (!lockPlanCovers(held, lockPlan(ordered, finals))) {
      const moved: ApplyProblem[] = [{ key: ordered[0]?.key ?? '-', message: '반영 직전 다른 변경으로 이름 · 참조 대상이 바뀜 — 다시 승인하세요' }];
      return { all, rows, classRows: cls.rows, finals, impacts: [] as ApplyImpact[], rulesVer: undefined, problems: moved };
    }
    const { problems: rechecked, impacts } = recheckApply(ordered, facts, finals);
    // 신청 검사(미리 검사 · 신청 검사와 같은 규칙 · 같은 문구) — 실행자 = 최종 승인자, ctx = 반영 시점 판정 입력, 이 문서는 결재 중 항목에서 뺀다(excludeDocId)
    // 검수 기준은 최신(31 §5) — 조회 재검사와 같은 판. 신청의 check_ver는 ‘신청 vA · 판정 vB’ 기록으로만
    const policy = await loadCheckPolicy(tx);
    const blocked = await this.itemCheck.check(tx, actor, input.ctx, [...itemCheckInputs(ordered, finals, facts), ...classes.map(recheckInputOfClass)], doc.id, policy, false, !!doc.excel);
    return { all, rows, classRows: cls.rows, finals, impacts, rulesVer: policy.ver, problems: mergeCheckProblems([...cls.problems, ...rechecked], blocked) as ApplyProblem[] };
  }

  /** ③ ~ ⑦ 반영 쓰기(재검사 통과 뒤) */
  private async write(
    tx: DbTx, input: ApplyInput, doc: ApplyInput['doc'], actor: ApplyInput['actor'], { all, rows, classRows, finals, impacts }: Awaited<ReturnType<ApplyService['prepare']>>,
  ): Promise<ApplyResult> {
    // ③ 사전 반영 — 새 id는 종류 순서(단어 → 도메인 → 용어 · 엔터티 용어 → 코드)로 잠그고 받는다
    const newIds = new Map<string, string>();
    for (const kind of ['word', 'domain', 'term', 'entity-term', 'code'] as const) {
      const adds = all.filter((x) => x.op === 'add' && x.kind === kind);
      const ids = await allocOrgIds(tx, kind, adds.length);
      adds.forEach((x, i) => newIds.set(x.key, ids[i]!));
    }
    const applied: ApplyOk['applied'] = [];
    const lines: string[] = [];
    for (const it of all) {
      if (!isDictItem(it)) {
        const r = await applyClassItem(tx, it, classRows);
        await this.markApplied(tx, doc.id, it, r.before, r.after, r.ver);
        applied.push({ key: it.key, itemId: r.id, ver: r.ver });
        lines.push(`${r.id} ${String(r.after.name)}(${APPR_ITEM_KIND_NAME.class} ${OP_NAME[it.op]} V${r.ver})`);
        continue;
      }
      const t = DICT_TABLES[it.kind];
      // 최종 값 그대로(재검사 · 잠금과 같은 값) — 같은 신청 신규 참조(new:<항목 키>)만 새 id로 바꾼다
      const fin = finals.get(it.key)!;
      const real = (id: string) => (id.startsWith(NEW_REF) ? newIds.get(id.slice(NEW_REF.length))! : id);
      const refs: ApplyRefs = { domainId: fin.domainId ? real(fin.domainId) : null, wordIds: (fin.wordIds ?? []).map(real) };
      let before: Record<string, unknown> | null = null;
      let row: Record<string, unknown>;
      if (it.op === 'add') {
        const id = newIds.get(it.key)!;
        [row] = (await tx.insert(t).values(addValues(it.kind, it.after, fin, id, refs) as never).returning()) as Array<Record<string, unknown>>;
      } else {
        before = rows.get(factKey(it.kind, it.itemId!))!;
        // 갱신 칸 목록은 신청 값, 값은 최종 값(이름 · 약어 · scope · targetSystem · 참조 — R2-01)
        const set = changeSet(it.kind, it.after, fin, refs, it.op);
        // 잠근 행 · 같은 버전만(재검사와 같은 조건) — 0행이면 던져 전체 롤백
        const got = (await tx.update(t).set({ ...set, ver: sql`${t.ver} + 1`, updatedAt: sql`now()` } as never)
          .where(and(eq(t.id, it.itemId!), eq(t.ver, it.itemVer!))).returning()) as Array<Record<string, unknown>>;
        if (!got.length) throw fail('CONFLICT_STALE_REVISION', undefined, { detail: { items: [it.key] } });
        row = got[0]!;
      }
      // 코드값 이력(TP2203-05) — before = 반영 직전 코드값 전체(사용 중지 포함), after = 반영 뒤 실제 행(upsert · 사용 중지 결과)
      const values = it.kind === 'code' && it.op !== 'retire' && it.op !== 'delete' ? pickAfter('code', it.after).values : undefined;
      const valuesBefore = values && it.op !== 'add' ? await codeValueRows(tx, String(row.id)) : undefined;
      if (values) await this.codeValues(tx, String(row.id), values, valuesBefore ?? []);
      const valuesAfter = values ? await codeValueRows(tx, String(row.id)) : undefined;
      const snapAfter = { ...snap(row), ...(valuesAfter ? { values: valuesAfter } : {}) };
      if (before && valuesBefore) before = { ...before, values: valuesBefore };
      // ④ 항목 반영 표시 — 변경 내역 원천(신규는 doc_items_ref_ck 때문에 item_id · item_ver 없이 after.id · after.ver)
      //    after는 반영 뒤 실제 행으로 바꾸되, 신청 시점 경고(서버 칸 warnAtSubmit)는 신청 때 굳힌 기록이라 그대로 남긴다(T-P2-G6F16 — 끝난 문서의 ApprovalDetail.warnAtSubmit)
      //    엑셀 일괄 신청 시점 행 숫자(batchSub — TP3103-07)도 같은 서버 칸이라 남긴다
      await this.markApplied(tx, doc.id, it, before ? snap(before) : null, snapAfter, Number(row.ver));
      applied.push({ key: it.key, itemId: String(row.id), ver: Number(row.ver) });
      lines.push(`${row.id} ${row.name}(${DICT_KIND_NAME[it.kind]} ${OP_NAME[it.op]} V${row.ver})`);
    }

    // ⑤ 예약 해제 — 이 문서의 예약 전부(항목별 반려분은 202가 이미 해제)
    await tx.delete(R).where(eq(R.docId, doc.id));

    // ⑥ 반영 감사(202 승인 감사와 같은 트랜잭션 · 같은 도우미)
    const [d] = await tx.select({ title: D.title }).from(D).where(eq(D.id, doc.id));
    const impactText = impacts.map((x) => `${x.itemId} ${x.name} → ${x.names.join(', ')}${x.dependents > x.names.length ? ` 외 ${x.dependents - x.names.length}` : ''}`).join(' · ');
    try {
      await insertAudit(tx, {
        actor: { id: actor.id, name: actor.name }, for: input.forId, ip: input.ip, kind: 'work', act: '사전 반영', target: `${d?.title ?? doc.id}(${doc.id})`, why: '', sysCode: null,
        before: null, after: { applied: applied.length, items: lines.join(' · ').slice(0, 2000), ...(impactText ? { impacts: impactText.slice(0, 2000) } : {}) },
      });
    } catch {
      throw fail('SERVER_AUDIT_FAILED', { verb: '사전 반영' });
    }

    // ⑦ outbox — 투영(502) · 알림이 받는다(W1 처리기 없음 = 전달 표시만). 같은 업무 키 두 번째는 무시(중복 억제)
    const body = { docId: doc.id, rev: doc.rev + 1, by: actor.id, items: all.map((x, i) => ({ key: x.key, kind: x.kind, op: x.op, itemId: applied[i]!.itemId, ver: applied[i]!.ver })), ...(impacts.length ? { impacts } : {}) };
    // 다시 진단할 것은 사전 항목만(분류는 진단 대상이 아니다)
    const changed = all.flatMap((x, i): DictRef[] => (isDictItem(x) ? [{ kind: x.kind, id: applied[i]!.itemId }] : []));
    for (const e of rediagEvents(doc.id, changed, body)) await writeOutbox(tx, e);
    // ⑧ 사전 바뀜 신호(F-1159) — 커밋될 때만 나간다. 내용 없이 종류만: 결재를 볼 수 없는 사람의 열린 모델 화면도 표준 연결 판정을 다시 읽는다
    if (changed.length) await sendEventsSignal(tx, { t: 'changed', what: 'dict', id: SSE_DICT_ID });
    const ok: ApplyOk = { ok: true, applied, impacts };
    return ok;
  }

  /** 항목 반영 표시 — after는 반영 뒤 값으로 바꾸되 신청 때 굳힌 서버 칸(AFTER_SERVER_KEYS)은 남긴다 */
  private async markApplied(tx: DbTx, docId: string, it: Pick<ApplyItem, 'key' | 'op'>, before: Record<string, unknown> | null, after: Record<string, unknown>, ver: number): Promise<void> {
    const keep = sql`${JSON.stringify(after)}::jsonb || coalesce((select jsonb_object_agg(k, ${I.after} -> k) from unnest(${sql.param([...AFTER_SERVER_KEYS])}::text[]) k where ${I.after} ? k), '{}'::jsonb)`;
    await tx.update(I).set({ status: 'applied', before, after: keep as unknown as Record<string, unknown>, ...(it.op === 'add' ? {} : { itemVer: ver }) }).where(and(eq(I.docId, docId), eq(I.key, it.key)));
  }

  /** 코드값 — 신청 목록대로 넣거나 고치고(상태도 신청 값 그대로), 목록에 없는 기존 값은 사용 중지(물리 삭제 없음). 유효기간은 칸이 있을 때만 바꾼다(old = 반영 직전 값) */
  private async codeValues(tx: DbTx, codeId: string, values: readonly DictCodeValueIn[], old: ReadonlyArray<Record<string, unknown>>) {
    if (values.length) {
      const was = new Map(old.map((x) => [String(x.value), x]));
      const day = (v: DictCodeValueIn, k: 'validFrom' | 'validTo') => (v[k] !== undefined ? v[k] : (was.get(v.value)?.[k] as string | null | undefined)) ?? null;
      await tx.insert(CV).values(values.map((v) => ({
        codeId, value: v.value, meaning: v.meaning, sort: v.sort, parentValue: v.parentValue, status: v.status, validFrom: day(v, 'validFrom'), validTo: day(v, 'validTo'),
      }))).onConflictDoUpdate({
        target: [CV.codeId, CV.value],
        set: { meaning: sql`excluded.meaning`, sort: sql`excluded.sort`, parentValue: sql`excluded.parent_value`, status: sql`excluded.status`, validFrom: sql`excluded.valid_from`, validTo: sql`excluded.valid_to` },
      });
    }
    const keep = values.map((v) => v.value);
    await tx.update(CV).set({ status: 'retired' }).where(keep.length ? and(eq(CV.codeId, codeId), notInArray(CV.value, keep)) : eq(CV.codeId, codeId));
  }
}
