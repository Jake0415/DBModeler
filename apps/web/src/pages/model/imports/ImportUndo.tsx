/**
 * 가져오기 취소 띠 · 창(T-P2-406r 할 일 7 — BH-model-517 · 518 · W-1 · 목업 #ban-imp 110 · drawImpBand 2467 · 취소 창 2520 ~ 2527).
 * - 목록 = modelImportsListByArea(model.view)의 아직 취소하지 않은(applied · undoable) 묶음. 띠는 편집할 수 있을 때만(결재 중 · 조회 전용 · 시스템 ERD에는 없음).
 * - 창 = 열 때 modelImportsUndo dryRun(지울 것 · 가져온 뒤 고친 항목 · 함께 지워지는 관계) → 첫 클릭 ‘한 번 더 눌러 가져오기 취소’ → 두 번째에 실행(seq · alsoRemove).
 *   가져온 뒤 고친 항목은 기본 남김(고르면 alsoRemove), 지운 · 다시 가져온 항목은 고를 수 없음. 결과는 collab batch 알림으로 문서에 반영된다(406w 이벤트).
 * - 흐름 · 오류 문구는 import-excel/Done.tsx와 같은 꼴(If-Match = 묶음 rev · Idempotency-Key · IMPORT_PLAN_CHANGED면 다시 계획). 403 · 잠김 = 토스트 이유(서버 재검사).
 */
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ModelImportHistoryEntry, ModelImportUndoResult } from '@neodb/api-client';
import { useApi } from '../../../context';
import { newIdemKey, useIdempotency } from '../../../lib/idempotency';
import { failureSentence } from '../../../session/failure';
import { actorRefused } from '../../../session/actor';
import { useToast } from '../../../shell/Toast';
import { historyKey } from '../../import-excel/Done';
import { T } from '../../import-excel/importRules';
import { fmtAt } from '../recover/RecoverBand';

/**
 * 이 영역의 가져오기 이력(최근 순 · 취소 완료 포함 — TPFC1-03). 취소할 수 있는 것은 undoableInVersion으로, 작업본 기록 ‘가져오기’ 목록은
 * 지금 버전(ver)으로 거른다(목업 importLog(AREA, VER) — 취소 완료는 ‘취소함’).
 */
export function useImportBatches(areaId: string, enabled = true) {
  const api = useApi();
  return useQuery({
    queryKey: historyKey(areaId),
    enabled,
    queryFn: async () => {
      const r = await api.call('modelImportsListByArea', { path: { areaId } });
      if (!r.ok) throw r.error;
      return r.data.items;
    },
    select: (items: ModelImportHistoryEntry[]) => [...items].sort((a, b) => (a.appliedAt < b.appliedAt ? 1 : -1)),
  });
}
/**
 * 이 버전에서 한 가져오기인가(F-590 · TP2406r-08 — 목업 impBatches = importOpen(AREA, VER)). 이력 행의 ver(반영된 모델 버전)가 지금 버전이고
 * 아직 취소하지 않은 묶음만 — 다른 버전(확정본) · 버전 모름(null)은 띠 · 메뉴 · [가져오기 취소…]에 없다.
 * 편집할 수 있는지(결재 중 · 확정본 · 권한)는 화면의 흐리게 + 이유가 따로 판정한다(목업 drawMore canEdit · whyNoEdit). 띠는 서버 판정 undoableHere도 본다(ImportBand).
 */
export const undoableInVersion = (b: ModelImportHistoryEntry, ver: number): boolean => b.status === 'applied' && b.undoable && b.ver === ver;
export const impName = (b: ModelImportHistoryEntry) => `모델 엑셀 가져오기 · ${fmtAt(b.appliedAt)}`;
const bandKey = (area: string, ver: number) => `dbm-imp-band:${area}:v${ver}`;

