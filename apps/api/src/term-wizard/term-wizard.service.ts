/**
 * 용어 자동분석(T-P3-602b · SC-35) — ① ~ ③ 분석(저장하지 않는 조회) · 저장한 분석(만든 사람만). ④ 신청 · ⑤ 모델 반영은 있던 길(결재 · 후보 큐 · 표준 맞추기).
 * 권한: 가드(@Can model.view) + 서비스 재검사(영역 열람 범위).
 */
import { HttpException, Injectable } from '@nestjs/common';
import type { DbTx } from '@neodb/db';
import { TERM_LIMITS, type Actor, type StdAlignValue } from '@neodb/domain';
import { dbmsKey, lookupDenyCode, termDomainIndex, termLexicon } from '@neodb/rules';
import { parseIfMatch } from '../approvals/approvals-input.js';
import { loadRulesCtx } from '../approvals/approvals.sql.js';
import { InjectDb, type Db } from '../common/db.provider.js';
import { fail } from '../common/errors.js';
import { areaGate, deny, notFound } from '../model-imports/access.js';
import { rulesCtx } from '../model-imports/plan-context.js';
import { docsOfSnapshots } from '../model-versions/model-versions.sql.js';
import { snapshotDocAccess } from '../model-versions/visible-doc.js';
import { loadCheckPolicy } from '../rules-policy/policy-read.js';
import { domainTypes, loadWorkModel, scopedJudgeInput, systemDbms, versionRow, type VersionRow } from '../std-align/context.js';
import { judgeRowsNow } from '../std-align/std-align-calc.js';
import { areaIdOf, parseVer } from '../std-align/std-align-input.js';
import { analyzeInChunks, judgeInChunks, markHidden, parseAnalysisRequest, parseDraftBody, shortNames, targetsOf, unknownNames, usedDomainIds } from './term-analysis-calc.js';
import { deleteDraft, loadTermSource, readDraft, saveDraft, suggestedAbbrs, type DraftRow } from './term-wizard.sql.js';

@Injectable()
export class TermWizardService {
  constructor(@InjectDb() private readonly db: Db) {}

  private area(actor: Actor, rawId: string, action: string) {
    const id = areaIdOf(rawId);
    if (id) return areaGate(this.db, actor, 'model.view', id, action);
    const d = lookupDenyCode(rulesCtx(), actor, 'model.view', { system: '' }, false);
    throw d ? deny(d, action, 'model.view') : notFound();
  }

  /** 결재 중 버전의 제출본 — 그 문서를 볼 수 있는 사람만(표준 맞추기와 같은 판정). 여기서는 403(BH-term-wizard-081) */
  private async reviewGate(tx: DbTx, actor: Actor, v: VersionRow): Promise<void> {
    if (v.state !== 'review') return;
    const { ctx, users } = await loadRulesCtx(tx);
    const docs = v.snapshotId ? (await docsOfSnapshots(tx, [v.snapshotId])).get(v.snapshotId) ?? [] : [];
    if (!v.snapshotId || !snapshotDocAccess(ctx, users.get(actor.id), { snapshotId: v.snapshotId, version: v, docs })) throw fail('FORBIDDEN_SCOPE', { action: '용어 자동분석' });
  }

  async run(actor: Actor, rawArea: string, rawVer: string, body: unknown) {
    const area = await this.area(actor, rawArea, '용어 자동분석');
    const ver = parseVer(rawVer);
    const req = parseAnalysisRequest(body);
    // 상태 · 열람 판정 · 모델 · 사전은 한 시점에서 읽고, 계산은 연결을 돌려준 뒤에 한다(행이 많으면 몇 초 걸린다)
    const x = await this.db.transaction(async (tx) => {
      const v = await versionRow(tx, area.id, ver);
      if (!v) throw notFound();
      await this.reviewGate(tx, actor, v);
      const work = await loadWorkModel(tx, area.id, ver).catch((e: unknown) => { throw e instanceof HttpException ? e : fail('SERVER_UNAVAILABLE'); });
      const policy = await loadCheckPolicy(tx);
      const dbms = dbmsKey(await systemDbms(tx, area.systemCode));
      const o = req.optionsWith(policy.naming.sep);
      const model = shortNames(work.model);
      return { v, work, model, policy, dbms, o, ji: await scopedJudgeInput(tx, model, area.systemCode), src: await loadTermSource(tx, actor, area.systemCode) };
    }, { isolationLevel: 'repeatable read', accessMode: 'read only' });

    const judged = await judgeInChunks(x.model, (part) => judgeRowsNow(part, x.ji, { policy: x.policy, dbms: x.dbms }));
    const seen = new Set(x.src.domains.map((d) => d.id));
    const targets = targetsOf(x.work.model, judged, { ...req, entityRows: x.o.entityRows }, seen);
    if (targets.length > TERM_LIMITS.rows) throw fail('VALIDATION_FORMAT', { label: '분석할 엔터티' }, { field: 'entities' });
    const base = termLexicon(x.src, x.o.newWords);
    // 이 영역의 관례 — 고른 엔터티가 아니라 모델 전체의 표준 속성에서
    const ok = targetsOf(x.model, judged, { entities: null, rowKeys: null, entityRows: false }, seen).filter((t) => t.st === 'ok');
    const rows = markHidden(await analyzeInChunks(targets, x.o, { ...base, areaDomains: termDomainIndex(ok, base) }, req.chosen), x.src.hiddenWords);

    const ids = usedDomainIds(rows);
    const types = await domainTypes(this.db, ids, area.systemCode, x.dbms);
    const name = new Map(x.src.domains.map((d) => [d.id, d.name]));
    return {
      ver, srcSeq: x.work.seq, locked: x.v.state === 'edit' ? null : x.v.state, rows,
      domains: Object.fromEntries(ids.map((id) => [id, { name: name.get(id) ?? id, type: types[id]?.t ?? null, length: types[id]?.len ?? null, scale: types[id]?.scale ?? null } satisfies Record<string, StdAlignValue>])),
      suggest: await suggestedAbbrs(this.db, actor, unknownNames(rows)),
    };
  }

  /* ---------- 저장한 분석 ---------- */

  /** 이 영역을 더 볼 수 없으면 저장한 것을 지운 뒤 거절한다(R-28) */
  private async draftArea(actor: Actor, rawArea: string): Promise<string> {
    try {
      return (await this.area(actor, rawArea, '저장한 분석 보기')).id;
    } catch (e) {
      const id = areaIdOf(rawArea);
      if (id && e instanceof HttpException) await deleteDraft(this.db, actor.id, id);
      throw e;
    }
  }

  /** 저장한 것이 없으면 null(204) — 404는 영역이 없을 때뿐 */
  async getDraft(actor: Actor, rawArea: string): Promise<DraftRow | null> {
    return (await readDraft(this.db, actor.id, await this.draftArea(actor, rawArea))) ?? null;
  }

  async saveDraft(actor: Actor, rawArea: string, ifMatch: string | undefined, body: unknown): Promise<DraftRow> {
    const areaId = await this.draftArea(actor, rawArea);
    const rev = parseIfMatch(ifMatch, 0);
    const r = await saveDraft(this.db, actor.id, areaId, rev, parseDraftBody(body));
    if (!r) throw fail('CONFLICT_STALE_REVISION');
    return r;
  }

  async removeDraft(actor: Actor, rawArea: string): Promise<void> {
    const id = areaIdOf(rawArea);
    if (!id) throw fail('VALIDATION_FORMAT', { label: '업무 영역' }, { field: 'areaId' });
    await deleteDraft(this.db, actor.id, id);
  }
}
