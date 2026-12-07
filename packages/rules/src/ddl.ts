import type { Dbms, DdlBasisKind, DdlEndedStep, DdlPreset, DdlScope, GateBFix, GateBLevel, LogicalType, NamingTemplate, StdStatus } from '@neodb/domain';
import type { SystemTypeMap } from './type-map.js';
export interface DdlAttr { id: string; name: string; phys: string; type: string | null; len: number | null; scale: number | null; pk: boolean; nn: boolean; desc: string; del?: unknown }
export interface DdlEntity { id: string; name: string; phys: string; desc: string; ref?: { area: string; id: string } | null; attrs: DdlAttr[]; del?: unknown }
export interface DdlRelation { id: string; from: string; to: string; kind: string; onDelete: string; fk: Array<{ child: string; parent: string }>; del?: unknown }
export interface DdlExtra { attrs?: Record<string, { def?: string; s?: StdStatus; exReason?: string }>; relations?: Record<string, { noFk?: string }>; entities?: Record<string, { uks?: string[][] }> }
export interface DdlModel { entities: DdlEntity[]; relations: DdlRelation[]; extra?: DdlExtra }
export interface DdlProvenance { kind: DdlBasisKind; ver: number; docId: string | null; snapshotHash: string | null; step?: DdlEndedStep }
export interface DdlInput { model: DdlModel; base?: DdlModel | null; dbms: Dbms; schema: string; types: readonly LogicalType[]; typeMap?: SystemTypeMap; naming: NamingTemplate;
  opts: { preset: DdlPreset; comments?: boolean; fk?: boolean; scope: DdlScope; tables?: readonly string[] };
  header: { system: string; area: string; badge: string; provenance: DdlProvenance; baseVer?: number | null };
  invariants?: ReadonlyArray<{ code: string; ids: readonly string[]; message: string }>; policy?: unknown; takenNames?: readonly string[] }
export interface Finding { id: string; lvl: GateBLevel; msg: string; entityId?: string; attrId?: string; relId?: string; fix: GateBFix }
export interface GateBResult { block: Finding[]; warn: Finding[]; counts: { tables: number; relations: number; block: number; warn: number } }
export interface DdlResult { lines: Array<{ text: string; kind: 'stmt' | 'comment' | 'error'; entityId?: string }>; text: string; lineCount: number; gate: GateBResult; renames: Array<{ from: string; to: string; tmp: boolean }> }
export function provenanceLine(_p: DdlProvenance): string { throw new Error('미구현'); }
export function ddl(_i: DdlInput): DdlResult { throw new Error('미구현'); }
