/** 모델 트리 거르기 메뉴(목업 app.js #mn-tf 3200 · 3496 ~ 3504) — 고르는 동안 닫히지 않는다 */
import { DropMenu } from './DropMenu';
import { Icon } from './icons';
import type { Flt } from './objTreeRows';
import type { Density } from './prefs';

const CHECKS: ReadonlyArray<['bad' | 'ex' | 'noref', string]> = [
  ['bad', '미준수만'],
  ['ex', '예외 있는 것만'],
  ['noref', '참조 숨기기'],
];
const CLS: ReadonlyArray<[Flt['cls'], string]> = [
  ['', '전체'],
  ['M', '기준'],
  ['A', '거래'],
  ['H', '이력'],
  ['K', '코드'],
];
const DENS: ReadonlyArray<[Density, string]> = [
  ['compact', '촘촘'],
  ['default', '기본'],
  ['comfy', '넓게'],
];

export function TreeFilter({ flt, onFlt, den, onDen }: { flt: Flt; onFlt: (f: Flt) => void; den: Density; onDen: (d: Density) => void }) {
  return (
    <DropMenu buttonClass="tfb" ariaLabel="거르기" label={<Icon name="filter" size={14} />}>
      {() => (
        <div id="mn-tf">
          {CHECKS.map(([k, label]) => (
            <label key={k} className="mi">
              <input type="checkbox" data-tf={k} checked={flt[k]} onChange={(e) => onFlt({ ...flt, [k]: e.target.checked })} /> {label}
            </label>
          ))}
          <div className="sep" />
          <div className="mi">
            분류
            <span className="seg u-ml-auto" role="group" aria-label="분류">
              {CLS.map(([c, label]) => (
                <button key={c} type="button" data-tc={c} className={flt.cls === c ? 'on' : ''} aria-pressed={flt.cls === c} onClick={() => onFlt({ ...flt, cls: c })}>
                  {label}
                </button>
              ))}
            </span>
          </div>
          <div className="sep" />
          <div className="mi">
            행 간격
            <span className="seg u-ml-auto" role="group" aria-label="트리 행 간격">
              {DENS.map(([d, label]) => (
                <button key={d} type="button" data-tden={d} className={den === d ? 'on' : ''} aria-pressed={den === d} onClick={() => onDen(d)}>
                  {label}
                </button>
              ))}
            </span>
          </div>
        </div>
      )}
    </DropMenu>
  );
}
