/**
 * 작업본 기록 패널 #pn-work(T-P2-406r — BH-model-514 · 515 · 517 · 519 ~ 523 · W-2 · W-4 · W-5 · F-025 · F-035 · 목업 155 ~ 159 · openWork 2425 · drawWork 2427 ~ 2452).
 * 탭 셋: 지운 항목(묶음 · [되살리기]) · 가져오기(취소할 수 있는 묶음 · [가져오기 취소…]) · 작업본 시점(포트가 있을 때만 — 계약 대기, D-051).
 * - 편집 역할이 없으면 하는 버튼을 그리지 않는다(F-025) — 목록 · 비교는 볼 수 있다.
 * - 지금 막혀 있으면(결재 중 · 확정본 · 담당 밖 · 사용 중지) 흐리게 + aria-disabled + #wk-whybox 이유(523), 누르면 이유 토스트.
 * - [완전히 지우기…](516 — T-P3-015a)는 확인 창 뒤 서버가 지운다. 창이 열린 동안 저장본이 바뀌었으면 다시 보여 주고 멈춘다.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type * as Y from 'yjs';
import type { ModelImportHistoryEntry } from '@neodb/api-client';
import { trashGroupSame } from '@neodb/domain';
import type { ToastAction, ToastType } from '../../../shell/Toast';
import { ConfirmDialog } from '../../../shell/ConfirmDialog';
import { LOCAL, isMine } from '../collabPort';
import { CompareDialog } from '../recover/CompareDialog';
import { CheckpointError, PLAN_CHANGED_LAGGING, RESTORE_SYNCING, carryPick, historyCompare, type Checkpoint, type CheckpointMeta, type CheckpointPort, type HistoryCompare } from '../history/checkpointPort';
import { fmtAt } from '../recover/RecoverBand';
import { impName } from '../imports/ImportUndo';
import { countText, delGroups, restoreTrash } from '../trash/groups';
import { PURGE_CHANGED, PURGE_GONE, PURGE_WAIT, purgeKeys, type PurgeResult } from '../trash/purge';

export type WorkTab = 'trash' | 'imp' | 'cps';
const KN: Record<string, string> = { E: '엔터티', A: '속성', R: '관계', M: '메모', V: '보기' };

export interface WorkPanelProps {
  tab: WorkTab;
  setTab(t: WorkTab): void;
  onClose(): void;
  doc: Y.Doc;
  /** 문서가 바뀔 때마다 바뀌는 값(다시 그리기) */
  rev: unknown;
  me: string;
  area: string;
  ver: number;
  /** 이 연결로 반영한 서버 저장 순번(세션 appliedSeq — collab seq 알림, F-624). null = 첫 알림 전 → 되돌리기 흐리게 */
  appliedSeq: number | null;
  /** 편집 역할이 있나 — 없으면 하는 버튼 숨김(F-025) */
  act: boolean;
  /** 지금 못 하는 이유(523) — 있으면 흐리게 */
  why: string | null;
  canRun(): boolean;
  names(id: string): string | undefined;
  imports: ModelImportHistoryEntry[];
  onUndoImport(b: ModelImportHistoryEntry): void;
  /** 이 버전에서 취소할 수 있는 묶음인가(TP2406r-08 — 아니면 [가져오기 취소…]를 그리지 않음) */
  canUndo(b: ModelImportHistoryEntry): boolean;
  /** 작업본 시점 포트 — 없으면 탭을 그리지 않는다 */
  cps: CheckpointPort | null;
  /** 서버 묶음 사건(가져오기 · 가져오기 취소 · 작업본 되돌리기 checkpoint_restore)마다 오르는 번호 — 바뀌면 시점 목록을 다시 읽는다(406kc) */
  reload?: number;
  /** 기준 확정본과의 비교를 바로 연다(‘v<기준> 확정본과 비교’ 토스트 [시점 비교 열기] — F-817). 열면 onBaseOpened로 알린다 */
  openBase?: boolean;
  onBaseOpened?(): void;
  toast(text: string, type: ToastType, acts?: ToastAction[]): void;
  /** 방금 한 편집의 [실행 취소](되살리기 토스트 — 목업 model.html 2477 undoAction). 없으면 단추 없이 */
  undoAct?(): ToastAction;
  /** [완전히 지우기…] 실행 — 없으면 버튼을 그리지 않는다 */
  purge?(grp: string, itemKeys: string[]): Promise<PurgeResult>;
}

