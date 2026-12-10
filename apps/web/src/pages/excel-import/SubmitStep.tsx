/**
 * 사전 엑셀 일괄 6단계(신청) — 목업 docs/ux/mockups/excel-import.html data-step="6"(201 ~ 215줄) · drawSubmit(951줄).
 * 요약표 · 바구니 안내 · 자기 승인 안내 · 경고 확인 · 신청 사유 · 결재선 미리보기. [신청] · [바구니로 보내기]는 하단 바(페이지)가 그린다.
 * 자료: GET …/plan(결재 항목 · 막는 이유 · token) + 결과 행 전부(요약 목록 · 경고 행 · 바구니 변경 칸) — 둘 다 받아야 그린다.
 */
import { Fragment, useEffect, useState } from 'react';
import type { DictBatchKind } from '@neodb/domain';
import type { DictBatchPort } from './dictBatchPort';
import { ackText, finalStep, selfNote, type Summary, type SumRow } from './submitRules';
import type { DictBatch, DictBatchPlan, DictBatchRow } from './types';
import { Icon } from '../../shell/icons';

/** 문구 안 <b>…</b>만 굵게(HTML로 넣지 않음) */
export function Rich({ text }: { text: string }) {
  const parts = text.split(/<b>(.*?)<\/b>/g);
  return (
    <>
      {parts.map((p, i) => (i % 2 ? <b key={i}>{p}</b> : <Fragment key={i}>{p}</Fragment>))}
    </>
  );
}

/** 요약 목록 — 30개를 넘으면 ‘외 n행’과 [모두 보기] · [접기](목업은 전부 적음 — F-1072) */
function Names({ row }: { row: SumRow }) {
  const [open, setOpen] = useState(false);
  if (!row.all) return row.names;
  return (
    <>
      {open ? row.all : row.names}{' '}
      <button type="button" className="linkbtn" aria-expanded={open} aria-label={`${row.head} 목록 ${open ? '접기' : '모두 보기'}`} onClick={() => setOpen(!open)}>
        {open ? '접기' : '모두 보기'}
      </button>
    </>
  );
}

const CHUNK = 1000;
export interface SubmitData {
  plan: DictBatchPlan;
  rows: DictBatchRow[];
}
type Fail = { status: number; error: { code: string; message: string } };

/**
 * 6단계 자료 — on일 때 묶음(id · fixRev)마다 계획과 결과 행 전부(1000행씩 키셋)를 읽는다. 못 읽으면 onFail(공통 화면 · 토스트)하고 null.
 * key = 다시 읽기(다시 검증 뒤)
 */
export function useSubmitData(port: DictBatchPort, batch: DictBatch | null, on: boolean, key: number, onFail: (f: Fail) => void): SubmitData | null {
  const [data, setData] = useState<{ sig: string; d: SubmitData } | null>(null);
  const sig = batch ? `${batch.id}:${batch.fixRev}:${key}` : '';
  useEffect(() => {
    if (!on || !batch || data?.sig === sig) return;
    let live = true;
    void (async () => {
      const p = await port.plan(batch.id);
      if (!live) return;
      if (!p.ok) return onFail(p);
      const rows: DictBatchRow[] = [];
      let cursor: string | null = null;
      for (;;) {
        const r = await port.rowsPage(batch.id, cursor, CHUNK);
        if (!live) return;
        if (!r.ok) return onFail(r);
        rows.push(...r.data.items);
        cursor = r.data.nextCursor;
        if (!cursor) break;
      }
      setData({ sig, d: { plan: p.data, rows } });
    })();
    return () => {
      live = false;
    };
    // onFail은 그리기마다 새 함수 — 읽기를 다시 시작하지 않는다(묶음 · 다시 읽기 키가 바뀔 때만)
  }, [on, sig, port]);
  return data && data.sig === sig ? data.d : null;
}

