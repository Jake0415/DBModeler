/** 내 신청 묶음 — 진행 중(결재 중) · 보완 필요(반려 · 회수) · 완료(목업 app.js 1447 docGroup). 사용자 메뉴와 마이페이지 ‘내 신청’이 같은 수를 낸다 */
import type { ApprovalStep } from '@neodb/api-client';
import { isLive } from './apprRules';

export type DocGroup = 'live' | 'fix' | 'done';
export const docGroup = (step: ApprovalStep): DocGroup => (isLive(step) ? 'live' : step === 'rejected' || step === 'withdrawn' ? 'fix' : 'done');
