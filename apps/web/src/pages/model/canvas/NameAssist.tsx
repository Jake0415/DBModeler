/**
 * 속성 이름 입력 + 용어 자동완성(BH-model-163 ~ 165 · 168 ~ 172) — 사전 검색은 dictionarySearchItems(생성물)로만.
 * 목록: 입력을 포함하는 용어 30개까지(이름 · 출처 · 도메인 · 약어), 정확히 같은 용어가 없으면 아래에
 * ‘비슷한 용어 n개 보기’ · ‘단어 후보 등록 — ‘<입력>’’ · ‘＋ ‘<입력>’ 그대로 입력(미준수로 집계)’. ↑↓는 추가 행까지 모든 행 사이.
 * 팝오버는 노드를 가리지 않게 노드 오른쪽 빈 쪽에(F-012). 한글 조합 중 Enter · Esc는 입력기에만(160).
 */
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import type { DictSearchItem } from '@neodb/api-client';
import { PhysPreview } from '../dict/physPreview';
import { useNodeActions } from './nodeCtx';
import { JudgeLine, useNameJudge } from '../../standardize/pn33';

type Row = { k: 'term'; t: DictSearchItem } | { k: 'similar'; n: number } | { k: 'back' } | { k: 'cand' } | { k: 'raw' };

const SRC: Record<string, string> = { common: '공통', org: '기관' };

/** preview = 통합 보기 — 입력 칸 옆에 물리명 미리보기(목업 577 · 1903) */
export function NameAssist({ eid, aid, initial, placeholder = '속성명 입력 · Enter', preview = false }: { eid: string; aid: string | null; initial: string; placeholder?: string; preview?: boolean }) {
  const act = useNodeActions();
  const id = useId();
  const [v, setV] = useState(initial);
  const [terms, setTerms] = useState<DictSearchItem[]>([]);
  const [similar, setSimilar] = useState<DictSearchItem[] | null>(null);
  const [simCount, setSimCount] = useState(0);
  const [on, setOn] = useState(-1);
  const done = useRef(false);
  /** 비슷한 용어 요청 차례 — 입력이 바뀌거나 돌아가면 늘려 늦은 응답을 버린다(TP2406R2-02 · F-476) */
  const simSeq = useRef(0);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  useEffect(() => {
    const q = v.trim();
    simSeq.current += 1;
    setSimilar(null);
    setSimCount(0);
    setOn(-1);
    setTerms([]); // 이전 입력의 후보는 바로 비운다(TP2406R1-01)
    if (!q) return;
    let live = true;
    const t = setTimeout(() => {
      void act.search(q, false).then((r) => live && setTerms(r.slice(0, 30)));
      if (q.length >= 2) void act.search(q, true).then((r) => live && setSimCount(r.length));
    }, 120);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [v, act]);
  const q = v.trim();
  // PN-33 — 입력이 멈춘 뒤 한 번 서버 판정(편집할 수 있을 때만)
  const judged = useNameJudge(eid, q, act.canEdit());
  const list = similar ?? terms;
  const exact = terms.some((t) => t.name === q);
  const rows: Row[] = list.map((t) => ({ k: 'term', t }));
  if (similar) rows.push({ k: 'back' });
  else if (q && !exact) {
    if (simCount) rows.push({ k: 'similar', n: simCount });
    rows.push({ k: 'cand' }, { k: 'raw' });
  }
  const pick = (r: Row | undefined, shift: boolean) => {
    if (done.current) return;
    if (r?.k === 'similar') {
      const n = ++simSeq.current;
      void act.search(q, true).then((s) => n === simSeq.current && setSimilar(s.slice(0, 20)));
      setOn(-1);
      return;
    }
    if (r?.k === 'back') {
      simSeq.current += 1;
      setSimilar(null);
      setOn(-1);
      return;
    }
    done.current = true;
    if (r?.k === 'cand') act.candidate(q);
    const term = r?.k === 'term' ? r.t : r === undefined ? (terms.find((t) => t.name === q) ?? null) : null;
    act.attrCommit(eid, aid, term ? term.name : v, { term, shift });
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    e.stopPropagation();
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!rows.length) return;
      setOn((i) => (e.key === 'ArrowDown' ? (i + 1) % rows.length : (i - 1 + rows.length) % rows.length));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      pick(on >= 0 ? rows[on] : undefined, e.shiftKey);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      done.current = true;
      act.attrCancel(eid, aid);
    }
  };
  return (
    <span className="attr-wrap">
      <input
        ref={ref}
        className="attr-in nopan nodrag"
        value={v}
        placeholder={placeholder}
        aria-label="속성 이름"
        role="combobox"
        aria-expanded={rows.length > 0}
        aria-controls={`${id}-l`}
        aria-activedescendant={on >= 0 ? `${id}-${on}` : undefined}
        onChange={(e) => setV(e.target.value)}
        onKeyDown={onKey}
        onBlur={() => {
          if (!done.current && aid) {
            done.current = true;
            act.attrCommit(eid, aid, v, { term: null, shift: true });
          }
        }}
      />
      {preview && <PhysPreview value={v} />}
      {judged && <JudgeLine row={judged} />}
      {rows.length > 0 && (
        <div className="acl attr-acl nopan nodrag nowheel" role="listbox" id={`${id}-l`} aria-label="용어 제안">
          {rows.map((r, i) => (
            <div
              key={r.k === 'term' ? r.t.id : r.k}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === on}
              className={`o${i === on ? ' on' : ''}${r.k !== 'term' && i === list.length ? ' acl-x' : ''}`}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(r, false);
              }}
            >
              {r.k === 'term' ? (
                <>
                  <span>
                    {r.t.name} <span className="badge">{SRC[r.t.src] ?? r.t.src}</span> {r.t.domainName && <span className="faint">{r.t.domainName}</span>}
                  </span>
                  <span className="m">{r.t.abbr}</span>
                </>
              ) : r.k === 'similar' ? (
                <span>비슷한 용어 {r.n}개 보기</span>
              ) : r.k === 'back' ? (
                <span>← ‘{q}’ 포함 용어로 돌아가기</span>
              ) : r.k === 'cand' ? (
                <span>단어 후보 등록 — ‘{q}’</span>
              ) : (
                <span>＋ ‘{q}’ 그대로 입력(미준수로 집계)</span>
              )}
            </div>
          ))}
        </div>
      )}
    </span>
  );
}
