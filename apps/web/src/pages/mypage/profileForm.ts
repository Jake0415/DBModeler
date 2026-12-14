/**
 * 마이페이지 › 프로필 연락처 · 표시 이름 고치기(T-P4-203b · F-1441) — 목업 mypage.html 41 ~ 43 · 147 · 171 ~ 186줄.
 * - 칸 값은 서버(iamGetMyProfile)를 기준으로, 고친 칸만 draft에 둔다(저장 막대 건수 · 변경 보기 = 저장값과 다른 칸).
 * - 전화번호는 입력하는 대로 숫자만 + 하이픈(myRules fmtPhone — BH-mypage-004).
 * - 검사(BH-mypage-005 ~ 008): 목업 PROF_CHECK 순서 · 문구(myRules checkProfile). 이메일 중복은 저장 전에 서버 검사(iamCheckMyMail)로 —
 *   오류가 하나라도 있으면 저장 막대가 아무것도 저장하지 않는다(BH-mypage-058). 오류가 보이는 칸을 고치면 바로 다시 검사(BH-mypage-009).
 * - 저장(iamSetMyProfile · If-Match = rev): 감사 ‘내 연락처 수정’ · ‘표시 이름 수정’은 서버가 같은 트랜잭션으로 남긴다(BH-mypage-060).
 */
import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useApi, useMeData } from '../../context';
import { checkProfile, fmtPhone, type ProfField, type ProfValues } from './myRules';
import { myKeys, useFail, useMyProfile } from './myApi';

/** 목업 DOM 순서(연락처 전화 · 이메일 → 표시 이름) — 변경 보기 줄 순서 */
const ORDER: readonly ProfField[] = ['phone', 'mail', 'disp'];
/** 변경 보기 이름 — 목업 fName(줄 이름 · 칸 이름, 같으면 하나) */
export const PROF_FIELD_NAME: Readonly<Record<ProfField, string>> = { phone: '연락처 · 전화번호', mail: '연락처 · 이메일', disp: '표시 이름' };
/** 검사 · 초점 순서(목업 PROF_CHECK) */
const CHECK_ORDER: readonly ProfField[] = ['disp', 'phone', 'mail'];
const SERVER_FIELD: Readonly<Record<string, ProfField>> = { dispName: 'disp', phone: 'phone', mail: 'mail' };
const norm = (v: string) => v.trim().toLowerCase();

export type ProfCommit = { kind: 'ok'; label: string } | { kind: 'field'; field: ProfField } | { kind: 'fail' };

export function useProfileForm() {
  const me = useMeData();
  const api = useApi();
  const qc = useQueryClient();
  const fail = useFail();
  const q = useMyProfile();
  const key = myKeys.profile(me.id);
  const [draft, setDraft] = useState<Partial<ProfValues>>({});
  const [errs, setErrs] = useState<Partial<Record<ProfField, string>>>({});
  /** 서버가 ‘다른 사용자가 쓰는 이메일’이라고 한 값(소문자) — 같은 값이면 다시 검사해도 오류로 남는다 */
  const [dup, setDup] = useState<string | null>(null);
  const [focusReq, setFocusReq] = useState<{ field: ProfField; n: number } | null>(null);
  const seq = useRef(0);
  /** 이미 초점을 준 요청 — 탭을 다시 열 때 또 옮기지 않는다 */
  const focusSeen = useRef(0);
  // 계정이 바뀌면 앞 사람이 고치던 값을 버린다
  useEffect(() => {
    setDraft({});
    setErrs({});
    setDup(null);
  }, [me.id]);

  const d = q.data ?? null;
  const saved: ProfValues | null = d ? { disp: d.dispName, phone: d.phone, mail: d.mail } : null;
  const value = (f: ProfField): string => draft[f] ?? saved?.[f] ?? '';
  const values = (): ProfValues => ({ disp: value('disp'), phone: value('phone'), mail: value('mail') });
  const changes = saved ? ORDER.filter((f) => draft[f] !== undefined && draft[f] !== saved[f]).map((f) => ({ field: f, name: PROF_FIELD_NAME[f], from: saved[f], to: value(f) })) : [];
  const n = changes.length;

  const localErrs = (v: ProfValues, dupMail: string | null) => Object.fromEntries(checkProfile(v, dupMail ? [dupMail] : [])) as Partial<Record<ProfField, string>>;
  const set = (f: ProfField, raw: string) => {
    const v = f === 'phone' ? fmtPhone(raw) : raw;
    setDraft((x) => ({ ...x, [f]: v }));
    // 오류가 보이는 칸을 고치면 바로 다시 검사(목업: 그 칸이 aria-invalid면 checkProfile)
    if (errs[f]) setErrs(localErrs({ ...values(), [f]: v }, dup));
  };
  const revert = () => {
    setDraft({});
    setErrs({});
  };
  const focus = (field: ProfField) => setFocusReq({ field, n: ++seq.current });

  /**
   * 저장 전 검사 — 오류 칸 목록(목업 PROF_CHECK 순서). 이메일이 바뀌었고 형식이 맞으면 서버 중복 검사.
   * 전에 중복이라던 주소도 저장할 때마다 서버에 다시 묻는다(F-1488 — 그사이 상대가 주소를 바꿨으면 저장된다). 물을 수 없으면 앞 판정을 쓴다.
   */
  const check = async (): Promise<ProfField[]> => {
    const v = values();
    let dupMail = dup;
    const mail = norm(v.mail);
    if (!localErrs(v, null).mail && saved && mail !== norm(saved.mail)) {
      const r = await api.call('iamCheckMyMail', { query: { mail } });
      if (r.ok) {
        dupMail = r.data.taken ? mail : dup === mail ? null : dup;
        setDup(dupMail);
      }
    }
    const e = localErrs(v, dupMail);
    setErrs(e);
    return CHECK_ORDER.filter((f) => e[f]);
  };

  /** 저장 — 앞뒤 공백 지움 · 메일 소문자(서버도 같게 저장하고, 화면은 서버가 돌려준 값을 보인다) */
  const commit = async (): Promise<ProfCommit> => {
    if (!d) return { kind: 'fail' };
    const v = values();
    const body = { dispName: v.disp.trim(), phone: v.phone.trim(), mail: norm(v.mail) };
    const r = await api.call('iamSetMyProfile', { body, headers: { 'If-Match': String(d.rev) } });
    if (r.ok) {
      qc.setQueryData(key, r.data);
      // 요청에 실린 값만 지운다 — 응답을 기다리는 동안 고친 칸은 남아 다음 저장 대상이 된다(F-1487)
      setDraft((x) => Object.fromEntries(Object.entries(x).filter(([f, val]) => val !== v[f as ProfField])) as Partial<ProfValues>);
      setErrs({});
      return { kind: 'ok', label: `표시 이름 ‘${r.data.dispName}’ · 연락처` };
    }
    const field = r.error?.field ? SERVER_FIELD[r.error.field] : undefined;
    if (field && (r.status === 400 || r.error.code === 'CONFLICT_DUPLICATE')) {
      if (r.error.code === 'CONFLICT_DUPLICATE') setDup(body.mail);
      setErrs((x) => ({ ...x, [field]: r.error.message }));
      return { kind: 'field', field };
    }
    fail(r, '저장하지 않았습니다', key);
    return { kind: 'fail' };
  };

  return { q, value, set, errs, changes, n, revert, check, commit, focus, focusReq, focusSeen };
}
export type ProfileForm = ReturnType<typeof useProfileForm>;
