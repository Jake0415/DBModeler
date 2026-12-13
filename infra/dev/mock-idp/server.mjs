// 모의 IdP(T-P4-306) — 개발 · 시험 전용. SAML 2.0(HTTP-Redirect 요청 → HTTP-POST 응답) + OIDC(discovery · JWKS · code + PKCE S256 · UserInfo).
// 의존성 없음(node 내장만) — infra/dev/compose.sso-mail.yml의 node 컨테이너가 이 폴더를 읽기 전용으로 붙여 실행한다. 직접: node infra/dev/mock-idp/server.mjs
// 키 · 인증서 · OIDC 클라이언트 비밀값은 시작할 때 데이터 폴더(기본 infra/data/mock-idp — .gitignore)에 만들고 다시 쓴다. 로그에 비밀값을 쓰지 않는다.
// 거절 사례: 로그인 화면의 ‘거절 사례’ 칸, 또는 POST /_mock/next {user, fault, key?}(다음 한 번만). 목록 = SAML_FAULTS · OIDC_FAULTS.
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:https';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MOCK_IDP_USERS } from './users.mjs';
import { buildSamlResponse, idpMetadata, parseAuthnRequest, SAML_FAULTS } from './saml.mjs';
import { makeCert } from './x509.mjs';

export const OIDC_FAULTS = ['none', 'bad_signature', 'expired', 'wrong_audience', 'wrong_issuer', 'nonce_mismatch', 'nonce_reuse', 'sub_mismatch', 'idp_error'];
export { SAML_FAULTS, MOCK_IDP_USERS };

const FILES = { ca: 'tls-ca.pem', tlsCert: 'tls-server.pem', tlsKey: 'tls-server.key', samlCert: 'saml-idp.pem', samlKey: 'saml-idp.key', oidcKey: 'oidc-signing.key', clientSecret: 'oidc-client-secret' };

/** 데이터 폴더의 키 · 인증서 — 하나라도 없으면 전부 새로 만든다(TLS CA는 서버 인증서만 서명하고 키는 버린다) */
export function loadOrCreateKeys(dataDir, hosts) {
  mkdirSync(dataDir, { recursive: true });
  const p = (k) => join(dataDir, FILES[k]);
  if (!Object.keys(FILES).every((k) => existsSync(p(k)))) {
    const ca = makeCert({ cn: 'NeoDB TEST ONLY mock IdP CA', ca: true, days: 3650 });
    const dns = [...new Set(['localhost', 'mock-idp', 'host.docker.internal', ...hosts.filter((h) => !/^\d+\.\d+\.\d+\.\d+$/.test(h))])];
    const ips = [...new Set(['127.0.0.1', ...hosts.filter((h) => /^\d+\.\d+\.\d+\.\d+$/.test(h))])];
    const tls = makeCert({ cn: 'NeoDB TEST ONLY mock IdP', dns, ips, issuer: { cn: ca.cn, key: ca.key, spki: ca.spki } });
    const saml = makeCert({ cn: 'NeoDB TEST ONLY mock SAML signing', days: 3650 });
    const oidc = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' });
    const secret = randomBytes(24).toString('base64url');
    const priv = { mode: 0o600 };
    writeFileSync(p('ca'), ca.certPem);
    writeFileSync(p('tlsCert'), tls.certPem);
    writeFileSync(p('tlsKey'), tls.keyPem, priv);
    writeFileSync(p('samlCert'), saml.certPem);
    writeFileSync(p('samlKey'), saml.keyPem, priv);
    writeFileSync(p('oidcKey'), oidc, priv);
    writeFileSync(p('clientSecret'), secret, priv);
  }
  const r = (k) => readFileSync(p(k), 'utf8');
  const oidcKey = createPrivateKey(r('oidcKey'));
  const jwk = createPublicKey(oidcKey).export({ format: 'jwk' });
  const kid = createHash('sha256').update(`${jwk.n}.${jwk.e}`).digest('base64url').slice(0, 16);
  return {
    files: Object.fromEntries(Object.keys(FILES).map((k) => [k, p(k)])),
    tlsCert: r('tlsCert'), tlsKey: r('tlsKey'), samlCert: r('samlCert'), samlKey: createPrivateKey(r('samlKey')),
    oidcKey, jwk: { ...jwk, kid, alg: 'RS256', use: 'sig' }, clientSecret: r('clientSecret').trim(),
    // 서명 틀림용 다른 키(JWKS에 없음) — 같은 kid로 서명해 검증 실패를 만든다
    wrongKey: generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey,
  };
}

