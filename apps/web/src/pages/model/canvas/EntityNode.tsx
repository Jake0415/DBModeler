/**
 * 엔터티 노드 — 목업 nodeHTML 568 ~ 597줄. 배치 세 가지는 prop layout(L 논리 · P 물리 · A 통합 — 전환 UI는 406c).
 * - 논리: 논리명 · 물리명, PK 구역(줄 앞 작은 고정폭 ‘PK’ — ‘#’ 금지) + 일반 속성, FK는 ‘(FK)’, 오른쪽 물리명. 상태 점은 판정 값이 있을 때만(504).
 * - 물리(테이블 ERD 6칸 — 588줄): PK/FK │ 컬럼명 │ 타입 │ 길이 │ 소수점 │ 속성명 — 값은 hooks.physOf(기본 = 속성 자기 칸, 406c가 명명 · 매핑으로 채움).
 * - 통합: 논리명 │ 물리명 │ 타입.
 * 글자는 React 글자로만(BH-model-497 — dangerouslySetInnerHTML 금지). 머리(.nh)를 끌면 엔터티 이동, 몸통을 끌면 화면 이동.
 * G6F08(목업 nodeHTML 581 ~ 597): 속성 줄 앞 상태 점(문서 표시 s — 툴팁 = 상태 이름) · 비표준 글자 배지(조합 · 미등록 · 예외 · 신청 중),
 *   머리 분류(K · M · A · H — panel/entityCls) · ‘미준수 n’(툴팁 ‘미준수 속성 n개’) · 엔터티 용어 신청 중 점(reqDoc) · 물리명(없으면 ‘—’), 읽기 이름에 ‘미준수 n’.
 */