/** 머리 띠 #ban-imp — 가장 최근 가져오기(닫으면 그 묶음에 대해서만 이 탭에서 기억) */
export function ImportBand(p: { areaId: string; ver: number; batch: ModelImportHistoryEntry | null; onUndo(b: ModelImportHistoryEntry): void }) {
  const toast = useToast();
  const [off, setOff] = useState(() => {
    try {
      return sessionStorage.getItem(bandKey(p.areaId, p.ver)) ?? '';
    } catch {
      return '';
    }
  });
  // 서버가 지금 버전에서 취소할 수 없다고 하면(undoableHere false — 결재 중 · 확정본 · 이미 취소) 띠를 그리지 않는다(F-590 · 목업 drawImpBand: 편집할 수 있을 때만)
  const b = p.batch?.undoableHere ? p.batch : null;
  if (!b || off === b.id) return null;
  return (
    <div className="banner" id="ban-imp" role="status" style={{ display: 'flex' }}>
      <div className="grow" id="ban-imp-t">
        <b>{impName(b)}</b> — 엔터티 {b.tables}개가 남아 있습니다{b.fileName ? `(${b.fileName})` : ''}. 잘못 가져왔으면 이 가져오기가 만든 것만 되돌릴 수 있습니다 — 이 버전 확정 전까지, 다른 편집을 한 뒤에도.
      </div>
      <button type="button" className="btn sm" id="imp-undo" onClick={() => p.onUndo(b)}>
        가져오기 취소…
      </button>
      <button
        type="button"
        className="btn sm ghost"
        id="imp-hide"
        aria-label="가져오기 안내 닫기"
        onClick={() => {
          try {
            sessionStorage.setItem(bandKey(p.areaId, p.ver), b.id);
          } catch {
            /* 이 탭 기억 실패 — 화면에서만 닫음 */
          }
          setOff(b.id);
          toast('안내를 닫았습니다 — 더 보기 › 가져오기 취소에서 언제든 할 수 있습니다', 'info');
        }}
      >
        닫기
      </button>
    </div>
  );
}

/** also = 이 dryRun에 넣은 함께 지울 항목 — 실행은 이 값으로(화면 고르기가 아직 다시 세는 중이면 실행 단추를 막는다) */
type Armed = { rev: number; plan: ModelImportUndoResult; also: string[] };
const sameIds = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));
const RECOUNT_FAIL = '고른 항목으로 다시 세지 못해 선택을 마지막으로 센 상태로 되돌렸습니다 — 다시 고르세요';
const KEEP_LATER = '가져온 그대로인 엔터티는 함께 지웁니다 — 남기려면 취소한 뒤 지운 항목에서 되살리세요';
const REPLAN ='그사이 모델이 바뀌어 목록을 다시 만들었습니다 — 바뀐 항목을 확인한 뒤 다시 누르세요';

type ImportedEnt = { id: string; name: string; attrs?: ReadonlyArray<{ id: string; imp?: string | null }> };
/**
 * 이 가져오기가 만든 엔터티 중 ‘가져온 그대로 · 지움’(BH-model-518 · 목업 2499 ~ 2505) — 서버 undoRemoveSet과 같은 기준(TPG6F09-03):
 * 엔터티나 그 속성이 가져온 뒤 고쳐졌으면(고친 항목의 entityId, 없으면 속성 id로 엔터티를 찾음) 남는 엔터티,
 * 가져오기 밖에서 더한 속성이 붙어 있어도 남는다(TP2403b-05). 나머지만 그대로 지운다.
 */
export function pristineOf(imported: readonly ImportedEnt[], edited: ModelImportUndoResult['edited'], batchId: string): ImportedEnt[] {
  const owner = new Map<string, string>(imported.flatMap((e) => [[e.id, e.id] as [string, string], ...(e.attrs ?? []).map((a) => [a.id, e.id] as [string, string])]));
  const touched = new Set(edited.map((y) => y.entityId ?? owner.get(y.itemId) ?? y.itemId));
  return imported.filter((e) => !touched.has(e.id) && !(e.attrs ?? []).some((a) => a.imp !== batchId));
}

