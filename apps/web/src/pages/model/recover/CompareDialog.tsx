/**
 * 비교 창 한 부품(T-P2-406r — 보관본 3자 비교 506 · 524 와 시점 비교 520 ~ 522가 같은 부품 · 목업 recCompare 2304 ~ · cpCompare 2532 ~).
 * 행 선택은 pickRows(종속 규칙) 하나 — 체크할 때마다 다시 맞추고 이유(‘○○에 딸림 — 함께 남김’ 등)를 창 안에 보인다.
 * 편집할 수 없으면 체크 칸 · 적용 버튼 없이 비교만. Esc = 닫기, 닫히면 연 곳으로 초점.
 */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { defaultKeys, pickRows, type Picked, type Row } from './compare';

export const KIND_LABEL: Record<Row['kind'], string> = { E: '엔터티', A: '속성', R: '관계', P: '배치', M: '메모', V: '보기' };
const FIELD: Record<string, string> = { name: '이름', phys: '물리명', desc: '설명', type: '타입', len: '길이', scale: '소수점', pk: 'PK', nn: '필수', dom: '도메인', fk: 'FK', kind: '관계 종류', card: '카디널리티', opt: '선택성', text: '본문', x: '위치', y: '위치', ref: '참조', imp: '가져오기 표시' };

/** 행의 요약 — 시점 비교는 되살아남 · 지운 항목으로 · 값 되돌림 */
export function rowDetail(r: Row, mode: 'recover' | 'history'): string {
  if (r.op === 'add') return mode === 'history' ? '되살아남' : '새로 만듦';
  if (r.op === 'del') {
    const head = mode === 'history' ? '지운 항목으로' : '지움';
    return r.guard.length ? `${head} — 동료가 새로 이은 관계 ${r.guard.map((g) => `‘${g}’`).join(' · ')}도 함께 지워집니다` : head;
  }
  const f = [...new Set(r.fields.map((k) => FIELD[k] ?? k))].join(' · ');
  const head = mode === 'history' ? (r.cover ? '시점 값으로 덮기' : '값 되돌림') : '값 바꿈';
  return `${head}${f ? ` — ${f}` : ''}${r.both && r.nowName ? ` (서버: ${r.nowName})` : ''}`;
}

export interface CompareDialogProps {
  title: string;
  intro: ReactNode;
  rows: readonly Row[];
  mode: 'recover' | 'history';
  /** 고를 수 있나(편집 가능) — 아니면 비교만 */
  editable: boolean;
  okLabel: string;
  emptyText: string;
  /** 고른 키로 실행 — 실패 문구를 돌려주면 창에 남는다(null = 성공, 창 닫음) */
  onApply(keys: string[], lone: string[]): Promise<string | null> | string | null;
  onClose(): void;
  /** 바닥 왼쪽 버튼(전체 되돌리기… · 보관본 버리기) */
  extra?: ReactNode;
  /** 처음 보일 안내(다시 대조해 선택을 풀었을 때 등) */
  note?: string;
  /** 처음 선택(다시 대조해 그린 창 — reconcilePick 결과 keys + lone 그대로, TP2406r-R1-03 · R2-02). 없으면 기본 선택 */
  initial?: Picked | null;
  /** 할 역할은 있지만 지금 못 하는 이유(BH-model-523) — 있으면 적용 버튼을 흐리게 + aria-disabled + 이유로 보인다(목업 cpCompare cp-why) */
  why?: string | null;
  /** 체크 맞추기 — 없으면 pickRows. 시점 비교는 서버와 같은 checkpointPick(T-P2-406r2 · D-053 ③) */
  pick?(keys: string[], lone: string[]): { keys: string[]; notes: Record<string, string> };
  /** 체크 상태가 바뀔 때마다(처음 포함) — 시점 비교의 전체 되돌리기 재비교가 이전 체크를 잇는 데 쓴다 */
  onPick?(keys: string[], lone: string[]): void;
}

/** 기본 해제 배지 — 시점 비교는 ‘남이 바꿈 · 이름’ · ‘보관된 값이 더 나중’, 복구 비교는 ‘양쪽 다 바뀜’ */
const bothLabel = (r: Row): string => (r.by?.length ? ` 남이 바꿈 · ${r.by.join(', ')}` : r.keep ? ' 보관된 값이 더 나중' : ' 양쪽 다 바뀜');