export interface SubmitViewProps {
  kind: DictBatchKind;
  sum: Summary;
  /** DA 역할(appr.da)이 있으면 자기 승인 안내 · 결재 정책의 자기 승인(못 읽으면 null) */
  isDa: boolean;
  selfAppr: boolean | null;
  /** 기관 설정 사전 최종 승인(결재선 미리보기 — 못 읽으면 null) */
  final: boolean | null;
  why: string;
  onWhy: (v: string) => void;
  ack: boolean;
  onAck: (v: boolean) => void;
  /** 사유 칸이 비었음(aria-invalid) */
  whyBad: boolean;
}

export function SubmitView(p: SubmitViewProps) {
  const fin = finalStep(p.final);
  return (
    <>
      <table className="tbl" id="sum6" style={{ border: '1px solid var(--border)' }}>
        <tbody>
          {p.sum.rows.map((r) => (
            <tr key={r.k}>
              <td>
                {r.k === 'sub' ? (
                  <>
                    <b>{r.head}</b> {r.tail}
                  </>
                ) : (
                  r.head
                )}
                {r.note ? (
                  <>
                    {' '}
                    <div className="sum6-sub">{r.note}</div>
                  </>
                ) : null}
              </td>
              <td className="num mono">
                {r.k === 'sub' ? (
                  <>
                    <b>{r.n}</b>
                    {p.kind === 'code' ? '행' : ''}
                  </>
                ) : (
                  r.n
                )}
              </td>
              <td className="caption">
                <Names row={r} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="banner u-mt-12" id="basket-cap">
        <Icon name="basket" />
        <div className="grow">
          <b>[바구니로 보내기]</b>는 신청할 행을 내 바구니에 담습니다. 사전 화면에서 손으로 고른 항목(새 단어·용어 변경 등)과 <b>한 신청</b>으로 묶어 올릴 때 쓰세요. 바로 [신청]하면 이 파일의 행만 따로 신청됩니다. 바구니에 같은 항목이 이미 있으면 건너뜁니다.
        </div>
      </div>
      {p.isDa ? (
        <div className="banner violet u-mt-12" id="selfnote">
          {/* 목업 data-ic=flag — 화면 아이콘 모음에 flag가 없어 info(shell/icons는 이 작업 범위 밖) */}
          <Icon name="info" />
          <div>
            <Rich text={selfNote(p.selfAppr)} />
          </div>
        </div>
      ) : null}
      {p.sum.warn.length ? (
        <label className="flex caption u-mt-12" id="ack6-w">
          <input type="checkbox" id="ack6" checked={p.ack} onChange={(e) => p.onAck(e.currentTarget.checked)} /> <span id="ack6-t">{ackText(p.kind, p.sum.warn)}</span>
        </label>
      ) : null}
      <div className="field u-mt-16">
        <label htmlFor="why6">
          신청 사유 * <span className="faint">1~1,000자</span>
        </label>
        <textarea className="input" id="why6" rows={3} maxLength={1000} value={p.why} aria-invalid={p.whyBad ? 'true' : 'false'} onChange={(e) => p.onWhy(e.currentTarget.value)} />
      </div>
      <div className="section-t">결재선</div>
      <ol className="approval-line h" aria-label="결재선 미리보기">
        <li className="al-step cur" aria-current="step">
          <span className="pt" />
          <div className="al-t">
            <span className="sr-only">지금: </span>
            <b>신청</b>
            <div className="caption muted">나 · 지금</div>
          </div>
        </li>
        <li className="al-step">
          <span className="pt" />
          <div className="al-t">
            <span className="sr-only">다음: </span>
            <b>DA 승인</b>
            <div className="caption muted">필수</div>
          </div>
        </li>
        <li className={`al-step${fin.skip ? ' skip' : ''}`} id="x-final">
          <span className="pt" />
          <div className="al-t">
            <span className="sr-only">그다음: </span>
            <b>{fin.name}</b>
            <div className="caption muted">{fin.cap}</div>
          </div>
        </li>
      </ol>
    </>
  );
}
