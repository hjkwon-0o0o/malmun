/* 말문 — 한→영 인출 연습 + 간격 반복(라이트너 박스)
 * 단어 데이터: data/*.json (정적 파일)
 * 학습 기록: 브라우저 localStorage + (config.js 설정 시) Supabase 계정에 동기화
 */
{
'use strict';

/* ---------- 설정값 ---------- */
const CATS = {
  daily:    { name: '일상',     desc: '회화 · Gen Z 표현',      file: 'data/daily.json' },
  news:     { name: '시사',     desc: '뉴스 · 사회 이슈',       file: 'data/news.json' },
  business: { name: '비즈니스', desc: '업무 영어 · 토익 900+',  file: 'data/business.json' },
  mine:     { name: '내 단어장', desc: '직접 추가한 표현',        file: null },
};
const TAGS = { genz: 'Gen Z', conversation: '회화', news: '시사', toeic: '토익 900+', business: '비즈니스' };
// 박스(단계) → 다음 복습까지 일수. 맞히면 한 칸 올라가고, 틀리면 0으로.
const INTERVALS = [1, 1, 3, 7, 14, 30, 60];
const STAGE = ['다시', '1일', '3일', '1주', '2주', '1달', '2달'];
const MAX_BOX = INTERVALS.length - 1;
const MASTER_BOX = 5;
const KEY = 'malmun.v1';

const $app = document.getElementById('app');
const $toast = document.getElementById('toast');
const $file = document.getElementById('importFile');
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

let WORDS = {};
let GROUPS = {};   // data/groups.json: 비슷한 말 묶음 설명
let S = load();
let session = null;
let view = 'home';
let dumpOpen = false;
let editId = null, pendingDel = null, wordQuery = '';

/* ---------- 클라우드(Supabase) ---------- */
const CFG = window.MALMUN_CONFIG || {};
const CLOUD = !!(CFG.supabaseUrl && CFG.supabaseKey);
let sb = null;
// 비밀번호 재설정 메일의 링크로 들어왔는지 (Supabase가 주소 뒤 #… 를 지우기 전에 확인)
const START_HASH = location.hash;
const HASH_P = new URLSearchParams(START_HASH.replace(/^#/, ''));
let recovering = HASH_P.get('type') === 'recovery';
const LINK_ERR = HASH_P.get('error_code') || HASH_P.get('error');
try {
  if (CLOUD && window.supabase) {
    sb = window.supabase.createClient(CFG.supabaseUrl.trim(), CFG.supabaseKey.trim(), { auth: { flowType: 'implicit', detectSessionInUrl: true, persistSession: true } });
    sb.auth.onAuthStateChange(ev => { if (ev === 'PASSWORD_RECOVERY') recovering = true; });
  }
} catch (e) { console.warn(e); }
const cleanHash = () => { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {} };
let user = null, pushTimer = null, sync = 'idle', lastSync = null;

/* ---------- 저장 ---------- */
function defaults() {
  return { items: {}, days: {}, custom: [], settings: { cats: ['daily', 'news', 'business', 'mine'], mode: 'mix', level: 2, size: 15, newPer: 8, autoSpeak: true, rate: 0.95 } };
}
function load() {
  const d = defaults();
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) { const s = JSON.parse(raw); return upgrade({ items: s.items || {}, days: s.days || {}, custom: s.custom || [], settings: { ...d.settings, ...(s.settings || {}) } }); }
  } catch (e) {}
  return d;
}
// 예전 버전 기록에 '내 단어장' 카테고리 켜기
function upgrade(st) {
  if (!st.settings.v2) { if (!st.settings.cats.includes('mine')) st.settings.cats.push('mine'); st.settings.v2 = true; }
  st.custom = st.custom || [];
  return st;
}
// 내 단어장 → 출제용 목록
function refreshMine() {
  WORDS.mine = (S.custom || []).filter(c => !c.deleted)
    .sort((a, b) => (b.created || 0) - (a.created || 0))
    .map(c => ({ ...c, cat: 'mine', lv: 1 }));
}
function localSave() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('저장 공간에 기록하지 못했어요'); } }
function save() { localSave(); if (sb && user) { clearTimeout(pushTimer); pushTimer = setTimeout(push, 1500); } }
async function push() {
  clearTimeout(pushTimer); pushTimer = null;
  if (!sb || !user) return;
  sync = 'saving'; syncBadge();
  try {
    const { error } = await sb.from('progress').upsert({ user_id: user.id, data: S, updated_at: new Date().toISOString() });
    if (error) throw error;
    sync = 'ok'; lastSync = new Date();
  } catch (e) { console.warn(e); sync = 'error'; }
  syncBadge();
}
async function pull() {
  const { data, error } = await sb.from('progress').select('data').eq('user_id', user.id).maybeSingle();
  if (error) throw error;
  if (data && data.data) S = merge(S, data.data);
  refreshMine();
  localSave();
  await push();
}
// 두 기기의 기록 합치기: 표현마다 더 최근에 바뀐 쪽, 날짜별 학습량은 큰 쪽
function merge(a, b) {
  const items = { ...(b.items || {}) };
  for (const [id, s] of Object.entries(a.items || {})) {
    const r = items[id];
    if (!r || (s.mod || 0) > (r.mod || 0)) items[id] = s;
  }
  const days = { ...(b.days || {}) };
  for (const [d, n] of Object.entries(a.days || {})) days[d] = Math.max(days[d] || 0, n);
  const cm = {};
  for (const c of (b.custom || [])) cm[c.id] = c;
  for (const c of (a.custom || [])) { const r = cm[c.id]; if (!r || (c.mod || 0) > (r.mod || 0)) cm[c.id] = c; }
  return upgrade({ items, days, custom: Object.values(cm), settings: { ...defaults().settings, ...(a.settings || {}), ...(b.settings || {}) } });
}
function syncBadge() {
  const el = document.getElementById('syncState'); if (!el) return;
  el.textContent = { idle: '대기', saving: '저장 중…', ok: `저장됨${lastSync ? ` (${pad(lastSync.getHours())}:${pad(lastSync.getMinutes())})` : ''}`, error: '저장 실패 — 인터넷 연결이나 Supabase 상태를 확인하세요' }[sync];
  el.style.color = sync === 'error' ? 'var(--bad)' : '';
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && pushTimer) push(); });

