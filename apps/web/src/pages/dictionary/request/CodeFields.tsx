/**
 * 코드 · 코드값 입력 조각(T-P3-903 — 목업 dictionary.html 120 ~ 135 새 코드 폼, 변경 폼의 도메인 · 코드값 칸).
 * 판정 · 바구니 행은 codeForm.ts(rules dict-code). 자체 규격(타입 · 길이)은 도메인 고르기의 ‘도메인 없이 자체 규격’에서 나온다(MD-30).
 */
import type { ReactNode } from 'react';
import { CODE_OWN_TYPES, CODE_TYPE_CHOICES } from '@neodb/domain';
import { C0, codeDiffLines, codeHelp, codeSpecWhy, lenOk, OWN_SPEC, specOf, specText, type CodeForm } from './codeForm';
import { DimButton } from './RequestPanel';

type Sys = ReadonlyArray<{ code: string; name: string }>;
type Dict = Parameters<typeof codeHelp>[1];

const OWN_LABEL = '(도메인 없이 자체 규격)';
const DEF_DOM = '코드C2';
/** 자체 규격 타입의 뜻(rules codeSpecOf fit) */
const OWN_HINT: Readonly<Record<string, string>> = { CHAR: '길이 꼭 맞게', VARCHAR: '길이까지', NUMERIC: '숫자만' };

/** 고르지 않은 도메인 · 시스템을 처음 값으로 채운 폼(목업은 코드C2 · 첫 시스템이 골라져 있다) */
export function codeFormDefaults(v: CodeForm, doms: readonly string[], systems: Sys): CodeForm {
  return { ...v, dom: v.dom || (doms.includes(DEF_DOM) ? DEF_DOM : (doms[0] ?? '')), sys: v.sys || (systems[0]?.code ?? '') };
}

function DomSelect(p: { id: string; value: string; doms: readonly string[]; invalid?: true | undefined; onChange: (v: string) => void }) {
  const list = p.value && p.value !== OWN_SPEC && !p.doms.includes(p.value) ? [p.value, ...p.doms] : p.doms;
  return (
    <select className="input mono" id={p.id} aria-invalid={p.invalid} value={p.value} onChange={(e) => p.onChange(e.target.value)}>
      {p.value ? null : <option value="">고르세요</option>}
      {list.map((d) => (
        <option key={d}>{d}</option>
      ))}
      <option value={OWN_SPEC}>{OWN_LABEL}</option>
    </select>
  );
}