const b64u = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');
export function signJwt(payload, key, kid) {
  const head = b64u({ alg: 'RS256', typ: 'JWT', kid });
  const body = b64u(payload);
  return `${head}.${body}.${sign('sha256', Buffer.from(`${head}.${body}`), key).toString('base64url')}`;
}
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const isLocalUrl = (u) => {
  try { const x = new URL(u); return /^https?:$/.test(x.protocol) && ['localhost', '127.0.0.1', '[::1]'].includes(x.hostname); } catch { return false; }
};
const safeEq = (a, b) => { const x = Buffer.from(String(a)); const y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };

async function readBody(req) {
  const chunks = [];
  let n = 0;
  for await (const c of req) { n += c.length; if (n > 1 << 20) throw new Error('본문이 너무 큽니다'); chunks.push(c); }
  const raw = Buffer.concat(chunks).toString('utf8');
  if ((req.headers['content-type'] ?? '').includes('application/json')) return raw ? JSON.parse(raw) : {};
  return Object.fromEntries(new URLSearchParams(raw));
}

/**
 * 모의 IdP 만들기 — 시험(scripts/test/mock-idp.test.ts)은 이 함수로 같은 프로세스에서 띄운다. host 기본 127.0.0.1.
 * @param {{ port?: number, host?: string,publicUrl?: string, dataDir: string, clientId?: string, redirectUris?: string[], samlAcsUrl?: string, nameIdMode?: 'login'|'sub', extraHosts?: string[], log?: (m: string) => void }} o
 */
