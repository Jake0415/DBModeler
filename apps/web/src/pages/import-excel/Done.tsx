/**
 * ④ 완료 · 가져오기 이력 · 가져오기 취소 — 목업 import-excel.html done 649 ~ 662 · IH 698 ~ 765 · 26 §8-1.
 * 취소는 두 번 누름: 첫 번 = modelImportsUndo dryRun(지울 것 · 고친 항목 · 함께 지워지는 관계 요약 + seq), 두 번째 = 실행(seq · Idempotency-Key).
 * If-Match = 묶음 rev — 이력 행에는 rev가 없어 누를 때 modelImportsGet으로 읽는다.
 */
import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ModelImportCommitResult, ModelImportHistoryEntry, ModelImportUndoResult } from '@neodb/api-client';
import { useApi } from '../../context';
import { newIdemKey, useIdempotency } from '../../lib/idempotency';
import { failureSentence } from '../../session/failure';
import { useToast } from '../../shell/Toast';
import { T, editedGroups, stamp } from './importRules';
import { useImportFail, type Failed } from './useImportFail';

export const historyKey = (areaId: string) => ['model-imports', 'history', areaId] as const;

// 이력 ‘종류’ 칸 — 목업 import.html 389 KIND = { excel: '모델 엑셀', ddl: 'DDL' } · 416 모르는 값은 글자 그대로.
// DB 카탈로그 가져오기(dbcat — C3 §3 · C3-5)는 목업이 ddl · excel만 알아 ‘DDL’로 보인다(T-P5-215).
const KIND: Readonly<Record<string, string>> = { model_def: '모델 엑셀', ddl: 'DDL', dbcat: 'DDL' };
// 직접 정의된 키만 조회(F-1673 — constructor · __proto__ 같은 상속 속성은 모르는 값 = 글자 그대로)
export const importKindLabel = (kind: ModelImportHistoryEntry['kind']): string => (Object.hasOwn(KIND, kind) ? KIND[kind]! : String(kind));

type Armed = { rev: number; plan: ModelImportUndoResult; also: string[] };
const REPLAN = '그사이 모델이 바뀌어 목록을 다시 만들었습니다 — 바뀐 항목을 확인한 뒤 다시 누르세요';
/** 고른 항목이 바뀌어 다시 세는 중 — 마지막 선택의 계획이 오기 전에는 실행하지 않는다(TPG6F06-02) */
export const RECOUNT = '고른 항목으로 다시 세는 중입니다 — 끝나면 다시 누르세요';
/** 고른 대로 다시 세는 계획 조회가 실패함 — 옛 계획(옛 seq · alsoRemove)은 버리고 다시 시도로만 잇는다(TPG6F06-R1-02) */
export const RECOUNT_FAIL = '고른 항목으로 다시 세지 못했습니다 — 아무것도 지우지 않았습니다. [다시 시도]를 누르세요';
/** 요약 — ‘가져온 뒤 고친 항목’ 수는 표와 같은 묶음(엔터티 행) 중 아직 남기는 항목이 있는 행 수(TPG6F25-04 · 목업 import-excel.html 726 ~ 735) */
export const undoSummary = (p: ModelImportUndoResult) =>
  `지울 것 ${p.remove} · 가져온 뒤 고친 항목 ${editedGroups(p.edited).filter((g) => g.items.some((x) => !x.removed)).length}(기본 남김) · 함께 지워지는 관계 ${p.relations}`;