function OwnSpec(p: { idType: string; idLen: string; type: string; len: string; invalid?: true | undefined; onChange: (type: string, len: string) => void }) {
  return (
    <div className="field-row">
      <div className="field">
        <label htmlFor={p.idType}>자체 규격 타입 *</label>
        <select className="input mono" id={p.idType} value={p.type} onChange={(e) => p.onChange(e.target.value, p.len)}>
          {CODE_OWN_TYPES.map((x) => (
            <option key={x} value={x}>
              {x} · {OWN_HINT[x]}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor={p.idLen}>길이 *</label>
        <input className="input mono" id={p.idLen} inputMode="numeric" aria-invalid={p.invalid || (p.len !== '' && !lenOk(p.len)) || undefined} value={p.len} onChange={(e) => p.onChange(p.type, e.target.value)} />
      </div>
    </div>
  );
}

/** 새 코드 폼. v = 처음 값을 채운 폼(codeFormDefaults) */
export function CodeFormFields(p: { v: CodeForm; set: (v: CodeForm) => void; doms: readonly string[]; systems: Sys; dict: Dict; inv: (id: string) => true | undefined; onAdd: () => void }) {
  const { v, set, inv } = p;
  const help = codeHelp(v, p.dict);
  const on = (f: keyof CodeForm) => (e: { target: { value: string } }) => set({ ...v, [f]: e.target.value });
  return (
    <>
      <div className="field-row">
        <div className="field">
          <label htmlFor="cd-name">코드명(한글) *</label>
          <input className="input" id="cd-name" aria-invalid={inv('cd-name')} value={v.name} onChange={on('name')} />
        </div>
        <div className="field">
          <label htmlFor="cd-abbr">영문 코드명 *</label>
          <input className="input mono" id="cd-abbr" aria-invalid={inv('cd-abbr')} value={v.abbr} onChange={on('abbr')} />
        </div>
      </div>
      <div className="field-row">
        <div className="field">
          <label htmlFor="cd-dom">
            도메인 * <span className="faint">코드값 길이를 정합니다</span>
          </label>
          <DomSelect id="cd-dom" value={v.dom} doms={p.doms} invalid={inv('cd-dom')} onChange={(dom) => set({ ...v, dom })} />
        </div>
        <div className="field">
          <label htmlFor="cd-scope">적용 범위 *</label>
          <select className="input" id="cd-scope" value={v.scope} onChange={(e) => set({ ...v, scope: e.target.value as CodeForm['scope'] })}>
            <option value="common">공통</option>
            <option value="system">시스템</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="cd-sys">대상 시스템</label>
          <select className="input" id="cd-sys" aria-invalid={inv('cd-sys')} disabled={v.scope !== 'system'} value={v.sys} onChange={on('sys')}>
            {p.systems.some((s) => s.code === v.sys) ? null : <option value={v.sys}>{v.sys || '고르세요'}</option>}
            {p.systems.map((s) => (
              <option key={s.code} value={s.code}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="cd-type">코드 타입</label>
          <select className="input" id="cd-type" value={v.ctype} onChange={on('ctype')}>
            {(CODE_TYPE_CHOICES as readonly string[]).includes(v.ctype) ? null : <option>{v.ctype}</option>}
            {CODE_TYPE_CHOICES.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </div>
      </div>
      {v.dom === OWN_SPEC ? <OwnSpec idType="cd-own" idLen="cd-len" type={v.ownType} len={v.ownLen} invalid={inv('cd-len')} onChange={(ownType, ownLen) => set({ ...v, ownType, ownLen })} /> : null}
      <div className="field">
        <label htmlFor="cd-vals">
          코드값 * <span className="faint">한 줄에 하나 — ‘값 이름’, 미사용은 끝에 (미사용)</span>
        </label>
        <textarea className="input mono" id="cd-vals" rows={5} placeholder={'01 문서\n02 코드\n99 기타'} aria-invalid={inv('cd-vals')} aria-describedby="cd-chk" value={v.vals} onChange={on('vals')} />
        <span className="help" id="cd-chk">
          {help.tone ? <span className={help.tone === 'ok' ? 'u-success' : 'u-danger'}>{help.text}</span> : help.text}
        </span>
      </div>
      <div className="flex">
        <span className="grow" />
        <DimButton id="add-code" className="btn" reason={codeSpecWhy(v)} onClick={p.onAdd}>
          바구니에 담기
        </DimButton>
      </div>
    </>
  );
}

/** 변경 폼의 도메인 칸 — 값은 도메인 이름 또는 ‘자체 규격 CHAR(2)’(길이를 쓰는 중이면 ‘자체 규격 CHAR()’) */
export function CodeDomField(p: { id: string; value: string; doms: readonly string[]; onChange: (v: string) => void }) {
  const m = /^자체 규격 ([A-Z]+)\((.*)\)$/.exec(p.value);
  return (
    <>
      <DomSelect id={p.id} value={m ? OWN_SPEC : p.value} doms={p.doms} onChange={(x) => p.onChange(x === OWN_SPEC ? specText(C0.ownType, '') : x)} />
      {m ? <OwnSpec idType={`${p.id}-own`} idLen={`${p.id}-len`} type={m[1]!} len={m[2]!} onChange={(type, len) => p.onChange(specText(type, len))} /> : null}
    </>
  );
}
/** 변경 폼 도메인 칸 값이 담을 수 없는 이유 — 길이가 빠진 자체 규격 */
export const codeDomWhy = (value: string): string | null => {
  if (!value.startsWith('자체 규격 ')) return null;
  const own = specOf(value);
  return codeSpecWhy({ dom: OWN_SPEC, ownType: own?.ownType ?? C0.ownType, ownLen: own ? String(own.ownLength) : '' });
};

const DIFF_HEAD = { add: '추가', edit: '변경', stop: '사용 중지' } as const;
/** 코드값 전후(줄 글 둘) — 바뀐 줄만. 엑셀에서 온 행처럼 전 목록을 모르면 뒤 목록을 한 줄로 */
export function CodeDiff({ before, after }: { before: string; after: string }): ReactNode {
  if (!before) return <div className="caption">{after.split('\n').join(' · ')}</div>;
  // 값 · 이름은 같고 순번만 바뀐 변경(직접 등록 표)
  if (before === after)
    return (
      <div className="caption">
        <span className="badge b-info">{DIFF_HEAD.edit}</span> 순번 변경
      </div>
    );
  return codeDiffLines(before, after).map((x) => (
    <div className="caption" key={`${x.kind}:${x.text}`}>
      <span className={x.kind === 'stop' ? 'badge b-warning' : x.kind === 'add' ? 'badge b-success' : 'badge b-info'}>{DIFF_HEAD[x.kind]}</span> <span className="mono">{x.text}</span>
    </div>
  ));
}
