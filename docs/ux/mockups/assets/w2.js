/* W2 목업 (T-P5-401, 2026-12-15) — 계약 · 변경 기록: docs/ux/33-w2-mockup.md
   서브타입 물리 변환 · 엔터티 분류 · 단계 · 유형 · 시스템 컬럼 세트 · 공통 엔터티 라이브러리 · UK 묶기 · 보안 직접 지정 사유 ·
   논리 변경 반영 미리보기 · 산출물 부록 · 사전 시점 비교. 규칙 함수는 순수 함수(화면 없이 단위 시험 가능)로 두고, 창은 w2Dlg 하나로 그린다. */
(function () {
  const hx = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  window.w2hx = hx;

  /* ---- 창 하나: Esc 닫기 · 포커스 가둠 · 닫으면 연 요소로 포커스 ----
     back: 연 요소가 없거나(주소로 바로 연 창) 닫히며 사라진 경우(메뉴 항목 · 토스트 버튼)의 복귀 대상 — 요소 또는 id */
  const shown = x => !!x && x !== document.body && x.isConnected && x.offsetParent !== null && x.getAttribute('aria-hidden') !== 'true';
  // opener: 복귀 대상을 고정할 때(주소로 바로 연 창 — 그 사이 다른 요소가 포커스를 가져가도 그 요소로 돌아가지 않는다, TP5401-06) — 요소 또는 id
  window.w2Dlg = ({ id, title, body, foot, size, back, opener: fix }) => {
    const opener = (typeof fix === 'string' ? document.getElementById(fix) : fix) || document.activeElement, ov = document.createElement('div');
    ov.className = 'overlay open'; ov.id = 'mo-' + id; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-labelledby', id + '-t');
    ov.innerHTML = `<div class="modal${size ? ' ' + size : ''}"><div class="m-head"><h3 id="${id}-t">${title}</h3></div><div class="m-body">${body}<div class="caption u-mt-8" id="${id}-msg" role="status" aria-live="polite"></div></div><div class="m-foot">${foot}</div></div>`;
    document.body.appendChild(ov);
    const close = () => { ov.remove(); const bk = typeof back === 'string' ? document.getElementById(back) : back, t = shown(opener) ? opener : shown(bk) ? bk : null; if (t) t.focus(); };
    ov.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Escape') { close(); return; } if (ev.key !== 'Tab') return;
      const L = [...ov.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href]')].filter(x => x.offsetParent !== null); if (!L.length) return;
      const i = L.indexOf(document.activeElement); if (ev.shiftKey && i <= 0) { ev.preventDefault(); L[L.length - 1].focus(); } else if (!ev.shiftKey && i === L.length - 1) { ev.preventDefault(); L[0].focus(); } });
    ov.querySelectorAll('[data-x]').forEach(b => { b.onclick = close; });
    setTimeout(() => { const f = ov.querySelector('[data-first]') || ov.querySelector('input:not([disabled]), select:not([disabled]), textarea, [data-x]'); if (f) f.focus(); }, 0);
    return { ov, close, q: s => ov.querySelector(s), msg: t => { ov.querySelector(`#${id}-msg`).innerHTML = t; } };
  };
  // 흐리게 + 이유(R-17): 역할은 있는데 지금 막혀 있을 때 — 눌러도 이유만 알린다
  window.w2Dim = (b, why) => { if (!b) return; if (why) { b.setAttribute('aria-disabled', 'true'); b.title = why; b.classList.add('disabled'); } else { b.removeAttribute('aria-disabled'); b.removeAttribute('title'); b.classList.remove('disabled'); } };

  /* ---- 엔터티 분류 · 단계 · 유형 (LG-R09) ---- */
  window.W2_CLS = { K: ['키', '본질적'], M: ['메인', '본질적'], A: ['행위', '실용적'] };
  window.W2_LV = ['본질적', '실용적'];
  window.W2_TY = ['일반', '가상', '추가', '외부', '폐기'];
  window.w2Level = e => e.lv || (W2_CLS[e.c] ? W2_CLS[e.c][1] : '');   // 단계를 따로 정하지 않았으면 분류가 정한 단계
  window.w2Type = e => e.ty || '일반';
  window.w2ClsName = c => W2_CLS[c] ? `${W2_CLS[c][0]}(${c})` : c ? `${c}(기존 값)` : '없음';
  // 분류를 바꾸면 단계가 따라 바뀐다(연동 규칙) — 돌려주는 값: 새 단계(바뀌지 않으면 null)
  window.w2SetClass = (e, c) => { const was = w2Level(e); if (c) e.c = c; else e.c = ''; const lv = W2_CLS[c] ? W2_CLS[c][1] : null; if (lv) e.lv = lv; return lv && lv !== was ? lv : null; };

  /* ---- 시스템 컬럼 세트 (PH-R05 · D-159 ⑧ — 기관 공통 세트 하나 + 제외할 테이블 유형 한 칸) ---- */
  const SC0 = [['등록일시', 'REG_DT', 'DATE', 1], ['등록자ID', 'REGR_ID', 'VARCHAR2(20)', 1], ['수정일시', 'MDFCN_DT', 'DATE', 0], ['수정자ID', 'MDFR_ID', 'VARCHAR2(20)', 0]];
  const st = () => window.dbmStore || { get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} } };
  window.getSysColSet = () => { try { const v = JSON.parse(st().get('dbm-syscols', 'null')); return Array.isArray(v) ? v : SC0.map(r => r.slice()); } catch (e) { return SC0.map(r => r.slice()); } };
  window.saveSysColSet = L => st().set('dbm-syscols', JSON.stringify(L));
  window.W2_EXCL = { '': '없음', '외부': '외부', '외부,가상': '외부 · 가상', '외부,가상,폐기': '외부 · 가상 · 폐기' };
  window.getSysColExcl = () => { try { const x = JSON.parse(st().get('dbm-set-extra', '{}'))['sc-excl']; return typeof x === 'string' && x in W2_EXCL ? x : ''; } catch (e) { return ''; } };
  window.w2SysExcluded = e => { const x = getSysColExcl(); return !!x && x.split(',').includes(w2Type(e)); };
  window.w2SysCols = e => e && w2SysExcluded(e) ? [] : getSysColSet().map(r => [r[0], r[1], r[2]]);
  // 사전에서 고를 수 있는 표준 용어(사용 중) — 이미 세트에 있으면 표시
  const domT = dom => { try { const r = window.domPhys ? domPhys(dom, window.curSys ? curSys().code : '') : null; return r && r.t ? r.t : ''; } catch (e) { return ''; } };
  window.w2SysTermCands = q => { const D = (window.getDict ? getDict() : []).filter(d => d.k === 'term' && d.st === '사용' && d.abbr); const cur = getSysColSet().map(r => r[1]); q = String(q || '').trim().toLowerCase();
    return D.filter(d => !q || d.name.toLowerCase().includes(q) || String(d.abbr).toLowerCase().includes(q)).slice(0, 30).map(d => ({ id: d.id, n: d.name, p: d.abbr, dom: d.dom || '', t: domT(d.dom) || d.dom || '', dup: cur.includes(d.abbr) })); };

  /* ---- 서브타입 물리 변환 (LG-R08) ---- */
  window.W2_SUB = { one: ['한 테이블로 합침', '슈퍼타입 테이블 하나에 서브타입 속성을 모두 넣고 구분 컬럼으로 나눕니다(기본)'], split: ['서브타입별 테이블로 분할', '서브타입마다 테이블을 만들고 슈퍼타입 속성을 각 테이블에 복사합니다 — 슈퍼타입 테이블은 없습니다'], each: ['슈퍼 · 서브 각각 테이블', '슈퍼타입 테이블은 그대로 두고, 서브타입 테이블은 슈퍼타입 PK를 PK이자 FK로 가집니다'] };
  window.w2SubStrat = e => (e.sub && W2_SUB[e.sub.phys]) ? e.sub.phys : 'one';
  // 고른 전략으로 만들어질 테이블 목록 — { tables:[{p,n,cols:[{p,n,t,pk,fk,nul,from}]}], warn }
  window.w2SubSplit = (e, E, R, strat) => {
    const kids = (e.sub && e.sub.kids) || [], base = String(e.p || '').replace(/_[A-Z]$/, ''), suf = (String(e.p || '').match(/_[A-Z]$/) || [''])[0];
    const kidEnt = k => (E || []).find(x => x.n === k && !x.ref);
    const kidP = (k, i) => { const o = kidEnt(k); return o && o.p && o.p !== '—' ? o.p : `${base}_S${i + 1}${suf}`; };
    const own = k => { const o = kidEnt(k); return o ? o.a.filter(a => !a.pk && !a.edit) : []; };
    const col = (a, x) => Object.assign({ p: a.p, n: a.n, t: a.t || '', pk: !!a.pk }, x || {});
    const sup = e.a.filter(a => !a.edit);
    let tables = [], warn = '';
    if (strat === 'split') {
      tables = kids.map((k, i) => ({ p: kidP(k, i), n: k, cols: sup.map(a => col(a, { from: e.n })).concat(own(k).map(a => col(a, { from: k }))) }));
      const inR = (R || []).filter(r => r.f === e.id && r.t !== e.id).length;
      if (inR) warn = `슈퍼타입이 부모인 관계 ${inR}개는 분할하면 FK를 둘 테이블이 하나로 정해지지 않습니다 — ‘슈퍼 · 서브 각각 테이블’을 검토하세요`;
    } else if (strat === 'each') {
      const pk = sup.filter(a => a.pk);
      tables = [{ p: e.p, n: e.n, cols: sup.map(a => col(a)) }].concat(kids.map((k, i) => ({ p: kidP(k, i), n: k, cols: pk.map(a => col(a, { fk: true, from: e.n })).concat(own(k).map(a => col(a, { from: k }))) })));
    } else {
      tables = [{ p: e.p, n: e.n, cols: sup.map(a => col(a)).concat(kids.flatMap(k => own(k).map(a => col(a, { nul: true, from: k })))) }];
      if (e.sub && e.sub.disc && !sup.some(a => a.n === e.sub.disc)) warn = `구분 속성 ‘${e.sub.disc}’이(가) 슈퍼타입에 없습니다 — 한 테이블로 합치려면 구분 컬럼이 있어야 합니다`;
    }
    if (!kids.length) warn = '서브타입이 없습니다';
    return { tables, warn };
  };

  /* ---- UK 묶기 (LG-R05) — 고른 컬럼 묶음 검사 ---- */
  window.w2UkCheck = (e, cols) => {
    if (!cols.length) return '컬럼을 하나 이상 고르세요';
    const key = L => L.slice().sort().join(',');
    if (key(e.a.filter(a => a.pk).map(a => a.p)) === key(cols)) return 'PK와 같은 컬럼 묶음입니다 — UK로 따로 만들 필요가 없습니다';
    const hit = (e.uk || []).findIndex(u => key(String(u).split(/\s*,\s*/)) === key(cols));
    if (hit >= 0) return `이미 같은 UK(${e.p}_UK${hit + 1})가 있습니다`;
    return '';
  };

  /* ---- 보안 직접 지정 (LG-R10) — packages/rules privacy.ts attrSecurityEdit · finalSecurity와 같은 판정 · 문구(T-P3-803 · D-111) ----
     강한 순서: 없음 < 일반 개인정보 < (고유식별정보 · 민감정보) — 같은 순위인 고유식별 ↔ 민감은 서로 바꿀 수 없다(도메인을 고친다).
     암호화는 도메인과 다른 값이면 직접 지정(없음으로 지우기만 못 한다). 법정 근거 · 사유는 500자까지, 바꿨으면 사유 필수. 도메인과 같은 값이면 지정을 지운다.
     목업 저장 글: 구분 '개인정보'(일반) · '고유식별정보' · '민감정보', 암호화 '단방향(SHA-256)' · '양방향(ARIA)' — 계약 값 none · general · unique · sensitive / none · two · one */
  window.W2_SEC = [['none', '없음'], ['general', '일반 개인정보'], ['unique', '고유식별정보'], ['sensitive', '민감정보']];
  window.W2_ENC = [['none', '없음'], ['two', '양방향'], ['one', '단방향']];
  const KN = Object.fromEntries(window.W2_SEC), EN = Object.fromEntries(window.W2_ENC), RANK = { none: 0, general: 1, unique: 2, sensitive: 2 };
  const SEC_TXT = { general: '개인정보', unique: '고유식별정보', sensitive: '민감정보' }, ENC_TXT = { two: '양방향(ARIA)', one: '단방향(SHA-256)' };
  window.w2SecKind = t => { t = String(t || '').replace(/\s+/g, ''); return /^(일반)?개인정보$/.test(t) ? 'general' : /^고유식별(정보)?$/.test(t) ? 'unique' : /^민감(정보)?$/.test(t) ? 'sensitive' : 'none'; };
  window.w2EncKind = t => { t = String(t || ''); return !t || t === '없음' ? 'none' : t.includes('단방향') ? 'one' : 'two'; };
  window.w2SecText = (kind, enc) => ({ sec: SEC_TXT[kind] || '', enc: ENC_TXT[enc] || '없음' });
  window.W2_SEC_LIMIT = { basis: 500, why: 500 };
  window.W2_NO_BASIS_WHY = '개인정보 구분이 ‘없음’이면 법정 근거를 적지 않습니다 — 구분을 먼저 고르세요';
  const tlen = s => [...String(s || '').trim()].length;
  // 도메인(상속) 값 — 직접 지정한 속성은 지정 전 값(secBase)
  window.w2SecBase = a => { const b = a.secBase ? a.secBase : (a.sec && !a.secWhy ? { sec: a.sec, enc: a.enc || '없음', basis: a.secBasis || '' } : { sec: '', enc: '없음', basis: '' }); return { kind: w2SecKind(b.sec), enc: w2EncKind(b.enc), basis: b.basis || '' }; };
  // 고른 값 → { ok, value(저장할 직접 지정 · 도메인과 같으면 null) } | { ok:false, problems:[{ field: kind|enc|basis|why, msg }] }
  window.w2SecEdit = (dom, v) => {
    const P = [], add = (field, msg) => P.push({ field, msg }), basis = String(v.basis || '').trim(), why = String(v.why || '').trim();
    const kind = v.kind !== 'none' && v.kind !== dom.kind ? v.kind : null, enc = v.enc !== 'none' && v.enc !== dom.enc ? v.enc : null;
    if (v.kind !== dom.kind && RANK[v.kind] === RANK[dom.kind]) add('kind', `고유식별정보와 민감정보는 서로 바꿀 수 없습니다 — 도메인(${KN[dom.kind]})을 고치세요`);
    else if (RANK[v.kind] < RANK[dom.kind]) add('kind', `도메인보다 약하게 바꿀 수 없습니다 — 도메인 값: ${KN[dom.kind]}`);
    if (v.enc === 'none' && dom.enc !== 'none') add('enc', `도메인에서 정한 암호화를 없앨 수 없습니다 — 도메인 값: ${EN[dom.enc]}`);
    if (tlen(basis) > W2_SEC_LIMIT.basis) add('basis', `법정 근거는 ${W2_SEC_LIMIT.basis}자까지입니다`);
    if ((kind || enc) && !why) add('why', '도메인과 다르게 정하는 사유를 적으세요');
    else if (tlen(why) > W2_SEC_LIMIT.why) add('why', `사유는 ${W2_SEC_LIMIT.why}자까지입니다`);
    if (P.length) return { ok: false, problems: P };
    return { ok: true, value: kind || enc ? { kind, enc, basis: basis && basis !== dom.basis ? basis : null, why } : null };
  };
  // 고유식별 · 민감인데 암호화 없음(privacyNeedsEncryption) — 막지 않고 모델 검증에서 경고
  window.w2SecWarn = (kind, enc) => RANK[kind] === 2 && enc === 'none' ? `${KN[kind]}인데 암호화가 없음 — 모델 검증에서 경고합니다` : '';

  /* ---- 공통 엔터티 라이브러리 (RP-R03) — 원본(영역 · 엔터티)별 사용처 ---- */
  // 라이브러리 = 원본 영역의 **최신 확정본**에서 [공통 엔터티로 등록]된 엔터티 + 다른 영역이 참조 중인 엔터티. 사용처의 refVer < 원본 최신 확정본이면 ‘갱신 필요’(변경 알림 대상)
  // 작업본에서만 등록(또는 해제)한 것은 확정 전이라 다른 영역에 아직 열리지 않는다 — pending ‘확정 대기’(가져오기 없음) · unreg ‘해제 대기’(확정 전까지는 가져올 수 있음)
  // readBase(k, m) = 그 영역의 최신 확정본(m.base, 없으면 null) · readWork(k, m) = 작업본(사용처 · 확정 대기를 읽는다)
  // 시스템 ERD ‘공통’ 묶음(model.html __importRef)의 공통 엔터티 — D-173: 별도 원천 없이 ‘공통’ 업무 영역 최신 확정본의 라이브러리 등록으로 오른다(판 번호 있음).
  // 목업은 ‘공통’ 영역을 모델 목록에 따로 두지 않아 이름 · 확정 판 번호를 표본 값으로 둔다 — 다른 라이브러리 행과 같은 모양(원본 영역 · vN)
  window.W2_COMMON_AREA = { name: '공통', ver: 2 };
  const COMMON = [{ id: 'dept', n: '부서기본', p: 'DEPT_M' }, { id: 'code', n: '공통코드기본', p: 'CMMN_CD_M' }];
  window.w2Library = (models, readBase, readWork) => {
    const lib = new Map(), key = (a, id) => a + '/' + id, rd = (f, k, m) => { try { return f(k, m) || null; } catch (er) { return null; } };
    COMMON.forEach(c => lib.set(key('_common', c.id), { area: '_common', id: c.id, n: c.n, p: c.p, uses: [], common: 1, reg: true }));
    // TP5401-12 · 02(재리뷰 1): ① 모든 영역의 확정본 등록 → ② 작업본(확정 대기 · 해제 대기) → ③ 사용처 집계를 단계로 나눈다 — 영역 순서와 상관없이 사용처가 덮어써지지 않는다.
    // reg = 원본 최신 확정본에 지금 등록돼 있는가(가져오기 조건). 등록 해제가 확정됐는데 기존 사용처 때문에 남은 행은 reg false — 사용처 · 변경 알림만 보이고 새 참조는 만들 수 없다
    const ent = (o, x, k) => lib.get(key(k, x.id)) || (lib.set(key(k, x.id), Object.assign({ area: k, id: x.id, n: x.n, p: x.p, uses: [], reg: false }, o)), lib.get(key(k, x.id)));
    const R = Object.entries(models).map(([k, m]) => [k, m, m.base ? rd(readBase, k, m) : null, rd(readWork, k, m)]);
    R.forEach(([k, , B]) => (B && B.E || []).forEach(x => { if (x.lib && !x.ref) ent({}, x, k).reg = true; }));
    R.forEach(([k, , , W]) => (W && W.E || []).forEach(x => { if (x.ref) return; const o = lib.get(key(k, x.id)); if (x.lib && !o) ent({ pending: true }, x, k); else if (o && o.reg && !x.lib) o.unreg = true; }));
    R.forEach(([k, m, , W]) => (W && W.E || []).forEach(x => { if (!x.ref) return;
      if (!x.refArea && COMMON.some(c => c.id === x.id)) { lib.get(key('_common', x.id)).uses.push({ area: k, name: m.name, ver: x.refVer || W2_COMMON_AREA.ver, common: 1 }); return; }   // 시스템 ERD ‘공통’ 묶음에서 가져온 참조(__importRef)
      if (x.refArea) ent({}, { id: x.refId || x.id, n: x.n, p: x.p }, x.refArea).uses.push({ area: k, name: m.name, ver: x.refVer || 0 }); }));
    return [...lib.values()].map(o => { const src = models[o.area] || {}; const base = o.common ? W2_COMMON_AREA.ver : src.base || 0; o.srcName = o.common ? W2_COMMON_AREA.name : src.name || o.area; o.base = base; o.uses.forEach(u => { u.stale = !u.common && base > u.ver; }); o.stale = o.uses.filter(u => u.stale).length; return o; })
      .sort((a, b) => b.uses.length - a.uses.length || String(a.n).localeCompare(String(b.n), 'ko'));
  };

  /* ---- 논리 변경 반영 미리보기 — syncDiff 행을 종류 · 작업별로 ---- */
  window.w2SyncGroups = L => { const K = { E: '엔터티(테이블)', A: '속성(컬럼)', R: '관계(FK)' }, O = { add: '추가', del: '삭제', chg: '변경' };
    return ['E', 'A', 'R'].map(k => ({ k, name: K[k], rows: L.filter(d => d.kind === k).map(d => ({ op: O[d.op] || d.op, en: d.en, a: d.a, msg: String(d.msg || '').replace(/ — 물리에 반영 대기$/, '') })) })).filter(g => g.rows.length); };

  /* ---- 산출물 부록 (OUT-R05) · 같은 결과 옵션 중복 제거 (OUT-R03) ---- */
  // 부록을 붙일 수 없거나 본문과 같은 결과면 그 이유 — 이유가 있으면 칸이 흐리게
  window.w2ApxWhy = (card, fmt, kind) => {
    if (['png', 'svg'].includes(fmt)) return '이미지 형식에는 부록을 붙일 수 없습니다 — PDF를 고르세요';
    if (card === 'cmp' && kind === 'rate') return '표준 준수검사 결과 본문과 같은 내용이라 넣지 않습니다(같은 결과 옵션 중복 제거)';
    if (card === 'cmp' && kind === 'unmap') return '표준 준수검사 결과 본문에 속성별 상태가 이미 있어 넣지 않습니다(같은 결과 옵션 중복 제거)';
    return '';
  };
  // 미매핑 = 표준에 맞춰지지 않은 속성 — compOf(모델 화면 · 준수검사 결과)와 같은 판정: 미등록 · 미준수 · 규칙 위반(막음) · 지금 사전에서 삭제된 용어 — 엔터티(엔터티 용어 · 테이블명)와 속성 모두
  window.w2Unmapped = m => { m = window.liveModel ? liveModel(m) : m; const pol = window.getPolicy ? getPolicy() : null, G = window.goneTerms ? goneTerms() : new Set(), RB = a => !!window.attrRuleProblems && attrRuleProblems(a, pol).some(p => p.lvl === 'block'), L = [];
    const TM = window.entTermMap ? entTermMap() : null, EJ = { bad: '미준수', rule: '규칙 위반', gone: '삭제된 용어' };
    (m.E || []).filter(e => !e.ref).forEach(e => { const j = window.entComp ? entComp(e, pol, TM) : ''; if (EJ[j]) L.push([`${e.n} (엔터티)`, e.p || '—', EJ[j], '']); e.a.forEach(a => { if (a.edit || a.s === 'na') return; let why = '';
      if ((a.s === 'ok' || a.s === 'req') && RB(a)) why = '규칙 위반'; else if (a.s === 'ok' && G.has(a.n)) why = '삭제된 용어'; else if (!['ok', 'ex', 'req'].includes(a.s)) why = a.s === 'unreg' ? '미등록' : '미준수';
      if (why) L.push([`${e.n}.${a.n}`, a.p || '—', why, a.cand ? '후보 있음' : '']); }); }); return L; };

  /* ---- 사전 시점 비교 (SC-16 W2) — 두 시점 사이 반영된 변경을 항목별로 ---- */
  window.w2DictPoints = (changes, pub, today) => {
    const P = [{ v: 'start', at: '0000-00-00 00:00', label: '처음(기록 시작)' }];
    const pubs = new Map(); changes.filter(c => c.act === '공표').forEach(c => { const n = +(c.pub || (String(c.item).match(/(\d+)차/) || [])[1] || 0); if (n) pubs.set(n, c.at); });
    if (pub && pub.cha && !pubs.has(+pub.cha)) pubs.set(+pub.cha, pub.at);
    [...pubs.entries()].sort((a, b) => a[0] - b[0]).forEach(([n, at]) => P.push({ v: 'pub' + n, at, label: `제정 ${n}차 공표 · ${at}` }));
    const d = new Date(today), ymd = x => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')} 00:00`;
    [30, 7].forEach(n => { const x = new Date(d); x.setDate(x.getDate() - n); P.push({ v: 'd' + n, at: ymd(x), label: `${n}일 전 · ${ymd(x).slice(0, 10)}` }); });
    P.push({ v: 'now', at: '9999-12-31 23:59', label: '지금' });
    return P.sort((a, b) => a.at.localeCompare(b.at));
  };
  /* 반영 순서: 반영 시각(분 단위) → 같은 분이면 반영 순번(seq — 서버가 반영마다 매기는 늘어나는 번호). 목업 변경 기록은 최신이 앞(unshift)이라 seq가 없으면 저장 위치로 매긴다.
     결과 분류(항목 · 종류별, A 시점 → B 시점 상태):
       삭제 보관 — 마지막 반영이 ‘삭제 보관’(구간 안에서 추가됐어도 B에는 없음)
       추가 후 사용 중지 — 구간 안에서 추가되고 마지막 반영이 ‘미사용’
       추가 — 구간 안에서 추가되고 B에 사용 중
       사용 중지 — 그 밖에 마지막 반영이 ‘미사용’
       변경 — 그 밖(다시 사용 포함) */
  window.W2_CMP_RES = ['추가', '추가 후 사용 중지', '변경', '사용 중지', '삭제 보관'];
  window.w2DictCompare = (changes, aAt, bAt) => {
    if (aAt >= bAt) return { why: '앞 시점(A)이 뒤 시점(B)보다 늦거나 같습니다 — 시점을 바꾸세요', rows: [] };
    const N = changes.length, seq = (c, i) => c.seq != null ? +c.seq : N - i;
    const inR = changes.map((c, i) => ({ c, s: seq(c, i) })).filter(({ c }) => c.act !== '공표' && c.at > aAt && c.at <= bAt).sort((x, y) => x.c.at.localeCompare(y.c.at) || x.s - y.s).map(x => x.c);
    const by = new Map(); inR.forEach(c => { const k = (c.itemId || c.item) + '|' + c.kind; if (!by.has(k)) by.set(k, []); by.get(k).push(c); });
    const rows = [...by.values()].map(L => { const f = L[0], l = L[L.length - 1], added = L.some(c => c.act === '추가');
      const res = l.act === '삭제 보관' ? '삭제 보관' : added ? (l.act === '미사용' ? '추가 후 사용 중지' : '추가') : l.act === '미사용' ? '사용 중지' : '변경';
      const flds = new Map(); L.forEach(c => (c.fields || []).forEach(x => { if (!flds.has(x[0])) flds.set(x[0], [x[1], x[2]]); else flds.get(x[0])[1] = x[2]; }));
      const det = flds.size ? [...flds.entries()].map(([k, [a, b]]) => `${k}: ${a === '' ? '(빈 값)' : a} → ${b}`).join(' / ') : (l.diff || '');
      return { item: f.item, itemId: f.itemId || '', kind: f.kind, res, n: L.length, det, last: l.at, docs: [...new Set(L.map(c => c.doc).filter(d => d && d !== '—'))] }; });
    return { why: '', rows, sum: W2_CMP_RES.map(k => [k, rows.filter(r => r.res === k).length]) };
  };
})();
