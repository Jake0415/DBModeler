/** 규칙 표(사전 항목 · 모델 이름) — 요약 행과 펼친 편집기(목업 rules.html sumCells · editor) */
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { POLICY_LEVELS, POLICY_LIMITS, POLICY_RULE_FIELDS, defaultPolicyBody, type FieldRule, type PolicyBody, type PolicyRuleKind, type RuleLevel } from '@neodb/domain';
import { POL_FIELD_NAME, POL_KIND_NAME, POL_LVL_NAME, policyRule, ruleCharsText, ruleExtraText, type PolicyConflict } from '@neodb/rules';
import { Icon } from '../../shell/icons';
import { useToast } from '../../shell/Toast';
import * as V from './rulesView';

const BADGE: Readonly<Record<RuleLevel, string>> = { block: 'badge b-danger', warn: 'badge b-warning', off: 'badge' };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const DEF = defaultPolicyBody();

export interface RuleTableProps {
  id: string;
  kinds: readonly PolicyRuleKind[];
  base: { ver: number; body: PolicyBody };
  draft: PolicyBody;
  conflicts: readonly PolicyConflict[];
  edit: boolean;
  /** [제안]을 보일까 — 고칠 수 없는 사람이 지금 기준을 볼 때 */
  canPropose: boolean;
  onlyDiff: boolean;
  open: ReadonlySet<string>;
  hl: string | null;
  onToggle(id: string): void;
  onRule(k: PolicyRuleKind, f: string, next: FieldRule): void;
  onPropose(k: PolicyRuleKind, f: string): void;
}

export function RuleTable(p: RuleTableProps) {
  const rows = p.kinds.flatMap((k) => POLICY_RULE_FIELDS[k].map((f: string) => ({ k, f }))).filter(({ k, f }) => !p.onlyDiff || !same(policyRule(DEF, k, f), policyRule(p.draft, k, f)));
  return (
    <table className="tbl box set-tbl pol-tbl" id={p.id}>
      <colgroup>
        {['c-f', 'c-r', 'c-m', '', 'c-x', 'c-l', 'c-a'].map((c, i) => (
          <col key={i} className={c || undefined} />
        ))}
      </colgroup>
      <thead>
        <tr>
          <th>필드</th>
          <th className="c-r">필수</th>
          <th>최대 길이</th>
          <th>허용 문자</th>
          <th>기타 조건</th>
          <th>위반 시</th>
          <th className="act">
            <span className="sr-only">수정</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ k, f }) => (
          <Row key={V.rowId(k, f)} p={p} k={k} f={f} />
        ))}
        {rows.length ? null : (
          <tr>
            <td colSpan={7} className="caption muted">
              변경된 항목이 없습니다.
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );
}

function Row({ p, k, f }: { p: RuleTableProps; k: PolicyRuleKind; f: string }) {
  const id = V.rowId(k, f), r = policyRule(p.draft, k, f)!, name = POL_FIELD_NAME[k][f]!;
  const chg = !same(policyRule(p.base.body, k, f), r);
  const cf = p.conflicts.filter((c) => c.k === k && c.f === f);
  const hard = cf.some((c) => c.lvl === 'block');
  const on = p.open.has(id) && p.edit;
  return (
    <>
      <tr className={`sum${chg ? ' chg' : ''}${p.hl === id ? ' hl' : ''}`} id={`row-${id}`}>
        <td>
          <span className="fcell">
            <span className="fn" title={name}>
              {name}
            </span>
            {chg ? <span className="badge b-info">변경</span> : null}
            {cf.length ? (
              <span className={hard ? 'badge b-danger' : 'badge b-warning'} title={cf.map((c) => c.msg).join(' / ')}>
                {hard ? '충돌' : '확인'}
              </span>
            ) : null}
          </span>
        </td>
        <td className="c-r">
          {V.REQUIRED[k].includes(f) ? (
            <>
              <Icon name="check" />
              <span className="sr-only">필수</span>
            </>
          ) : null}
        </td>
        <td>{r.max ? <span className="mono">{r.max}자</span> : <span className="muted">제한 없음</span>}</td>
        <td title={ruleCharsText(r)}>{ruleCharsText(r)}</td>
        <td className="caption" title={ruleExtraText(r)}>
          {ruleExtraText(r)}
        </td>
        <td>
          <span className={BADGE[r.lvl]}>{POL_LVL_NAME[r.lvl]}</span>
        </td>
        <td className="act">
          {p.edit ? (
            <button type="button" className="btn sm" data-tog={id} aria-expanded={on} aria-controls={`ex-${id}`} aria-label={`${name} ${on ? '닫기' : '수정'}`} onClick={() => p.onToggle(id)}>
              {on ? '닫기' : '수정'}
            </button>
          ) : p.canPropose ? (
            <button type="button" className="btn sm ghost" data-prop={id} aria-label={`${name} 변경 제안`} onClick={() => p.onPropose(k, f)}>
              제안
            </button>
          ) : null}
        </td>
      </tr>
      {on ? (
        <tr
          className="exp"
          id={`ex-${id}`}
          onKeyDown={(e: KeyboardEvent) => {
            if (e.key !== 'Escape') return;
            e.stopPropagation();
            p.onToggle(id);
          }}
        >
          <td colSpan={7}>
            <Editor k={k} f={f} rule={r} base={p.base} draft={p.draft} onChange={(next) => p.onRule(k, f, next)} />
          </td>
        </tr>
      ) : null}
    </>
  );
}

