import { sql } from 'drizzle-orm';
import { check, index, integer, pgSchema, primaryKey, smallint, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { users } from './schema.js';

/** schema.ts의 iam과 같은 스키마 — 모듈을 읽는 순서(schema.ts가 이 파일을 다시 내보냄) 때문에 여기서 따로 만든다(users는 지연 참조만) */
const iam = pgSchema('iam');

/**
 * iam 인증 설정 · SSO(T-P4-301 · 0037) — 인증 방식(ID만 · 겸용 · SSO만) · SSO 공급자 · 계정 연결(발급자 + 불변 식별자) · 시작 ~ 돌아오기 흐름 · SAML 재생 막기.
 * 값 목록은 @neodb/domain auth-sso.ts와 같다(worktree 접합 때문에 import 없이 — 같음은 시험이 확인).
 * **비밀값은 두지 않는다**: 인증서 · 클라이언트 비밀값 칸은 참조(file:/… · env:…)만 받는다(DB 제약 — domain isSecretRef와 같은 모양).
 */
export const AUTH_MODES_DB = ['local', 'both', 'sso'] as const;
export const SSO_PROTOCOLS_DB = ['saml', 'oidc'] as const;
const list = (xs: readonly string[]) => sql.raw(`(${xs.map((x) => `'${x}'`).join(', ')})`);
/** 비밀값 참조 모양(domain SECRET_REF_RE와 같은 뜻 — 상위 폴더 `/..` 금지) */
const secretRef = (c: unknown) => sql`(${c} is null or ((${c} ~ '^file:/[A-Za-z0-9._/-]+$' or ${c} ~ '^env:[A-Z][A-Z0-9_]{0,63}$') and position('/..' in ${c}) = 0 and char_length(${c}) <= 300))`;

/** 인증 방식 — 한 행(id = 1). 행이 없으면 기본(ID만 · rev 0). 비밀번호 기한 · 유휴 · 알림 분은 설정값(화면에서 바꾸지 않음 — 기본 90 · 30 · 5) */
export const authPolicy = iam.table(
  'auth_policy',
  {
    id: smallint('id').primaryKey().default(1),
    mode: text('mode', { enum: AUTH_MODES_DB }).notNull().default('local'),
    ssoProtocol: text('sso_protocol', { enum: SSO_PROTOCOLS_DB }),
    /** IdP 주소(https) — SAML SSO 엔드포인트 · OIDC 발급자 탐색 기준 */
    ssoEntryUrl: text('sso_entry_url'),
    ssoIssuer: text('sso_issuer'),
    ssoClientId: text('sso_client_id'),
    ssoSpEntityId: text('sso_sp_entity_id'),
    /** 참조만(file:/… · env:…) */
    ssoCertRef: text('sso_cert_ref'),
    ssoClientSecretRef: text('sso_client_secret_ref'),
    ssoIdClaim: text('sso_id_claim'),
    pwDays: integer('pw_days').notNull().default(90),
    idleMin: integer('idle_min').notNull().default(30),
    warnMin: integer('warn_min').notNull().default(5),
    /** 비상 로그인 허용 접속 경로(IPv4 · CIDR) — 비면 제한 없음 */
    breakGlassNets: text('break_glass_nets').array().notNull().default(sql`'{}'::text[]`),
    rev: integer('rev').notNull().default(1),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    updatedBy: text('updated_by'),
  },
  (t) => [
    check('auth_policy_one_row_ck', sql`${t.id} = 1`),
    check('auth_policy_mode_ck', sql`${t.mode} in ${list(AUTH_MODES_DB)}`),
    check('auth_policy_protocol_ck', sql`${t.ssoProtocol} is null or ${t.ssoProtocol} in ${list(SSO_PROTOCOLS_DB)}`),
    // SSO를 쓰는 모드는 프로토콜 · IdP 주소(https)가 있어야 한다(목업 settings 568줄)
    check('auth_policy_sso_ck', sql`${t.mode} = 'local' or (${t.ssoProtocol} is not null and ${t.ssoEntryUrl} is not null)`),
    check('auth_policy_url_ck', sql`${t.ssoEntryUrl} is null or (${t.ssoEntryUrl} ~ '^https://[^[:space:]/?#]+[^[:space:]]*$' and char_length(${t.ssoEntryUrl}) <= 500)`),
    check('auth_policy_cert_ref_ck', secretRef(t.ssoCertRef)),
    check('auth_policy_secret_ref_ck', secretRef(t.ssoClientSecretRef)),
    check('auth_policy_id_claim_ck', sql`${t.ssoIdClaim} is null or lower(${t.ssoIdClaim}) not in ('email', 'mail', 'upn', 'emailaddress')`),
    check('auth_policy_days_ck', sql`${t.pwDays} between 1 and 365 and ${t.idleMin} between 5 and 480 and ${t.warnMin} between 1 and ${t.idleMin} - 1`),
    check('auth_policy_nets_ck', sql`cardinality(${t.breakGlassNets}) <= 20`),
  ],
);

/**
 * 계정 연결 — (발급자, 불변 식별자) → 계정. 이메일로 연결하지 않는다(설계 §13.6). 한 계정은 발급자마다 식별자 하나.
 * 계정을 지우면 연결도 지운다(cascade — 같은 식별자가 다음 계정에 다시 연결될 수 있게).
 */
export const ssoLinks = iam.table(
  'sso_links',
  {
    issuer: text('issuer').notNull(),
    /** SAML NameID(persistent) · OIDC sub */
    subject: text('subject').notNull(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    linkedAt: timestamp('linked_at', { withTimezone: true }).notNull().defaultNow(),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
  },
  (t) => [
    primaryKey({ columns: [t.issuer, t.subject] }),
    uniqueIndex('sso_links_user_issuer_uq').on(t.userId, t.issuer),
    check('sso_links_len_ck', sql`char_length(${t.issuer}) between 1 and 500 and char_length(${t.subject}) between 1 and 500`),
  ],
);

/**
 * SSO 시작 ~ 돌아오기 흐름 — state(OIDC state · SAML RelayState)의 SHA-256로 찾는다(원문은 저장하지 않음).
 * nonce_hash = OIDC id_token nonce 비교, request_id = SAML AuthnRequest ID(InResponseTo 비교), bind_hash = 시작한 브라우저의 흐름 쿠키 해시(로그인 CSRF 막기).
 * pkce_verifier = OIDC PKCE 검증값(한 흐름 · 10분 — 소비 때 비운다). 쓰면 consumed_at(두 번째는 replay). 지난 행은 정기 정리가 지운다.
 */
export const ssoFlows = iam.table(
  'sso_flows',
  {
    stateHash: text('state_hash').primaryKey(),
    protocol: text('protocol', { enum: SSO_PROTOCOLS_DB }).notNull(),
    bindHash: text('bind_hash').notNull(),
    nonceHash: text('nonce_hash'),
    requestId: text('request_id'),
    pkceVerifier: text('pkce_verifier'),
    /** 돌아갈 화면(같은 출처 경로 — domain isSafeReturnPath) */
    returnTo: text('return_to').notNull().default('/'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
  },
  (t) => [
    index('sso_flows_expires_idx').on(t.expiresAt),
    check('sso_flows_protocol_ck', sql`${t.protocol} in ${list(SSO_PROTOCOLS_DB)}`),
    check('sso_flows_expires_ck', sql`${t.expiresAt} > ${t.createdAt} and ${t.expiresAt} <= ${t.createdAt} + interval '600 seconds'`),
    check('sso_flows_return_ck', sql`char_length(${t.returnTo}) <= 300 and left(${t.returnTo}, 1) = '/' and substr(${t.returnTo}, 2, 1) <> '/' and position(chr(92) in ${t.returnTo}) = 0`),
    check('sso_flows_oidc_ck', sql`${t.protocol} <> 'oidc' or (${t.nonceHash} is not null and (${t.pkceVerifier} is not null or ${t.consumedAt} is not null))`),
    check('sso_flows_saml_ck', sql`${t.protocol} <> 'saml' or ${t.requestId} is not null`),
  ],
);

/** SAML 단언 재생 막기 — 받은 Assertion ID를 그 단언의 유효 시각(NotOnOrAfter)까지 기억한다. 같은 (발급자, ID)가 다시 오면 replay */
export const ssoSeen = iam.table(
  'sso_seen',
  {
    issuer: text('issuer').notNull(),
    assertionId: text('assertion_id').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.issuer, t.assertionId] }),
    index('sso_seen_expires_idx').on(t.expiresAt),
    check('sso_seen_len_ck', sql`char_length(${t.assertionId}) between 1 and 300`),
  ],
);
