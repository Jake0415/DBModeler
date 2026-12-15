/**
 * ① 수집 탭 — 원천 요약 · 3단계(추출 SQL 내려받기 → DBA 실행 · CSV 3개 → 파일 올리기 · 미리보기 · 판 저장).
 * 파일은 서버가 읽는다(dbcatCreatePreview — 엄격 UTF-8 → CP949, 막음/경고는 domain dbcatParse). 100MB를 넘으면 올리지 않는다(R-08).
 * 미리보기는 저장하지 않고 만든 원천 · 스키마에 묶인다(R-04) — 읽는 사이 원천이 바뀌면 버린다. 저장 직전 서버가 권한 · 원천 · 시스템을 다시 본다.
 */
import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { dbcatSizeBlock, dbcatSqlFileName } from '@neodb/domain';
import { useApi, useMeData } from '../../context';
import { newIdemKey } from '../../lib/idempotency';
import { checkUser, staleUserText, USER_UNKNOWN } from '../../session/userCheck';
import { ConfirmDialog } from '../../shell/ConfirmDialog';
import { Reason } from '../../shell/Reason';
import { useToast } from '../../shell/Toast';
import { saveBlob } from '../ddl/outputsPort';
import { Next, type OnFail } from './parts';
import { dbcatPort, type DbcatPreview, type DbcatSource } from './port';
import { snapsKey, sourcesKey, writeFailText } from './queries';
import { DDL_BADGE, DDL_NOTE_BODY, DDL_NOTE_HEAD, MIXED_TOAST, pickFiles } from './c3';
import { BLOCKED_FIRST, CONFIRM_RACE, NO_COLLECT, READ_RACE, diffText, fmtAt, kb, otherFilesToast, saveConfirm, saveToast, sqlToast, warnHead, warnLine } from './rules';

/** 미리보기 — 서버 미리보기(p) 또는 올리기 전에 막은 것(local). 원천 id · 스키마 지문에 묶인다 */
export interface Draft {
  srcId: string;
  sch: string;
  files: { name: string; size: number }[];
  p: DbcatPreview | null;
  local?: string;
  /** 엑셀 읽기 상태를 더 볼 수 없음(만료 · 권한 등) — 이유를 보이고 저장을 막는다(TP5205-03) */
  err?: string;
}

/** 엑셀 읽기 상태 조회 — 일시 실패(네트워크 · 5xx · 429)는 이만큼 연달아 다시 본 뒤 이유를 보인다 */
export const POLL_RETRY = 5;
export const PREVIEW_GONE = '미리보기가 만료됐거나 찾을 수 없습니다 — 파일을 다시 올리세요';
const transient = (status: number) => status === 0 || status === 429 || status >= 500;

