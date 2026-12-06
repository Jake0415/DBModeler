// 시나리오 DB 점유 표시(T-P1-13c · TP113-06) — 같은 DB를 두 작업자가 동시에 다시 만들지 않게.
// Playwright · pg 에 기대지 않는다(단위 시험: scripts/test/scenario-db-claim.test.ts).
// - 게시: 소유 정보를 임시 파일에 다 쓴 뒤 linkSync 로 점유 파일 이름을 붙인다 — 이미 있으면 EEXIST(원자적). 점유 파일은 늘 다 쓰인 상태로만 보인다.
// - 거두기: 끝난 작업자(또는 이 작업자)의 점유만. renameSync 로 떼어 낸 뒤 떼어 낸 파일이 판단한 그 파일(내용 · inode · mtime · 크기)인지 다시 보고,
//   다르면(그 사이 다른 작업자가 새로 점유) 제자리로 되돌린다.
// - 비었거나 읽을 수 없는 점유 파일(다른 방식으로 쓰는 중)은 ‘살아 있음’ — 기다린다. 오래(STALE_UNREADABLE_MS) 그대로면 버려진 것으로 본다.
import { linkSync, readFileSync, renameSync, rmSync, statSync, writeFileSync, type BigIntStats } from 'node:fs';
import { randomBytes } from 'node:crypto';

export interface Holder { pid: number; file: string; at: string }
export interface ClaimOptions {
  /** 점유 파일 경로 */
  lockFile: string;
  /** 이 작업자를 쓰는 시험 파일(오류 문구용) */
  file: string;
  /** 앞 작업자 정리를 기다리는 시간 */
  waitMs?: number;
  /** 소유자 pid(기본 process.pid) — 단위 시험이 두 작업자를 흉내 낼 때 */
  pid?: number;
  /** DB 이름(오류 문구용) */
  db?: string;
  /** 단위 시험용 끼어들기 지점: 점유 파일을 게시하기 직전 */
  onBeforePublish?: () => void;
  /** 단위 시험용 끼어들기 지점: 끝난 작업자의 점유를 거두기 직전 */
  onBeforeReclaim?: () => void;
}

const STALE_UNREADABLE_MS = 60_000;

export const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
};
const parse = (raw: string): Holder | null => {
  try {
    const h = JSON.parse(raw) as Holder;
    return typeof h?.pid === 'number' ? h : null;
  } catch {
    return null;
  }
};
export function readHolder(p: string): Holder | null {
  try {
    return parse(readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}

interface Snapshot { raw: string; st: BigIntStats }
function snapshot(p: string): Snapshot | null {
  try {
    const st = statSync(p, { bigint: true });
    const raw = readFileSync(p, 'utf8');
    return { raw, st };
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw e;
  }
}
const same = (a: Snapshot, b: Snapshot) =>
  a.raw === b.raw && a.st.ino === b.st.ino && a.st.mtimeNs === b.st.mtimeNs && a.st.size === b.st.size;
const tag = (pid: number) => `${pid}.${randomBytes(6).toString('hex')}`;

/** 판단한 그 점유 파일(seen)만 떼어 낸다. 그 사이 바뀌었으면 되돌리고 false. */
function reclaim(p: string, seen: Snapshot, pid: number, file: string): boolean {
  const grave = `${p}.${tag(pid)}.stale`;
  try {
    renameSync(p, grave);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return false; // 다른 작업자가 먼저 거뒀다
    throw e;
  }
  const taken = snapshot(grave);
  if (taken && same(taken, seen)) {
    rmSync(grave, { force: true });
    return true;
  }
  // 다른 작업자가 새로 점유한 파일을 떼어 냈다 — 제자리로
  try {
    linkSync(grave, p);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'EEXIST') {
      throw new Error(`병렬 초기화 — 설정 확인: 점유 파일 ${p}를 거두는 사이 여러 작업자가 동시에 점유했다(${file}).`);
    }
    throw e;
  } finally {
    rmSync(grave, { force: true });
  }
  return false;
}

/** 이 작업자가 DB를 점유한다. 살아 있는(또는 쓰는 중인) 다른 작업자가 쥐고 있으면 잠깐(앞 작업자 정리 시간) 기다린 뒤 분명한 오류로 실패한다. */
export async function claimDb(o: ClaimOptions): Promise<void> {
  const p = o.lockFile;
  const pid = o.pid ?? process.pid;
  const until = Date.now() + (o.waitMs ?? 15_000);
  const tmp = `${p}.${tag(pid)}.tmp`;
  writeFileSync(tmp, JSON.stringify({ pid, file: o.file, at: new Date().toISOString() } satisfies Holder));
  try {
    for (;;) {
      try {
        o.onBeforePublish?.();
        linkSync(tmp, p);
        return;
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
      }
      const seen = snapshot(p);
      if (!seen) continue; // 그 사이 풀렸다
      const h = parse(seen.raw);
      const abandoned = h ? h.pid === pid || !alive(h.pid) : Date.now() - Number(seen.st.mtimeMs) > STALE_UNREADABLE_MS;
      if (abandoned) {
        o.onBeforeReclaim?.();
        if (reclaim(p, seen, pid, o.file)) continue;
      }
      if (Date.now() > until) {
        const who = h ? `pid ${h.pid} · ${h.file} · ${h.at}` : '소유 정보를 쓰는 중';
        throw new Error(
          `병렬 초기화 — 설정 확인: 시나리오 DB ${o.db ?? p}를 다른 작업자(${who})가 쓰는 중에 ${o.file}이(가) 다시 만들려 했다. ` +
            'DB를 다시 만드는 시험 파일은 playwright.config.ts 의 workers 1 프로젝트(DB_RESET_DIRS 경로)에 둔다.',
        );
      }
      await new Promise((r) => setTimeout(r, 250));
    }
  } finally {
    rmSync(tmp, { force: true });
  }
}
/** 자기 점유만 푼다 */
export function releaseDb(lockFile: string, pid = process.pid): void {
  const seen = snapshot(lockFile);
  if (seen && parse(seen.raw)?.pid === pid) reclaim(lockFile, seen, pid, 'release');
}
