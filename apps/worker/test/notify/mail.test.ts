// T-P4-303 — 메일 받는 사람(결재선 담당자만) · 재시도 간격 · 비밀 참조 읽기 · SMTP 전송 옵션 · 만료 예정 알림 일수(순수 함수).
import { mkdtempSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MAIL_RETRY, type Actor, type NotifyPrefs } from '@neodb/domain';
import type { NotifyApprDoc, NotifyApprEvent, RulesCtx } from '@neodb/rules';
import { apprMailTo, mailRetryDelaySec, readSecretRef, smtpTransportOptions } from '../../src/notify/mail.js';
import { expiryNoticeDays } from '../../src/jobs/expiry.js';

const user = (id: string, roles: Actor['roles'], o: Partial<Actor> = {}): Actor => ({ id, name: id, roles, systems: ['ERP'], areas: [], status: 'active', kind: 'in', ...o } as Actor);
const ctx = (users: Actor[]): RulesCtx => ({
  today: '2026-12-13', users, systemOfArea: () => null,
  org: { finalDict: true, selfAppr: false, finalModel: {} },
});
const doc = (o: Partial<NotifyApprDoc> = {}): NotifyApprDoc => ({ id: 'D-1', type: 'dict', step: 'final', req: 'tmod', cc: ['tcc'], line: ['da', 'final'], title: '고객 용어', hist: [], ...o } as NotifyApprDoc);
const ev = (act: NotifyApprEvent['act'], actor: string, from: string | null, to: string): NotifyApprEvent => ({ act, from, to, actor: { id: actor, name: actor }, reqName: 'tmod', why: '' } as NotifyApprEvent);
const USERS = [user('tmod', ['modeler']), user('tda', ['da']), user('tda2', ['da']), user('town', ['owner']), user('tcc', ['biz']), user('tstop', ['da'], { status: 'stopped' })];

describe('결재선 메일 받는 사람(목업 settings 91줄 — 결재선 담당자만)', () => {
  it('결재 요청은 지금 차례 결재자에게만 — 참조 · 신청자 · 중지 계정은 받지 않는다', () => {
    const to = apprMailTo(ctx(USERS), doc({ step: 'da' }), ev('submit', 'tmod', null, 'da'), [], new Map());
    expect(to.map((t) => t.userId).sort()).toEqual(['tda', 'tda2']);
    expect(to.every((t) => t.kind === 'appr')).toBe(true);
  });
  it('승인은 신청자와 앞 단계 결재자에게 — 실행한 사람 · 참조는 받지 않는다', () => {
    const to = apprMailTo(ctx(USERS), doc({ step: 'done' }), ev('approve', 'town', 'final', 'done'), ['tda', 'town'], new Map());
    expect(to.map((t) => t.userId).sort()).toEqual(['tda', 'tmod']);
  });
  it('회수는 앞 단계 결재자에게(신청자 본인이 회수) · 의견 · 실행 취소는 메일 없음', () => {
    const c = ctx(USERS);
    expect(apprMailTo(c, doc({ step: 'withdrawn' }), ev('withdraw', 'tmod', 'final', 'withdrawn'), ['tda'], new Map()).map((t) => t.userId)).toEqual(['tda']);
    expect(apprMailTo(c, doc({ step: 'final' }), ev('comment', 'tda', 'final', 'final'), ['tda'], new Map())).toEqual([]);
    expect(apprMailTo(c, doc({ step: 'final' }), ev('reject', 'town', 'final', 'rejected'), ['tstop'], new Map()).map((t) => t.userId)).toEqual(['tmod']);
  });
  it('신청자가 ‘내 신청 결과’ 메일을 끄면 신청자는 빠진다(결재 요청 메일은 끌 수 없다)', () => {
    const prefs = new Map<string, NotifyPrefs>([['tmod', { appOff: [], mailOff: ['res'] }], ['tda', { appOff: [], mailOff: ['res'] }]]);
    expect(apprMailTo(ctx(USERS), doc({ step: 'rejected' }), ev('reject', 'town', 'final', 'rejected'), [], prefs)).toEqual([]);
    expect(apprMailTo(ctx(USERS), doc({ step: 'da' }), ev('submit', 'tmod', null, 'da'), [], prefs).map((t) => t.userId).sort()).toEqual(['tda', 'tda2']);
  });
});