/** 가져오기 취소 창 — dryRun 목록 → 두 번 눌러 실행 */
export function ImportUndoDialog(p: { areaId: string; batch: ModelImportHistoryEntry; canRun(): boolean; onClose(): void; imported?: readonly ImportedEnt[] }) {
  const api = useApi();
  const toast = useToast();
  const idem = useIdempotency();
  const qc = useQueryClient();
  const [armed, setArmed] = useState<Armed | null>(null);
  const [twice, setTwice] = useState(false);
  const [also, setAlso] = useState<string[]>([]);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  /** 고르기가 바뀌어 dryRun으로 다시 세는 중 — 그동안 실행하지 않는다(TPFC1-01) */
  const [recount, setRecount] = useState(false);
  const first = useRef<HTMLButtonElement>(null);
  const id = p.batch.id;

  const bad = (status: number, error: { code: string; message: string }) => {
    if (actorRefused({ status, error })) return; // 행위자 거절 — 잠김(409) 아님 · 셸이 안내(TP3003-02)
    if (status === 403 || status === 404 || error.code === 'LOCK_HELD' || error.code === 'CONFLICT_STATE') {
      toast(T.undoLocked, 'danger');
      p.onClose();
      return;
    }
    toast(failureSentence('취소하지 않았습니다', status >= 500 || status === 0 ? undefined : error), 'danger');
  };
  // 마지막으로 보낸 dryRun만 반영(고르기를 빨리 바꾸면 앞 응답은 버림 — TPFC1-01)
  const dryNo = useRef(0);
  /** 마지막으로 다시 세기에 성공한 고르기 — 실패하면 화면 선택을 이 값으로 되돌린다(R1-02: 보이는 선택 = 실행할 계획) */
  const lastAlso = useRef<string[]>([]);
  const recountFailed = (tried: readonly string[]) => {
    setAlso(lastAlso.current);
    if (!sameIds(tried, lastAlso.current)) setMsg(RECOUNT_FAIL);
  };
  /** dryRun — 함께 지울 항목(alsoRemove)까지 넣어 서버가 센 지울 것 · 관계 · seq를 받는다. 실행은 이 계획(seq · also)으로만(26 §8-1) */
  const dry = async (note = '', with_: readonly string[] = also) => {
    const no = ++dryNo.current;
    setRecount(true);
    setTwice(false);
    const g = await api.call('modelImportsGet', { path: { id } });
    if (no !== dryNo.current) return;
    if (!g.ok) {
      setRecount(false);
      recountFailed(with_);
      return bad(g.status, g.error);
    }
    const rev = g.data.batch.rev;
    const body = { dryRun: true, ...(with_.length ? { alsoRemove: [...with_] } : {}) };
    const d = await api.call('modelImportsUndo', { path: { id }, body, headers: { 'If-Match': String(rev), 'Idempotency-Key': newIdemKey() } });
    if (no !== dryNo.current) return;
    setRecount(false);
    if (!d.ok) {
      recountFailed(with_);
      return bad(d.status, d.error);
    }
    lastAlso.current = [...with_];
    setArmed({ rev, plan: d.data, also: [...with_] });
    setTwice(false);
    setMsg(note);
  };
  const pick = (itemId: string, on: boolean) => {
    const next = on ? [...also, itemId] : also.filter((k) => k !== itemId);
    setAlso(next);
    void dry('', next);
  };
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    first.current?.focus();
    void dry();
    return () => {
      if (back?.isConnected) back.focus();
    };
  }, []);
  const press = async () => {
    // R1-02: 보이는 선택과 계획의 alsoRemove가 같을 때만(다시 세는 중 · 실패 뒤에는 보내지 않음)
    if (busy || !armed || recount || !sameIds(also, armed.also)) return;
    if (!p.canRun()) return;
    if (!twice) {
      setTwice(true);
      setMsg('한 번 더 누르면 실행합니다. 지운 항목에서 같은 id로 되살릴 수 있고 감사 로그에 남습니다');
      return;
    }
    setBusy(true);
    try {
      const body = { dryRun: false, seq: armed.plan.seq, ...(armed.also.length ? { alsoRemove: armed.also } : {}) };
      const r = await api.call('modelImportsUndo', { path: { id }, body, headers: { 'If-Match': String(armed.rev), 'Idempotency-Key': idem.key(`${id}:${armed.rev}:${armed.plan.seq}:${armed.also.join(',')}`) } });
      idem.settle(r);
      if (r.ok) {
        void qc.invalidateQueries({ queryKey: historyKey(p.areaId) });
        toast(`가져오기 취소 — 엔터티 ${r.data.remove}개 · 관계 ${r.data.relations}개를 지운 항목으로 보냈습니다 · 지운 항목에서 같은 id로 되살릴 수 있습니다`, 'success');
        p.onClose();
        return;
      }
      if (r.error.code === 'IMPORT_PLAN_CHANGED' || r.error.code === 'CONFLICT_STALE_REVISION') return await dry(REPLAN);
      bad(r.status, r.error);
    } finally {
      setBusy(false);
    }
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      p.onClose();
    }
  };
  const plan = armed?.plan;
  // 이 가져오기가 만든 엔터티 중 가져온 뒤 고치지 않은 것(BH-model-518 — 목록 줄)
  const pristine = plan ? pristineOf(p.imported ?? [], plan.edited, p.batch.id) : [];
  return (
    <div className="overlay open" role="dialog" aria-modal="true" aria-labelledby="iu-t" onKeyDown={onKey}>
      <div className="modal wide">
        <div className="m-head">
          <h3 id="iu-t">가져오기 취소 — {impName(p.batch)}</h3>
        </div>
        <div className="m-body">
          <div className="caption muted u-mb-8">
            이 가져오기가 <b>만든 엔터티만</b> 지운 항목으로 보내고, 그 뒤의 다른 편집은 그대로 둡니다. 닿은 관계도 함께 갑니다. 가져온 뒤 고친 엔터티는 따로 보이고 기본으로 남깁니다.
          </div>
          {plan ? (
            <>
              <div id="iu-sum">
                지울 것 {plan.remove} · 가져온 뒤 고친 항목 {plan.edited.filter((x) => !x.removed && !armed!.also.includes(x.itemId)).length}(남김) · 함께 지워지는 관계 {plan.relations}
              </div>
              {(plan.edited.length > 0 || pristine.length > 0) && (
                <table className="tbl box u-mt-8" id="iu-edited">
                  <thead>
                    <tr>
                      <th />
                      <th>엔터티</th>
                      <th>고친 사람 · 때</th>
                    </tr>
                  </thead>
                  <tbody>
                    {/* 가져온 그대로 — 기본 고름(목업 2520 ~ 2527). 남기기를 고를 칸이 계약(dryRun · alsoRemove)에 없어 고정 */}
                    {pristine.map((x) => (
                      <tr key={x.id} data-iu-keep={x.id}>
                        <td>
                          <input type="checkbox" checked readOnly aria-disabled="true" title={KEEP_LATER} aria-label={`${x.name} 지우기(가져온 그대로)`} />
                        </td>
                        <td>
                          {x.name}
                          <span className="badge"> 가져온 그대로 · 지움</span>
                        </td>
                        <td className="caption">—</td>
                      </tr>
                    ))}
                    {plan.edited.map((x) => {
                      // R1-01: 서버는 이번 계획에 든 항목(alsoRemove)도 removed로 돌려준다 — 잠금은 사용자가 고르지 않았는데 지워진 항목(지움 · 다시 가져옴)만
                      const fixed = x.removed && !armed!.also.includes(x.itemId);
                      return (
                      <tr key={x.itemId}>
                        <td>
                          <input
                            type="checkbox"
                            data-iu={x.itemId}
                            checked={also.includes(x.itemId)}
                            disabled={fixed}
                            aria-label={`${x.name} 함께 지우기${fixed ? ' (지웠거나 다시 가져와 고를 수 없음)' : ''}`}
                            onChange={(e) => pick(x.itemId, e.target.checked)}
                          />
                        </td>
                        <td>
                          {x.name}
                          {fixed ? <span className="badge"> 지움 · 다시 가져옴</span> : <span className="badge"> 가져온 뒤 고침 · 기본 남김</span>}
                        </td>
                        <td className="caption">
                          {x.byName} · {fmtAt(x.at)}
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </>
          ) : (
            <div className="caption muted" aria-busy="true">
              취소할 항목을 확인하는 중…
            </div>
          )}
          <div className="caption u-mt-8" id="iu-msg" role="status" aria-live="polite">
            {msg}
          </div>
        </div>
        <div className="m-foot">
          <button type="button" className="btn" id="iu-no" ref={first} onClick={p.onClose}>
            닫기 (Esc)
          </button>
          <span className="grow" />
          <button type="button" className="btn danger" id="iu-ok" aria-disabled={!plan || busy || recount || !sameIds(also, armed!.also) || undefined} onClick={() => void press()}>
            {twice ? '한 번 더 눌러 가져오기 취소' : '가져오기 취소'}
          </button>
        </div>
      </div>
    </div>
  );
}