/* ---------- 유틸 ---------- */
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
function ymd(d = new Date()) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function addDays(str, n) { const [y, m, d] = str.split('-').map(Number); return ymd(new Date(y, m - 1, d + n)); }
function diffDays(a, b) { const p = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }; return Math.round((p(b) - p(a)) / 864e5); }
function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function toast(msg) { $toast.textContent = msg; $toast.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => $toast.classList.remove('show'), 2200); }
function parseEx(ex) { const m = String(ex).match(/^(.*?)\[(.+?)\](.*)$/); return m ? { pre: m[1], ans: m[2], post: m[3] } : { pre: ex, ans: '', post: '' }; }
function plainEx(ex) { return String(ex || '').replace(/[\[\]]/g, ''); }
const sayText = w => hasEx(w) ? plainEx(w.ex) : w.en;
function norm(s) {
  return String(s).toLowerCase().normalize('NFKC')
    .replace(/[’‘`´]/g, "'").replace(/'/g, '')
    .replace(/[-–—_/]/g, ' ').replace(/[^a-z0-9 ]/g, '')
    .replace(/\s+/g, ' ').trim();
}
function lev(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
const tolerance = len => len <= 4 ? 0 : len <= 8 ? 1 : 2;
const isEx = w => !!(S.items[w.id] && S.items[w.id].excluded);
const lvOf = w => w.lv || 2;
const pool = () => S.settings.cats.flatMap(c => WORDS[c] || []).filter(w => !isEx(w) && lvOf(w) <= S.settings.level);
const isWrongNote = w => { const st = S.items[w.id]; return !!st && !st.excluded && st.wrong > 0 && st.box < 3; };

/* ---------- 음성 ---------- */
function voice() {
  if (!('speechSynthesis' in window)) return null;
  const vs = speechSynthesis.getVoices();
  return vs.find(v => /^en[-_]US/i.test(v.lang) && /Samantha|Google US|Jenny|Aria|Natural|Ava/i.test(v.name))
      || vs.find(v => /^en[-_]US/i.test(v.lang)) || vs.find(v => /^en/i.test(v.lang)) || null;
}
function speak(text) {
  try {
    if (!('speechSynthesis' in window)) return toast('이 브라우저는 음성 재생을 지원하지 않아요');
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-US'; u.rate = S.settings.rate; const v = voice(); if (v) u.voice = v;
    speechSynthesis.speak(u);
  } catch (e) {}
}
if ('speechSynthesis' in window) { try { speechSynthesis.getVoices(); speechSynthesis.onvoiceschanged = () => {}; } catch (e) {} }

const ICON_SPK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/></svg>';
// 채점 픽토그램: ○ 정답 · △ 부분 정답 · ✕ 오답
const MARK = {
  o: '<svg class="mk" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="12" fill="none" stroke="currentColor" stroke-width="3.5"/></svg>',
  tri: '<svg class="mk" viewBox="0 0 32 32" aria-hidden="true"><path d="M16 4.5 29 27.5H3z" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linejoin="round"/></svg>',
  x: '<svg class="mk" viewBox="0 0 32 32" aria-hidden="true"><path d="M6 6l20 20M26 6 6 26" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/></svg>',
};
const markOf = k => k === 'good' ? MARK.o : k === 'bad' ? MARK.x : MARK.tri;
const ICON_MIC = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M12 17v5"/></svg>';

/* ---------- 간격 반복 ---------- */
function grade(w, outcome) { // 'good' | 'hard' | 'again'
  const t = ymd();
  const isNew = !S.items[w.id];
  const st = S.items[w.id] || { box: 0, due: t, wrong: 0, right: 0 };
  if (outcome === 'again') { st.box = 0; st.wrong++; st.lastWrong = t; }
  else if (outcome === 'hard') { st.box = Math.max(1, st.box); st.right++; }
  else { st.box = isNew ? 2 : Math.min(MAX_BOX, st.box + 1); st.right++; }
  st.due = addDays(t, outcome === 'hard' ? 1 : INTERVALS[st.box]);
  st.last = t; st.mod = Date.now();
  S.items[w.id] = st;
  S.days[t] = (S.days[t] || 0) + 1;
  save();
}
const hasEx = w => /\[.+?\]/.test(w.ex || '');
const canChoose = w => hasEx(w) && Array.isArray(w.trap) && w.trap.length > 0;
function pickMode(w) {
  if (!hasEx(w)) return 'word';
  const m = S.settings.mode;
  if (m === 'choice') return canChoose(w) ? 'choice' : 'sentence';
  // 비슷한 말 묶음 단어는 '골라 쓰기'도 섞어서 출제
  if (canChoose(w) && m !== 'word' && Math.random() < .4) return 'choice';
  return m === 'mix' ? (Math.random() < .5 ? 'word' : 'sentence') : m;
}
// '골라 쓰기' 방식이면 묶음 단어(오답 보기가 있는 것)만 출제
const studyPool = () => S.settings.mode === 'choice' ? pool().filter(canChoose) : pool();
function buildSession(opt = {}) {
  const t = ymd(), size = S.settings.size, all = studyPool();
  let list;
  if (opt.wrongOnly) {
    list = all.filter(isWrongNote).sort((a, b) => S.items[a.id].box - S.items[b.id].box).slice(0, size);
  } else if (opt.groups) {
    // 묶음 연습: 복습할 것 → 새 표현 → 오래전에 본 것 순서
    const gw = all.filter(w => w.group);
    const rank = w => { const st = S.items[w.id]; return !st ? 1 : st.due <= t ? 0 : 2; };
    list = shuffle(gw).sort((a, b) => rank(a) - rank(b) || ((S.items[a.id] || {}).due || '').localeCompare((S.items[b.id] || {}).due || '')).slice(0, size);
    return shuffle(list).map(w => ({ w, mode: canChoose(w) ? 'choice' : pickMode(w), first: true, hints: 0, tries: 0, second: false, firstLetters: false }));
  } else {
    const due = all.filter(w => S.items[w.id] && S.items[w.id].due <= t).sort((a, b) => {
      const A = S.items[a.id], B = S.items[b.id];
      return (A.box - B.box) || A.due.localeCompare(B.due);
    });
    const fresh = shuffle(all.filter(w => !S.items[w.id])).sort((a, b) => lvOf(a) - lvOf(b));
    const reviews = due.slice(0, size);
    const nNew = opt.more ? size : Math.max(0, Math.min(S.settings.newPer, size - reviews.length));
    list = [...reviews, ...fresh.slice(0, nNew)];
  }
  return shuffle(list).map(w => ({ w, mode: pickMode(w), first: true, hints: 0, tries: 0, second: false, firstLetters: false }));
}
function plan() {
  const t = ymd(), all = studyPool(), size = S.settings.size;
  const due = all.filter(w => S.items[w.id] && S.items[w.id].due <= t).length;
  const fresh = all.filter(w => !S.items[w.id]).length;
  const r = Math.min(due, size);
  return { due, fresh, review: r, nNew: Math.max(0, Math.min(S.settings.newPer, size - r, fresh)), wrong: all.filter(isWrongNote).length };
}
function streak() {
  let d = ymd(); if (!S.days[d]) d = addDays(d, -1);
  let n = 0; while (S.days[d]) { n++; d = addDays(d, -1); }
  return n;
}

/* ---------- 정답 체크 ---------- */
function targetOf(card) { return card.mode === 'sentence' ? parseEx(card.w.ex).ans : card.w.en; }
function check(card, raw) {
  const inp = norm(raw);
  if (!inp) return 'bad';
  const w = card.w, sAns = parseEx(w.ex).ans;
  const main = (card.mode === 'word' ? [w.en, ...(w.alt || []), sAns] : [sAns]).filter(Boolean);
  for (const a of main) { const n = norm(a); if (n === inp) return 'good'; }
  for (const a of main) { const n = norm(a); if (lev(n, inp) <= tolerance(n.length)) return 'typo'; }
  if (card.mode === 'sentence') { // 뜻은 맞는데 문장 속 형태가 다를 때
    for (const a of [w.en, ...(w.alt || [])]) { const n = norm(a); if (n === inp || lev(n, inp) <= tolerance(n.length)) return 'form'; }
  }
  // 같은 묶음의 비슷한 말로 답했을 때 (반대말은 오답)
  if (w.group && !w.confuse && (GROUPS[w.group] || {}).kind !== 'faces') for (const sib of siblings(w).filter(x => !x.confuse && !!x.opp === !!w.opp)) {
    for (const a of [sib.en, ...(sib.alt || [])]) if (norm(a) === inp) return 'sib';
  }
  return 'bad';
}
function siblings(w) {
  const seen = new Set([norm(w.en) + '|' + w.ko]);
  return Object.values(WORDS).flat().filter(x => x.group === w.group && x.id !== w.id && !seen.has(norm(x.en) + '|' + x.ko) && seen.add(norm(x.en) + '|' + x.ko));
}
// 정답 화면: 비슷한 말 · 반대말
function relHtml(w) {
  if (!w.group) return '';
  const g = GROUPS[w.group] || {};
  const sibs = siblings(w);
  // confuse: 생김새만 비슷하고 뜻이 다른 말 (예: by chance ↔ by any chance)
  const same = w.confuse ? [] : sibs.filter(x => !x.confuse && !!x.opp === !!w.opp);
  const other = w.confuse ? sibs : sibs.filter(x => !x.confuse && !!x.opp !== !!w.opp);
  const look = w.confuse ? [] : sibs.filter(x => x.confuse);
  const row = x => `<li><button class="say" data-act="say" data-t="${esc(sayText(x))}" aria-label="${esc(x.en)} 듣기">${ICON_SPK}</button><b>${esc(x.en)}</b><span>${esc(x.nuance || x.ko)}</span></li>`;
  return `<div class="rel">
    <p class="rel-h">${esc(g.title || '비슷한 말')}</p>
    ${w.nuance ? `<p class="rel-me"><b>${esc(w.en)}</b> ${esc(w.nuance)}</p>` : ''}
    ${(() => {
      const lists = `${same.length ? `<p class="rel-sub">${g.kind === 'faces' ? '같은 단어, 다른 쓰임' : '비슷한 말'}</p><ul>${same.map(row).join('')}</ul>` : ''}${other.length ? `<p class="rel-sub opp">반대 · 헷갈리는 말</p><ul>${other.map(row).join('')}</ul>` : ''}${look.length ? `<p class="rel-sub opp">⚠️ 생김새만 비슷한 말</p><ul>${look.map(row).join('')}</ul>` : ''}`;
      const sum = [same.length && `${g.kind === 'faces' ? '다른 쓰임' : '비슷한 말'} ${same.length}개`, (other.length + look.length) && `${same.length ? '반대·' : ''}헷갈리는 말 ${other.length + look.length}개`].filter(Boolean).join(' · ');
      return sibs.length > 6 ? `<details class="rel-more"><summary>${sum} 보기</summary>${lists}</details>` : lists;
    })()}
    ${g.tip ? `<p class="rel-tip">${esc(g.tip)}</p>` : ''}
  </div>`;
}
function skeleton(ans, reveal, firstLetters) {
  let k = 0;
  return '<span class="sk">' + ans.split(' ').map(word => { let inWord = 0; return '<span class="sk-w">' + [...word].map(ch => {
    if (/[A-Za-z0-9]/.test(ch)) { const on = k++ < reveal || (firstLetters && inWord === 0); inWord++; return `<b class="sk-l${on ? ' on' : ''}">${on ? esc(ch) : '&nbsp;'}</b>`; }
    return `<b class="sk-p">${esc(ch)}</b>`;
  }).join('') + '</span>'; }).join('') + '</span>';
}
const letters = s => (s.match(/[A-Za-z0-9]/g) || []).length;

/* ---------- 화면: 홈 ---------- */
function renderHome() {
  const t = ymd(), p = plan(), days = Object.keys(S.days).length;
  const learned = Object.keys(S.items).length;
  const total = Object.values(WORDS).flat().filter(w => lvOf(w) <= S.settings.level).length;
  const sel = S.settings.cats;
  const catHtml = Object.entries(CATS).map(([k, c]) => {
    const list = (WORDS[k] || []).filter(w => lvOf(w) <= S.settings.level);
    const done = list.filter(w => S.items[w.id]).length;
    const due = list.filter(w => S.items[w.id] && !isEx(w) && S.items[w.id].due <= t).length;
    const on = sel.includes(k);
    return `<button class="cat${on ? ' on' : ''}" data-act="cat" data-k="${k}" aria-pressed="${on}">
      <span class="box">✓</span>
      <span class="t"><b>${esc(c.name)}</b><span>${k === 'mine' && !list.length ? '단어장 탭에서 표현을 추가해요' : esc(c.desc)}</span></span>
      <span class="n">${done}/${list.length} 학습<br>${due ? `복습 ${due}` : '&nbsp;'}</span></button>`;
  }).join('');
  const modes = [['word', '단어'], ['sentence', '문장 빈칸'], ['choice', '골라 쓰기'], ['mix', '섞어서']];
  const modeNote = { word: '한국어 뜻을 보고 영어로 써요', sentence: '예문 빈칸에 들어갈 표현을 써요', choice: `표현 묶음(비슷한 말 · 여러 얼굴 ${new Set(pool().filter(canChoose).map(w => w.group)).size}묶음 · ${pool().filter(canChoose).length}개) 중 빈칸에 맞는 표현을 골라요`, mix: '단어 · 빈칸 · 골라 쓰기를 섞어서 나와요' }[S.settings.mode];
  const levels = [[1, '쉬움'], [2, '보통까지'], [3, '전체']];
  const resume = session && !session.finished;
  const count = p.review + p.nNew;
  const todayN = S.days[t] || 0;
  $app.innerHTML = `
    <h1>${todayN ? `오늘 ${todayN}개 연습했어요` : '한국어를 보고, 영어로 바로 말하기'}</h1>
    <p class="sub">${todayN ? '복습할 표현이 생기면 다시 알려드릴게요.' : '떠올리기 → 확인 → 소리 내어 따라 말하기. 틀린 표현은 망각곡선에 맞춰 다시 나와요.'}</p>
    <div class="hero">
      <div class="kpi"><b>${days}</b><span>총 학습일</span></div>
      <div class="kpi"><b>${streak()}</b><span>연속 학습일</span></div>
      <div class="kpi"><b>${learned}<small style="font-size:.5em;color:var(--muted)">/${total}</small></b><span>만난 표현</span></div>
    </div>
    <h2>카테고리</h2>
    <div class="cats">${catHtml}</div>
    <h2>문제 방식</h2>
    <div class="seg four" role="radiogroup">${modes.map(([k, l]) => `<button role="radio" aria-checked="${S.settings.mode === k}" class="${S.settings.mode === k ? 'on' : ''}" data-act="mode" data-k="${k}">${l}</button>`).join('')}</div>
    <p class="seg-note">${esc(modeNote)}</p>
    <h2>난이도</h2>
    <div class="seg" role="radiogroup">${levels.map(([k, l]) => `<button role="radio" aria-checked="${S.settings.level === k}" class="${S.settings.level === k ? 'on' : ''}" data-act="level" data-k="${k}">${l}</button>`).join('')}</div>
    <div class="plan">
      <p><b>${count ? `이번 세트 ${count}개` : (sel.length ? '오늘 분량 끝!' : '카테고리를 골라 주세요')}</b><br>
      <small>${sel.length ? `복습 ${p.review}개 · 새 표현 ${p.nNew}개${p.due > p.review ? ` (남은 복습 ${p.due - p.review})` : ''}` : ''}</small></p>
    </div>
    <div class="stack-btns">
      ${resume ? `<button class="btn primary wide" data-act="resume">이어서 하기 (${session.done}/${session.done + session.queue.length})</button>` : ''}
      ${count ? `<button class="btn ${resume ? '' : 'primary'} wide" data-act="start">학습 시작</button>`
              : (sel.length && p.fresh ? `<button class="btn primary wide" data-act="more">새 표현 더 학습하기</button>` : '')}
      ${p.wrong ? `<button class="btn wide" data-act="wrong">오답만 다시 풀기 (${p.wrong})</button>` : ''}
    </div>`;
}

/* ---------- 화면: 학습 ---------- */
function renderStudy() {
  if (!session) return go('home');
  if (session.finished) return renderSummary();
  const card = session.queue[0], w = card.w, target = targetOf(card);
  const done = session.done, total = done + session.queue.length;
  const pct = Math.round(done / total * 100);
  const st = S.items[w.id];
  const meta = `<div class="meta"><span class="pill">${esc(CATS[w.cat].name)}</span>${w.tag && TAGS[w.tag] && TAGS[w.tag] !== CATS[w.cat].name ? `<span class="pill">${esc(TAGS[w.tag])}</span>` : ''}
    <span class="pill">${{ word: '한 → 영', sentence: '문장 속 빈칸', choice: '골라 쓰기' }[card.mode]}</span>${!card.first ? '<span class="pill retry">다시 도전</span>' : (!st ? '<span class="pill">새 표현</span>' : '')}</div>`;
  const ex = parseEx(w.ex);
  let prompt;
  if (card.mode === 'word') {
    prompt = `<p class="ko-big">${esc(w.ko)}</p>${session.phase === 'ask' ? `<div class="sk-wrap">${skeleton(target, card.hints, card.firstLetters)}</div>` : ''}`;
  } else if (card.mode === 'choice') {
    const blank = session.phase === 'ask' ? '<span class="blank">　　　　</span>' : `<mark>${esc(ex.ans)}</mark>`;
    prompt = `<p class="ko-sent">${esc(w.exKo)}</p><p class="en-sent">${esc(ex.pre)}${blank}${esc(ex.post)}</p>${session.phase === 'ask' ? '<p class="cue">빈칸에 가장 알맞은 표현을 고르세요</p>' : ''}`;
  } else {
    const blank = session.phase === 'ask' ? skeleton(target, card.hints, card.firstLetters) : `<mark>${esc(ex.ans)}</mark>`;
    prompt = `<p class="ko-sent">${esc(w.exKo)}</p><p class="en-sent">${esc(ex.pre)}${blank}${esc(ex.post)}</p><p class="cue">빈칸 뜻: ${esc(w.ko)}</p>`;
  }
  let body;
  if (session.phase === 'ask' && card.mode === 'choice') {
    if (!card.opts) card.opts = shuffle([w.en, ...shuffle(w.trap.filter(t => norm(t) !== norm(w.en))).slice(0, 3)]);
    body = `<div class="choices">${card.opts.map((o, i) => `<button class="choice" data-act="pick" data-v="${esc(o)}"><i>${i + 1}</i>${esc(o)}</button>`).join('')}</div>
      <div class="tools"><button class="btn small ghost" data-act="giveup">모르겠어요</button></div>`;
  } else if (session.phase === 'ask') {
    const maxH = letters(target);
    const again = card.second ? `<p class="verdict typo" style="margin:16px 0 4px">${MARK.tri}첫 글자 힌트! 한 번 더 해 보세요</p>
      <p class="mine" style="margin:0">${session.lastWrong ? `내 답: <s>${esc(session.lastWrong)}</s>` : '다시 나온 표현이에요'}${card.mode === 'word' && w.exKo ? ` · 예문: ${esc(w.exKo)}` : ''}</p>` : '';
    body = `${again}<form class="ans" data-form="ans" autocomplete="off">
        <input id="ansInput" type="text" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="영어로 입력 (Enter)" value="${esc(session.draft || '')}" aria-label="영어 답">
        <button class="btn primary" type="submit">확인</button></form>
      <div class="tools">
        <button class="btn small" data-act="hint" ${card.hints >= maxH ? 'disabled' : ''}>힌트 한 글자${card.hints ? ` (${card.hints})` : ''}</button>
        ${SR ? `<button class="btn small mic" data-act="mic">${ICON_MIC} 말해서 답하기</button>` : ''}
        <button class="btn small ghost" data-act="giveup">모르겠어요</button>
      </div>`;
  } else {
    const r = session.result;
    const V = { good: ['good', '정답'], typo: ['typo', '거의 맞았어요 — 철자를 확인하세요'], form: ['form', '뜻은 맞아요 — 문장에선 형태가 달라요'], hint: ['hint', card.second ? '맞았어요 (힌트 보고 정답)' : '정답 (힌트 사용)'], bad: ['bad', session.gaveUp ? '이렇게 말해요' : '오답'], sib: ['typo', '비슷한 말이에요 — 여기선 이 표현을 연습해요'] }[r];
    const next = S.items[w.id];
    const nextTxt = next ? (diffDays(ymd(), next.due) <= 1 ? '내일' : `${diffDays(ymd(), next.due)}일 뒤`) : '';
    body = `<div class="pop">
      <div class="verdict-row"><p class="verdict ${V[0]}">${markOf(V[0])}${V[1]}</p>
        <button class="btn primary small next-top" data-act="next" id="nextTop">다음 →</button></div>
      ${session.draft && r !== 'good' && r !== 'hint' ? `<p class="mine">${card.mode === 'choice' ? '내 선택' : '내 답'}: <s>${esc(session.draft)}</s></p>` : ''}
      <div class="answer"><span class="en">${esc(card.mode === 'word' ? w.en : ex.ans)}</span>
        <button class="say" data-act="say" data-t="${esc(card.mode === 'word' ? w.en : ex.ans)}" aria-label="발음 듣기">${ICON_SPK}</button></div>
      <p class="answer-ko">${esc(w.ko)}${w.alt && w.alt.length && card.mode === 'word' ? ` · 이것도 정답: ${w.alt.map(esc).join(', ')}` : ''}</p>
      ${relHtml(w)}
      ${hasEx(w) ? `<div class="full">
        ${card.mode === 'word' ? `<p class="en-sent">${esc(ex.pre)}<mark>${esc(ex.ans)}</mark>${esc(ex.post)}</p>
        <p class="ko">${esc(w.exKo)}</p>` : ''}
        <div class="row" style="margin-top:10px"><button class="say" data-act="say" data-t="${esc(plainEx(w.ex))}">${ICON_SPK} 문장 듣기</button></div>
      </div>` : ''}
      <p class="tip">문장을 소리 내어 두 번 따라 말해 보세요. 입으로 말해 본 표현이 회화에서 먼저 튀어나와요.${card.first && nextTxt ? `<br>다음 복습: <b>${nextTxt}</b>` : ''}</p>
      <button class="btn primary wide next" data-act="next" id="nextBtn">다음 →</button>
      <button class="btn ghost wide" style="margin-top:8px" data-act="exclude">이미 아는 표현 · 다시 안 보기</button></div>`;
  }
  $app.innerHTML = `<div class="prog"><button data-go="home" aria-label="그만하기">✕</button><div class="bar"><i style="width:${pct}%"></i></div><span>${done}/${total}</span></div>
    <div class="card study-card">${meta}${prompt}${body}</div>`;
  const f = document.getElementById(session.phase === 'ask' ? 'ansInput' : 'nextTop');
  if (f) f.focus({ preventScroll: true });
}
function submit(raw, gaveUp) {
  const card = session.queue[0];
  let r = gaveUp ? 'bad' : card.mode === 'choice' ? (norm(raw) === norm(card.w.en) ? 'good' : 'bad') : check(card, raw);
  if (r === 'bad' && !gaveUp && !card.second && card.mode !== 'choice') { // 한 번 틀리면 첫 글자 힌트 + 재도전
    card.second = true; card.firstLetters = true; session.lastWrong = raw; session.draft = '';
    renderStudy(); return;
  }
  if (r === 'good' && (card.hints > 0 || card.second)) r = 'hint';
  session.draft = raw; session.gaveUp = gaveUp; session.result = r; session.phase = 'reveal';
  if (card.first) {
    const outcome = r === 'bad' ? 'again' : ((r === 'good' || r === 'typo') && !card.second && !card.hints) ? 'good' : 'hard';
    grade(card.w, outcome);
    if (outcome === 'again') { session.wrong++; session.wrongList.push(card.w); } else session.right++;
  }
  if (r === 'bad' && card.tries < 2) { // 같은 세션에서 3장 뒤에 다시 출제
    session.queue.splice(Math.min(4, session.queue.length), 0, { w: card.w, mode: card.mode, first: false, hints: 0, tries: card.tries + 1, second: false, firstLetters: true });
  }
  renderStudy();
  if (S.settings.autoSpeak) speak(sayText(card.w));
}
function next() {
  session.queue.shift(); session.done++;
  session.phase = 'ask'; session.draft = ''; session.result = null; session.gaveUp = false; session.lastWrong = '';
  if (!session.queue.length) session.finished = true;
  renderStudy();
}
function startSession(opt) {
  const q = buildSession(opt);
  if (!q.length) return toast('지금 풀 표현이 없어요');
  session = { queue: q, done: 0, right: 0, wrong: 0, wrongList: [], phase: 'ask', draft: '', finished: false };
  go('study');
}
function renderSummary() {
  const n = session.right + session.wrong;
  const pct = n ? Math.round(session.right / n * 100) : 0;
  const uniq = [...new Map(session.wrongList.filter(w => !isEx(w)).map(w => [w.id, w])).values()];
  $app.innerHTML = `<div class="card study-card pop">
    <p class="sub" style="margin:0">세트 완료 · 첫 시도 정답률</p>
    <p class="big-num">${pct}%</p>
    <p class="sub">${session.right}개 맞힘 · ${session.wrong}개 다시 · 오늘 총 ${S.days[ymd()] || 0}개 · 연속 ${streak()}일째</p>
    ${uniq.length ? `<h2>내일 다시 나올 표현</h2><ul class="list">${uniq.map(listItem).join('')}</ul>` : '<p>틀린 표현 없이 끝냈어요. 👏</p>'}
    <div class="stack-btns" style="margin-top:20px">
      <button class="btn primary wide" data-act="again">한 세트 더</button>
      <button class="btn wide" data-go="home">홈으로</button></div></div>`;
}
function listItem(w) {
  const st = S.items[w.id];
  return `<li><div class="w"><b>${esc(w.en)}</b><span>${esc(w.ko)}</span></div>
    ${st ? `<span class="badge">${st.wrong ? `틀림 ${st.wrong}회 · ` : ''}${STAGE[st.box]}</span>` : ''}
    <button class="say" data-act="say" data-t="${esc(sayText(w))}" aria-label="듣기">${ICON_SPK}</button></li>`;
}

/* ---------- 화면: 기록 ---------- */
function renderStats() {
  const t = ymd(), all = Object.values(WORDS).flat();
  const items = Object.fromEntries(Object.entries(S.items).filter(([, s]) => !s.excluded)), learned = Object.keys(items).length;
  const exN = Object.keys(S.items).length - learned;
  const mastered = Object.values(items).filter(s => s.box >= MASTER_BOX).length;
  const totalDays = Object.keys(S.days).length;
  // 히트맵: 최근 18주
  const weeks = 18, end = new Date(), start = new Date(end.getFullYear(), end.getMonth(), end.getDate() - end.getDay() - (weeks - 1) * 7);
  let cells = '';
  for (let i = 0; i < weeks * 7; i++) {
    const d = ymd(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
    if (d > t) { cells += '<i style="visibility:hidden"></i>'; continue; }
    const c = S.days[d] || 0, l = c === 0 ? '' : c < 10 ? 'l1' : c < 20 ? 'l2' : c < 40 ? 'l3' : 'l4';
    cells += `<i class="${l}${d === t ? ' today' : ''}" title="${d} · ${c}개"></i>`;
  }
  const counts = STAGE.map((_, b) => Object.values(items).filter(s => s.box === b).length);
  const mx = Math.max(1, ...counts);
  const wrongs = all.filter(w => items[w.id] && items[w.id].wrong > 0)
    .sort((a, b) => (items[a.id].box - items[b.id].box) || (items[b.id].wrong - items[a.id].wrong));
  $app.innerHTML = `
    <h1>학습 기록</h1>
    <div class="hero">
      <div class="kpi"><b>${totalDays}</b><span>총 학습일</span></div>
      <div class="kpi"><b>${streak()}</b><span>연속 학습일</span></div>
      <div class="kpi"><b>${mastered}</b><span>장기 기억 (1달+)</span></div>
    </div>
    <h2>학습 달력 · 최근 ${weeks}주</h2>
    <div class="heat" aria-label="학습 달력">${cells}</div>
    <div class="legend">적게 <i></i><i class="l1"></i><i class="l2"></i><i class="l3"></i><i class="l4"></i> 많이</div>
    <h2>기억 단계 (${learned}/${all.length - exN} 표현${exN ? ` · 제외 ${exN}` : ''})</h2>
    <div class="boxes">${counts.map((c, b) => `<div class="boxrow"><span>${b === 0 ? '오답' : `${STAGE[b]} 간격`}</span><span class="track"><i style="width:${c / mx * 100}%"></i></span><span class="num">${c}</span></div>`).join('')}</div>
    <h2>오답 노트 (${wrongs.length})</h2>
    ${wrongs.length ? `<ul class="list">${wrongs.map(listItem).join('')}</ul>
      ${plan().wrong ? '<button class="btn wide" style="margin-top:14px" data-act="wrong">오답만 다시 풀기</button>' : ''}` : '<p class="empty">아직 틀린 표현이 없어요.</p>'}`;
}

/* ---------- 화면: 설정 ---------- */
function renderSettings() {
  const s = S.settings;
  const opt = (arr, v) => arr.map(x => `<option value="${x}"${+v === x ? ' selected' : ''}>${x}개</option>`).join('');
  const acct = sb && user ? `<h2>계정</h2>
    <div class="field"><label>${esc(user.email)}<small id="syncState"></small></label>
      <div class="row"><button class="btn small" data-act="syncnow">지금 동기화</button><button class="btn small" data-act="chpw">비밀번호 변경</button><button class="btn small" data-act="logout">로그아웃</button></div></div>` : '';
  $app.innerHTML = `
    <h1>설정</h1>${acct}
    <div class="field"><label for="size">한 세트 카드 수<small>복습이 많으면 복습만으로 채워져요</small></label><select id="size" data-set="size">${opt([10, 15, 20, 30], s.size)}</select></div>
    <div class="field"><label for="newPer">세트당 새 표현 최대<small>처음엔 5~8개를 권해요</small></label><select id="newPer" data-set="newPer">${opt([3, 5, 8, 12, 20], s.newPer)}</select></div>
    <div class="field"><label for="auto">정답 확인 후 문장 자동 재생</label><input id="auto" type="checkbox" class="switch" data-set="autoSpeak" ${s.autoSpeak ? 'checked' : ''}></div>
    <div class="field"><label for="rate">발음 속도</label><select id="rate" data-set="rate">${[[0.8, '느리게'], [0.95, '보통'], [1.1, '빠르게']].map(([v, l]) => `<option value="${v}"${s.rate === v ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
    <h2>기록 백업</h2>
    <p class="note">${sb && user ? '기록은 계정에 자동 저장돼요. 백업 파일은 만일을 위한 보조 수단이에요.' : '학습 기록은 <b>이 브라우저에만</b> 저장돼요. 브라우저 데이터를 지우거나 기기를 바꾸기 전에 백업 파일을 받아 두세요.'}</p>
    <div class="row">
      <button class="btn small" data-act="export">백업 파일 받기</button>
      <button class="btn small" data-act="copy">백업 내용 복사</button>
      <button class="btn small" data-act="import">백업 불러오기</button>
      <button class="btn small danger" data-act="reset">${dumpOpen === 'reset' ? '정말 지울까요? 한 번 더 누르세요' : '기록 초기화'}</button>
    </div>
    ${excludedHtml()}
    ${dumpOpen === true ? `<p class="note">아래 내용을 복사해 메모장 등에 보관하세요.</p><textarea class="dump" readonly>${esc(JSON.stringify(S))}</textarea>` : ''}`;
  syncBadge();
}
function excludedHtml() {
  const list = Object.values(WORDS).flat().filter(isEx);
  return `<h2>제외한 표현 (${list.length})</h2>` + (list.length
    ? `<ul class="list">${list.map(w => `<li><div class="w"><b>${esc(w.en)}</b><span>${esc(w.ko)}</span></div>
        <button class="btn small" data-act="restore" data-id="${esc(w.id)}">되살리기</button></li>`).join('')}</ul>`
    : '<p class="sub">학습 중 ‘이미 아는 표현’을 누르면 여기에 모이고, 다시 출제되지 않아요.</p>');
}
function exportData() {
  try {
    const blob = new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `malmun-backup-${ymd()}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast('백업 파일을 저장했어요');
  } catch (e) { dumpOpen = true; renderSettings(); }
}
$file.addEventListener('change', () => {
  const f = $file.files[0]; if (!f) return;
  const r = new FileReader();
  r.onload = () => {
    try {
      const d = JSON.parse(r.result);
      if (!d || typeof d.items !== 'object' || typeof d.days !== 'object') throw 0;
      S = upgrade({ items: d.items, days: d.days, custom: d.custom || [], settings: { ...defaults().settings, ...(d.settings || {}) } });
      refreshMine(); save(); toast('백업을 불러왔어요'); go('home');
    } catch (e) { toast('올바른 백업 파일이 아니에요'); }
    $file.value = '';
  };
  r.readAsText(f);
});

/* ---------- 화면: 내 단어장 ---------- */
function makeEx(ex, en) {
  ex = (ex || '').trim();
  if (!ex) return '';
  if (/\[.+?\]/.test(ex)) return ex;
  // 단어 경계까지 일치할 때만 자동으로 [ ] 표시 (slay ↔ slayed 같은 경우는 직접 표시)
  const m = ex.match(new RegExp('(?<![A-Za-z])' + en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![A-Za-z])', 'i'));
  if (!m) return null;
  return ex.slice(0, m.index) + '[' + m[0] + ']' + ex.slice(m.index + m[0].length);
}
function upsertWord(f, id, seq = 0) {
  const en = (f.en || '').trim(), ko = (f.ko || '').trim();
  if (!en || !ko) return '영어 표현과 한국어 뜻은 꼭 입력해 주세요.';
  const ex = makeEx(f.ex, en);
  if (ex === null) return '예문에 표현이 그대로 들어 있지 않아요. 맞힐 부분을 [ ]로 감싸 주세요. 예: You [slayed] it.';
  const alt = (f.alt || '').split(/[,，]/).map(x => x.trim()).filter(Boolean);
  const now = Date.now() + seq;
  const old = id && S.custom.find(c => c.id === id);
  const rec = { id: id || 'm' + now.toString(36) + Math.random().toString(36).slice(2, 5), en, alt, ko, ex, exKo: (f.exKo || '').trim(), tag: 'mine', created: old ? old.created : now, mod: now };
  S.custom = [...S.custom.filter(c => c.id !== rec.id), rec];
  return '';
}
function renderWords(msg, okMsg, draft) {
  const ed = editId && S.custom.find(c => c.id === editId);
  const v = k => draft ? esc(draft[k] || '') : ed ? esc(k === 'alt' ? (ed.alt || []).join(', ') : k === 'ex' ? plainEx(ed.ex) && ed.ex : ed[k] || '') : '';
  $app.innerHTML = `
    <h1>내 단어장</h1>
    <p class="sub">회화하다 막혔던 표현을 넣어 두세요. 다른 표현과 똑같이 망각곡선에 맞춰 출제돼요.</p>
    <form class="card" data-form="word" autocomplete="off">
      <label class="fl"><span>영어 표현 *</span><input class="inp en-in" name="en" value="${v('en')}" placeholder="read the room" required autocapitalize="off" spellcheck="false"></label>
      <label class="fl"><span>한국어 뜻 *</span><input class="inp" name="ko" value="${v('ko')}" placeholder="분위기를 파악하다" required></label>
      <label class="fl"><span>예문 <small>(선택 · 있으면 문장 빈칸 문제도 나와요)</small></span><input class="inp en-in" name="ex" value="${v('ex')}" placeholder="You need to read the room." autocapitalize="off"></label>
      <label class="fl"><span>예문 해석 <small>(선택)</small></span><input class="inp" name="exKo" value="${v('exKo')}" placeholder="분위기 좀 파악해."></label>
      <label class="fl"><span>함께 인정할 답 <small>(선택 · 쉼표로 구분)</small></span><input class="inp en-in" name="alt" value="${v('alt')}" placeholder="read the air" autocapitalize="off"></label>
      <p class="sub" style="font-size:13px;margin:-4px 0 12px">예문 속 형태가 다르면 맞힐 부분을 [ ]로 감싸요. 예: She totally [slayed] it.</p>
      ${msg ? `<p style="color:var(--bad);margin:0 0 12px">${esc(msg)}</p>` : ''}
      ${okMsg ? `<p style="color:var(--good);margin:0 0 12px">${esc(okMsg)}</p>` : ''}
      <div class="row"><button class="btn primary" type="submit" style="flex:1">${ed ? '수정 저장' : '추가하기'}</button>${ed ? '<button class="btn" type="button" data-act="wcancel">취소</button>' : ''}</div>
    </form>
    <details class="card" style="margin-top:12px">
      <summary style="cursor:pointer;font-weight:500">여러 개 한 번에 추가</summary>
      <p class="sub" style="font-size:14px;margin:10px 0">한 줄에 하나씩 <b>영어 | 한국어 | 예문 | 예문 해석</b> (예문은 생략 가능)</p>
      <textarea class="inp" id="bulk" placeholder="read the room | 분위기를 파악하다 | You need to read the room. | 분위기 좀 파악해.&#10;no-brainer | 고민할 필요도 없는 것"></textarea>
      <button class="btn wide" style="margin-top:10px" data-act="bulk">모두 추가</button>
    </details>
    <h2>내 표현 (${WORDS.mine.length})</h2>
    ${WORDS.mine.length > 5 ? `<input class="inp" id="wq" type="search" placeholder="검색" value="${esc(wordQuery)}" style="margin-bottom:8px">` : ''}
    <div id="myList"></div>`;
  renderMyList();
}
function renderMyList() {
  const el = document.getElementById('myList'); if (!el) return;
  const q = norm(wordQuery), qk = wordQuery.trim();
  const list = WORDS.mine.filter(w => !qk || norm(w.en).includes(q) || w.ko.includes(qk));
  el.innerHTML = list.length ? `<ul class="list">${list.map(w => {
    const st = S.items[w.id];
    return `<li><div class="w"><b>${esc(w.en)}</b><span>${esc(w.ko)}${hasEx(w) ? '' : ' · 예문 없음'}</span></div>
      <span class="badge">${st ? (st.excluded ? '제외됨' : STAGE[st.box]) : '새 표현'}</span>
      <button class="btn small" data-act="wedit" data-id="${esc(w.id)}">수정</button>
      <button class="btn small danger" data-act="wdel" data-id="${esc(w.id)}">${pendingDel === w.id ? '삭제?' : '삭제'}</button></li>`;
  }).join('')}</ul>` : `<p class="empty">${qk ? '찾는 표현이 없어요.' : '아직 추가한 표현이 없어요.'}</p>`;
}

/* ---------- 화면: 로그인 ---------- */
let lastEmail = (() => { try { return localStorage.getItem(KEY + '.email') || ''; } catch (e) { return ''; } })();
function authField(id, label, type, ac, extra = '') {
  // name 속성: 사파리·아이폰 키체인이 이메일/비밀번호를 자동 입력·저장하도록
  extra += ` name="${type === 'email' ? 'email' : ac === 'new-password' ? 'new-password' : 'password'}"`;
  const val = type === 'email' && lastEmail ? ` value="${esc(lastEmail)}"` : '';
  return `<label class="fl" for="${id}"><span>${label}</span><input id="${id}" class="inp" type="${type}" autocomplete="${ac}" required${val} ${extra}></label>`;
}
const authMsg = (msg, ok) => `${msg ? `<p class="auth-msg bad">${esc(msg)}</p>` : ''}${ok ? `<p class="auth-msg ok">${esc(ok)}</p>` : ''}`;
function renderLogin(msg, info) {
  document.querySelector('.nav').style.visibility = 'hidden';
  $app.innerHTML = `<section class="auth">
    <h1>로그인</h1>
    <form class="card" data-form="login" autocomplete="on">
      <p class="card-head">말문<i>.</i></p>
      ${authField('em', '이메일', 'email', 'username')}
      ${authField('pw', '비밀번호', 'password', 'current-password')}
      ${authMsg(msg, info)}
      <button class="btn primary wide" type="submit" id="loginBtn">로그인</button>
      <button class="btn wide" type="button" data-act="signup">가입하기</button>
      <button class="btn ghost wide" type="button" data-act="forgot">비밀번호를 잊었어요</button>
    </form></section>`;
}
function renderSignup(msg, ok) {
  document.querySelector('.nav').style.visibility = 'hidden';
  $app.innerHTML = `<section class="auth">
    <h1>가입하기</h1>
    <form class="card" data-form="signup" autocomplete="on">
      <p class="card-head">말문<i>.</i></p>
      ${authField('sem', '이메일', 'email', 'username')}
      ${authField('sp1', '비밀번호 (6자 이상)', 'password', 'new-password', 'minlength="6"')}
      ${authField('sp2', '비밀번호 확인', 'password', 'new-password', 'minlength="6"')}
      ${authMsg(msg, ok)}
      <button class="btn primary wide" type="submit" id="signupBtn">가입하기</button>
      <button class="btn ghost wide" type="button" data-act="tologin">이미 계정이 있어요 · 로그인</button>
    </form></section>`;
}
function renderForgot(msg, ok) {
  document.querySelector('.nav').style.visibility = 'hidden';
  $app.innerHTML = `<section class="auth">
    <h1>비밀번호 찾기</h1>
    <p class="sub">가입한 이메일로 비밀번호를 새로 정하는 링크를 보내 드려요.</p>
    <form class="card" data-form="forgot">
      <p class="card-head">말문<i>.</i></p>
      ${authField('fem', '이메일', 'email', 'username')}
      ${authMsg(msg, ok)}
      <button class="btn primary wide" type="submit" id="forgotBtn">재설정 링크 보내기</button>
      <button class="btn ghost wide" type="button" data-act="tologin">로그인으로 돌아가기</button>
    </form>
    <p class="sub small">메일이 안 보이면 스팸함을 확인해 주세요.</p></section>`;
}
function renderReset(msg, change) {
  document.querySelector('.nav').style.visibility = change ? '' : 'hidden';
  $app.innerHTML = `<section class="auth">
    <h1>${change ? '비밀번호 변경' : '새 비밀번호 정하기'}</h1>
    ${user ? `<p class="sub">${esc(user.email)}</p>` : ''}
    <form class="card" data-form="reset" data-change="${change ? 1 : ''}">
      <p class="card-head">말문<i>.</i></p>
      ${authField('np1', '새 비밀번호 (6자 이상)', 'password', 'new-password', 'minlength="6"')}
      ${authField('np2', '한 번 더', 'password', 'new-password', 'minlength="6"')}
      ${authMsg(msg)}
      <button class="btn primary wide" type="submit" id="resetBtn">비밀번호 저장</button>
      ${change ? '<button class="btn ghost wide" type="button" data-go="settings">취소</button>' : ''}
    </form></section>`;
  const f = document.getElementById('np1'); if (f) f.focus();
}
async function doSignup(email, p1, p2) {
  lastEmail = email;
  if (p1.length < 6) return renderSignup('비밀번호는 6자 이상이어야 해요.');
  if (p1 !== p2) return renderSignup('두 비밀번호가 서로 달라요.');
  const btn = document.getElementById('signupBtn'); if (btn) { btn.disabled = true; btn.textContent = '가입 중…'; }
  try {
    const { data, error } = await sb.auth.signUp({ email, password: p1, options: { emailRedirectTo: location.origin + location.pathname } });
    if (error) throw error;
    if (data.session) { user = data.user; await afterAuth(); toast('가입했어요. 환영해요!'); go('home'); return; }
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0)
      return renderLogin('이미 가입된 이메일이에요. 로그인하거나 비밀번호 찾기를 이용해 주세요.');
    renderLogin('', '인증 메일을 보냈어요. 메일의 링크를 누르면 가입이 끝나고 바로 로그인돼요.');
  } catch (e) {
    const m = String(e && e.message || e);
    renderSignup(/not allowed|disabled/i.test(m) ? '지금은 가입이 닫혀 있어요. Supabase에서 회원가입을 켜야 해요.'
      : /already registered|already exists/i.test(m) ? '이미 가입된 이메일이에요. 로그인해 주세요.'
      : /rate|seconds|too many/i.test(m) ? '요청이 너무 잦아요. 잠시 후 다시 시도해 주세요.'
      : /weak|at least|password/i.test(m) ? '비밀번호가 너무 짧거나 쉬워요.'
      : /invalid.*email|email.*invalid/i.test(m) ? '이메일 형식을 확인해 주세요.'
      : /fetch|network/i.test(m) ? '서버에 연결할 수 없어요. 인터넷 연결이나 Supabase 상태를 확인하세요.' : m);
  }
}
async function doForgot(email) {
  lastEmail = email;
  const btn = document.getElementById('forgotBtn'); if (btn) { btn.disabled = true; btn.textContent = '보내는 중…'; }
  try {
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
    if (error) throw error;
    renderForgot('', '메일을 보냈어요. 메일의 링크를 이 기기에서 열어 새 비밀번호를 정하세요. (등록된 이메일일 때만 도착해요)');
  } catch (e) {
    const m = String(e && e.message || e);
    renderForgot(/rate|seconds|too many/i.test(m) ? '메일 요청이 너무 잦아요. 잠시 후 다시 시도해 주세요.' : /fetch|network/i.test(m) ? '서버에 연결할 수 없어요. 인터넷 연결이나 Supabase 상태를 확인하세요.' : m);
  }
}
async function doReset(p1, p2, change) {
  if (p1.length < 6) return renderReset('비밀번호는 6자 이상이어야 해요.', change);
  if (p1 !== p2) return renderReset('두 비밀번호가 서로 달라요.', change);
  const btn = document.getElementById('resetBtn'); if (btn) { btn.disabled = true; btn.textContent = '저장 중…'; }
  try {
    const { error } = await sb.auth.updateUser({ password: p1 });
    if (error) throw error;
    recovering = false;
    toast('비밀번호를 바꿨어요');
    if (change) { go('settings'); return; }
    await afterAuth();
    go('home');
  } catch (e) {
    const m = String(e && e.message || e);
    renderReset(/different from the old/i.test(m) ? '이전과 다른 비밀번호를 입력해 주세요.' : /session|jwt|expired/i.test(m) ? '링크가 만료됐어요. 비밀번호 찾기를 다시 해 주세요.' : /weak|at least/i.test(m) ? '비밀번호가 너무 짧거나 쉬워요.' : m, change);
  }
}
// 로그인 직후 공통 처리: 다른 계정 기록과 분리 + 서버 기록 가져오기
async function afterAuth() {
  try { localStorage.setItem(KEY + '.email', user.email || ''); } catch (e) {}
  // 브라우저에 '이 사이트 데이터는 오래 보관해 달라'고 요청 (사파리 자동 삭제 완화)
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) {}
  const owner = localStorage.getItem(KEY + '.owner');
  if (owner && owner !== user.id) { S = defaults(); refreshMine(); }
  try { localStorage.setItem(KEY + '.owner', user.id); } catch (e) {}
  try { await pull(); } catch (e) { sync = 'error'; }
}
async function doLogin(email, password) {
  lastEmail = email;
  const btn = document.getElementById('loginBtn'); if (btn) { btn.disabled = true; btn.textContent = '로그인 중…'; }
  try {
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw error;
    user = data.user;
    await afterAuth();
    toast('로그인했어요'); go('home');
  } catch (e) {
    const m = String(e && e.message || e);
    renderLogin(/invalid login/i.test(m) ? '이메일 또는 비밀번호가 맞지 않아요.' : /fetch|network/i.test(m) ? '서버에 연결할 수 없어요. 인터넷 연결이나 Supabase 프로젝트 상태(일시 정지)를 확인하세요.' : m);
  }
}
async function doLogout() {
  if (pushTimer) await push();
  await sb.auth.signOut();
  user = null; S = defaults(); refreshMine(); session = null;
  try { localStorage.removeItem(KEY); localStorage.removeItem(KEY + '.owner'); } catch (e) {}
  go('home');
}

/* ---------- 라우팅 & 이벤트 ---------- */
function go(v) {
  view = v; dumpOpen = false; editId = null; pendingDel = null;
  if (sb && !user) { document.querySelector('.nav').style.visibility = 'hidden'; renderLogin(); return; }
  document.querySelector('.nav').style.visibility = '';
  document.querySelectorAll('.nav button').forEach(b => b.classList.toggle('on', b.dataset.go === v || (v === 'study' && b.dataset.go === 'home')));
  ({ home: renderHome, study: renderStudy, stats: renderStats, settings: renderSettings, words: renderWords }[v] || renderHome)();
  window.scrollTo(0, 0);
}
function listen(btn) {
  const rec = new SR();
  rec.lang = 'en-US'; rec.interimResults = false; rec.maxAlternatives = 5;
  btn.classList.add('live'); btn.lastChild.textContent = ' 듣는 중…';
  rec.onresult = e => {
    const alts = Array.from(e.results[0]).map(a => a.transcript);
    const card = session.queue[0], target = targetOf(card);
    // 문장 전체를 말해도 목표 표현이 들어 있으면 인정
    let pick = alts.find(a => check(card, a) !== 'bad') || (alts.find(a => norm(a).includes(norm(target))) ? target : alts[0]);
    const inp = document.getElementById('ansInput'); if (inp) { inp.value = pick; inp.focus(); }
  };
  rec.onerror = e => toast(e.error === 'not-allowed' ? '마이크 권한을 허용해 주세요' : '잘 듣지 못했어요. 다시 시도해 주세요');
  rec.onend = () => { btn.classList.remove('live'); btn.lastChild.textContent = ' 말해서 답하기'; };
  try { rec.start(); } catch (e) { toast('음성 인식을 시작할 수 없어요'); }
}

document.addEventListener('click', e => {
  const g = e.target.closest('[data-go]');
  if (g) { go(g.dataset.go); return; }
  const b = e.target.closest('[data-act]'); if (!b) return;
  const act = b.dataset.act;
  if (act === 'cat') {
    const k = b.dataset.k, c = S.settings.cats;
    S.settings.cats = c.includes(k) ? c.filter(x => x !== k) : [...c, k]; save(); renderHome();
  } else if (act === 'mode') { S.settings.mode = b.dataset.k; save(); renderHome(); }
  else if (act === 'level') { S.settings.level = +b.dataset.k; save(); renderHome(); }
  else if (act === 'start') startSession();
  else if (act === 'more') startSession({ more: true });
  else if (act === 'wrong') startSession({ wrongOnly: true });
  else if (act === 'resume') go('study');
  else if (act === 'again') { const p = plan(); startSession(p.review + p.nNew ? {} : { more: true }); }
  else if (act === 'hint') { session.draft = document.getElementById('ansInput').value; session.queue[0].hints++; renderStudy(); }
  else if (act === 'giveup') { const el = document.getElementById('ansInput'); submit(el ? el.value : '', true); }
  else if (act === 'next') next();
  else if (act === 'pick') submit(b.dataset.v, false);
  else if (act === 'groups') startSession({ groups: true });
  else if (act === 'exclude') {
    const id = session.queue[0].w.id;
    const st = S.items[id] || { box: 0, due: ymd(), wrong: 0, right: 0 };
    st.excluded = true; st.mod = Date.now(); S.items[id] = st; save();
    session.queue = [session.queue[0], ...session.queue.slice(1).filter(c => c.w.id !== id)];
    toast('제외했어요 · 설정에서 되살릴 수 있어요');
    next();
  }
  else if (act === 'restore') {
    const st = S.items[b.dataset.id];
    if (st) { delete st.excluded; st.due = ymd(); st.mod = Date.now(); save(); }
    toast('다시 학습 목록에 넣었어요'); renderSettings();
  }
  else if (act === 'say') speak(b.dataset.t);
  else if (act === 'mic') listen(b);
  else if (act === 'export') exportData();
  else if (act === 'copy') {
    const txt = JSON.stringify(S);
    (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(() => toast('백업 내용을 복사했어요'), () => { dumpOpen = true; renderSettings(); });
  }
  else if (act === 'import') $file.click();
  else if (act === 'syncnow') { (async () => { try { await pull(); toast('동기화했어요'); } catch (e) { sync = 'error'; syncBadge(); } })(); }
  else if (act === 'logout') doLogout();
  else if (act === 'forgot') renderForgot();
  else if (act === 'signup') renderSignup();
  else if (act === 'tologin') renderLogin();
  else if (act === 'chpw') renderReset('', true);
  else if (act === 'wedit') { editId = b.dataset.id; pendingDel = null; renderWords(); window.scrollTo(0, 0); }
  else if (act === 'wcancel') { editId = null; renderWords(); }
  else if (act === 'wdel') {
    const id = b.dataset.id;
    if (pendingDel !== id) { pendingDel = id; renderMyList(); return; }
    const c = S.custom.find(x => x.id === id);
    if (c) { c.deleted = true; c.mod = Date.now(); }
    pendingDel = null; if (editId === id) editId = null;
    refreshMine(); save(); toast('삭제했어요'); renderWords();
  }
  else if (act === 'bulk') {
    const lines = document.getElementById('bulk').value.split('\n').map(l => l.trim()).filter(Boolean);
    let ok = 0; const bad = [];
    lines.forEach((l, i) => {
      const [en, ko, ex, exKo] = l.split(/\s*[|\t]\s*/);
      const err = upsertWord({ en, ko, ex, exKo }, null, i);
      if (err) bad.push(i + 1); else ok++;
    });
    refreshMine(); if (ok) save();
    renderWords(bad.length ? `${bad.join(', ')}번째 줄은 형식을 확인해 주세요 (영어 | 한국어 필수, 예문엔 표현이 들어 있어야 해요).` : '', ok ? `${ok}개 추가했어요.` : '');
  }
  else if (act === 'reset') {
    if (dumpOpen === 'reset') { const keep = S.custom; S = defaults(); S.custom = keep; refreshMine(); save(); session = null; toast('기록을 초기화했어요'); go('home'); }
    else { dumpOpen = 'reset'; renderSettings(); }
  }
});
document.addEventListener('submit', e => {
  if (e.target.dataset.form === 'word') {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const wasEdit = !!editId;
    const err = upsertWord(f, editId);
    if (err) { renderWords(err, '', f); return; }
    editId = null; refreshMine(); save();
    renderWords('', wasEdit ? '수정했어요.' : `‘${f.en.trim()}’ 추가했어요.`);
    const first = document.querySelector('[name=en]'); if (first) first.focus();
    return;
  }
  if (e.target.dataset.form === 'signup') { e.preventDefault(); doSignup(document.getElementById('sem').value.trim(), document.getElementById('sp1').value, document.getElementById('sp2').value); return; }
  if (e.target.dataset.form === 'forgot') { e.preventDefault(); doForgot(document.getElementById('fem').value.trim()); return; }
  if (e.target.dataset.form === 'reset') { e.preventDefault(); doReset(document.getElementById('np1').value, document.getElementById('np2').value, !!e.target.dataset.change); return; }
  if (e.target.dataset.form === 'login') {
    e.preventDefault();
    doLogin(document.getElementById('em').value.trim(), document.getElementById('pw').value);
    return;
  }
  if (e.target.dataset.form !== 'ans') return;
  e.preventDefault();
  const v = document.getElementById('ansInput').value;
  if (!v.trim()) return toast('떠오르지 않으면 힌트나 “모르겠어요”를 눌러요');
  submit(v, false);
});
document.addEventListener('input', e => {
  if (e.target.id === 'wq') { wordQuery = e.target.value; renderMyList(); }
});
document.addEventListener('change', e => {
  const k = e.target.dataset.set; if (!k) return;
  S.settings[k] = e.target.type === 'checkbox' ? e.target.checked : Number(e.target.value);
  save(); toast('저장했어요');
});
document.addEventListener('keydown', e => {
  if (view !== 'study' || !session || session.finished) return;
  if (session.phase === 'ask' && session.queue[0].mode === 'choice' && /^[1-4]$/.test(e.key)) { const btns = document.querySelectorAll('.choice'); if (btns[+e.key - 1]) btns[+e.key - 1].click(); return; }
  if (e.key === 'Enter' && session.phase === 'reveal' && e.target === document.body) { e.preventDefault(); next(); }
});

/* ---------- 시작 ---------- */
async function init() {
  try {
    const res = await Promise.all(Object.entries(CATS).filter(([, c]) => c.file).map(async ([k, c]) => {
      const r = await fetch(c.file, { cache: 'no-cache' });
      if (!r.ok) throw new Error(c.file);
      const list = await r.json();
      list.forEach(w => { w.cat = k; });
      return [k, list];
    }));
    WORDS = Object.fromEntries(res);
    try { const g = await fetch('data/groups.json', { cache: 'no-cache' }); if (g.ok) GROUPS = await g.json(); } catch (e) {}
    refreshMine();
    if (CLOUD && !sb) toast('로그인 모듈을 불러오지 못해 이 기기에만 저장해요');
    if (sb) {
      try {
        const { data } = await sb.auth.getSession();
        user = data.session ? data.session.user : null;
        if (recovering || LINK_ERR || HASH_P.get('access_token')) cleanHash();
        if (recovering && user) { renderReset(); return; }          // 재설정 메일 링크로 들어옴
        if (LINK_ERR && !user) { renderLogin('메일 링크가 만료됐거나 이미 사용됐어요. 비밀번호 찾기를 다시 해 주세요.'); document.querySelector('.nav').style.visibility = 'hidden'; return; }
        if (user) { try { await pull(); } catch (e) { sync = 'error'; toast('클라우드 동기화 실패 — 이 기기에 임시 저장 중이에요'); } }
      } catch (e) { console.warn(e); }
    }
    go('home');
  } catch (e) {
    $app.innerHTML = `<div class="note"><b>표현 데이터를 불러오지 못했어요.</b><br>
      index.html 파일을 더블클릭으로 열면 브라우저 보안 때문에 데이터를 읽을 수 없어요.
      GitHub Pages 같은 호스팅에 올리거나, 폴더에서 <code>python3 -m http.server</code> 실행 후 http://localhost:8000 으로 열어 주세요.</div>`;
  }
}
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  try { navigator.serviceWorker.register('sw.js').catch(() => {}); } catch (e) {}
}
init();
}
