/**
 * 공통표준 새 판 반영(SC-18)의 상태 · 서버 요청 — 화면(StdCommonPage)이 하나 들고 탭을 오가도 남는다.
 * - 묶음 바꾸기(고르기 · 보완 · 신청)는 한 줄로 차례대로 보낸다 — 앞 응답의 rev를 다음 요청의 If-Match로 쓴다.
 * - 낡은 rev(409)면 묶음 · 행을 다시 읽고 알린다. 읽는 중이면 1초마다, 결재 · 반영 중인 신청이 있으면 3초마다(쓰고 있을 때만) 다시 묻는다.
 * - 시작한 계정 정체(D-056 epoch)가 바뀌면 줄 서 있던 쓰기를 보내지 않고 늦은 응답도 버린다. 앞선 쓰기가 실패하면 줄 서 있던 신청을 보내지 않는다.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import type { ApiResult, ClientError, CommonEdition, Me } from '@neodb/api-client';
import { COMMON_LIMITS, type CommonChange, type CommonKind } from '@neodb/domain';
import { useApi } from '../../context';
import { idemOutcome, useIdempotency } from '../../lib/idempotency';
import { isActive } from '../../notify/active';
import { applyIdentity, identityEpochNow, ME_QUERY_KEY, useIdentityEpoch } from '../../session/sessionIdentity';
import { actorRefused } from '../../session/actor';
import { isPwChangeOnly } from '../../session/authError';
import { authRedirect } from '../../session/authRedirect';
import { failureSentence } from '../../session/failure';
import { useToast } from '../../shell/Toast';
import { saveBlob } from '../ddl/outputsPort';
import { ListError } from '../dictionary/fail';
import { commonPort, type CommonBatch, type CommonRow, type Page, type PickBody, type RowFilter } from './port';
import { BLOCKED_TEXT, HELD_TEXT, OPEN_TEXT, STALE_REV_TEXT, STALE_TEXT, isApplying, isBlocked, openIn, openRef, pickBlock, submitBlock, submitProblems, uploadBlock, verOfFile } from './newEdition';
import type { Supplement } from './supplement';

const READ_POLL_MS = 1000;
/** 진행 중인 신청이 있는 동안 목록을 다시 읽는 간격 — 표준 맞추기 · 모델 흐름 띠와 같다 */
const OPEN_POLL_MS = 3000;
export const ROWS_PAGE = 200;
/** 충돌 · 경고 안내에 싣는 행 수 — 나머지는 보고서(CSV)로 */
export const ISSUE_ROWS = 100;
/** 고르지 않은 항목을 찾아 이어 묻는 한 쪽 크기 · 쪽 수(F-1244 · TP4003-07) — 계약 최대 쪽(1,000건) × 100쪽 = 허용 행 수(10만) 전부를 끝까지 본다 */
export const UNPICKED_PAGE = COMMON_LIMITS.rowsPage.max;
export const UNPICKED_PAGES = Math.ceil(COMMON_LIMITS.rows / UNPICKED_PAGE);

type Failed = { ok: false; status: number; error: ClientError };
const unwrap = <T,>(r: ApiResult<T>): T => {
  if (!r.ok) throw new ListError(r.status, r.error);
  return r.data;
};

/** 지금 계정 정체를 잡아 둔다 — 돌려준 함수는 아직 같은 계정인지 */
const pinIdentity = () => {
  const epoch = identityEpochNow();
  return () => epoch === identityEpochNow();
};

