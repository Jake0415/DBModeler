import type { Actor, ModelVersionState } from '@neodb/domain';
import type { Db } from '../common/db.provider.js';
import { AppError } from '../common/errors.js';
import { liveTables } from '../model-versions/work-state.js';
import { areaFor, basisCtx, resolveBasis, type BasisQuery } from './basis.js';
import { complianceAt } from './outputs.service.js';

export interface AreaBadIn { id: string; version: { ver: number; state: ModelVersionState } }
/** 같은 기준 사본에서 센 엔터티 수 · 미준수 수 */
export interface AreaBad { tables: number; bad: number }

/**
 * 영역마다 미준수 수(T-P3-052 · BH-model-108 — 목업 model.html 2717 compOf(mo).bad) — 준수율 조회(getCompliance)와 같은 기준(resolveBasis)과 같은 계산(complianceAt).
 * 기준은 영역의 지금 버전: 작업본 · 확정본은 그 버전, 결재 중은 제출 사본(볼 수 없으면 마지막 확정본 — app.js areaView).
 * 아직 열지 않은 작업 버전은 resolveBasis가 기준 확정본을 본문으로 읽는다(TP3052-03). 엔터티 수도 같은 읽기(한 스냅샷)의 같은 본문에서 센다.
 * 볼 수 있는 모델이 없는 영역은 결과에 없다.
 */
export async function areaBads(db: Db, actor: Actor, areas: readonly AreaBadIn[]): Promise<Map<string, AreaBad>> {
  return db.transaction(async (tx) => {
    const out = new Map<string, AreaBad>();
    const b = await basisCtx(tx, actor);
    for (const a of areas) {
      const queries: BasisQuery[] = a.version.state === 'edit' ? [{ basis: 'work' }] : a.version.state === 'confirmed' ? [{ basis: 'confirmed', ver: a.version.ver }] : [{ basis: 'review' }, {}];
      for (const q of queries) {
        try {
          const { area, system } = await areaFor(tx, b, a.id, 'model.view', '미준수 수를 조회');
          const basis = await resolveBasis(tx, b, area, system, q);
          out.set(a.id, { tables: liveTables(basis.model.entities), bad: (await complianceAt(tx, system, basis)).c.bad });
          break;
        } catch (e) {
          // 볼 수 없거나 그사이 바뀐 버전 — 다음 기준으로, 없으면 이 영역은 칸 없음
          if (!(e instanceof AppError) || ![403, 404].includes(e.getStatus())) throw e;
        }
      }
    }
    return out;
  }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
}
