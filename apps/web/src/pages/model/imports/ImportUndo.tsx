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
import { useToast } from '../../../shell/Toast';
import { historyKey } from '../../import-excel/Done';
import { T } from '../../import-excel/importRules';
import { fmtAt } from '../recover/RecoverBand';

/** 아직 취소할 수 있는 가져오기 묶음(최근 순) */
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
    select: (items: ModelImportHistoryEntry[]) => items.filter((b) => b.status === 'applied' && b.undoable).sort((a, b) => (a.appliedAt < b.appliedAt ? 1 : -1)),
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

type Armed = { rev: number; plan: ModelImportUndoResult };
const REPLAN = '그사이 모델이 바뀌어 목록을 다시 만들었습니다 — 바뀐 항목을 확인한 뒤 다시 누르세요';

/** 가져오기 취소 창 — dryRun 목록 → 두 번 눌러 실행 */
export function ImportUndoDialog(p: { areaId: string; batch: ModelImportHistoryEntry; canRun(): boolean; onClose(): void }) {
  const api = useApi();
  const toast = useToast();
  const idem = useIdempotency();
  const qc = useQueryClient();
  const [armed, setArmed] = useState<Armed | null>(null);
  const [twice, setTwice] = useState(false);
  const [also, setAlso] = useState<string[]>([]);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const first = useRef<HTMLButtonElement>(null);
  const id = p.batch.id;

  const bad = (status: number, error: { code: string; message: string }) => {
    if (status === 403 || status === 404 || error.code === 'LOCK_HELD' || error.code === 'CONFLICT_STATE') {
      toast(T.undoLocked, 'danger');
      p.onClose();
      return;
    }
    toast(failureSentence('취소하지 않았습니다', status >= 500 || status === 0 ? undefined : error), 'danger');
  };
  const dry = async (note = '') => {
    const g = await api.call('modelImportsGet', { path: { id } });
    if (!g.ok) return bad(g.status, g.error);
    const rev = g.data.batch.rev;
    const d = await api.call('modelImportsUndo', { path: { id }, body: { dryRun: true }, headers: { 'If-Match': String(rev), 'Idempotency-Key': newIdemKey() } });
    if (!d.ok) return bad(d.status, d.error);
    setArmed({ rev, plan: d.data });
    setTwice(false);
    setMsg(note);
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
    if (busy || !armed) return;
    if (!p.canRun()) return;
    if (!twice) {
      setTwice(true);
      setMsg('한 번 더 누르면 실행합니다. 지운 항목에서 같은 id로 되살릴 수 있고 감사 로그에 남습니다');
      return;
    }
    setBusy(true);
    try {
      const body = { dryRun: false, seq: armed.plan.seq, ...(also.length ? { alsoRemove: also } : {}) };
      const r = await api.call('modelImportsUndo', { path: { id }, body, headers: { 'If-Match': String(armed.rev), 'Idempotency-Key': idem.key(`${id}:${armed.rev}:${armed.plan.seq}`) } });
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
                지울 것 {plan.remove} · 가져온 뒤 고친 항목 {plan.edited.filter((x) => !x.removed && !also.includes(x.itemId)).length}(남김) · 함께 지워지는 관계 {plan.relations}
              </div>
              {plan.edited.length > 0 && (
                <table className="tbl box u-mt-8" id="iu-edited">
                  <thead>
                    <tr>
                      <th />
                      <th>가져온 뒤 고침</th>
                      <th>고친 사람 · 때</th>
                    </tr>
                  </thead>
                  <tbody>
                    {plan.edited.map((x) => (
                      <tr key={x.itemId}>
                        <td>
                          <input
                            type="checkbox"
                            data-iu={x.itemId}
                            checked={also.includes(x.itemId)}
                            disabled={x.removed}
                            aria-label={`${x.name} 함께 지우기${x.removed ? ' (지웠거나 다시 가져와 고를 수 없음)' : ''}`}
                            onChange={(e) => setAlso((a) => (e.target.checked ? [...a, x.itemId] : a.filter((k) => k !== x.itemId)))}
                          />
                        </td>
                        <td>
                          {x.name}
                          {x.removed ? <span className="badge"> 지움 · 다시 가져옴</span> : <span className="badge"> 기본 남김</span>}
                        </td>
                        <td className="caption">
                          {x.byName} · {fmtAt(x.at)}
                        </td>
                      </tr>
                    ))}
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
          <button type="button" className="btn danger" id="iu-ok" aria-disabled={!plan || busy || undefined} onClick={() => void press()}>
            {twice ? '한 번 더 눌러 가져오기 취소' : '가져오기 취소'}
          </button>
        </div>
      </div>
    </div>
  );
}
