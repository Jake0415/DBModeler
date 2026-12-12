/**
 * 행정표준코드 코드값 보완(BH-std-common-014 · F-350 — 목업 std-common.html 146 ~ 160 · 289 ~ 331줄).
 * 공통 항목은 일반 바구니로 바꿀 수 없어 이 화면의 ‘새 판 반영’(공통표준 신청)에 담는다. 원본 비교가 만들어지기 전까지 화면이 들고 있다가
 * 비교가 끝나면 그 묶음에 보낸다(useNewEdition — T-P3-604). 화면을 떠나면 비워진다(BH-std-common-027).
 * 검사는 rules codeSupplementProblems. 고치기 전 목록을 넘겨 줄에 없는 상위 값 · 유효기간을 지킨다.
 */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { DictItemDetail } from '@neodb/api-client';
import type { DictCodeValueIn } from '@neodb/domain';
import { codeSpecOf, codeSupplementProblems, formatCodeLines, parseCodeLines } from '@neodb/rules';
import { useApi } from '../../context';
import { ListError } from '../dictionary/fail';
import { keepSorts, ownOf } from '../dictionary/request/codeForm';
import { DimButton } from '../dictionary/request/RequestPanel';
import { FormDialog } from '../system/FormDialog';

export interface Supplement {
  id: string;
  name: string;
  values: DictCodeValueIn[];
}
/** 도메인의 사전 값 — 이름만으로는 타입 · 허용 목록을 알 수 없다 */
export type DomSpec = { dataType: string; length: number | null; allowed: string };
export function suppCheck(c: DictItemDetail, text: string, domain: DomSpec | null): { values: DictCodeValueIn[]; problems: string[]; preview: string } {
  const base = c.code?.values ?? [];
  const read = parseCodeLines(text, ':', base);
  const values = keepSorts(read.values, base);
  const own = ownOf(c);
  const spec = codeSpecOf({ dom: c.relations.domain?.name ?? '', domain, ownType: own?.type ?? null, ownLength: own?.len ?? null });
  // 줄이 하나도 없으면 목업 std-common.html 272줄 문구 하나(rules의 ‘코드값이 없음’ 대신 — BH-std-common-019)
  const empty = !values.length && !read.bad.length;
  const problems = empty ? ['코드값이 없습니다'] : [...read.bad.map((x) => `‘${x}’ — ‘값 : 이름’ 꼴이 아닙니다`), ...codeSupplementProblems(base, values, spec)];
  const added = values.filter((x) => !base.some((o) => o.value === x.value)).length;
  return { values, problems, preview: values.length ? `지금 ${base.length}개 → ${values.length}개 (새 값 ${added}개)` : '' };
}

export function SupplementDialog({ code, saved, onClose, onSave }: { code: DictItemDetail; saved: Supplement | undefined; onClose: () => void; onSave: (s: Supplement) => void }) {
  const [text, setText] = useState(() => formatCodeLines(saved?.values ?? code.code?.values ?? [], ':'));
  const api = useApi();
  const dom = code.relations.domain;
  const dq = useQuery({
    queryKey: ['dict', 'item', `domain/${dom?.id ?? ''}`],
    enabled: !!dom,
    retry: false,
    queryFn: async ({ signal }) => {
      const r = await api.call('dictionaryGetItem', { path: { kind: 'domain', id: dom!.id }, signal });
      if (!r.ok) throw new ListError(r.status, r.error);
      return r.data;
    },
  });
  const { values, problems: found, preview } = suppCheck(code, text, dq.data?.domain ?? null);
  // 도메인 규격을 읽기 전에는 검사 결과를 내지 않는다 — 이름만으로 판정하면 틀린다
  const wait = !dom || dq.data ? null : dq.isError ? '도메인 규격을 읽지 못해 검사하지 못했습니다' : '도메인 규격을 읽는 중입니다';
  const problems = wait ? [wait] : found;
  return (
    <FormDialog
      id="mo-sv"
      title={`코드값 보완 — ${code.name}`}
      focusId="sv-text"
      backTo="#b-sv"
      onClose={onClose}
      foot={
        <>
          <button className="btn" type="button" onClick={onClose}>
            취소
          </button>
          <DimButton id="sv-go" className="btn primary" reason={problems[0] ?? null} onClick={() => onSave({ id: code.id, name: code.name, values })}>
            새 판 반영에 담기
          </DimButton>
        </>
      }
    >
      <div className="caption muted u-mb-12">
        공통 항목은 일반 바구니(기관 신청)로 바꿀 수 없습니다. 보완한 코드값은 이 화면의 <b>새 판 반영</b> 품의(공통표준 신청)에 함께 담겨 DA · 최종 승인 뒤 반영됩니다.
      </div>
      <div className="field">
        <label htmlFor="sv-text">
          코드값 * <span className="caption muted">한 줄에 하나 — 값 : 이름</span>
        </label>
        <textarea className="input" id="sv-text" rows={8} aria-describedby="sv-help" value={text} onChange={(e) => setText(e.target.value)} />
        <span className="help" id="sv-help">
          소관기관({code.code?.orgName || '—'}) 원본의 값을 모두 적으세요 · 도메인 {code.relations.domain?.name ?? '—'}
        </span>
      </div>
      <div className="caption muted" id="sv-pv" aria-live="polite">
        {preview}
      </div>
      <div id="sv-probs">
        {wait ? (
          <div className={dq.isError ? 'caption u-danger' : 'caption muted'}>
            {wait}{' '}
            {dq.isError ? (
              <button className="btn sm ghost" type="button" onClick={() => void dq.refetch()}>
                다시 시도
              </button>
            ) : null}
          </div>
        ) : problems.length ? (
          problems.map((m) => (
            <div className="caption u-danger" key={m}>
              막힘 · {m}
            </div>
          ))
        ) : (
          <div className="caption u-success">검사 통과 — 새 판 반영에 담을 수 있습니다</div>
        )}
      </div>
    </FormDialog>
  );
}