/** 가져오기 취소 두 번 누름 — 상태 · 누름 처리 */
function useUndo(id: string, onDone: (r: ModelImportUndoResult) => void, checkSystem?: () => Promise<boolean>) {
  const api = useApi();
  const toast = useToast();
  const idem = useIdempotency();
  const handled = useImportFail();
  const [armed, setArmed] = useState<Armed | null>(null);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState('');
  const [msg, setMsg] = useState('');
  /** 고른 대로 다시 세는 중인 선택(마지막 선택) — null이면 계획(armed.also)과 같다 */
  const wantRef = useRef<string[] | null>(null);
  const [want, setWant] = useState<string[] | null>(null);
  /** 다시 세기에 실패한 선택 — null이 아니면 계획 없음 · 실행 막음, 다시 시도는 이 선택으로 센다 */
  const [lost, setLost] = useState<string[] | null>(null);
  const settleWant = () => {
    wantRef.current = null;
    setWant(null);
  };

  /** 실패 처리 — re = 고른 대로 다시 세던 중: 옛 계획을 버리고(실행 막음) 다시 시도 알림으로 */
  const bad = (r: Failed, re: string[] | null = null): void => {
    if (re) setArmed(null);
    if (handled(r)) return;
    const c = r.error.code;
    if (c === 'LOCK_HELD' || c === 'CONFLICT_STATE' || r.status === 403 || r.status === 404) {
      setArmed(null);
      setWhy(T.undoLocked);
      return;
    }
    if (re) return setLost(re);
    toast(failureSentence('취소하지 않았습니다', r.status >= 500 || r.status === 0 ? undefined : r.error), 'danger');
  };

  /** 계획(dryRun) — 함께 지울 고친 항목(alsoRemove)까지 넣어 서버가 센 지울 것 · 관계 · seq. 실행은 이 계획(seq · also)으로만 */
  const dryNo = useRef(0);
  const dry = async (note = '', with_: readonly string[] = [], re = false): Promise<void> => {
    const no = ++dryNo.current;
    const sel = re ? [...with_] : null;
    if (checkSystem && !(await checkSystem())) {
      if (no !== dryNo.current) return;
      settleWant();
      if (sel) {
        setArmed(null);
        setLost(sel);
      }
      return;
    }
    if (no !== dryNo.current) return;
    const g = await api.call('modelImportsGet', { path: { id } });
    // 늦게 온 옛 요청의 응답은 버린다(요청 순번) — 마지막 선택의 계획만 쓴다
    if (no !== dryNo.current) return;
    if (!g.ok) {
      settleWant();
      return bad(g, sel);
    }
    const rev = g.data.batch.rev;
    const d = await api.call('modelImportsUndo', { path: { id }, body: { dryRun: true, ...(with_.length ? { alsoRemove: [...with_] } : {}) }, headers: { 'If-Match': String(rev), 'Idempotency-Key': newIdemKey() } });
    if (no !== dryNo.current) return;
    settleWant();
    if (!d.ok) return bad(d, sel);
    setLost(null);
    setArmed({ rev, plan: d.data, also: [...with_] });
    setMsg(note);
  };

  const press = async () => {
    if (busy || why || wantRef.current || lost) return;
    setBusy(true);
    try {
      if (!armed) return await dry();
      if (checkSystem && !(await checkSystem())) return;
      const body = { dryRun: false, seq: armed.plan.seq, ...(armed.also.length ? { alsoRemove: armed.also } : {}) };
      const r = await api.call('modelImportsUndo', { path: { id }, body, headers: { 'If-Match': String(armed.rev), 'Idempotency-Key': idem.key(`${id}:${armed.rev}:${armed.plan.seq}:${armed.also.join(',')}`) } });
      idem.settle(r);
      if (r.ok) {
        setArmed(null);
        onDone(r.data);
        return;
      }
      if (r.error.code === 'IMPORT_PLAN_CHANGED' || r.error.code === 'CONFLICT_STALE_REVISION') return await dry(REPLAN, armed.also, true);
      bad(r);
    } finally {
      setBusy(false);
    }
  };
  /** 고친 항목 함께 지우기 체크 — 고른 대로 다시 센다(목업 iu-tbl [data-iu] — 누르면 확인을 다시 받음) */
  const pick = (itemIds: readonly string[], on: boolean) => {
    if (!armed || busy) return;
    // 빠르게 두 번 고르면 두 번째는 첫 선택(아직 계획 전)에 더한다 — 실행 버튼은 마지막 계획이 올 때까지 막힘
    const base = wantRef.current ?? armed.also;
    const next = on ? [...new Set([...base, ...itemIds])] : base.filter((k) => !itemIds.includes(k));
    wantRef.current = next;
    setWant(next);
    void dry('', next, true);
  };
  /** 다시 세기 실패 뒤 [다시 시도] — 실패한 그 선택으로 다시 센다 */
  const retry = async () => {
    if (!lost || busy) return;
    setBusy(true);
    try {
      await dry('', lost, true);
    } finally {
      setBusy(false);
    }
  };
  const waiting = want !== null;
  return { armed, busy, why, msg, press, pick, retry, lost: lost !== null, waiting, also: want ?? armed?.also ?? [] };
}