export function CompareDialog(p: CompareDialogProps) {
  const ok0 = useMemo(() => (p.initial ? p.initial.keys : defaultKeys(p.rows)), [p.rows]);
  const [keys, setKeys] = useState<string[]>(ok0);
  const [lone, setLone] = useState<string[]>(p.initial?.lone ?? []);
  const [msg, setMsg] = useState(p.note ?? '');
  const [busy, setBusy] = useState(false);
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    first.current?.focus();
    return () => {
      if (back?.isConnected) back.focus();
    };
  }, []);
  const on = new Set(keys);
  useEffect(() => {
    p.onPick?.(keys, lone);
  }, [keys, lone]);
  const pickOf = (want: string[], ln: string[]) => (p.pick ? p.pick(want, ln) : pickRows(p.rows, want, { lone: ln }));
  const toggle = (r: Row, v: boolean) => {
    const want = v ? [...keys, r.key] : keys.filter((k) => k !== r.key);
    const nextLone = r.kind === 'R' && r.op === 'del' ? (v ? [...lone, r.key] : lone.filter((k) => k !== r.key)) : lone;
    const res = pickOf(want, nextLone);
    setLone(nextLone);
    setKeys(res.keys);
    const note = res.notes[r.key] ?? Object.values(res.notes)[0] ?? '';
    setMsg(note);
  };
  const all = (v: boolean) => {
    const res = pickOf(v ? p.rows.map((r) => r.key) : [], []);
    setKeys(res.keys);
    setMsg('');
  };
  const run = async () => {
    if (busy) return;
    if (!keys.length) return setMsg(p.mode === 'history' ? '되돌릴 항목을 고르세요' : '옮길 항목을 고르세요');
    setBusy(true);
    try {
      const r = await p.onApply(keys, lone);
      if (r) setMsg(r);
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
  const canPick = p.editable && p.rows.length > 0;
  return (
    <div className="overlay open" role="dialog" aria-modal="true" aria-labelledby="rc-t" onKeyDown={onKey}>
      <div className="modal xwide">
        <div className="m-head">
          <h3 id="rc-t">{p.title}</h3>
        </div>
        <div className="m-body">
          <div className="caption muted u-mb-8">{p.intro}</div>
          {p.rows.length ? (
            <div className="dt-wrap">
              <table className="tbl box" id="rc-rows">
                <thead>
                  <tr>
                    <th>{canPick && <input type="checkbox" id="rc-all" aria-label="모두 고르기" checked={keys.length === p.rows.length} onChange={(e) => all(e.target.checked)} />}</th>
                    <th>구분</th>
                    <th>항목</th>
                    <th>{p.mode === 'history' ? '그 시점으로 되돌리면' : '보관본이 바꾼 것'}</th>
                  </tr>
                </thead>
                <tbody>
                  {p.rows.map((r) => (
                    <tr key={r.key} className={r.of.length ? 'dep' : undefined} data-key={r.key}>
                      <td>
                        {canPick && (
                          <input type="checkbox" data-rc={r.key} checked={on.has(r.key)} disabled={r.dead} aria-label={`${r.name} ${p.mode === 'history' ? '되돌리기' : '옮기기'}${r.dead ? ' (옮길 곳 없음)' : ''}`} onChange={(e) => toggle(r, e.target.checked)} />
                        )}
                      </td>
                      <td>
                        <span className={`badge${r.op === 'del' ? ' b-danger' : r.op === 'add' ? ' b-info' : ''}`}>
                          {KIND_LABEL[r.kind]}
                          {r.kind === 'E' && r.op === 'del' ? ' 삭제' : ''}
                        </span>
                        {r.both && <span className="badge b-warning">{bothLabel(r)}</span>}
                        {r.dead && <span className="badge"> 대상 없음</span>}
                      </td>
                      <td>{r.name}</td>
                      <td className="caption">{rowDetail(r, p.mode)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="banner success">
              <div className="grow">{p.emptyText}</div>
            </div>
          )}
          <div className="caption u-mt-8" id="rc-msg" role="status" aria-live="polite">
            {msg}
          </div>
        </div>
        <div className="m-foot">
          <button type="button" className="btn" id="rc-no" ref={first} onClick={p.onClose}>
            닫기 (Esc)
          </button>
          <span className="grow" />
          {p.extra}
          {canPick && (
            <button type="button" className="btn primary" id="rc-ok" aria-disabled={busy || undefined} onClick={() => void run()}>
              {p.okLabel}
            </button>
          )}
          {!p.editable && p.why && p.rows.length > 0 && (
            <>
              <span className="sr-only" id="rc-why">
                {p.why}
              </span>
              <button type="button" className="btn primary disabled" id="rc-ok" aria-disabled="true" aria-describedby="rc-why" onClick={() => setMsg(p.why!)}>
                {p.okLabel}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
