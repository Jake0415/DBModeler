// Mailpit 메일 확인 도우미(T-P4-306) — 개발 compose(infra/dev/compose.sso-mail.yml)의 로컬 SMTP 수신기. E2E(307)가 확인 요청 · 결재선 메일 수신을 본다.
// MAILPIT_URL(기본 http://localhost:18025)의 REST API(/api/v1)만 쓴다. 받는 사람 · 제목으로 찾고, 본문을 읽고, 시험 앞에서 비운다.
// 동시에 도는 다른 worktree 시험도 같은 수신기를 쓸 수 있으니 clearMail은 이 시험이 단독일 때만 쓰고, 보통은 받는 사람 · 제목 · since로 좁힌다.

export interface MailConn { baseUrl?: string }
export interface MailSummary { id: string; subject: string; to: string[]; from: string; created: string }
export interface MailBody extends MailSummary { text: string; html: string }
export interface MailQuery { to?: string; subject?: string; since?: Date }

export const mailpitUrl = (): string => (process.env.MAILPIT_URL ?? 'http://localhost:18025').replace(/\/+$/, '');
const base = (c?: MailConn) => (c?.baseUrl ?? mailpitUrl()).replace(/\/+$/, '');

async function api(path: string, c?: MailConn, init?: RequestInit): Promise<unknown> {
  let r: Response;
  try {
    r = await fetch(`${base(c)}/api/v1${path}`, init);
  } catch (e) {
    throw new Error(`Mailpit(${base(c)})에 닿지 않습니다 — infra/dev/compose.sso-mail.yml을 띄웠는지 확인: ${(e as Error).message}`);
  }
  if (!r.ok) throw new Error(`Mailpit ${init?.method ?? 'GET'} ${path} → ${r.status}`);
  const t = await r.text();
  try { return JSON.parse(t); } catch { return t; }
}
/** Mailpit 검색어 값 따옴표(큰따옴표 · 역슬래시는 뺀다 — 주소 · 제목 조각에는 없다) */
const qv = (s: string) => `"${s.replace(/["\\]/g, '')}"`;

interface RawMsg { ID: string; Subject: string; To: Array<{ Address: string }> | null; From: { Address: string } | null; Created: string }
const toSummary = (m: RawMsg): MailSummary => ({ id: m.ID, subject: m.Subject, to: (m.To ?? []).map((x) => x.Address), from: m.From?.Address ?? '', created: m.Created });

/** 받은 메일 찾기(최근 것 먼저) — to는 받는 주소 그대로, subject는 제목 조각 */
export async function findMail(q: MailQuery, c?: MailConn): Promise<MailSummary[]> {
  const terms = [q.to ? `to:${qv(q.to)}` : '', q.subject ? `subject:${qv(q.subject)}` : ''].filter(Boolean).join(' ');
  const res = (await api(terms ? `/search?query=${encodeURIComponent(terms)}&limit=200` : '/messages?limit=200', c)) as { messages?: RawMsg[] };
  const list = (res.messages ?? []).map(toSummary)
    // 서버 검색은 넓게 맞출 수 있으므로 여기서 다시 정확히 거른다
    .filter((m) => (!q.to || m.to.some((t) => t.toLowerCase() === q.to!.toLowerCase())) && (!q.subject || m.subject.includes(q.subject)) && (!q.since || new Date(m.created) >= q.since));
  return list;
}
/** 메일 한 통 본문(텍스트 · HTML) */
export async function readMail(id: string, c?: MailConn): Promise<MailBody> {
  const m = (await api(`/message/${encodeURIComponent(id)}`, c)) as RawMsg & { Text?: string; HTML?: string };
  return { ...toSummary(m), text: m.Text ?? '', html: m.HTML ?? '' };
}
/** 조건에 맞는 메일이 올 때까지 기다린다(기본 15초). 안 오면 받는 사람 · 제목을 넣은 오류 */
export async function waitForMail(q: MailQuery, c?: MailConn & { timeoutMs?: number; intervalMs?: number }): Promise<MailSummary> {
  const until = Date.now() + (c?.timeoutMs ?? 15_000);
  for (;;) {
    const found = await findMail(q, c);
    if (found[0]) return found[0];
    if (Date.now() >= until) throw new Error(`메일이 오지 않았습니다 — 받는 사람 ${q.to ?? '(아무나)'} · 제목 ${q.subject ?? '(아무거나)'}`);
    await new Promise((ok) => setTimeout(ok, c?.intervalMs ?? 500));
  }
}
/** 받은 메일 모두 지우기(단독 시험에서만) */
export async function clearMail(c?: MailConn): Promise<void> {
  await api('/messages', c, { method: 'DELETE' });
}