/**
 * 취소 확인 때 ‘가져온 뒤 고친 항목’ 목록(목업 import-excel.html 733 ~ 735 iu-tbl — 지우기 체크 · 항목 · 상태 배지 · 근거, BH-import-excel-078).
 * 고친 항목은 기본 남김(체크 해제) — 체크하면 함께 지운다(alsoRemove로 다시 셈). 고르지 않았는데 이미 지운 · 다시 가져온 항목은 고를 수 없다
 */
export function EditedList({ plan, also, planned = also, busy, onPick }: { plan: ModelImportUndoResult; planned?: readonly string[]; also: readonly string[]; busy: boolean; onPick: (itemIds: readonly string[], on: boolean) => void }) {
  if (!plan.edited.length) return null;
  return (
    <div className="iu-wrap u-mt-8">
      <table className="tbl iu-tbl u-m-0">
        <thead>
          <tr>
            <th>
              <span className="sr-only">지우기</span>
            </th>
            <th>엔터티</th>
            <th>상태</th>
            <th>근거</th>
          </tr>
        </thead>
        <tbody>
          {editedGroups(plan.edited).map((g) => {
            // 이미 없음 판정은 계획(planned)의 선택 기준 — 다시 세는 중인 선택(also)으로 판정하면 방금 해제한 항목이 사라진다
            const free = g.items.filter((x) => !(x.removed && !planned.includes(x.itemId)));
            const fixed = !free.length;
            const on = !fixed && free.every((x) => also.includes(x.itemId));
            const last = g.items.reduce((a, b) => (a.at >= b.at ? a : b));
            return (
              <tr key={g.key}>
                <td>{fixed ? null : <input type="checkbox" checked={on} disabled={busy} aria-label={`${g.entity} 지우기`} onChange={(e) => onPick(free.map((x) => x.itemId), e.target.checked)} />}</td>
                <td>
                  <b>{g.entity}</b>
                </td>
                <td>{fixed ? <span className="badge">이미 없음 · 다시 가져옴</span> : <span className="badge b-warning">가져온 뒤 고침</span>}</td>
                <td className="caption">
                  {fixed ? '' : on ? '함께 지웁니다' : '기본 남김 — 체크하면 함께 지웁니다'}
                  {g.items.some((x) => x.name !== g.entity) ? <div>{g.items.map((x) => x.name).join(', ')}</div> : null}
                  <div className="muted">
                    고친 사람 {last.byName} · {stamp(last.at)}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** 다시 세기 실패 알림 + [다시 시도] */
function Lost({ busy, onRetry }: { busy: boolean; onRetry: () => void }) {
  return (
    <>
      <b className="u-danger">{RECOUNT_FAIL}</b>{' '}
      <button className="btn sm" type="button" aria-disabled={busy ? 'true' : undefined} onClick={onRetry}>
        다시 시도
      </button>
    </>
  );
}

/**
 * 완료 목록 첫 줄(목업 import-excel.html 660): 방식 · 추가 수(되살림) · 건너뜀 · 뺀 테이블 · 만든 관계(기존 부모 연결 n) · 다른 영역 참조 엔터티 n · ‘가져온 테이블’ 보기.
 * link · refs는 가져온 계획(relCounts)에서 — 서버 결과에는 관계 수만 있다.
 */
export function doneLine(o: { isNew: boolean; tables: number; revived: number; skipped: readonly string[]; excluded: readonly string[]; relations: number; link: number; refs: number }): string {
  return [
    `${o.isNew ? '새 업무 영역' : '추가만'} · 테이블 ${o.tables}개 추가${o.revived ? `(그중 원래 엔터티로 되살림 ${o.revived})` : ''}`,
    o.skipped.length ? `이미 있어 건너뜀 ${o.skipped.length}(${o.skipped.join(', ')})` : '',
    o.excluded.length ? `막혀서 뺀 테이블 ${o.excluded.length}(${o.excluded.join(', ')}) — 고친 파일을 이 영역에 다시 올리면 남은 것만 더합니다` : '',
    `만든 관계 ${o.relations}${o.link ? `(기존 부모 연결 ${o.link})` : ''}`,
    o.refs ? `다른 영역 참조 엔터티 ${o.refs}` : '',
    '‘가져온 테이블’ 보기',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** 완료 화면 */
export function DoneCard(props: { batchId: string; areaName: string; isNew: boolean; result: ModelImportCommitResult; skipped: string[]; excluded: string[]; warns: number; fkCand?: number; link?: number; refs?: number; canRole: boolean; onItemsUndone: () => void }) {
  const { result: res } = props;
  const qc = useQueryClient();
  const [gone, setGone] = useState(false);
  const u = useUndo(props.batchId, (r) => {
    void qc.invalidateQueries({ queryKey: historyKey(res.areaId) });
    void qc.invalidateQueries({ queryKey: ['catalog'] });
    if (r.areaDeleted) setGone(true);
    else props.onItemsUndone();
  });
  const area = encodeURIComponent(res.areaId);
  const line = doneLine({ isNew: props.isNew, tables: res.created.tables, revived: res.created.revived, skipped: props.skipped, excluded: props.excluded, relations: res.created.relations, link: props.link ?? 0, refs: props.refs ?? 0 });
  return (
    <>
      <div className="xi-card">
        <h2 className="xi-h u-fs-16 u-mt-0" id="xi-done-t" tabIndex={-1}>
          {gone ? `가져오기를 취소했습니다 — 업무 영역 ‘${props.areaName}’은(는) 삭제됨(30일 보관)` : `가져왔습니다 — ${props.areaName} v${res.ver} 작업 중`}
        </h2>
        <ul className="caption u-m-0 u-lh-22 xi-ul">
          <li>{line}</li>
          {props.fkCand ? <li className="u-warning">관계 없는 FK 후보 컬럼 {props.fkCand}개 — 모델 검증에서 다시 보고 ERD에서 관계를 맺으세요</li> : null}
          {props.warns ? <li>경고 {props.warns}건 — 가져온 뒤 모델 검증에서 다시 봅니다</li> : null}
          <li>관계명은 비어 있습니다 — ERD 관계 패널에서 명사로 입력하세요(소속 · 담당)</li>
        </ul>
        {gone ? null : (
          <div className="caption u-mt-12">
            다음 순서: <b className="u-success">모델 등록 ✓</b> → <b>표준 입히기</b> → 남은 용어(용어 자동분석) → 검증 · 신청
          </div>
        )}
        <div className="flex u-gap-8 u-mt-16">
          {gone ? null : (
            <>
              {/* 표준 맞추기(SC-34) — 가져오기 묶음 id(imp=)로 진입 띠(요약)를 띄운다 */}
              <a className="btn primary" href={`/standardize?area=${area}&from=import&imp=${encodeURIComponent(props.batchId)}`}>
                표준 맞추기
              </a>
              <a className="btn" href={`/model?area=${area}`}>
                모델 열기
              </a>
            </>
          )}
          <span className="grow" />
          {props.canRole ? (
            gone ? (
              <button className="btn disabled" id="xi-undo" type="button" aria-disabled="true" aria-describedby="xi-undo-t">
                이미 취소함
              </button>
            ) : (
              <button className={`btn${u.why ? ' disabled' : ''}`} id="xi-undo" type="button" aria-disabled={u.why || u.busy || u.waiting || u.lost ? 'true' : undefined} aria-describedby="xi-undo-t" onClick={() => void u.press()}>
                {u.armed ? '취소 확인' : '가져오기 취소'}
              </button>
            )
          ) : null}
        </div>
        <div className="caption muted u-mt-8" id="xi-undo-t" role="status">
          {gone ? (
            <b>업무 영역 ‘{props.areaName}’을(를) 삭제됨(30일 보관)으로 옮겼습니다. Admin이 시스템 화면 보관함에서 되살릴 수 있고, 그 뒤 자동으로 영구 삭제됩니다.</b>
          ) : u.why ? (
            <b className="u-danger">{u.why}</b>
          ) : u.lost ? (
            <Lost busy={u.busy} onRetry={() => void u.retry()} />
          ) : u.armed ? (
            <>
              <b className="u-danger">한 번 더 누르면 {u.armed.plan.areaDeleted ? `업무 영역 ‘${props.areaName}’을(를) 지웁니다` : '가져오기 전 상태로 돌립니다'}</b> — {undoSummary(u.armed.plan)}
              {u.msg ? ` · ${u.msg}` : ''}
              {u.waiting ? <div className="caption muted">{RECOUNT}</div> : null}
              <EditedList plan={u.armed.plan} planned={u.armed.also} also={u.also} busy={u.busy} onPick={u.pick} />
            </>
          ) : (
            '[가져오기 취소]는 이 버전을 확정 신청하기 전이면 언제든 됩니다 — 다른 편집 뒤에도, 이 화면을 떠났다 돌아와도 아래 가져오기 이력에서 할 수 있습니다.'
          )}
        </div>
      </div>
      <div className="xi-card u-mt-16" id="xi-done-hist">
        <History areaId={res.areaId} canRole={props.canRole} />
      </div>
    </>
  );
}

/** 가져오기 이력(ListByArea — applied · undone만, F-026) */
export function History({ areaId, canRole, sysWhy = '', checkSystem }: { areaId: string; canRole: boolean; sysWhy?: string; checkSystem?: () => Promise<boolean> }) {
  const api = useApi();
  const handled = useImportFail();
  const q = useQuery({
    queryKey: historyKey(areaId),
    retry: false,
    queryFn: async ({ signal }): Promise<ModelImportHistoryEntry[]> => {
      const out: ModelImportHistoryEntry[] = [];
      let cursor: string | null = null;
      for (;;) {
        const r: Awaited<ReturnType<typeof api.call<'modelImportsListByArea'>>> = await api.call('modelImportsListByArea', { path: { areaId }, query: cursor ? { limit: 100, cursor } : { limit: 100 }, signal });
        if (!r.ok) {
          handled(r, true);
          throw new Error(r.error.message);
        }
        out.push(...r.data.items);
        if (!r.data.nextCursor) return out;
        cursor = r.data.nextCursor;
      }
    },
  });
  const rows = q.data ?? [];
  return (
    <>
      <div className="ih-head">
        <h3 className="card-t u-m-0">가져오기 이력</h3>
      </div>
      {q.isError ? (
        <div className="caption muted">이력을 불러오지 못했습니다</div>
      ) : !rows.length ? (
        <div className="caption muted">{q.isPending ? '불러오는 중…' : '이 영역의 가져오기 기록이 없습니다'}</div>
      ) : (
        <>
          <div className="caption muted u-mb-8">그 버전을 확정 신청하기 전이면 언제든, 다른 편집 뒤에도 묶음 단위로 취소할 수 있습니다. 취소한 항목은 모델의 ‘지운 항목’에서 되살립니다.</div>
          <table className="tbl ih-tbl">
            <thead>
              <tr>
                <th>시각</th>
                <th>종류</th>
                <th>파일</th>
                <th>가져온 사람</th>
                <th className="num">테이블</th>
                <th>상태</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((b) => (
                <HistoryRow key={b.id} b={b} areaId={areaId} canRole={canRole} sysWhy={sysWhy} checkSystem={checkSystem} />
              ))}
            </tbody>
          </table>
        </>
      )}
    </>
  );
}

function HistoryRow({ b, areaId, canRole, sysWhy, checkSystem }: { b: ModelImportHistoryEntry; areaId: string; canRole: boolean; sysWhy: string; checkSystem?: () => Promise<boolean> }) {
  const qc = useQueryClient();
  const toast = useToast();
  const u = useUndo(b.id, (r) => {
    toast(r.areaDeleted ? '가져오기를 취소했습니다 — 업무 영역을 삭제됨(30일 보관)으로 옮겼습니다' : T.undoDone, 'info');
    void qc.invalidateQueries({ queryKey: historyKey(areaId) });
  }, checkSystem);
  // 요청 시스템 ≠ 열린 영역의 시스템(REQ_SYS)이면 이 주소로는 쓰지 않는다 — 이력의 취소도 막음 + 이유(목업 137 ~ 146 · TPG6F06-03)
  const why = sysWhy ? `${sysWhy} — 이 주소로는 아무 곳에도 쓰지 않습니다` : u.why || (b.undoable ? '' : T.undoEdited);
  const whyId = `ih-why-${b.id}`;
  return (
    <tr>
      <td className="mono caption">{stamp(b.appliedAt)}</td>
      <td>{importKindLabel(b.kind)}</td>
      <td>
        {b.fileName}
        {b.excluded ? <div className="caption muted u-mt-4">뺀 테이블 {b.excluded}</div> : null}
      </td>
      <td>{b.byName}</td>
      <td className="num">{b.tables}</td>
      <td>{b.status === 'undone' ? <span className="badge">취소됨</span> : <span className="badge b-success">적용</span>}</td>
      <td>
        {!canRole || b.status !== 'applied' ? null : why ? (
          <>
            <button className="btn sm disabled" type="button" aria-disabled="true" aria-describedby={whyId} onClick={() => toast(why, 'info')}>
              가져오기 취소
            </button>
            <div className="caption muted u-mt-4" id={whyId}>
              {why}
            </div>
          </>
        ) : (
          <>
            <button className={`btn sm${u.lost ? ' disabled' : ''}`} type="button" aria-disabled={u.busy || u.waiting || u.lost ? 'true' : undefined} aria-describedby={u.lost ? whyId : undefined} onClick={() => void u.press()}>
              {u.armed ? '취소 확인' : '가져오기 취소'}
            </button>
            {u.lost ? (
              <div className="caption u-mt-4" role="status" id={whyId}>
                <Lost busy={u.busy} onRetry={() => void u.retry()} />
              </div>
            ) : u.armed ? (
              <div className="caption u-mt-4" role="status">
                한 번 더 누르면 {u.armed.plan.areaDeleted ? '업무 영역을 지웁니다' : '가져오기 전 상태로 돌립니다'} — {undoSummary(u.armed.plan)}
                {u.msg ? ` · ${u.msg}` : ''}
                {u.waiting ? <div className="caption muted">{RECOUNT}</div> : null}
                <EditedList plan={u.armed.plan} planned={u.armed.also} also={u.also} busy={u.busy} onPick={u.pick} />
              </div>
            ) : null}
          </>
        )}
      </td>
    </tr>
  );
}
