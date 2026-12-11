/**
 * 모델 트리 아래 ‘최근 연 엔터티’(목업 app.js 3215 · 3232 ~ 3235줄 #tr-rec — BH-model-137).
 * 서버가 준 영역 목록에 없는 영역은 빼고(R-11), 지금 연 영역의 엔터티는 지금 이름으로(지웠으면 빼고) 보인다. 지금 연 영역이면 화면을 옮기지 않고 그 자리에서 고른다.
 */
import { useEffect, useReducer, type MouseEvent } from 'react';
import { Link } from 'react-router';
import { canUser } from '@neodb/rules';
import { useMeData, useToday } from '../context';
import { meToActor, rulesCtxFor } from '../session/access';
import { Icon } from './icons';
import { useAreas, useSystems } from '../pages/system/useCatalog';
import { RECENT_EVENT, dropRecent, listRecent, type RecentEnt } from './recentEnts';
import { sendTree, treeDataLive, useTreeBridge } from './treeCmdBus';

/** 서버가 지금 허용한 영역인가 — true · false(목록에 없음) · null(아직 · 읽지 못함). 최근 목록은 셋까지라 시스템도 셋까지 */
function useAllowedAreas(systems: readonly string[]): (r: RecentEnt) => boolean | null {
  const sysQ = useSystems(true, { passive: true });
  const codes = [...new Set(systems)];
  const known = (c: string | undefined) => (c && sysQ.data?.some((s) => s.code === c) ? c : null);
  const qs = [useAreas(known(codes[0]), { passive: true }), useAreas(known(codes[1]), { passive: true }), useAreas(known(codes[2]), { passive: true })];
  return (r) => {
    if (!sysQ.data) return null;
    if (!known(r.system)) return false;
    const areas = qs[codes.indexOf(r.system)]?.data;
    return areas ? areas.some((a) => a.id === r.area) : null;
  };
}

export function RecentEnts() {
  const me = useMeData();
  const today = useToday();
  const br = useTreeBridge();
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    window.addEventListener(RECENT_EVENT, redraw);
    return () => window.removeEventListener(RECENT_EVENT, redraw);
  }, []);
  const actor = meToActor(me);
  const ctx = rulesCtxFor(actor, today);
  const here = br.onPage && br.data && br.data.user === me.id && treeDataLive() ? br.data : null;
  const all = listRecent(me.id);
  const allowed = useAllowedAreas(all.map((r) => r.system));
  // 서버가 준 목록에 없는 영역(삭제 · 범위 밖)은 저장에서도 지운다 — 목록을 읽지 못했으면 지우지 않는다
  const gone = all.filter((r) => allowed(r) === false).map((r) => r.area).join('\n');
  useEffect(() => {
    if (gone) dropRecent(me.id, gone.split('\n'));
  }, [gone, me.id]);
  const list = all.flatMap((r) => {
    if (!allowed(r)) return [];
    if (!canUser({ ...ctx, systemOfArea: (a) => (a === r.area ? r.system : null) }, actor, 'model.view', { area: r.area })) return [];
    if (!here || here.area !== r.area) return [r];
    const e = here.entities.find((x) => x.id === r.id);
    return e ? [{ ...r, name: e.name }] : [];
  });
  const open = (ev: MouseEvent, r: RecentEnt) => {
    if (ev.ctrlKey || ev.metaKey || ev.shiftKey || here?.area !== r.area) return;
    if (sendTree({ type: 'select', area: r.area, kind: 'entity', id: r.id, fit: true, jump: true })) ev.preventDefault();
  };
  return (
    <div id="tr-rec">
      {list.length ? (
        list.map((r) => (
          <Link key={`${r.area}/${r.id}`} className="tl" to={`/model?area=${encodeURIComponent(r.area)}&focus=${encodeURIComponent(r.id)}`} onClick={(ev) => open(ev, r)}>
            <Icon name="history" />
            <span className="tt">{r.name}</span>
            <span className="tn">{r.areaName}</span>
          </Link>
        ))
      ) : (
        <div className="tempty">모델에서 엔터티를 열면 여기에 남습니다</div>
      )}
    </div>
  );
}