export async function createMockIdp(o) {
  const log = o.log ?? ((m) => console.log(`[mock-idp] ${m}`));
  const listenPort = o.port ?? 8443;
  const clientId = o.clientId ?? 'neodb-dev';
  const nameIdMode = o.nameIdMode === 'login' ? 'login' : 'sub';
  let base = o.publicUrl?.replace(/\/+$/, '') ?? null;
  const hostOf = (u) => { try { return new URL(u).hostname; } catch { return null; } };
  const keys = loadOrCreateKeys(o.dataDir, [hostOf(base ?? ''), ...(o.extraHosts ?? [])].filter(Boolean));
  const st = {
    flows: new Map(), // 로그인 화면 대기 흐름 id → { proto, ... }
    codes: new Map(), // OIDC 인가 코드 → { ... }(한 번만, 60초)
    tokens: new Map(), // 액세스 토큰 → { user, fault }
    next: [], // /_mock/next 한 번짜리 { user, fault, key, proto }
    lastSaml: new Map(), // SP entityID → { user, assertionId } — 직전 정상 응답(replay)
    lastNonce: new Map(), // client_id → 직전 흐름 nonce(nonce_reuse)
    log: [], // 최근 발급 기록(비밀값 없음)
  };
  const issuerOidc = () => base;
  const issuerSaml = () => `${base}/saml/metadata`;
  const record = (e) => { st.log.unshift({ at: new Date().toISOString(), ...e }); st.log.length = Math.min(st.log.length, 50); };
  const userOf = (key) => MOCK_IDP_USERS.find((u) => u.key === key) ?? null;
  const takeNext = (proto, key) => {
    const i = st.next.findIndex((n) => (!n.proto || n.proto === proto) && (!n.key || n.key === key));
    return i < 0 ? null : st.next.splice(i, 1)[0];
  };

  const send = (res, status, body, type = 'text/html; charset=utf-8', extra = {}) => {
    res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', ...extra });
    res.end(body);
  };
  const json = (res, status, obj, extra) => send(res, status, JSON.stringify(obj), 'application/json; charset=utf-8', extra);
  const page = (title, body) => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(title)}</title><style>body{font-family:system-ui,sans-serif;max-width:640px;margin:40px auto;padding:0 16px}label{display:block;margin:12px 0 4px}select,button{font-size:15px;padding:6px}.test{background:#fff3cd;border:1px solid #e0c36b;padding:8px;border-radius:6px}table{border-collapse:collapse}td,th{border:1px solid #ccc;padding:4px 8px;font-size:13px}</style></head><body><p class="test">시험 전용 모의 IdP — 실제 기관 IdP가 아닙니다.</p>${body}</body></html>`;

  function loginForm(flowId, proto, sp) {
    const faults = proto === 'saml' ? SAML_FAULTS : OIDC_FAULTS;
    return page('모의 IdP 로그인', `<h1>모의 IdP 로그인 (${proto === 'saml' ? 'SAML 2.0' : 'OIDC'})</h1><p>요청한 서비스: <code>${esc(sp)}</code></p>
<form method="post" action="/login"><input type="hidden" name="flow" value="${esc(flowId)}">
<label for="user">시험 사용자</label><select id="user" name="user">${MOCK_IDP_USERS.map((u) => `<option value="${esc(u.key)}">${esc(u.key)} — ${esc(u.name)}</option>`).join('')}</select>
<label for="fault">거절 사례</label><select id="fault" name="fault">${faults.map((f) => `<option value="${f}">${f === 'none' ? '없음(정상)' : f}</option>`).join('')}</select>
<p><button type="submit">로그인</button></p></form>`);
  }
  function autoPost(action, fields) {
    const inputs = Object.entries(fields).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join('');
    return page('SAML 응답 보내는 중', `<form id="f" method="post" action="${esc(action)}">${inputs}<noscript><button type="submit">계속</button></noscript></form><script>document.getElementById('f').submit()</script>`);
  }

  function finishSaml(res, flow, userKey, fault) {
    const user = userOf(userKey);
    if (!user) return send(res, 400, page('오류', '<p>알 수 없는 시험 사용자</p>'));
    if (!SAML_FAULTS.includes(fault)) return send(res, 400, page('오류', '<p>알 수 없는 거절 사례</p>'));
    const last = st.lastSaml.get(flow.sp);
    // replay = 직전 정상 응답의 단언 ID · 사용자를 그대로 두고 **이번 흐름의 InResponseTo**로 다시 서명한다.
    // 그대로 다시 보내면 302는 ② InResponseTo에서 먼저 거절하므로(in_response_to) ③ 단언 ID 재생 검사(replay)를 확인할 수 없다(TP4306-03).
    if (fault === 'replay' && !last) return send(res, 409, page('오류', '<p>다시 보낼 직전 SAML 응답이 없습니다 — 정상 로그인을 먼저 한 번 하세요.</p>'));
    const { xml, id, assertionId } = buildSamlResponse({
      issuer: issuerSaml(), spEntityId: flow.sp, acsUrl: flow.acsUrl, inResponseTo: flow.requestId, user: fault === 'replay' ? last.user : user, nameIdMode,
      fault: fault === 'replay' ? 'none' : fault, key: keys.samlKey, certPem: keys.samlCert, assertionId: fault === 'replay' ? last.assertionId : undefined,
    });
    const samlResponse = Buffer.from(xml, 'utf8').toString('base64');
    if (fault === 'none') st.lastSaml.set(flow.sp, { user, assertionId });
    record({ proto: 'saml', user: fault === 'replay' ? last.user.key : userKey, fault, sp: flow.sp, responseId: id, assertionId });
    return send(res, 200, autoPost(flow.acsUrl, { SAMLResponse: samlResponse, RelayState: flow.relayState }));
  }

  function finishOidc(res, flow, userKey, fault) {
    const user = userOf(userKey);
    if (!user) return send(res, 400, page('오류', '<p>알 수 없는 시험 사용자</p>'));
    if (!OIDC_FAULTS.includes(fault)) return send(res, 400, page('오류', '<p>알 수 없는 거절 사례</p>'));
    const to = new URL(flow.redirectUri);
    if (flow.state) to.searchParams.set('state', flow.state);
    to.searchParams.set('iss', issuerOidc());
    if (fault === 'idp_error') {
      to.searchParams.set('error', 'access_denied');
      to.searchParams.set('error_description', 'mock idp_error');
    } else {
      const code = randomBytes(24).toString('base64url');
      st.codes.set(code, { ...flow, user, fault, exp: Date.now() + 60_000 });
      to.searchParams.set('code', code);
    }
    record({ proto: 'oidc', user: userKey, fault, clientId: flow.clientId });
    res.writeHead(302, { location: to.toString(), 'cache-control': 'no-store' });
    res.end();
  }

  async function handle(req, res) {
    const url = new URL(req.url ?? '/', 'https://mock-idp.invalid');
    const path = url.pathname;
    const q = Object.fromEntries(url.searchParams);
    if (!base) base = `https://${req.headers.host}`;

    if (path === '/healthz') return json(res, 200, { ok: true });
    if (path === '/' && req.method === 'GET') {
      return send(res, 200, page('모의 IdP', `<h1>NeoDB 모의 IdP</h1><ul><li>OIDC 발급자: <code>${esc(issuerOidc())}</code> — <a href="/.well-known/openid-configuration">discovery</a> · <a href="/oidc/jwks">JWKS</a></li><li>SAML IdP entityID: <code>${esc(issuerSaml())}</code> — <a href="/saml/metadata">metadata</a> · SSO <code>${esc(base)}/saml/sso</code></li><li>OIDC client_id: <code>${esc(clientId)}</code></li></ul>
<h2>고정 시험 사용자</h2><table><tr><th>키</th><th>불변 식별자(sub)</th><th>로그인 ID</th><th>메모</th></tr>${MOCK_IDP_USERS.map((u) => `<tr><td>${esc(u.key)}</td><td>${esc(u.sub)}</td><td>${esc(u.loginId)}</td><td>${esc(u.note)}</td></tr>`).join('')}</table>
<h2>거절 사례</h2><p>SAML: ${SAML_FAULTS.join(' · ')}<br>OIDC: ${OIDC_FAULTS.join(' · ')}</p>`));
    }

    // ---- 시험 제어(개발 전용)
    if (path === '/_mock/users') return json(res, 200, MOCK_IDP_USERS);
    if (path === '/_mock/state' && req.method === 'GET') return json(res, 200, { issuer: { oidc: issuerOidc(), saml: issuerSaml() }, clientId, nameIdMode, faults: { saml: SAML_FAULTS, oidc: OIDC_FAULTS }, next: st.next, recent: st.log });
    if (path === '/_mock/next' && req.method === 'POST') {
      const b = await readBody(req);
      const proto = b.proto === 'saml' || b.proto === 'oidc' ? b.proto : null;
      const fault = b.fault ?? 'none';
      if (!userOf(b.user)) return json(res, 400, { error: 'unknown_user', users: MOCK_IDP_USERS.map((u) => u.key) });
      const allowed = proto === 'saml' ? SAML_FAULTS : proto === 'oidc' ? OIDC_FAULTS : [...new Set([...SAML_FAULTS, ...OIDC_FAULTS])];
      if (!allowed.includes(fault)) return json(res, 400, { error: 'unknown_fault', faults: allowed });
      st.next.push({ user: b.user, fault, key: b.key ?? null, proto });
      return json(res, 201, { queued: st.next.length });
    }
    if (path === '/_mock/next' && req.method === 'DELETE') { st.next.length = 0; return json(res, 200, { queued: 0 }); }
    if (path === '/_mock/reset' && req.method === 'POST') {
      for (const m of [st.flows, st.codes, st.tokens, st.lastSaml, st.lastNonce]) m.clear();
      st.next.length = 0; st.log.length = 0;
      return json(res, 200, { ok: true });
    }

    // ---- SAML
    if (path === '/saml/metadata') return send(res, 200, idpMetadata({ issuer: issuerSaml(), ssoUrl: `${base}/saml/sso`, certPem: keys.samlCert }), 'application/samlmetadata+xml; charset=utf-8');
    if (path === '/saml/sso') {
      const p = req.method === 'POST' ? await readBody(req) : q;
      if (!p.SAMLRequest) return send(res, 400, page('오류', '<p>SAMLRequest가 없습니다</p>'));
      const ar = parseAuthnRequest(p.SAMLRequest);
      const acsUrl = ar.acsUrl ?? o.samlAcsUrl;
      if (!acsUrl || !ar.spEntityId) return send(res, 400, page('오류', '<p>AuthnRequest에 Issuer · AssertionConsumerServiceURL이 없습니다(MOCK_SAML_ACS_URL로 기본값을 줄 수 있음)</p>'));
      const flow = { proto: 'saml', sp: ar.spEntityId, acsUrl, requestId: ar.id, relayState: p.RelayState ?? '' };
      const auto = takeNext('saml', ar.spEntityId) ?? (q.mock_user ? { user: q.mock_user, fault: q.mock_fault ?? 'none' } : null);
      if (auto) return finishSaml(res, flow, auto.user, auto.fault);
      const id = randomBytes(16).toString('hex');
      st.flows.set(id, { ...flow, exp: Date.now() + 600_000 });
      return send(res, 200, loginForm(id, 'saml', ar.spEntityId));
    }

    // ---- OIDC
    if (path === '/.well-known/openid-configuration') {
      return json(res, 200, {
        issuer: issuerOidc(), authorization_endpoint: `${base}/oidc/authorize`, token_endpoint: `${base}/oidc/token`, userinfo_endpoint: `${base}/oidc/userinfo`, jwks_uri: `${base}/oidc/jwks`,
        response_types_supported: ['code'], response_modes_supported: ['query'], grant_types_supported: ['authorization_code'], subject_types_supported: ['public'],
        id_token_signing_alg_values_supported: ['RS256'], code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post'],
        scopes_supported: ['openid', 'profile'], claims_supported: ['sub', 'iss', 'aud', 'exp', 'iat', 'auth_time', 'nonce', 'preferred_username', 'name', 'employee_no'],
        authorization_response_iss_parameter_supported: true,
      });
    }
    if (path === '/oidc/jwks') return json(res, 200, { keys: [keys.jwk] });
    if (path === '/oidc/authorize') {
      const err = (m) => send(res, 400, page('오류', `<p>${esc(m)}</p>`));
      if (q.client_id !== clientId) return err(`client_id가 다릅니다(기대 ${clientId})`);
      if (q.response_type !== 'code') return err('response_type=code만 지원합니다');
      const allowed = o.redirectUris?.length ? o.redirectUris.includes(q.redirect_uri) : isLocalUrl(q.redirect_uri);
      if (!q.redirect_uri || !allowed) return err('허용하지 않은 redirect_uri');
      if (!q.code_challenge || q.code_challenge_method !== 'S256') return err('PKCE(code_challenge · S256)가 필요합니다');
      if (!(q.scope ?? '').split(' ').includes('openid')) return err('scope에 openid가 필요합니다');
      const flow = { proto: 'oidc', clientId: q.client_id, redirectUri: q.redirect_uri, state: q.state ?? '', nonce: q.nonce ?? null, challenge: q.code_challenge, scope: q.scope };
      const auto = takeNext('oidc', q.client_id) ?? (q.mock_user ? { user: q.mock_user, fault: q.mock_fault ?? 'none' } : null);
      if (auto) return finishOidc(res, flow, auto.user, auto.fault);
      const id = randomBytes(16).toString('hex');
      st.flows.set(id, { ...flow, exp: Date.now() + 600_000 });
      return send(res, 200, loginForm(id, 'oidc', q.client_id));
    }
    if (path === '/oidc/token' && req.method === 'POST') {
      const b = await readBody(req);
      const terr = (status, error, description) => json(res, status, { error, error_description: description });
      let cid = b.client_id;
      let csec = b.client_secret;
      const auth = req.headers.authorization ?? '';
      if (auth.startsWith('Basic ')) {
        const [u, s] = Buffer.from(auth.slice(6), 'base64').toString('utf8').split(':');
        cid = decodeURIComponent(u ?? '');
        csec = decodeURIComponent(s ?? '');
      }
      if (cid !== clientId || !csec || !safeEq(csec, keys.clientSecret)) return terr(401, 'invalid_client', '클라이언트 인증 실패');
      if (b.grant_type !== 'authorization_code') return terr(400, 'unsupported_grant_type', 'authorization_code만');
      const c = st.codes.get(b.code);
      st.codes.delete(b.code); // 한 번만
      if (!c || c.exp < Date.now() || c.clientId !== cid) return terr(400, 'invalid_grant', '코드 없음 · 만료 · 이미 씀');
      if (b.redirect_uri !== c.redirectUri) return terr(400, 'invalid_grant', 'redirect_uri가 인가 요청과 다릅니다');
      const verifier = b.code_verifier ?? '';
      if (createHash('sha256').update(verifier).digest('base64url') !== c.challenge) return terr(400, 'invalid_grant', 'PKCE 검증 실패');
      const now = Math.floor(Date.now() / 1000);
      const f = c.fault;
      const prevNonce = st.lastNonce.get(cid);
      if (c.nonce) st.lastNonce.set(cid, c.nonce);
      const claims = {
        iss: f === 'wrong_issuer' ? `${issuerOidc()}/other-idp` : issuerOidc(),
        sub: c.user.sub, aud: f === 'wrong_audience' ? 'other-client' : cid,
        iat: f === 'expired' ? now - 1200 : now, exp: f === 'expired' ? now - 600 : now + 300, auth_time: f === 'expired' ? now - 1200 : now,
        ...(c.nonce || f === 'nonce_mismatch' || f === 'nonce_reuse'
          ? { nonce: f === 'nonce_mismatch' ? randomBytes(16).toString('base64url') : f === 'nonce_reuse' ? prevNonce ?? randomBytes(16).toString('base64url') : c.nonce }
          : {}),
        // sub_mismatch: 연결 클레임을 ID 토큰에 넣지 않는다 — 콜백이 UserInfo를 읽어야 sub 불일치(subject_mismatch)가 드러난다(TP4306-04)
        ...(f === 'sub_mismatch' ? {} : { preferred_username: c.user.loginId, name: c.user.name, employee_no: c.user.employeeNo }),
      };
      const idToken = signJwt(claims, f === 'bad_signature' ? keys.wrongKey : keys.oidcKey, keys.jwk.kid);
      const accessToken = randomBytes(24).toString('base64url');
      st.tokens.set(accessToken, { user: c.user, fault: f, exp: Date.now() + 600_000 });
      return json(res, 200, { access_token: accessToken, token_type: 'Bearer', expires_in: 600, id_token: idToken, scope: c.scope }, { pragma: 'no-cache' });
    }
    if (path === '/oidc/userinfo') {
      const tok = (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
      const t = st.tokens.get(tok);
      if (!t || t.exp < Date.now()) return json(res, 401, { error: 'invalid_token' }, { 'www-authenticate': 'Bearer error="invalid_token"' });
      return json(res, 200, { sub: t.fault === 'sub_mismatch' ? `${t.user.sub}-other` : t.user.sub, preferred_username: t.user.loginId, name: t.user.name, employee_no: t.user.employeeNo });
    }

    // ---- 로그인 화면 제출
    if (path === '/login' && req.method === 'POST') {
      const b = await readBody(req);
      const flow = st.flows.get(b.flow);
      st.flows.delete(b.flow);
      if (!flow || flow.exp < Date.now()) return send(res, 400, page('오류', '<p>로그인 흐름이 없거나 지났습니다 — 서비스에서 다시 시작하세요.</p>'));
      return flow.proto === 'saml' ? finishSaml(res, flow, b.user, b.fault ?? 'none') : finishOidc(res, flow, b.user, b.fault ?? 'none');
    }
    return send(res, 404, page('없음', '<p>없는 주소</p>'));
  }

  const server = createServer({ key: keys.tlsKey, cert: keys.tlsCert }, (req, res) => {
    handle(req, res).catch((e) => { log(`오류 ${req.method} ${req.url?.split('?')[0]}: ${e.message}`); if (!res.headersSent) send(res, 500, page('오류', '<p>모의 IdP 내부 오류</p>')); else res.end(); });
  });
  // 기본은 루프백만(TP4306-05) — 모의 인증 · 시험 제어(/_mock)가 바깥에 열리지 않게. 컨테이너만 MOCK_IDP_HOST=0.0.0.0을 명시한다(포트는 127.0.0.1에만 게시)
  await new Promise((ok, fail) => { server.once('error', fail); server.listen(listenPort, o.host ?? '127.0.0.1', ok); });
  const port = server.address().port;
  if (!base) base = `https://localhost:${port}`;
  log(`시작 ${base} (듣는 포트 ${port}) — OIDC 발급자 ${issuerOidc()} · SAML entityID ${issuerSaml()} · client_id ${clientId}`);
  log(`키 · 인증서 폴더 ${resolve(o.dataDir)} — TLS CA: ${FILES.ca} · SAML 인증서: ${FILES.samlCert} · OIDC 비밀값 파일: ${FILES.clientSecret}(내용은 출력하지 않음)`);
  return {
    server, port, get url() { return base; }, issuer: { oidc: issuerOidc(), saml: issuerSaml() }, clientId, files: keys.files,
    close: () => new Promise((ok) => { server.closeAllConnections?.(); server.close(() => ok()); }),
  };
}

// 직접 실행(컨테이너 · 로컬)
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const env = process.env;
  const here = fileURLToPath(new URL('.', import.meta.url));
  createMockIdp({
    port: Number(env.MOCK_IDP_PORT ?? 8443),
    host: env.MOCK_IDP_HOST || '127.0.0.1',
    publicUrl: env.MOCK_IDP_PUBLIC_URL || undefined,
    dataDir: env.MOCK_IDP_DATA ?? join(here, '..', '..', 'data', 'mock-idp'),
    clientId: env.MOCK_OIDC_CLIENT_ID || undefined,
    redirectUris: env.MOCK_OIDC_REDIRECT_URIS ? env.MOCK_OIDC_REDIRECT_URIS.split(',').map((s) => s.trim()).filter(Boolean) : undefined,
    samlAcsUrl: env.MOCK_SAML_ACS_URL || undefined,
    nameIdMode: env.MOCK_SAML_NAMEID === 'login' ? 'login' : 'sub',
    extraHosts: (env.MOCK_IDP_EXTRA_HOSTS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
  }).catch((e) => { console.error(`[mock-idp] 시작 실패: ${e.message}`); process.exit(1); });
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(0));
}