export function CollectTab(props: {
  src: DbcatSource;
  why: string;
  canCollect: boolean;
  sysLocked: boolean;
  draft: Draft | null;
  setDraft: (d: Draft | null) => void;
  /** 올리기 요청 세대 — 상위(Body)가 가진다. 탭을 옮겨 이 탭이 다시 그려져도 이어진다(BH-037 · R-04) */
  seq: MutableRefObject<number>;
  onFail: OnFail;
  onSaved: (snapId: string) => void;
}) {
  const { src: s, why, draft, setDraft, seq, onFail } = props;
  const api = useApi();
  const me = useMeData();
  const toast = useToast();
  const qc = useQueryClient();
  const file = useRef<HTMLInputElement>(null);
  const latest = useRef({ s, draft, onFail });
  latest.current = { s, draft, onFail };
  const [confirm, setConfirm] = useState(false);
  const sch = s.schemas.join('|');
  const last = s.lastSnap;

  /** 쓰기 직전 — 다른 탭에서 사용자가 바뀌었으면 막는다(서버도 다시 판정) */
  const liveOk = async (): Promise<boolean> => {
    const who = await checkUser(api, me);
    if (who.kind === 'session') {
      onFail(who.status, who.error);
      return false;
    }
    if (who.kind === 'other') {
      toast(staleUserText(who.now), 'danger');
      return false;
    }
    if (who.kind === 'unknown') {
      toast(USER_UNKNOWN, 'danger');
      return false;
    }
    return true;
  };
  const fail = (action: string, r: { status: number; error: { code: string; message: string; detail?: unknown } }) => {
    if (onFail(r.status, r.error)) return;
    toast(writeFailText(action, r.status, r.error as never), 'danger');
  };

  const onSql = async () => {
    if (why) return void toast(why, 'info');
    if (!(await liveOk())) return;
    const r = await dbcatPort.dbcatGetExtractSql(api, s.id);
    if (!r.ok) return fail('추출 SQL 내려받기를', r);
    saveBlob(r.data, r.fileName ?? dbcatSqlFileName(s));
    toast(sqlToast(s.dbms), 'info');
  };
  const onPick = async () => {
    if (why) return void toast(why, 'info');
    if (!(await liveOk())) return;
    file.current?.click();
  };
  const onFiles = async (list: File[]) => {
    if (!list.length) return;
    // C3 §2-1: DDL과 CSV · 엑셀을 함께 고르면 읽지 않고 미리보기도 그대로(BH-db-catalog-060)
    const pick = pickFiles(list);
    if (pick.mixed) return void toast(MIXED_TOAST, 'danger');
    if (pick.other.length) toast(otherFilesToast(pick.other.map((f) => f.name)), 'info');
    const fs = pick.take;
    if (!fs.length) return;
    const n = ++seq.current;
    const sid = s.id;
    const meta = fs.map((f) => ({ name: f.name, size: f.size }));
    const block = dbcatSizeBlock(meta.reduce((a, f) => a + f.size, 0));
    if (block) return setDraft({ srcId: sid, sch, files: meta, p: null, local: block });
    setDraft({ srcId: sid, sch, files: meta, p: null });
    const r = await dbcatPort.dbcatCreatePreview(api, sid, fs, newIdemKey());
    if (n !== seq.current) {
      if (r.ok) void dbcatPort.dbcatDiscardPreview(api, r.data.id);
      return;
    }
    const now = latest.current.s;
    if (now.id !== sid || now.schemas.join('|') !== sch) {
      if (r.ok) void dbcatPort.dbcatDiscardPreview(api, r.data.id);
      toast(READ_RACE, 'info');
      return;
    }
    if (!r.ok) {
      setDraft(null);
      return fail('파일 올리기를', r);
    }
    setDraft({ srcId: sid, sch, files: meta, p: r.data });
  };
  // 엑셀은 서버(worker)가 읽는 동안 reading — 다 읽을 때까지 1초마다 다시 본다(reading → ready/failed).
  // 일시 실패(네트워크 · 5xx · 429)는 다시 보고, 만료(404) · 권한(403) 등은 이유를 보이고 멈춘다(TP5205-03)
  const reading = draft?.p?.status === 'reading' && !draft.err ? draft.p.id : null;
  useEffect(() => {
    if (!reading) return;
    let gone = false;
    let t: ReturnType<typeof setTimeout> | undefined;
    let misses = 0;
    const tick = () => {
      t = setTimeout(async () => {
        const r = await dbcatPort.dbcatGetPreview(api, reading);
        const d = latest.current.draft;
        if (gone || !d || d.p?.id !== reading) return;
        if (r.ok) {
          misses = 0;
          if (r.data.status === 'reading') return tick();
          return setDraft({ ...d, p: r.data });
        }
        if (latest.current.onFail(r.status, r.error)) return;
        if (transient(r.status) && ++misses < POLL_RETRY) return tick();
        setDraft({ ...d, err: r.status === 404 ? PREVIEW_GONE : writeFailText('미리보기 확인을', r.status, r.error as never) });
      }, 1000);
    };
    tick();
    return () => {
      gone = true;
      clearTimeout(t);
    };
  }, [reading, api, setDraft]);

  const onCancel = () => {
    seq.current++;
    if (draft?.p?.id) void dbcatPort.dbcatDiscardPreview(api, draft.p.id);
    setDraft(null);
  };
  const p = draft?.p ?? null;
  const ok = !!p && p.status === 'ready' && p.ok === true;
  // 읽는 중 = 서버가 아직 미리보기를 주지 않음(올리는 중) 또는 엑셀 reading — 상태 조회가 멈췄으면(err) 읽는 중이 아니다
  const busy = !!draft && !draft.err && !draft.local && (!p || p.status === 'reading');
  const saveWhy = why || (ok ? '' : draft?.err ? draft.err : busy ? '파일을 아직 읽는 중입니다 — 다 읽은 뒤 저장하세요' : BLOCKED_FIRST);
  const onSave = () => {
    if (saveWhy) return void toast(saveWhy, 'info');
    setConfirm(true);
  };
  const doSave = async () => {
    setConfirm(false);
    const d0 = draft;
    if (!d0?.p || latest.current.draft !== d0) return void toast(CONFIRM_RACE, 'danger');
    if (!(await liveOk())) return;
    const r = await dbcatPort.dbcatSaveSnapshot(api, s.id, { previewId: d0.p.id, fingerprint: d0.p.fingerprint }, newIdemKey());
    if (!r.ok) {
      if (r.error.code === 'DBCAT_PREVIEW_CHANGED') setDraft(null);
      return fail('판 저장을', r);
    }
    setDraft(null);
    void qc.invalidateQueries({ queryKey: sourcesKey(s.systemCode) });
    void qc.invalidateQueries({ queryKey: snapsKey(s.id) });
    props.onSaved(r.data.snapshot.id);
    toast(saveToast(r.data.snapshot.id, r.data.diff), 'success');
  };

  const dimAttr = (id: string, w: string) => (w ? { 'aria-disabled': true as const, 'aria-describedby': `${id}-why`, title: w } : {});
  const blocks = draft?.local ? [draft.local] : (p?.blocks ?? []);
  const warns = p?.warns ?? [];
  const blocked = blocks.length > 0;
  return (
    <>
      <div className="caption muted u-mt-12 u-mb-12">
        {s.env} · {s.dbms} · 스키마 {s.schemas.join(', ')} · 마지막 판{' '}
        {last ? (
          <>
            <span className="mono">{last.id}</span> ({fmtAt(last.collectedAt)})
          </>
        ) : (
          '없음'
        )}
      </div>
      {why && props.canCollect && !props.sysLocked && (
        <div className="banner warning u-mb-12">
          <div className="caption">{why}</div>
        </div>
      )}
      <div className="dc-steps">
        <div className="dc-step">
          <b>
            <span className="n">1</span>추출 SQL 내려받기
          </b>
          <div className="caption muted">이 원천의 DBMS · 스키마가 들어간 SQL입니다. 구조 정보만 읽습니다.</div>
          <button type="button" className={`btn sm u-mt-8${why ? ' dim' : ''}`} id="dc-sql" {...dimAttr('dc-sql', why)} onClick={() => void onSql()}>
            추출 SQL 내려받기
          </button>
          {why && <Reason id="dc-sql-why" text={why} />}
        </div>
        <div className="dc-step">
          <b>
            <span className="n">2</span>DBA가 실행해 CSV 3개로 저장
          </b>
          <div className="caption muted">SQL*Plus · SQL Developer · psql · DBeaver 등에서 실행하고 결과를 tables · columns · constraints CSV(UTF-8, 첫 줄 = 열 이름)로 저장합니다.</div>
        </div>
        <div className="dc-step">
          <b>
            <span className="n">3</span>파일 올리기 → 미리보기 → 판으로 저장
          </b>
          <div className="caption muted">세 파일을 함께 고르세요. 저장하기 전에 막는 문제와 경고를 보여 줍니다.</div>
          <div className="flex u-gap-8 u-mt-8">
            <button type="button" className={`btn sm${draft ? '' : ' primary'}${why ? ' dim' : ''}`} id="dc-pick" {...dimAttr('dc-pick', why)} onClick={() => void onPick()}>
              {draft ? '파일 다시 고르기' : '파일 고르기'}
            </button>
            {why && <Reason id="dc-pick-why" text={why} />}
          </div>
        </div>
      </div>
      {/* C3 §2 — DDL 파일 수집 안내(BH-db-catalog-056). 목업의 [예시 DDL로 채우기]는 목업 데모라 없다(BH-db-catalog-057 제외) */}
      <div className="caption muted u-mb-12" id="dc-ddlnote">
        <b>{DDL_NOTE_HEAD}</b>
        {DDL_NOTE_BODY}
      </div>
      <input
        ref={file}
        type="file"
        id="dc-file"
        accept=".csv,.xlsx,.sql,.ddl,text/csv"
        multiple
        hidden
        onChange={(e) => {
          const fs = [...(e.target.files ?? [])];
          e.target.value = '';
          void onFiles(fs);
        }}
      />
      {!props.canCollect && <div className="caption muted u-mb-12">수집(추출 SQL · 파일 올리기 · 판 저장)은 {NO_COLLECT}. 지금은 수집 이력과 테이블 · 컬럼을 볼 수 있습니다.</div>}
      {draft && (
        <div className="dc-box" id="dc-prev" aria-live="polite">
          <h3>
            미리보기 — 아직 저장하지 않았습니다
            {p?.method === 'ddl' && (
              <>
                {' '}
                <span className="badge b-info" id="dc-ddlbadge">
                  {DDL_BADGE}
                </span>
              </>
            )}
          </h3>
          <div className="caption muted">파일: {(p?.files ?? draft.files).map((f) => `${f.name} (${kb(f.size)})`).join(' · ')}</div>
          {draft.err ? (
            <div className="banner danger u-mt-8" role="alert">
              <div className="caption">
                <b>{draft.err}</b>
              </div>
            </div>
          ) : busy ? (
            <div className="caption muted u-mt-8" aria-busy="true">
              파일을 읽는 중입니다 — 다 읽으면 막는 문제와 경고를 보여 줍니다
            </div>
          ) : (
            <>
              {p?.counts && (
                <div className="dc-kv">
                  <span>
                    <b>{p.counts.t}</b>테이블
                  </span>
                  <span>
                    <b>{p.counts.c}</b>컬럼
                  </span>
                  <span>
                    <b>{p.counts.k}</b>제약
                  </span>
                  {!blocked && (p.diff ? <span className="caption">이전 판({p.prevSnapshotId}) 대비: {diffText(p.diff)}</span> : !p.prevSnapshotId ? <span className="caption">첫 판입니다</span> : null)}
                </div>
              )}
              {p?.status === 'failed' && !blocked && (
                <div className="banner danger u-mt-8">
                  <div className="caption">
                    <b>파일을 읽지 못했습니다 — 파일을 확인해 다시 올리세요</b>
                  </div>
                </div>
              )}
              {blocked && (
                <div className="banner danger u-mt-8">
                  <div className="caption">
                    <b>저장할 수 없습니다 — 막는 문제 {blocks.length}건</b>
                    <ul className="dc-list">
                      {blocks.map((b, i) => (
                        <li key={i}>{b}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
              {warns.length ? (
                <div className="banner warning u-mt-8">
                  <div className="caption">
                    <b>{warnHead(warns.length, blocked)}</b>
                    <ul className="dc-list">
                      {warns.map((w, i) => (
                        <li key={i}>
                          {warnLine(w)} — <span className="mono">{w.sample}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              ) : ok ? (
                <div className="caption muted u-mt-8">경고 없음</div>
              ) : null}
            </>
          )}
          <div className="flex u-gap-8 u-mt-12">
            <button type="button" className={`btn primary${saveWhy ? ' dim' : ''}`} id="dc-save" {...dimAttr('dc-save', saveWhy)} onClick={onSave}>
              판으로 저장
            </button>
            {saveWhy && <Reason id="dc-save-why" text={saveWhy} />}
            <button type="button" className="btn ghost" id="dc-cancel" onClick={onCancel}>
              취소
            </button>
          </div>
        </div>
      )}
      <Next />
      {confirm && p?.counts && (
        <ConfirmDialog title="판으로 저장" body={saveConfirm(p.counts, s.id, warns.length)} ok="판으로 저장" danger={false} onOk={() => void doSave()} onCancel={() => setConfirm(false)} />
      )}
    </>
  );
}