export function useNewEdition(o: { me: Me; canCommon: boolean; current: CommonEdition | undefined; supps: readonly Supplement[]; here: string }) {
  const api = useApi();
  const port = useMemo(() => commonPort(api), [api]);
  const qc = useQueryClient();
  const nav = useNavigate();
  const toast = useToast();
  const uid = o.me.id;
  const listKey = useMemo(() => ['std', 'batches', uid], [uid]);
  const batchKey = useCallback((id: string) => ['std', 'batch', uid, id], [uid]);
  const rowsKey = useCallback((id: string) => ['std', 'rows', uid, id], [uid]);

  /* ---- 묶음 목록(적재 이력 · 진행 중 신청 · 이어서) ---- */
  const list = useQuery<CommonBatch[], ListError>({
    queryKey: listKey,
    retry: false,
    queryFn: async ({ signal }) => {
      const out: CommonBatch[] = [];
      const seen = new Set<string>();
      let cursor: string | null = null;
      do {
        if (cursor) seen.add(cursor);
        const p: Page<CommonBatch> = unwrap(await port.list(cursor, signal));
        out.push(...p.items);
        cursor = p.nextCursor;
      } while (cursor && !seen.has(cursor));
      return out;
    },
  });
  const batches = useMemo(() => list.data ?? [], [list.data]);
  const open = openRef(batches);
  // 결재 · 반영이 진행되는 동안 다시 읽고(켜 두기만 한 탭이 세션을 잇지 않게 쓰고 있을 때만), 끝나면 지금 판 · 사전이 바뀐다
  const running = !!open || batches.some((b) => isApplying(b.apply));
  const wasRunning = useRef(false);
  useEffect(() => {
    if (wasRunning.current && !running) void qc.invalidateQueries({ queryKey: ['dict'] });
    wasRunning.current = running;
    if (!running) return;
    const t = setInterval(() => {
      if (isActive()) void qc.invalidateQueries({ queryKey: listKey }, { cancelRefetch: false });
    }, OPEN_POLL_MS);
    return () => clearInterval(t);
  }, [running, qc, listKey]);

  /* ---- 지금 다루는 묶음 — 이 화면에서 올린 것, 없으면 신청 전에 남겨 둔 내 묶음 ---- */
  const [localId, setLocalId] = useState<string | null>(null);
  const id = localId ?? batches.find((b) => b.mine && (b.status === 'reading' || b.status === 'ready'))?.id ?? null;
  const bq = useQuery<CommonBatch, ListError>({
    queryKey: batchKey(id ?? ''),
    enabled: !!id,
    retry: false,
    queryFn: async ({ signal }) => unwrap(await port.get(id!, signal)),
    placeholderData: () => batches.find((b) => b.id === id),
    refetchInterval: (q) => (q.state.data?.status === 'reading' ? READ_POLL_MS : false),
  });
  const gone = bq.error?.status === 404 || bq.data?.status === 'discarded' || bq.data?.status === 'submitted';
  const batch = id && !gone ? (bq.data ?? null) : null;
  useEffect(() => {
    if (!gone) return;
    setLocalId(null);
    void qc.invalidateQueries({ queryKey: listKey });
  }, [gone, qc, listKey]);
  const ready = batch?.status === 'ready' ? batch : null;

  /* ---- 칸 ---- */
  const [round, setRound] = useState<string | null>(null);
  const [why, setWhy] = useState('');
  const [fG, setFG] = useState<CommonChange | ''>('');
  const [fK, setFK] = useState<CommonKind | ''>('');
  const [page, setPage] = useState<Array<string | null>>([null]);
  /** 서버가 신청을 막은 항목(고르기를 바꾸면 지운다) */
  const [blocked, setBlocked] = useState<{ n: number; items: string[] } | null>(null);
  /** 올리지 못한 파일의 판(이미 현재 판 · 앞선 판) */
  const [badVer, setBadVer] = useState<string | null>(null);
  const [badName, setBadName] = useState<string | null>(null);
  /** 이름에서 판을 읽지 못해 판 표기를 묻는 파일 */
  const [asking, setAsking] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const cur = o.current ? { ver: o.current.ver, round: o.current.round } : null;
  const roundN = round === null ? (cur?.round ?? 0) + 1 : Number(round);
  const setFilter = (g: CommonChange | '', k: CommonKind | '') => {
    setFG(g);
    setFK(k);
    setPage([null]);
  };

  /* ---- 행 ---- */
  const cursor = page[page.length - 1] ?? null;
  const rowsOf = (f: RowFilter, at: string | null, limit: number, on = true) => ({
    queryKey: [...rowsKey(id ?? ''), f, at, limit],
    enabled: !!ready && on,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }: { signal: AbortSignal }) => unwrap(await port.rows(id!, f, at, limit, signal)),
  });
  const rows = useQuery<Page<CommonRow>, ListError>({ ...rowsOf({ ...(fG ? { change: fG } : {}), ...(fK ? { kind: fK } : {}) }, cursor, ROWS_PAGE), placeholderData: (p) => p });
  // 걸러 보는 목록이 여러 쪽이면 다른 쪽에 고르지 않은 항목이 있는지 따로 묻는다(F-1224) — 막힌 항목은 고를 수 없으니 세지 않고, 다 보지 못하면 ‘남음’
  const paged = !!(fG || fK) && (page.length > 1 || !!rows.data?.nextCursor);
  // F-1244: 고를 수 없는(막힌) 항목이 한 쪽(200건)을 넘을 수 있어, 막히지 않은 고르지 않은 항목이 나오거나 끝날 때까지 다음 쪽을 이어 묻는다(UNPICKED_PAGES 쪽까지 — 넘으면 ‘남음’)
  const unpickedF: RowFilter = { ...(fG ? { change: fG } : {}), ...(fK ? { kind: fK } : {}), picked: false };
  const unpicked = useQuery<boolean, ListError>({
    ...rowsOf(unpickedF, null, UNPICKED_PAGE, paged),
    queryFn: async ({ signal }: { signal: AbortSignal }) => {
      let at: string | null = null;
      for (let i = 0; i < UNPICKED_PAGES; i += 1) {
        const p: Page<CommonRow> = unwrap(await port.rows(id!, unpickedF, at, UNPICKED_PAGE, signal));
        if (!p.items.every(isBlocked)) return true;
        if (!p.nextCursor) return false;
        at = p.nextCursor;
      }
      return true;
    },
  });
  const restUnpicked = paged && unpicked.data !== false;
  const blockRows = useQuery<Page<CommonRow>, ListError>(rowsOf({ level: 'block' }, null, ISSUE_ROWS, !!ready?.counts?.block));
  const warnRows = useQuery<Page<CommonRow>, ListError>(rowsOf({ level: 'warn' }, null, ISSUE_ROWS, !!ready?.counts?.warn));

  /* ---- 요청 ---- */
  /** 실패 안내 — 로그인이 끊겼으면 로그인으로, 계정 바뀜은 셸이 알린다 */
  const fail = (head: string, r: Failed) => {
    if (actorRefused(r)) return;
    if (r.status === 401 || isPwChangeOnly(r.status, r.error)) {
      const to = authRedirect(r.status, r.error, o.here);
      if (to) void nav(to.to, { replace: true, state: to.state });
      return;
    }
    toast(failureSentence(head, r.error), 'danger');
  };
  const reload = useCallback(
    async (bid: string) => {
      await Promise.all([qc.invalidateQueries({ queryKey: batchKey(bid) }), qc.invalidateQueries({ queryKey: rowsKey(bid) }), qc.invalidateQueries({ queryKey: listKey })]);
    },
    [qc, batchKey, rowsKey, listKey],
  );
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  /** 실패한 쓰기 수 — 줄 서 있던 신청이 그사이 실패가 있었는지 본다 */
  const failed = useRef(0);
  /** 앞 요청이 끝난 뒤 그때의 rev로 보낸다. 기다리는 동안 계정이 바뀌었으면 보내지 않고 null */
  const inOrder = <T,>(run: () => Promise<T>): Promise<T | null> => {
    const same = pinIdentity();
    const go = async () => {
      if (!same()) return null;
      try {
        return await run();
      } catch (e) {
        failed.current += 1;
        throw e;
      }
    };
    const p = chain.current.then(go, go);
    chain.current = p.catch(() => undefined);
    return p;
  };
  /** 쓰기가 실패한 뒤 다시 읽는다. 실패는 다 읽은 다음에 센다 — 읽는 동안 누른 신청도 걸리게 */
  const afterFail = async (bid: string) => {
    try {
      await reload(bid);
    } finally {
      failed.current += 1;
    }
  };
  const revOf = (bid: string) => qc.getQueryData<CommonBatch>(batchKey(bid))?.rev ?? batch?.rev ?? 0;
  const take = (b: CommonBatch) => {
    // 늦게 온 조회 응답이 새 rev를 덮지 않게 끊는다
    void qc.cancelQueries({ queryKey: batchKey(b.id) });
    qc.setQueryData(batchKey(b.id), b);
  };

  /* 고르기 — 누르는 즉시 보이고(opt), 줄이 모두 끝나면 서버 값으로 */
  const [opt, setOpt] = useState<Record<string, boolean>>({});
  const waiting = useRef(0);
  const pick = (body: PickBody, keys: readonly string[]) => {
    // 거부한 현재 · 앞선 판 파일을 보이는 동안 앞 비교의 고르기는 막는다(BH-std-common-028 · TP4003-01)
    if (!ready || badName) return;
    const bid = ready.id;
    setBlocked(null);
    setOpt((m) => ({ ...m, ...Object.fromEntries(keys.map((k) => [k, body.picked])) }));
    waiting.current += 1;
    const same = pinIdentity();
    void inOrder(async () => {
      const r = await port.pick(bid, revOf(bid), body);
      if (!same()) return;
      if (r.ok) {
        take(r.data);
        await qc.invalidateQueries({ queryKey: rowsKey(bid) });
      } else {
        await afterFail(bid);
        if (!same()) return;
        if (r.error.code === 'CONFLICT_STALE_REVISION' || r.error.code === 'CONFLICT_STATE') toast(STALE_REV_TEXT, 'danger');
        else fail('고르지 못했습니다', r);
      }
    }).finally(() => {
      waiting.current -= 1;
      if (!waiting.current) setOpt({});
    });
  };

  /* 원본 올리기 */
  const uploadIdem = useIdempotency();
  /** 응답을 받지 못해 결과를 모르는 올리기 */
  const lost = useRef<{ sig: string; again: boolean } | null>(null);
  /** 방금 올린 묶음 — 읽기가 끝나면 한 번 알린다 */
  const watch = useRef<{ id: string; again: boolean; prev?: string | null } | null>(null);
  const block = uploadBlock({ ver: badVer, current: cur, open: openIn(open), curDoc: o.current?.docId ?? null });
  // [원본 파일 고르기]를 흐리는 것은 진행 중인 공통표준 신청뿐 — 역할과 상관없이(T-P4-010 수정 1 TP4010-02). 현재 · 앞선 판 파일은 고르기를 막지 않는다(F-1263 — 더 새 판을 다시 고른다)
  const pickWhy = pickBlock(openIn(open));
  /** 현재 · 앞선 판이라 올리지 않은 파일 — 경고 · ‘✕ 판 표기’ 줄 · 같은 문구 알림(BH-std-common-028) */
  const refuse = (name: string, ver: string) => {
    setBadVer(ver);
    setBadName(name);
    const m = uploadBlock({ ver, current: cur, open: null, curDoc: o.current?.docId ?? null });
    toast(`${name} — ${m?.msg ?? `공통표준 ${ver}는 이미 현재 판이거나 앞선 판입니다`}`, 'danger');
  };
  const upload = async (file: File, ver: string) => {
    if (busy) return;
    const same = pinIdentity();
    setAsking(null);
    const deny = uploadBlock({ ver, current: cur, open: openIn(open) });
    if (deny) return deny.kind === 'done' ? refuse(file.name, ver) : setBadVer(null);
    setBadVer(null);
    // 앞서 고른 파일(올린 묶음 또는 올리지 않은 현재 · 앞선 판 파일) — 다른 파일을 다시 고르면 ‘판 비교를 새로 만들었습니다’
    const prevName = batch?.fileName ?? badName;
    setBusy(true);
    try {
      const sig = JSON.stringify([file.name, file.size, file.lastModified, ver]);
      // 결과를 모르던 올리기를 같은 파일로 다시 — 지금 보이는 묶음은 그때 만들어진 것일 수 있어 취소하지 않는다. 같은 키라 서버가 그 묶음을 돌려준다(F-1224)
      const retry = lost.current?.sig === sig ? lost.current : null;
      const again = retry ? retry.again : !!batch || !!badName;
      if (batch && !retry) {
        const d = await inOrder(() => port.discard(batch.id, revOf(batch.id)));
        // 취소를 기다리는 사이 계정이 바뀌었으면 앞 계정의 파일을 새 계정으로 올리지 않는다
        if (!d || !same()) return;
        if (!d.ok) {
          await reload(batch.id);
          if (!same()) return;
          return d.error.code === 'CONFLICT_STALE_REVISION' ? toast(STALE_REV_TEXT, 'danger') : fail('앞에 올린 원본을 취소하지 못했습니다', d);
        }
      }
      const r = await port.upload(file, ver, uploadIdem.key(sig));
      uploadIdem.settle(r);
      if (!same()) return;
      lost.current = idemOutcome(r) === 'unclear' ? { sig, again } : null;
      setPage([null]);
      setBlocked(null);
      if (!r.ok) {
        setLocalId(null);
        void qc.invalidateQueries({ queryKey: listKey });
        const why = (r.error.detail as { reason?: unknown } | undefined)?.reason;
        if (r.error.code === 'CONFLICT_STATE' && (why === 'open' || why === 'done')) {
          void qc.invalidateQueries({ queryKey: ['dict', 'editions'] });
          if (why === 'done') return refuse(file.name, ver);
          return toast(OPEN_TEXT, 'danger');
        }
        return fail('올리지 못했습니다', r);
      }
      watch.current = { id: r.data.id, again, prev: prevName };
      setBadName(null);
      qc.setQueryData(batchKey(r.data.id), r.data);
      setLocalId(r.data.id);
      void qc.invalidateQueries({ queryKey: listKey });
    } finally {
      setBusy(false);
    }
  };
  const takeFile = (file: File) => {
    if (!/\.xlsx$/i.test(file.name)) return toast('올리지 않았습니다. 엑셀(.xlsx) 파일만 올릴 수 있습니다. 행정안전부가 배포한 엑셀을 고르세요', 'danger');
    if (file.size > COMMON_LIMITS.fileBytes) return toast('올리지 않았습니다. 파일이 20MB를 넘었습니다. 파일을 확인하세요', 'danger');
    const ver = verOfFile(file.name);
    setBadVer(null);
    if (!ver) return setAsking(file);
    void upload(file, ver);
  };
  useEffect(() => {
    const w = watch.current;
    if (!w || !batch || batch.id !== w.id || batch.status === 'reading') return;
    watch.current = null;
    if (batch.status !== 'ready') return;
    // 다른 파일을 다시 고름(예: 현재 판 파일 뒤 더 새 판 — F-1263) · 같은 파일을 다시 읽음 · 처음 고름
    if (w.again && w.prev && w.prev !== batch.fileName) toast(`${batch.fileName} — 머리글 검사 통과 · 판 비교를 새로 만들었습니다`, 'success');
    else toast(w.again ? '원본을 다시 읽었습니다 — 고른 항목을 처음 상태로 되돌렸습니다' : `${batch.fileName} — 머리글 검사 통과 · 판 비교를 만들었습니다`, 'success');
  }, [batch, toast]);

  /* 코드값 보완 — 비교가 만들어지면(ready) 차례로 보낸다. 다시 올리면 새 묶음에 다시 보낸다 */
  const sent = useRef(new Map<string, { batch: string; s: Supplement }>());
  const [suppFail, setSuppFail] = useState<ReadonlyArray<{ id: string; name: string }>>([]);
  const readyId = ready && !ready.stale && o.canCommon && ready.mine ? ready.id : null;
  const sendSupp = (bid: string, s: Supplement) => {
    sent.current.set(s.id, { batch: bid, s });
    const same = pinIdentity();
    void inOrder(async () => {
      const r = await port.supplement(bid, revOf(bid), s.id, s.values);
      if (!same()) return;
      if (r.ok) {
        take(r.data);
        setSuppFail((xs) => xs.filter((x) => x.id !== s.id));
        await qc.invalidateQueries({ queryKey: rowsKey(bid) });
        return;
      }
      setSuppFail((xs) => [...xs.filter((x) => x.id !== s.id), { id: s.id, name: s.name }]);
      await afterFail(bid);
      if (!same()) return;
      if (r.error.code === 'CONFLICT_STALE_REVISION') toast(STALE_REV_TEXT, 'danger');
      else fail(`‘${s.name}’ 코드값 보완을 담지 못했습니다`, r);
    });
  };
  useEffect(() => {
    if (!readyId) return;
    for (const s of o.supps) {
      const x = sent.current.get(s.id);
      if (!x || x.batch !== readyId || x.s !== s) sendSupp(readyId, s);
    }
    // sendSupp는 그리기마다 새 함수 — 묶음 · 담은 보완이 바뀔 때만 보낸다
  }, [readyId, o.supps]);
  const resendSupps = () => {
    if (readyId) for (const s of o.supps) if (suppFail.some((x) => x.id === s.id)) sendSupp(readyId, s);
  };

  /* 충돌 검토 보고서 */
  const report = async () => {
    if (!ready) return;
    const same = pinIdentity();
    const r = await port.conflicts(ready.id);
    if (!same()) return;
    if (!r.ok) return fail('내려받지 못했습니다', r);
    saveBlob(r.data, r.fileName ?? `충돌검토_공통표준_${roundN}차_${ready.ver}.csv`);
    toast(`충돌 검토 보고서를 내려받았습니다 — ${(ready.counts?.block ?? 0) + (ready.counts?.warn ?? 0)}건`, 'success');
  };

  /* 신청 */
  const submitIdem = useIdempotency();
  // 거부한 파일을 보이는 동안(1단계 파일명 · ✕ 판 표기) 앞 비교로 신청하지 않는다 — 같은 경고 문구로 흐린다(BH-std-common-028 · TP4003-01)
  const refused = block?.kind === 'done' && badName ? { code: 'done' as const, text: block.msg } : null;
  const deny = !ready ? null : refused ?? submitBlock({ role: o.canCommon, ver: ready.ver, round: roundN, current: cur, open: openIn(open), picked: ready.picked, blocked: blocked?.n ?? 0, stale: ready.stale, why });
  const submit = async () => {
    if (!ready || busy) return;
    if (deny) {
      toast(deny.code === 'why' ? '신청 사유를 입력하세요' : deny.code === 'blocked' ? `검사에서 막힌 항목 ${blocked!.n}건 — 목록을 확인하세요` : deny.text, 'danger');
      document.getElementById(deny.code === 'round' ? 'nv-round' : 'nv-reason')?.focus();
      return;
    }
    const bid = ready.id;
    const body = { round: roundN, why: why.trim() };
    const same = pinIdentity();
    const failedBefore = failed.current;
    setBusy(true);
    try {
      // 앞에 줄 서 있던 쓰기가 실패했으면 사용자가 본 것과 다른 내용이라 보내지 않는다
      const r = await inOrder(async () => {
        if (failed.current !== failedBefore) return 'held';
        // 다른 탭에서 사용자가 바뀌었으면(같은 세션 쿠키) 보내지 않는다(BH-std-common-049)
        const who = await api.call('authGetMe', {});
        if (!who.ok || !same()) return who.ok ? null : { denied: who };
        if (who.data.id !== uid) return { switched: who.data };
        const sent = await port.submit(bid, revOf(bid), body, submitIdem.key(JSON.stringify([bid, revOf(bid), body])));
        submitIdem.settle(sent);
        return sent;
      });
      if (!r || !same()) return;
      if (r === 'held') return toast(HELD_TEXT, 'danger');
      if ('denied' in r && r.denied) return fail('신청하지 않았습니다', r.denied);
      if ('switched' in r) {
        toast(`다른 탭에서 사용자가 바뀌었습니다(지금 ${r.switched.name}) — 새로고침한 뒤 다시 처리하세요`, 'danger', [{ label: '새로고침', fn: () => window.location.reload() }]);
        // D-056 — 이전 계정의 원본 · 비교 · 사유를 바로 가리고(정체 전환 → 계정별 캐시 · 이 화면 상태를 비움), 셸의 세션 확인(나 다시 묻기)을 시작한다(TP3054-01)
        if (applyIdentity(qc, r.switched)) qc.setQueryData(ME_QUERY_KEY, r.switched);
        void qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
        return;
      }
      if (r.ok) {
        void qc.invalidateQueries({ queryKey: ['approvals'] });
        void qc.invalidateQueries({ queryKey: ['std'] });
        void nav(`/approvals?new=1&doc=${encodeURIComponent(r.data.docId)}`);
        return;
      }
      const e = r.error;
      const det = e.detail as { reason?: unknown; n?: unknown } | undefined;
      const items = submitProblems(e.detail);
      if (r.status === 400 && items.length) {
        const n = typeof det?.n === 'number' ? det.n : items.length;
        setBlocked({ n, items });
        return toast(`검사에서 막힌 항목 ${n}건 — 목록을 확인하세요`, 'danger');
      }
      if (r.status === 400 && e.field === 'round' && typeof det?.reason === 'string') return toast(det.reason, 'danger');
      if (r.status === 409 && !actorRefused(r)) {
        await Promise.all([reload(bid), qc.invalidateQueries({ queryKey: ['dict', 'editions'] })]);
        if (!same()) return;
        if (e.code === 'DICT_BATCH_CHANGED') return toast(`신청하지 않았습니다. ${STALE_TEXT}`, 'danger');
        if (e.code === 'CONFLICT_STALE_REVISION') return toast(STALE_REV_TEXT, 'danger');
        if (e.code === 'CONFLICT_DUPLICATE' && items.length) return toast(`다른 신청에서 신청 중인 항목이 있어 올리지 못했습니다: ${items.join(', ')}`, 'danger');
        if (det?.reason === 'open') return toast(OPEN_TEXT, 'danger');
        if (det?.reason === 'done') return toast(`공통표준 ${ready.ver}는 이미 현재 판이거나 앞선 판입니다`, 'danger');
        if (det?.reason === 'blocked') return toast(BLOCKED_TEXT, 'danger');
        if (det?.reason === 'empty') return toast('반영할 항목을 하나 이상 고르세요', 'danger');
      }
      fail('신청하지 않았습니다', r);
    } finally {
      setBusy(false);
    }
  };

  // 계정이 바뀌면 앞 계정이 고르던 파일 · 적던 사유 · 묶음을 남기지 않는다
  const epoch = useIdentityEpoch();
  const lastEpoch = useRef(epoch);
  useEffect(() => {
    if (lastEpoch.current === epoch) return;
    lastEpoch.current = epoch;
    watch.current = null;
    lost.current = null;
    sent.current.clear();
    setAsking(null);
    setLocalId(null);
    setWhy('');
    setRound(null);
    setBadVer(null);
    setBadName(null);
    setBlocked(null);
    setSuppFail([]);
  }, [epoch]);

  const counts = ready?.counts ?? null;
  return {
    port, list, batches, openDoc: open?.doc ?? null, openHidden: !!open && !open.doc, openApply: open?.batch.apply ?? null, batch, batchError: gone ? null : bq.error, ready, counts, total: counts ? counts.add + counts.change + counts.retire : null,
    block, pickWhy, bad: badVer && badName ? { name: badName, ver: badVer } : null, refused: !!refused, round: round ?? String(roundN), roundN, setRound, why, setWhy, fG, fK, setFilter, page, setPage, rows, restUnpicked, blockRows, warnRows, opt, pick, takeFile, upload, asking, setAsking, busy, blocked, deny, submit, report,
    suppFail: readyId ? suppFail : [], resendSupps,
  };
}
export type NewEdition = ReturnType<typeof useNewEdition>;