/** 정수 입력 — 범위를 벗어나면 칸만 잘못으로 표시하고 값은 바꾸지 않는다 */
export function IntInput(p: { id: string; max: number; value: number | null; disabled: boolean; mark: 'data-max' | 'data-milen'; onValue(n: number): void }) {
  const [txt, setTxt] = useState(String(p.value ?? ''));
  const n = Number(txt);
  const ok = p.value === null || (txt.trim() !== '' && Number.isInteger(n) && n >= 1 && n <= p.max);
  useEffect(() => {
    setTxt(String(p.value ?? ''));
  }, [p.value]);
  return (
    <input
      className="input mono w-num"
      type="number"
      min={1}
      max={p.max}
      id={p.id}
      {...{ [p.mark]: '' }}
      value={txt}
      disabled={p.disabled}
      aria-invalid={ok ? undefined : true}
      onChange={(e) => {
        setTxt(e.target.value);
        const v = Number(e.target.value);
        if (e.target.value.trim() !== '' && Number.isInteger(v) && v >= 1 && v <= p.max) p.onValue(v);
      }}
    />
  );
}

function Editor({ k, f, rule: r, base, draft, onChange }: { k: PolicyRuleKind; f: string; rule: FieldRule; base: RuleTableProps['base']; draft: PolicyBody; onChange(next: FieldRule): void }) {
  const toast = useToast();
  const id = V.rowId(k, f), name = POL_FIELD_NAME[k][f]!;
  // ‘선택한 문자만’을 고르고 아직 기호가 없을 때
  const [pickOn, setPickOn] = useState(false);
  const [tryV, setTryV] = useState(V.sampleOf(k, f));
  const [sym, setSym] = useState('');
  const symRef = useRef<HTMLInputElement>(null);
  const set = (o: Partial<FieldRule>) => onChange({ ...r, ...o });
  const picked = r.special === 'all' ? [] : r.special;
  const mode = r.special === 'all' ? 'all' : picked.length || pickOn ? 'pick' : 'none';
  const toggleSym = (c: string) => {
    setPickOn(true);
    set({ special: picked.includes(c) ? picked.filter((x) => x !== c) : [...picked, c] });
  };
  const addSym = () => {
    const x = V.addSymbols(picked, sym);
    symRef.current?.focus();
    if (!x.added.length) return toast(x.notes.join(' · ') || '추가할 특수문자가 없습니다', 'info');
    set({ special: x.special });
    setSym('');
    toast([`특수문자 ${x.added.join(' ')}를 추가했습니다`, ...x.notes].join(' · '));
  };
  const line = (label: string, p: { ver: number; body: PolicyBody }) => {
    const t = V.tryResult(k, f, tryV, p);
    return (
      <>
        <span className="muted">{label}</span>
        <span className={t.cls}>{t.text}</span>
      </>
    );
  };
  return (
    <fieldset className={r.lvl === 'off' ? 'pol-ed off' : 'pol-ed'} data-ed={id}>
      <legend className="sr-only">
        {POL_KIND_NAME[k]} · {name}
      </legend>
      <div className="lab">허용 문자</div>
      <div className="row">
        {V.CHARS.map(([c, n]) => (
          <label className="flex" key={c}>
            <input
              type="checkbox"
              data-ch={c}
              checked={r.chars === null || r.chars.includes(c)}
              disabled={r.chars === null}
              onChange={(e) => set({ chars: V.CHARS.map(([x]) => x).filter((x) => (x === c ? e.target.checked : r.chars!.includes(x))) })}
            />{' '}
            {n}
          </label>
        ))}
        <label className="flex">
          <input type="checkbox" data-chnull="" checked={r.chars === null} onChange={(e) => set({ chars: e.target.checked ? null : V.CHARS.map(([x]) => x).filter((x) => x !== 'space') })} /> 제한 없음
        </label>
        <span className="hint">한자 등 그 밖의 문자는 ‘제한 없음’일 때만 허용됩니다.</span>
      </div>
      <div className="lab">특수문자</div>
      <div className="row" role="radiogroup" aria-label={`${name} 특수문자`}>
        {(
          [
            ['none', '허용 안 함'],
            ['pick', '선택한 문자만'],
            ['all', '전체 허용'],
          ] as const
        ).map(([v, n]) => (
          <label className="flex" key={v}>
            <input
              type="radio"
              name={`sp-${id}`}
              value={v}
              data-spm=""
              checked={mode === v}
              onChange={() => {
                setPickOn(v === 'pick');
                set({ special: v === 'all' ? 'all' : v === 'none' ? [] : picked });
              }}
            />{' '}
            {n}
          </label>
        ))}
        <div className="full">
          {V.SYMBOLS.map(([c, n]) => (
            <button key={c} type="button" className="sym" data-sym={c} aria-pressed={r.special === 'all' || picked.includes(c)} disabled={mode !== 'pick'} aria-label={`${n} ${c}`} title={n} onClick={() => toggleSym(c)}>
              {c}
            </button>
          ))}
          {picked
            .filter((c) => !V.SYMBOLS.some(([x]) => x === c))
            .map((c) => (
              <button
                key={c}
                type="button"
                className="sym"
                data-sym={c}
                aria-pressed
                aria-label={`특수문자 ${c} 삭제`}
                title="삭제"
                onClick={() => {
                  symRef.current?.focus();
                  toggleSym(c);
                }}
              >
                {c}
                <Icon name="x" size={12} />
              </button>
            ))}
          {mode === 'pick' ? (
            <span className="flex u-gap-4">
              <label className="sr-only" htmlFor={`sy-${id}`}>
                특수문자 직접 입력
              </label>
              <input
                ref={symRef}
                className="input mono w-sym"
                id={`sy-${id}`}
                maxLength={8}
                placeholder="예: #"
                value={sym}
                onChange={(e) => setSym(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
                  e.preventDefault();
                  addSym();
                }}
              />
              <button type="button" className="btn sm" data-syadd="" onClick={addSym}>
                추가
              </button>
            </span>
          ) : null}
        </div>
        <span className="hint" id={`sp-res-${id}`}>
          {mode === 'none' ? '특수문자를 허용하지 않습니다.' : mode === 'all' ? '모든 특수문자를 허용합니다. 공백은 허용 문자에서 정합니다.' : picked.length ? `허용: ${picked.join(' ')}` : '선택한 문자가 없습니다.'}
        </span>
      </div>
      <div className="lab">
        <label htmlFor={`mx-${id}`}>최대 길이</label>
      </div>
      <div className="row">
        <span className="flex u-gap-4">
          <IntInput id={`mx-${id}`} max={POLICY_LIMITS.len} value={r.max} disabled={r.max === null} mark="data-max" onValue={(max) => set({ max })} />자
        </span>
        <label className="flex">
          <input type="checkbox" data-maxnull="" checked={r.max === null} onChange={(e) => set({ max: e.target.checked ? null : (policyRule(DEF, k, f)!.max ?? 30) })} /> 제한 없음
        </label>
        <span className="hint">한글 · 영문 모두 1자로 셉니다.</span>
      </div>
      <div className="lab">기타 조건</div>
      <div className="row">
        {(
          [
            ['noLeadDigit', '숫자로 시작 금지'],
            ['noDoubleSep', '같은 특수문자 반복 금지(예: __)'],
            ['noReserved', '예약어 금지'],
          ] as const
        ).map(([x, n]) => (
          <label className="flex" key={x}>
            <input type="checkbox" data-x={x} checked={r[x]} onChange={(e) => set({ [x]: e.target.checked })} /> {n}
          </label>
        ))}
      </div>
      <div className="lab lvl">위반 시</div>
      <div className="row lvl">
        <div className="seg" role="radiogroup" aria-label={`${name} 위반 시`}>
          {POLICY_LEVELS.map((v) => (
            <button key={v} type="button" role="radio" aria-checked={r.lvl === v} className={r.lvl === v ? 'on' : ''} data-lvl={v} onClick={() => set({ lvl: v })}>
              {POL_LVL_NAME[v]}
            </button>
          ))}
        </div>
        <span className="hint">미적용: 이 규칙은 판정에 사용하지 않습니다. 준수율 대상 수는 유지됩니다.</span>
      </div>
      <div className="lab try">
        <label htmlFor={`try-${id}`}>값 검사</label>
      </div>
      <div className="try">
        <input className="input mono w-try" id={`try-${id}`} placeholder="검사할 값 입력" value={tryV} onChange={(e) => setTryV(e.target.value)} />
        <div className="tryout" id={`tryo-${id}`} aria-live="polite">
          {line(`현재 기준(v${base.ver})`, base)}
          {line('변경 후', { ver: base.ver, body: draft })}
        </div>
        <div className="flex u-wrap u-gap-4 u-mt-4">
          {V.examplesOf(f).map((x) => (
            <button key={x} type="button" className="chip" data-ex={x} onClick={() => setTryV(x)}>
              {x}
            </button>
          ))}
        </div>
      </div>
    </fieldset>
  );
}