export function WorkPanel(p: WorkPanelProps) {
  const groups = delGroups(p.doc, { me: p.me, names: p.names });
  const [cpList, setCpList] = useState<CheckpointMeta[] | null>(null);
  /** 시점 비교 창 — dlg는 다시 비교해 그릴 때마다 올라 창을 새로 연다 */
  const [cmp, setCmp] = useState<{ cp: Checkpoint; h: HistoryCompare; initial: { keys: string[]; lone: string[] }; baseSeq: number | null; note?: string; dlg: number } | null>(null);
  /** 비교 창의 지금 체크 상태 — 전체 되돌리기 409 재비교에도 넘긴다(TP2406r2-R1-03 · 목업 2569 D.picked()) */
  const picked = useRef<{ keys: string[]; lone: string[] }>({ keys: [], lone: [] });
  const [full, setFull] = useState<0 | 1 | 2>(0);
  /** 지금 세션 반영 순번 — 비동기 조회가 끝난 뒤 읽는다(렌더 때 잡은 값 금지 — TP2406r3-02) */
  const seqNow = useRef(p.appliedSeq);
  seqNow.current = p.appliedSeq;
  /** 이 반영 순번으로 이력을 다시 받았다(같은 순번으로 되풀이해 받지 않음 — TP2406r3-01) */
  const refetchedFor = useRef<number | null>(null);
  /** 시점 비교 요청 세대 — 새 비교를 열거나 창을 닫으면 오른다. 늦게 온 조회 응답은 세대가 같을 때만 반영(TP2406r3-R1-01 · 목업 cpCompare) */
  const cmpGen = useRef(0);
  const closeCmp = () => {
    cmpGen.current += 1;
    setCmp(null);
  };
  useEffect(() => {
    if (!p.cps) return;
    let stop = false;
    p.cps.list(p.area, p.ver).then(
      (L) => !stop && setCpList(L),
      (e: unknown) => {
        if (stop) return;
        setCpList([]);
        p.toast(e instanceof CheckpointError ? e.message : '작업본 시점 목록을 읽지 못했습니다 — 잠시 후 다시 시도하세요', 'danger');
      },
    );
    return () => {
      stop = true;
    };
  }, [p.cps, p.area, p.ver, p.reload]);
  const dim = !!p.why;
  const dis = dim ? { 'aria-disabled': true as const, 'aria-describedby': 'wk-why' } : {};
  const blocked = () => {
    if (dim) {
      p.toast(p.why!, 'info');
      return true;
    }
    return !p.canRun();
  };
  const restore = (grp: string, label: string) => {
    if (blocked()) return;
    const r = restoreTrash(p.doc, grp, LOCAL);
    if (!r.restored.length) return p.toast(`되살리지 못했습니다 — ${r.kept.length ? '끝 엔터티가 지워진 관계입니다' : '대상이 없습니다'}`, 'danger');
    p.toast(`${label} — ${r.restored.length}개 항목을 같은 id로 되살렸습니다${r.kept.length ? ` · ${r.kept.length}개는 되살리지 못했습니다(끝 엔터티가 지워진 관계)` : ''}`, r.kept.length ? 'info' : 'success', p.undoAct ? [p.undoAct()] : undefined);
  };
  /* ----- 완전히 지우기(516 — 목업 trashPurge 2507) ----- */
  /**
   * 확인 창 — keys = 보여 준 묶음의 항목 키 · again = 그사이 바뀌어 다시 보여 주는 중 · sent = 서버가 ‘바뀜’이라 한 옛 키(이제 보여 주는 것은 응답의 최신 묶음) ·
   * seq = 서버가 그 최신 묶음을 판정한 저장 순번(409 detail.seq — F-1160). 있으면 이것이 확인 기준이다
   */
  const [ask, setAsk] = useState<{ grp: string; label: string; n: string; keys: string[]; again: boolean; sent?: string[]; seq?: number } | null>(null);
  const groupNow = (grp: string) => delGroups(p.doc, { me: p.me, names: p.names }).find((x) => x.grp === grp);
  /** 응답의 저장 순번을 기준으로 잡을 수 있나 — 이 연결의 반영 순번을 알 때만(모르면 예전처럼 묶음 키로 가른다) */
  const bySeq = (a: typeof ask): a is NonNullable<typeof ask> & { seq: number } => !!a?.sent && a.seq !== undefined && seqNow.current !== null;
  /**
   * 문서가 서버의 최신 저장본에 아직 닿지 않았나 — 그동안 확인을 막는다(TP315A-03).
   * 순번 기준(F-1160): 반영 순번 < 응답 순번이면 중간 상태라도 기다린다(보여 준 확인을 풀지 않음). 순번을 모르면 문서가 아직 옛 묶음 그대로인지로 가른다.
   */
  const lagging = (a: typeof ask) => {
    if (bySeq(a)) return seqNow.current! < a.seq;
    const g = a?.sent ? groupNow(a.grp) : undefined;
    return !!g && trashGroupSame(purgeKeys(g), a!.sent!);
  };
  const [, redraw] = useState(0);
  /** 창을 연 뒤 다른 사람 · 다른 탭의 저장이 들어왔나 */
  const moved = useRef(false);
  const sending = useRef(false);
  useEffect(() => {
    if (!ask) return;
    moved.current = false;
    const f = (_u: Uint8Array, origin: unknown) => {
      if (!isMine(origin)) moved.current = true;
      if (ask.sent) redraw((n) => n + 1);
    };
    p.doc.on('update', f);
    return () => p.doc.off('update', f);
  }, [ask, p.doc]);
  /** 지금 문서의 묶음으로 창을 (다시) 연다 — 없으면 알리고 닫는다 */
  const showPurge = (grp: string, again: boolean) => {
    const g = groupNow(grp);
    if (!g) {
      setAsk(null);
      return p.toast(PURGE_GONE, 'info');
    }
    if (again) p.toast(PURGE_CHANGED, 'info');
    setAsk({ grp, label: g.label, n: countText(g.n), keys: purgeKeys(g), again });
  };
  const doPurge = async () => {
    const a = ask;
    if (!a || sending.current) return;
    if (blocked()) return setAsk(null);
    if (lagging(a)) return p.toast(PURGE_WAIT, 'info');
    // 응답의 최신 묶음을 보여 준 뒤라면, 따라온 문서의 묶음이 보여 준 것과 같을 때 그대로 지운다 — 또 다르면 다시 보여 준다.
    // 순번 기준(F-1160): 응답 순번보다 더 새 저장이 들어왔으면 묶음이 같아 보여도 지금 문서의 묶음으로 다시 확인받는다
    if (bySeq(a) && seqNow.current! > a.seq) return showPurge(a.grp, true);
    const g = a.sent ? groupNow(a.grp) : undefined;
    if (a.sent ? !g || !trashGroupSame(purgeKeys(g), a.keys) : moved.current) return showPurge(a.grp, true);
    sending.current = true;
    const r = await p.purge!(a.grp, a.keys).finally(() => (sending.current = false));
    if (r.kind === 'changed') {
      if (!r.group) return showPurge(a.grp, true);
      p.toast(PURGE_CHANGED, 'info');
      return setAsk({ grp: a.grp, label: r.group.label, n: countText(r.group.n), keys: r.group.itemKeys, again: true, sent: a.keys, ...(r.seq !== undefined ? { seq: r.seq } : {}) });
    }
    setAsk(null);
    if (r.kind === 'done') p.toast(`${a.label} — 지운 항목에서 완전히 지웠습니다 · 감사 로그에 남겼습니다`, 'info');
    else if (r.kind === 'gone') p.toast(PURGE_GONE, 'info');
    else if (r.kind === 'fail') p.toast(r.text, 'danger');
  };
  /** 시점 읽기 — 없으면(404) 목업 문구 토스트 · 그 밖의 실패는 포트 문구 */
  const loadCp = async (id: string): Promise<Checkpoint | null> => {
    try {
      const cp = await p.cps!.get(p.area, p.ver, id);
      if (!cp) p.toast('그 시점을 찾지 못했습니다 — 보관 기간이 지났거나 지워졌습니다', 'info');
      return cp;
    } catch (e) {
      p.toast(e instanceof CheckpointError ? e.message : '그 시점을 읽지 못했습니다 — 잠시 후 다시 시도하세요', 'danger');
      return null;
    }
  };
  /** prev = 다시 비교일 때 이전 행 · 선택(그대로인 행의 선택을 잇는다 — TP2406r2-04) */
  const openCp = async (c: CheckpointMeta, note?: string, prev?: Parameters<typeof carryPick>[0]) => {
    const gen = (cmpGen.current += 1);
    const cp = await loadCp(c.id);
    // 그사이 창을 닫았거나 다른 비교를 열었다 — 늦은 응답은 버린다(다시 열거나 덮어쓰지 않음)
    if (gen !== cmpGen.current) return;
    if (!cp) return setCmp(null);
    const h = historyCompare(cp, p.doc, p.me);
    const initial = prev ? carryPick(prev, h) : { keys: h.initial, lone: [] };
    picked.current = initial;
    // 비교의 세 가지(/changes 이력 · Y.Doc · baseSeq)는 같은 순번 기준 — 조회가 끝난 이 동기 구간에서 지금 반영 순번과 문서를 함께 읽어 묶는다(TP2406r3-02).
    // 이력이 그 순번까지 오지 않았으면(toSeq < 순번) 문서의 동료 편집이 ‘남이 바꿈’으로 안 보이므로 묶지 않는다 = 동기화 중(TP2406r3-01).
    // HTTP toSeq 자체는 baseSeq로 쓰지 않는다(F-624). 보낼 때 다시 읽지 않는다(TP2406r2-R1-02)
    const seq = seqNow.current;
    const baseSeq = seq !== null && cp.baseSeq >= seq ? seq : null;
    setCmp((was) => ({ cp, h, initial, baseSeq, note, dlg: (was?.dlg ?? 0) + 1 }));
  };
  // 묶지 못한 비교 — 반영 순번이 생기거나 커지면 그 순번까지의 이력을 다시 받아 다시 비교한다(이전 /changes 재사용 금지 · 고른 것은 잇는다 — TP2406r3-01)
  useEffect(() => {
    if (!cmp || cmp.baseSeq !== null || p.appliedSeq === null || refetchedFor.current === p.appliedSeq) return;
    refetchedFor.current = p.appliedSeq;
    void openCp(cmp.cp, cmp.note, { sigs: cmp.h.sigs, keys: picked.current.keys, lone: picked.current.lone });
  }, [cmp, p.appliedSeq]);
  // [시점 비교 열기](F-817) — 시점 목록을 읽은 뒤 그 안의 확정본으로 연다
  useEffect(() => {
    if (!p.openBase || !cpList) return;
    p.onBaseOpened?.();
    const c = cpList.find((x) => x.kind === 'confirmed');
    if (c) void openCp(c);
    else p.toast('그 시점을 찾지 못했습니다 — 보관 기간이 지났거나 지워졌습니다', 'info');
  }, [p.openBase, cpList]);
  /** 비교 창의 되돌리기를 막는 이유 — 결재 중 · 확정본(why)이 먼저, 그다음 동기화 중(비교를 묶지 못함 · 지금 세션 순번 null — TP2406r3-03) */
  const syncing = (c: typeof cmp, now: number | null) => !!c && (c.baseSeq === null || now === null);
  const rwhy = p.why ?? (syncing(cmp, p.appliedSeq) ? RESTORE_SYNCING : null);
  const rdim = !!rwhy;
  const restoreCp = async (keys: string[] | 'all', lone: string[] = []): Promise<string | null> => {
    if (!cmp || blocked()) return null;
    if (syncing(cmp, seqNow.current) || cmp.baseSeq === null) {
      p.toast(RESTORE_SYNCING, 'info');
      return null;
    }
    // 서버와 같은 종속 규칙으로 맞춘 키만 보낸다(서버가 다시 맞춰 다르면 409 — D-053 ③)
    const ks = keys === 'all' ? 'all' : cmp.h.pick(keys, lone).keys;
    if (ks !== 'all' && !ks.length) return '되돌릴 항목을 고르세요';
    // baseSeq = 이 비교를 만들 때 잡은 반영 순번 — 그 뒤 커졌어도 그대로(서버가 base 뒤 변경을 409로 막음 — F-624)
    const baseSeq = cmp.baseSeq;
    const r = await p.cps!.restore({ area: p.area, ver: p.ver, cp: cmp.cp, baseSeq, keys: ks, doc: p.doc, by: p.me, origin: LOCAL });
    if (!r.ok) {
      setFull(0);
      // 그사이 저장본이 바뀜 — 다시 읽어 비교해 보여 주고 멈춘다(BH-model-521)
      if (r.again) {
        // 반영 순번이 toSeq보다 작아 막혔으면 아직 받지 못한 동료 편집 때문일 수 있다
        const note = r.plan && baseSeq < cmp.cp.baseSeq ? PLAN_CHANGED_LAGGING : r.why;
        const sel = keys === 'all' ? picked.current : { keys, lone };
        await openCp(cmp.cp, note, { sigs: cmp.h.sigs, keys: sel.keys, lone: sel.lone });
        return null;
      }
      if (keys === 'all' && !r.quiet) p.toast(r.why, 'danger');
      return r.why;
    }
    const label = cmp.cp.label;
    const total = cmp.h.rows.length;
    closeCmp();
    setFull(0);
    if (keys === 'all') p.toast(`전체 되돌리기 — ${r.n}개 항목을 ‘${label}’ 시점으로 되돌렸습니다 · 직전 상태는 작업본 기록에 있습니다`, 'success');
    else p.toast(`시점으로 되돌리기 — ${r.n}개 항목을 ‘${label}’ 시점 값으로 고쳤습니다${total - r.n > 0 ? ` · 고르지 않은 ${total - r.n}개는 그대로` : ''}`, 'success');
    return null;
  };

  // TPFC1-03 · 목업 2440: 목록 = 이 버전에서 한 가져오기(취소 완료 포함 — ‘취소함’), 탭 숫자 = 아직 취소할 수 있는 것(open)
  const verImps = p.imports.filter((b) => b.ver === p.ver);
  const tabs: [WorkTab, string, number][] = [
    ['trash', '지운 항목', groups.length],
    ['imp', '가져오기', verImps.filter((b) => b.status === 'applied' && b.undoable).length],
    ...(p.cps ? [['cps', '작업본 시점', cpList?.length ?? 0] as [WorkTab, string, number]] : []),
  ];
  let body: ReactNode;
  if (p.tab === 'trash')
    body = (
      <div className="pane on" id="wk-trash">
        <div className="caption muted u-mb-8">
          지운 엔터티 · 속성 · 관계 · 메모 · 보기 — 함께 지운 것은 한 묶음입니다. [되살리기]는 <b>같은 id</b>로 돌려놓고(관계 · 자식 FK · 보기 배치 함께), 표준 상태는 지금 사전 기준으로 다시 판정합니다.
        </div>
        {groups.length ? (
          groups.map((g) => (
            <div className="wk-row" data-grp={g.grp} key={g.grp}>
              <div className="wk-h">
                <b>{g.label}</b>
              </div>
              <div className="caption muted">
                {countText(g.n)} · {fmtAt(g.at)}
                {g.byName ? ` · ${g.byName}` : ''}
              </div>
              <details>
                <summary className="caption">들어 있는 항목 {g.items.length}</summary>
                <div className="caption">
                  {g.items.slice(0, 40).map((it) => (
                    <div key={`${it.kind}:${it.id}`}>
                      {KN[it.kind]} · {it.name}
                    </div>
                  ))}
                  {g.items.length > 40 ? `… 외 ${g.items.length - 40}` : null}
                </div>
              </details>
              {p.act && (
                <div className="flex u-mt-4 u-gap-4">
                  <button type="button" className={`btn sm${dim ? ' disabled' : ''}`} data-wtr={g.grp} {...dis} onClick={() => restore(g.grp, g.label)}>
                    되살리기
                  </button>
                  {p.purge && (
                    <button type="button" className={`btn sm ghost${dim ? ' disabled' : ''}`} data-wtp={g.grp} {...dis} onClick={() => !blocked() && showPurge(g.grp, false)}>
                      완전히 지우기…
                    </button>
                  )}
                </div>
              )}
            </div>
          ))
        ) : (
          <div className="caption muted wk-empty">지운 항목이 없습니다 — 엔터티 · 속성 · 관계 · 메모 · 보기를 지우면 여기에 보관됩니다(이 버전을 확정할 때까지).</div>
        )}
      </div>
    );
  else if (p.tab === 'imp')
    body = (
      <div className="pane on" id="wk-imp">
        <div className="caption muted u-mb-8">
          이 버전에서 한 가져오기입니다. [가져오기 취소]는 그 가져오기가 <b>만든 엔터티만</b> 지운 항목으로 보내고, 그 뒤의 다른 편집은 그대로 둡니다. 가져온 뒤 고친 엔터티는 목록에 따로 보이고 기본으로 남깁니다.
        </div>
        {verImps.length ? (
          verImps.map((b) => (
            <div className="wk-row" key={b.id}>
              <div className="wk-h">
                <b>{impName(b)}</b>
                {b.status === 'undone' && (
                  <>
                    {' '}
                    <span className="badge">취소함</span>
                  </>
                )}
              </div>
              <div className="caption muted">
                {b.fileName ? `${b.fileName} · ` : ''}엔터티 {b.tables}개{b.excluded ? ` · 뺀 테이블 ${b.excluded}` : ''}
                {b.byName ? ` · ${b.byName}` : ''}
              </div>
              {p.act && p.canUndo(b) && (
                <div className="flex u-mt-4">
                  <button type="button" className={`btn sm${dim ? ' disabled' : ''}`} data-wiu={b.id} {...dis} onClick={() => !blocked() && p.onUndoImport(b)}>
                    가져오기 취소…
                  </button>
                </div>
              )}
            </div>
          ))
        ) : (
          <div className="caption muted wk-empty">이 버전에서 한 가져오기가 없습니다 — 더 보기의 [모델 엑셀 가져오기] · [DDL 가져오기]로 가져오면 여기에 남습니다.</div>
        )}
      </div>
    );
  else
    body = (
      <div className="pane on" id="wk-cps">
        <div className="caption muted u-mb-8">
          가져오기 직전 · 일괄 적용 직전 · 되돌리기 직전 · 하루 첫 저장 때 자동으로 남는 시점입니다. [비교]에서 달라진 항목을 보고 <b>고른 항목만</b> 그 시점 값으로 되돌립니다(남이 바꾼 항목은 기본으로 고르지 않음).
        </div>
        {cpList?.length ? (
          cpList.map((c) => (
            <div className="wk-row" key={c.id}>
              <div className="wk-h">
                <span className={`badge${c.kind === 'confirmed' ? ' b-success' : ''}`}>{c.kindLabel}</span> <b>{c.label}</b>
              </div>
              <div className="caption muted">
                {c.at ? `${fmtAt(c.at)} · ` : ''}
                {c.byName ? `${c.byName}${c.n ? ' · ' : ''}` : ''}
                {c.n ? `엔터티 ${c.n.E} · 속성 ${c.n.A} · 관계 ${c.n.R}` : ''}
              </div>
              <div className="flex u-mt-4">
                <button type="button" className="btn sm" data-wcp={c.id} onClick={() => void openCp(c)}>
                  비교…
                </button>
              </div>
            </div>
          ))
        ) : (
          <div className="caption muted wk-empty">아직 남은 시점이 없습니다 — 가져오기 · 표준 맞추기 일괄 적용 · 되돌리기를 하거나 하루의 첫 저장 때 자동으로 남습니다.</div>
        )}
        {p.act && (
          <div className="wk-row wk-w2">
            <div className="flex u-gap-4">
              <button type="button" className="btn sm disabled" id="wk-name" aria-disabled="true" aria-describedby="wk-w2" onClick={() => p.toast('이름 붙인 시점은 W2에 들어옵니다 — 지금은 자동 시점만 남습니다', 'info')}>
                지금 시점에 이름 붙이기
              </button>
              <span className="badge">W2</span>
            </div>
            <div className="caption muted" id="wk-w2">
              이름 붙인 시점은 W2에 들어옵니다 — 지금은 자동 시점만 남습니다.
            </div>
          </div>
        )}
      </div>
    );

  return (
    <aside className="rpanel open wide" id="pn-work" aria-labelledby="wk-t">
      <div className="rp-head">
        <div className="t">
          <h2 id="wk-t">작업본 기록</h2>
          <span className="badge mono" id="wk-ver">
            v{p.ver}
          </span>
          <span className="grow" />
          <button type="button" className="iconbtn close u-w-28 u-h-28" id="wk-x" aria-label="닫기" onClick={p.onClose}>
            ×
          </button>
        </div>
        <div className="caption muted u-mt-4">
          잘못 가져왔거나 지웠을 때 돌아가는 곳입니다. 모두 <b>이 버전을 확정할 때까지</b> 보관하고, 되돌리기는 문서를 통째로 바꾸지 않고 고른 항목만 고칩니다.
        </div>
        <div className="tabs wk-tabs" role="tablist">
          {tabs.map(([t, label, n]) => (
            <button key={t} type="button" role="tab" data-tab={t} id={`wk-tab-${t}`} className={p.tab === t ? 'on' : undefined} aria-selected={p.tab === t} onClick={() => p.setTab(t)}>
              {label} <span className="n" id={`wk-n-${t}`}>{n}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="rp-body">
        <div id="wk-whybox">
          {p.why && p.act ? (
            <div className="banner u-mb-8">
              <div id="wk-why">{p.why} — 목록과 비교는 볼 수 있습니다.</div>
            </div>
          ) : null}
        </div>
        {body}
      </div>
      {cmp && (
        <CompareDialog
          key={cmp.dlg}
          title={`시점 비교 — ‘${cmp.cp.label}’ ↔ 지금 작업본 v${p.ver}`}
          intro={<>그 시점으로 되돌리면 생길 변경입니다. 엔터티 행을 빼면 딸린 행(속성 · 관계 · 배치)도 함께 빠집니다.{p.act && !rdim ? '' : <b> 지금은 되돌릴 수 없어 비교만 합니다.</b>}</>}
          rows={cmp.h.rows}
          initial={cmp.initial}
          pick={cmp.h.pick}
          onPick={(keys, lone) => (picked.current = { keys, lone })}
          note={cmp.note}
          mode="history"
          editable={p.act && !rdim}
          why={p.act && rdim ? rwhy : null}
          okLabel="고른 항목 되돌리기"
          emptyText="지금 작업본이 그 시점과 같습니다 — 되돌릴 것이 없습니다."
          onApply={(keys, lone) => restoreCp(keys, lone)}
          onClose={closeCmp}
          extra={
            p.act && cmp.h.rows.length ? (
              // 523 — 결재 중 · 확정본 · 동기화 중이면 흐리게 + aria-disabled + 이유(목업 cpCompare cp-all)
              <button type="button" className={`btn${rdim ? ' disabled' : ''}`} id="cp-all" {...(rdim ? { 'aria-disabled': true, 'aria-describedby': 'rc-why' } : {})} onClick={() => (rdim ? p.toast(rwhy!, 'info') : setFull(1))}>
                전체 되돌리기…
              </button>
            ) : null
          }
        />
      )}
      {ask && (
        <ConfirmDialog
          title="완전히 지우기"
          ok="완전히 지우기"
          okWhy={lagging(ask) ? PURGE_WAIT : null}
          onCancel={() => setAsk(null)}
          onOk={() => void doPurge()}
          body={
            <>
              {ask.again && (
                <div className="banner u-mb-8" id="wk-purge-again" role="status">
                  <div>{PURGE_CHANGED}</div>
                </div>
              )}
              <p>
                <b>{ask.label}</b> — {ask.n}을(를) 지운 항목에서 완전히 지웁니다. 저장한 뒤에는 <b>되살릴 수 없습니다</b>. 확정본에 있던 항목은 이전 확정본에서 다시 가져올 수 있습니다. 감사 로그에 남습니다.
              </p>
            </>
          }
        />
      )}
      {cmp && full === 1 && (
        <ConfirmDialog
          title="전체 되돌리기"
          ok="계속"
          onCancel={() => setFull(0)}
          onOk={() => setFull(2)}
          body={
            <p>
              달라진 항목 <b>{cmp.h.rows.length}개를 모두</b> ‘{cmp.cp.label}’ 시점 값으로 되돌립니다. 보통은 [고른 항목 되돌리기]로 충분합니다.
            </p>
          }
        />
      )}
      {cmp && full === 2 && (
        <ConfirmDialog
          title="한 번 더 확인"
          ok="전체 되돌리기"
          // 결재 중 · 확정본 · 동기화 중이면 확인 버튼도 흐리게 + 이유(누르면 restoreCp가 이유를 알림 — TP2406r3-R1-02)
          okWhy={rwhy}
          onCancel={() => setFull(0)}
          onOk={() => void restoreCp('all')}
          body={
            <p>
              공동 편집자에게 알림이 가고, 되돌리기 직전 상태는 작업본 기록에 남습니다. 이 작업본(v{p.ver})을 전체 되돌릴까요?
            </p>
          }
        />
      )}
    </aside>
  );
}