import { memo, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import type { DictSearchItem } from '@neodb/api-client';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import type { AttrSnap } from '@neodb/model-doc';
import { hooks, usePhysOf } from '../registry';
import { PhysPreview } from '../dict/physPreview';
import { NameAssist } from './NameAssist';
import { badCount, entityCls } from '../panel/entityCls';
import { subtypeOfKey, subtypePhysCap, type SubtypeView } from '../panel/entityW2';
import { AttrLock } from '../privacy/privacyView';

const ST_NAME: Record<string, string> = { ok: '표준', comb: '조합 가능', unreg: '미등록 단어', ex: '예외', na: '비대상', req: '용어 신청 중' };
const ST_WORD: Record<string, string> = { comb: '조합', unreg: '미등록', ex: '예외', req: '신청 중' };
import { useNodeActions } from './nodeCtx';
import type { EntityNodeData } from './toFlow';

/**
 * 엔터티 이름 입력 + 엔터티 용어 제안(BH-model-149 · 157 — 목업 #ent-terms 목록). 입력하면 사전 엔터티 용어를 찾아(0.12초 뒤) 이름 · 약어를 보여 주고,
 * 고르면 이름과 물리명(약어)을 채워 확정한다 — 새 엔터티는 이어서 식별자 입력 행. ↑↓ 이동 · Enter 고름/확정 · Esc 취소, 한글 조합 중 Enter · Esc는 입력기에만.
 */
function Title({ id, name }: { id: string; name: string }) {
  const act = useNodeActions();
  const lid = useId();
  const [v, setV] = useState(name);
  const [list, setList] = useState<DictSearchItem[]>([]);
  const [on, setOn] = useState(-1);
  const done = useRef(false);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  useEffect(() => {
    const q = v.trim();
    setOn(-1);
    // 입력이 바뀌면 이전 후보는 바로 비운다 — 지금 입력에 대한 응답만 목록으로(TP2406R1-01)
    setList([]);
    if (!q || q === name) return;
    let live = true;
    // 폐기된 엔터티 용어는 제안하지 않는다 — 골라도 약어를 쓰지 않으므로(BH-model-151) 목록에서 뺀다(F-475)
    const t = setTimeout(() => void act.searchEntity(q).then((r) => live && setList(r.filter((x) => x.status !== 'retired').slice(0, 20))), 120);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [v, name, act]);
  const commit = (term: DictSearchItem | null) => {
    if (done.current) return;
    done.current = true;
    act.renameCommit(id, term ? term.name : v, term);
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    e.stopPropagation();
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && list.length) {
      e.preventDefault();
      setOn((i) => (e.key === 'ArrowDown' ? (i + 1) % list.length : (i - 1 + list.length) % list.length));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      commit(on >= 0 ? (list[on] ?? null) : (list.find((t) => t.name === v.trim()) ?? null));
    } else if (e.key === 'Escape') {
      e.preventDefault();
      done.current = true;
      act.renameCancel(id);
    }
  };
  return (
    <span className="attr-wrap">
      <input
        ref={ref}
        className="ren-in nopan nodrag"
        value={v}
        aria-label="엔터티 이름"
        placeholder="엔터티 이름 · 예: 산출물검수기본"
        autoComplete="off"
        role="combobox"
        aria-expanded={list.length > 0}
        aria-controls={`${lid}-l`}
        aria-activedescendant={on >= 0 ? `${lid}-${on}` : undefined}
        onChange={(e) => setV(e.target.value)}
        onKeyDown={onKey}
        onBlur={() => commit(null)}
      />
      {/* 물리명 미리보기(목업 589 · 1902) — 통합 보기 + 편집 가능일 때만(PhysPreviewOn) */}
      <PhysPreview value={v} />
      {list.length > 0 && (
        <div className="acl attr-acl nopan nodrag nowheel" role="listbox" id={`${lid}-l`} aria-label="엔터티 용어 제안">
          {list.map((t, i) => (
            <div
              key={t.id}
              id={`${lid}-${i}`}
              role="option"
              aria-selected={i === on}
              className={`o${i === on ? ' on' : ''}`}
              onMouseDown={(e) => {
                e.preventDefault();
                commit(t);
              }}
            >
              <span>{t.name}</span>
              <span className="m">{t.abbr}</span>
            </div>
          ))}
        </div>
      )}
    </span>
  );
}

/**
 * 엔터티 상자. measure = 크기를 재려고 캔버스 밖 숨은 자리에 그리는 사본(Canvas — 통합 배율 실측, 목업 spreadAfter 600 ~ 608줄):
 * 같은 마크업 · 같은 CSS로 그리되 문서의 id(n-<id>) · 탭 순서 · React Flow 손잡이(Handle — 노드 밖에서는 쓸 수 없다) · 참조 꼬리표(상자 크기 밖)는 뺀다.
 */
export function EntityBody({ d, measure = false }: { d: EntityNodeData; measure?: boolean }) {
  const physOf = usePhysOf();
  const act = useNodeActions();
  const e = d.entity;
  const fk = new Set(d.fk ? d.fk.split(',') : []);
  const fresh = new Set(d.fresh ? d.fresh.split(',') : []);
  const ids = (s?: string) => new Set(s ? s.split(',') : []);
  const pend = ids(d.pend), ghost = ids(d.ghost), gone = ids(d.gone);
  const P = d.layout === 'P', A = d.layout === 'A';
  const isNew = !!d.attrEdit?.startsWith('+');
  const row = (a: AttrSnap) => {
    const isFk = fk.has(a.id);
    const cls = `ar${pend.has(a.id) ? ' pend' : ''}${a.pk ? ' pkr' : ''}${isFk ? ' fk' : ''}${fresh.has(a.id) ? ' new' : ''}`;
    if (d.attrEdit === a.id)
      return (
        <div className="ar" key={a.id}>
          <NameAssist eid={e.id} aid={a.id} initial={a.name} />
        </div>
      );
    // 논리에서 지운 컬럼(삭제 대기 — 목업 599줄)
    if (ghost.has(a.id)) {
      const g = physOf(a, e);
      return (
        <div className={`ar ghost${a.pk ? ' pkr' : ''}`} key={a.id} data-a={a.id} title="논리 모델에서 삭제됨 — [물리에 반영]하면 물리에서도 빠집니다">
          <span className="dot-i s-na" />
          <span className="kc">{a.pk ? 'PK' : ''}</span>
          <span className="n">{g.name}</span>
          <span className="c3">{g.type}</span>
          <span className="c4">{g.len}</span>
          <span className="c5">{g.scale}</span>
          <span className="c6">
            <span className="ln">{a.name}</span> · 삭제 대기
          </span>
        </div>
      );
    }
    const dot = a.s ?<span className={`dot-i s-${a.s}`} title={ST_NAME[a.s]} /> : null;
    // 사전에서 삭제된 용어(BH-model-536 · 537 — 목업 607 ~ 608줄)
    const stw = gone.has(a.id) ? (
      <span className="stw comb" title={d.goneLocked ? '확정 · 제출 당시의 표준 용어 — 지금 사전에서는 삭제됨' : '표준 연결 끊김(재검토) — 사전에서 삭제된 용어'}>
        {d.goneLocked ? '당시 표준 · 지금 삭제됨' : '연결 끊김'}
      </span>
    ) : a.s && ST_WORD[a.s] ? <span className={`stw ${a.s}`}>{ST_WORD[a.s]}</span> : null;
    const kc = (
      <>
        {dot}
        <span className="kc">{a.pk ? 'PK' : P && isFk ? 'FK' : ''}</span>
      </>
    );
    const dbl = () => act.attrStart(e.id, a.id);
    if (P) {
      const p = physOf(a, e);
      return (
        <div className={cls} key={a.id} data-a={a.id} onDoubleClick={dbl}>
          {kc}
          <span className="n" title={p.name}>
            {p.name}
            {isFk ? ' (FK)' : ''}
          </span>
          <span className="c3" title="타입">{p.type}</span>
          <span className="c4" title="길이">{p.len}</span>
          <span className="c5" title="소수점">{p.scale}</span>
          <span className="c6" title={`속성명 ${a.name}`}>
            <span className="ln">{a.name}</span>
            {stw}
            <AttrLock a={a} />
          </span>
        </div>
      );
    }
    // 통합 타입 = 물리 타입(hooks.physOf — 406c가 시스템 매핑으로 계산, 매핑 없음은 빈 칸 → ‘— 타입 미정’)
    const pt = A ? physOf(a, e) : null;
    const typeTxt = pt
      ? pt.type.startsWith('—')
        ? ''
        : `${pt.type}${pt.len ? `(${pt.len}${pt.scale ? `,${pt.scale}` : ''})` : ''}`
      : `${a.type ?? ''}${a.len !== null ? `(${a.len}${a.scale !== null ? `,${a.scale}` : ''})` : ''}`;
    return (
      <div className={cls} key={a.id} data-a={a.id} onDoubleClick={dbl}>
        {kc}
        <span className="n">
          {a.name}
          {isFk ? ' (FK)' : ''}
        </span>
        {stw}
        <AttrLock a={a} />
        {A && (
          <span className={`pp${a.phys ? '' : ' um'}`} title={a.phys || '물리명 없음'}>
            {a.phys || '— 미매핑'}
          </span>
        )}
        <span className="p">{A ? typeTxt || <span className="um">— 타입 미정</span> : a.phys}</span>
      </div>
    );
  };
  const pk = e.attrs.filter((a) => a.pk), rest = e.attrs.filter((a) => !a.pk);
  // 통합 머리 배지(BH-model-178) — 물리명 또는 타입이 없는 컬럼 수(타입 표시는 hooks.physOf 값)
  const unmapped = A ? e.attrs.filter((a) => !a.phys || physOf(a, e).type.startsWith('—')).length + (e.phys ? 0 : 1) : 0;
  const bad = badCount(e) + (d.goneLocked ? 0 : gone.size);
  const label = `${e.name || '새 엔터티'}, 속성 ${e.attrs.length}개, 미준수 ${bad}${d.sel ? ', 선택됨' : ''}`;
  return (
    <div
      className={`node${d.sel ? ' sel' : ''}${d.remote ? ' remote' : ''}${e.ref ? ' ref' : ''}${P ? ' tbl' : ''}${A ? ' int' : ''}`}
      id={measure ? undefined : `n-${e.id}`}
      data-id={measure ? undefined : e.id}
      data-m={measure ? e.id : undefined}
      tabIndex={!measure && d.tab ? 0 : -1}
      role={measure ? undefined : 'group'}
      aria-label={measure ? undefined : label}
      style={d.remote ? { boxShadow: `0 0 0 2px ${d.remote.color}` } : undefined}
      onFocus={(ev) => ev.target === ev.currentTarget && act.focusEntity(e.id)}
      onClick={() => act.clickEntity(e.id)}
    >
      {!measure && <Handle type="target" position={Position.Left} isConnectable={false} />}
      {!measure && <Handle type="source" position={Position.Right} isConnectable={false} />}
      {!measure && e.ref && !d.remote && (hooks.refLabel ? <hooks.refLabel e={e} /> : <span className="rtag reft">참조</span>)}
      {d.remote && (
        <span className="rtag" style={{ background: d.remote.color }}>
          {d.remote.name} 편집 중
        </span>
      )}
      {/* 제목 두 번 클릭 = 이름 칸(목업 1895 .title) — 머리 빈 곳 · 물리명에서도 같게(머리가 좁은 손잡이라 놓치지 않게, 입력 칸 · 단추 제외) */}
      <div
        className="nh nopan"
        data-drag={e.id}
        onPointerDown={(ev) => act.headDown(e.id, ev)}
        onDoubleClick={(ev) => {
          if (!(ev.target as Element).closest('input,button')) act.renameStart(e.id);
        }}
      >
        <span className="cls">{entityCls(e)}</span>
        {d.rename ? (
          <Title id={e.id} name={e.name} />
        ) : (
          <span className="title">
            {P ? e.phys || e.name : e.name}
          </span>
        )}
        {bad > 0 && (
          <span className="nbad" title={`미준수 속성 ${bad}개`}>
            미준수 {bad}
          </span>
        )}
        {A && unmapped > 0 && (
          <span className="badge b-warning um-n" title="물리명 · 타입이 빠진 컬럼">
            미매핑 {unmapped}
          </span>
        )}
        {e.reqDoc && <span className="dot-i s-comb" title="엔터티 용어 신청 중" />}
        <span className="sub">{P ? e.name : e.phys || (A ? <span className="um">— 미매핑</span> : '—')}</span>
      </div>
      <div className="pk">
        {pk.map(row)}
        {isNew && d.attrPk && (
          <div className="ar pkr">
            <NameAssist key={d.attrEdit} eid={e.id} aid={null} initial="" placeholder="식별자 입력 · Enter" />
          </div>
        )}
      </div>
      {rest.map(row)}
      {isNew && !d.attrPk && (
        <div className="ar">
          <NameAssist key={d.attrEdit} eid={e.id} aid={null} initial="" />
        </div>
      )}
      <div className="more">+ {rest.length}개 속성</div>
      <SubtypeBox v={subtypeOfKey(d.subt)} layout={d.layout} />
      {/* T-P5-406 · BH-model-561: 설정 › 시스템 컬럼 세트(물리 · 통합 — 목업 nodeHTML 624 .sysc) */}
      {d.sysc ? <div className="sysc">{d.sysc}</div> : null}
    </div>
  );
}

/** 서브타입 표시(BH-model-179 — 목업 nodeHTML subL · subP 620 ~ 622): 논리 = ‘X|O 서브타입 · <종류> · 구분 <속성>’ + 하위 목록, 물리 = ‘서브타입 → <전략>’(합침이면 구분 컬럼), 통합 = 둘 다 */
function SubtypeBox({ v, layout }: { v: SubtypeView | null; layout: EntityNodeData['layout'] }) {
  if (!v) return null;
  const logical = (
    <div className="subt">
      <div className="cap">
        <b>{v.mark}</b>서브타입 · {v.kind} · 구분 {v.disc}
      </div>
      <div className="kids">
        {v.kids.map((k, i) => (
          <span key={i}>{k}</span>
        ))}
      </div>
    </div>
  );
  const phys = (
    <div className="subt">
      <div className="cap">
        {subtypePhysCap(v, layout === 'A' ? 'A' : 'P')}
        {v.strat === 'one' && v.discPhys && (
          <>
            {' · 구분 컬럼 '}
            <span className="mono">{v.discPhys}</span>
          </>
        )}
      </div>
    </div>
  );
  if (layout === 'L') return logical;
  if (layout === 'P') return phys;
  return (
    <>
      {logical}
      {phys}
    </>
  );
}

function EntityNodeView({ data }: NodeProps) {
  return <EntityBody d={data as EntityNodeData} />;
}

const same = (a: NodeProps, b: NodeProps) => {
  const x = a.data as EntityNodeData, y = b.data as EntityNodeData;
  return (
    x.entity === y.entity && x.layout === y.layout && x.fk === y.fk && x.sel === y.sel && x.remote === y.remote && x.rename === y.rename && x.attrEdit === y.attrEdit && x.attrPk === y.attrPk && x.tab === y.tab && x.fresh === y.fresh && x.pend === y.pend && x.ghost === y.ghost && x.gone === y.gone && x.goneLocked === y.goneLocked && x.subt === y.subt && x.sysc === y.sysc
  );
};
export const EntityNode = memo(EntityNodeView, same);
