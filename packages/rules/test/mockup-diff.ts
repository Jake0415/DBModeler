import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { ModelCheckModel } from '@neodb/rules';

/**
 * 목업 docDiffCount 원본 실행기(T-P2-602a2 골든 시험용) — app.js에서 docDiffCount와 그것이 부르는 함수의 **원본 소스**를 잘라 가짜 window 위에서 돌린다
 * (mockup-model-check.ts와 같은 방식). 바꾸는 것은 데이터 모양과 두 도우미뿐:
 *   - 서버 모델(DdlModel 꼴 + extra) → 목업 모델(E · a · R — 이름 n · 물리명 p · 타입 t · 관계 f/t). extra 칸은 그 항목 객체에 합친다(목업은 항목에 직접 둔다).
 *   - alignIds · ensureIds = 아무것도 안 함(입력 항목이 모두 안정 id를 가진다 — id 없는 옛 사본 짝짓기는 서버 입력에 없다). clone = structuredClone.
 */
const APP = readFileSync(fileURLToPath(new URL('../../../docs/ux/mockups/assets/app.js', import.meta.url)), 'utf8');
const LINES = APP.split('\n');

function grab(marker: string): string {
  const start = LINES.findIndex((l) => l.startsWith(`  ${marker}`));
  if (start < 0) throw new Error(`목업 app.js에서 찾지 못함: ${marker}`);
  const out = [LINES[start]!];
  for (let i = start + 1; i < LINES.length; i++) {
    const l = LINES[i]!;
    if (/^ {4,}\S/.test(l)) out.push(l);
    else break;
  }
  return out.join('\n');
}

const MARKERS = ['const isDel = ', 'window.isDel = ', 'window.liveItems = ', 'window.liveModel = ', 'window.typeParts = ', 'window.typeStr = ', 'window.relId = ', 'window.recoveryItems = ', 'window.docDiffCount = '];
const SRC = MARKERS.map(grab).join('\n');

type MockCount = { addE: number; delE: number; chgE: number; addA: number; delA: number; chgA: number; addR: number; delR: number; chgR: number; total: number; text: string };

function toMock(m: ModelCheckModel): unknown {
  const ex = m.extra ?? {};
  return {
    E: m.entities.map((e) => ({
      id: e.id, n: e.name, p: e.phys, desc: e.desc, ...(e.ref ? { ref: e.ref } : {}), ...(e.del != null ? { del: e.del } : {}), ...(ex.entities?.[e.id] ?? {}),
      a: e.attrs.map((a) => ({ id: a.id, n: a.name, p: a.phys, t: a.type, len: a.len, scale: a.scale, pk: a.pk, nn: a.nn, desc: a.desc, ...(a.del != null ? { del: a.del } : {}), ...(ex.attrs?.[a.id] ?? {}) })),
    })),
    R: m.relations.map((r) => ({ id: r.id, f: r.from, t: r.to, kind: r.kind, onDelete: r.onDelete, fk: r.fk, ...(r.del != null ? { del: r.del } : {}), ...(ex.relations?.[r.id] ?? {}) })),
  };
}

export function mockupDocDiffCount(a: ModelCheckModel, b: ModelCheckModel): MockCount {
  const win: Record<string, unknown> = {};
  const fn = new Function('window', 'clone', 'alignIds', 'ensureIds', 'syncSig', `with (window) { ${SRC}\n return window.docDiffCount; }`) as (...x: unknown[]) => (p: unknown, q: unknown) => MockCount;
  const proxy = new Proxy(win, { has: () => true, get: (t, k) => (k === Symbol.unscopables ? undefined : k in t ? t[k as string] : (globalThis as Record<string | symbol, unknown>)[k]), set: (t, k, v) => { t[k as string] = v; return true; } });
  win.window = proxy;
  for (const [k, v] of Object.entries({ clone: (x: unknown) => structuredClone(x), alignIds: () => undefined, ensureIds: () => undefined, syncSig: () => ({}) })) win[k] = v;
  const dd = fn(proxy, (x: unknown) => structuredClone(x), () => undefined, () => undefined, () => ({}));
  return dd(toMock(a), toMock(b));
}