describe('메일 재시도 간격(domain MAIL_RETRY — 60초부터 두 배, 상한 1시간)', () => {
  it('1 → 60초, 2 → 120초, 상한', () => {
    expect(mailRetryDelaySec(1)).toBe(MAIL_RETRY.delaySec);
    expect(mailRetryDelaySec(2)).toBe(MAIL_RETRY.delaySec * 2);
    expect(mailRetryDelaySec(20)).toBe(3600);
  });
});

describe('SMTP 비밀번호 참조 읽기(D-136 ③ — 같은 범위 함수)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'neodb-sec-'));
  const sec = join(dir, 'secrets');
  mkdirSync(sec);
  writeFileSync(join(sec, 'smtp'), 'pw-from-file\nnext-line');
  writeFileSync(join(dir, 'outside'), 'nope');
  const posix = (p: string) => p.replace(/\\/g, '/').replace(/^([A-Za-z]):/, '');
  it('env: 허용 이름만 · 값이 없으면 던진다(값은 메시지에 없다)', () => {
    expect(readSecretRef('env:SMTP_PASSWORD', { SMTP_PASSWORD: 's3cret' })).toBe('s3cret');
    expect(() => readSecretRef('env:HOME', { HOME: 'x' })).toThrow(/범위/);
    expect(() => readSecretRef('env:NEODB_SECRET_SMTP', {})).toThrow(/비어/);
  });
  it('file: 비밀 폴더 아래 파일만 — 첫 줄', () => {
    if (process.platform === 'win32') {
      // Windows 시험 기계: 경로가 드라이브로 시작해 file:/ 참조 모양이 될 수 없다 — 읽기 함수에 파일 읽기를 넘겨 검사만 본다
      const env = { NEODB_SECRETS_DIR: '/run/secrets' };
      const read = (p: string) => (p === '/run/secrets/smtp' ? 'pw-from-file\nx' : (() => { throw new Error('없음'); })());
      expect(readSecretRef('file:/run/secrets/smtp', env, { readFile: read, realpath: (p) => p })).toBe('pw-from-file');
      expect(() => readSecretRef('file:/etc/passwd', env, { readFile: read, realpath: (p) => p })).toThrow(/범위/);
      expect(() => readSecretRef('file:/run/secrets/link', env, { readFile: read, realpath: () => '/etc/shadow' })).toThrow(/범위/);
      return;
    }
    const env = { NEODB_SECRETS_DIR: posix(sec) };
    expect(readSecretRef(`file:${posix(join(sec, 'smtp'))}`, env)).toBe('pw-from-file');
    expect(() => readSecretRef(`file:${posix(join(dir, 'outside'))}`, env)).toThrow(/범위/);
    symlinkSync(join(dir, 'outside'), join(sec, 'link'));
    expect(() => readSecretRef(`file:${posix(join(sec, 'link'))}`, env)).toThrow(/범위/);
  });
});

describe('SMTP 전송 옵션(보안 칸)', () => {
  const base = { host: 'mail.example.org', port: 587, from: 'neodb@example.org', user: null, pass: null } as const;
  it('tls = 처음부터 TLS, starttls = 반드시 STARTTLS, none = TLS 안 씀', () => {
    expect(smtpTransportOptions({ ...base, security: 'tls', port: 465 })).toMatchObject({ host: 'mail.example.org', port: 465, secure: true });
    expect(smtpTransportOptions({ ...base, security: 'starttls' })).toMatchObject({ secure: false, requireTLS: true });
    expect(smtpTransportOptions({ ...base, security: 'none', port: 25 })).toMatchObject({ secure: false, ignoreTLS: true });
  });
  it('사용자가 있으면 인증, 없으면 인증 없음', () => {
    expect(smtpTransportOptions({ ...base, security: 'starttls', user: 'neodb', pass: 'pw' }).auth).toEqual({ user: 'neodb', pass: 'pw' });
    expect(smtpTransportOptions({ ...base, security: 'starttls' }).auth).toBeUndefined();
  });
});

describe('만료 예정 알림 일수(domain EXPIRY_NOTICE_DAYS 30 · 7 · 1)', () => {
  it('남은 날이 들어가는 가장 작은 단계 — 늦게 돌아도 한 번', () => {
    expect([31, 30, 8, 7, 2, 1, 0, -1].map(expiryNoticeDays)).toEqual([null, 30, 30, 7, 7, 1, 1, null]);
  });
});
