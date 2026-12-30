/* ブルーレイコレクション by Urushihara v1.2.4 */
'use strict';

const APP_NAME = 'ブルーレイコレクション by Urushihara';
const APP_VERSION = '1.2.4';
const DATA_URL = 'data.json';
const IMAGE_DIR = 'images/';
const FORMATS = ['4K UHD', 'ブルーレイ', 'DVD'];
const STORAGES = ['買った盤', '焼いた盤', 'ISOファイル'];
const AUDIOS = ['Dolby Atmos', 'DTS:X', 'DTS-HD', 'Dolby TrueHD', 'ドルビーデジタル 5.1', 'DTS 5.1', 'ステレオ・モノラル', '不明'];
// 音声の表記ゆれ（全角半角・大文字小文字・空白）を吸収して8種類のどれかにする。無い・合わない時は「不明」
function normAudio(v) {
  const key = x => String(x ?? '').normalize('NFKC').toLowerCase().replace(/\s/g, '');
  const k = key(v);
  return AUDIOS.find(a => key(a) === k) || '不明';
}
const LS_LOCAL = 'bdc.localItems';
const LS_REMOTE = 'bdc.remoteCache';
const LS_FILTER = 'bdc.filters';

const state = {
  remote: [],          // GitHub (data.json) のデータ
  remoteUpdated: '',
  loadedAt: null,
  fromCache: false,
  local: loadJSON(LS_LOCAL, []),   // この端末で足した分
  filters: loadFilters(),
  showFilters: false,
};

/* ---------- 共通 ---------- */
function $(sel, root = document) { return root.querySelector(sel); }
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function loadJSON(key, fallback) {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
  catch (e) { return fallback; }
}
function saveJSON(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); }
  catch (e) { showError('端末への保存に失敗しました（' + key + '）', e); }
}
// 保存済みの絞り込み条件を読む。v1.2.3 から最初の並び順は「読みのあいうえお順」
function loadFilters() {
  const saved = loadJSON(LS_FILTER, {});
  if (!saved.sortV2) { if (!saved.sort || saved.sort === 'order') saved.sort = 'title'; saved.sortV2 = true; }
  return Object.assign(defaultFilters(), saved);
}
function defaultFilters() {
  return { sortV2: true, q: '', genre: '', format: '', tag: '', country: '', storage: '', audio: '', importedOnly: false, sort: 'title' };
}
function fmtTime(d) {
  if (!d) return '';
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function today() {
  const d = new Date(), p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function splitList(v) {
  if (Array.isArray(v)) return v.map(s => String(s).trim()).filter(Boolean);
  return String(v ?? '').split(/[,、，／\/・]/).map(s => s.trim()).filter(Boolean);
}
function uniq(arr) { return [...new Set(arr)]; }
// 検索用：全角半角・大文字小文字・ひらがな/カタカナの違いを吸収
function norm(s) {
  return String(s ?? '').normalize('NFKC').toLowerCase()
    .replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60))
    .replace(/ヴァ/g, 'バ').replace(/ヴィ/g, 'ビ').replace(/ヴェ/g, 'ベ').replace(/ヴォ/g, 'ボ').replace(/ヴ/g, 'ブ')
    .replace(/[\s・\-ー:：]/g, '');
}
// 検索語を空白（全角・半角）で区切る。全部の語を含む物だけを残す
function searchWords(q) {
  return String(q ?? '').normalize('NFKC').split(/\s+/).map(norm).filter(Boolean);
}
// 検索の対象：タイトル・原題・読み（yomi）。項目ごとに区切って、項目をまたいだ一致はしない
function searchText(it) {
  return [it.title, it.originalTitle, it.yomi].map(norm).join('\u0001');
}

/* ---------- エラー表示（全文コピー可） ---------- */
const errorLog = [];
function showError(title, err) {
  const lines = [
    `【${title}】`,
    `日時: ${new Date().toString()}`,
    `アプリ: ${APP_NAME} v${APP_VERSION}`,
    `画面: ${location.href}`,
    `端末: ${navigator.userAgent}`,
  ];
  if (err) {
    lines.push(`内容: ${err && err.message ? err.message : String(err)}`);
    if (err && err.detail) lines.push(`詳細: ${err.detail}`);
    if (err && err.stack) lines.push(`スタック:\n${err.stack}`);
  }
  errorLog.push(lines.join('\n'));
  $('#error-text').value = errorLog.join('\n\n----------\n\n');
  $('#error-box').hidden = false;
}
window.addEventListener('error', e => {
  if (e.target && e.target !== window && e.target.tagName) return; // 画像の読込失敗などは除外
  showError('予期しないエラー', e.error || { message: `${e.message} (${e.filename}:${e.lineno}:${e.colno})` });
}, true);
window.addEventListener('unhandledrejection', e => showError('予期しないエラー（非同期）', e.reason));

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (e) {
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', '');
    ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length);
    let ok = false; try { ok = document.execCommand('copy'); } catch (_) {}
    ta.remove();
    return ok;
  }
}

let statusTimer = null;
function setStatus(msg, keep) {
  const el = $('#status');
  el.textContent = msg; el.hidden = !msg;
  clearTimeout(statusTimer);
  if (msg && !keep) statusTimer = setTimeout(() => { el.hidden = true; }, 3500);
}

/* ---------- データ ---------- */
function normalize(raw, i) {
  const it = raw || {};
  let year = it.year;
  if (year === '' || year === undefined || year === null || isNaN(Number(year))) year = null; else year = Number(year);
  let jp = it.jpSubtitles;
  if (jp === 'あり' || jp === 'true') jp = true; else if (jp === 'なし' || jp === 'false') jp = false;
  else if (jp !== true && jp !== false) jp = null;
  return {
    id: String(it.id || ('item-' + Date.now().toString(36) + '-' + (i ?? Math.random().toString(36).slice(2, 6)))),
    title: String(it.title || '').trim(),
    originalTitle: String(it.originalTitle || '').trim(),
    year,
    country: String(it.country || '').trim(),
    genres: splitList(it.genres),
    story: String(it.story || '').trim(),
    format: String(it.format || '').trim(),
    tags: splitList(it.tags),
    storage: String(it.storage || '').trim(),
    audio: normAudio(it.audio),
    imported: it.imported === true || it.imported === 'true',
    importCountry: String(it.importCountry || '').trim(),
    jpSubtitles: jp,
    image: String(it.image || '').trim(),
    notes: String(it.notes || '').trim(),
    yomi: String(it.yomi || '').trim(),
  };
}
function extractItems(json) {
  const arr = Array.isArray(json) ? json : (json && Array.isArray(json.items) ? json.items : null);
  if (!arr) throw new Error('JSONの形式が違います（items の配列が見つかりません）');
  return arr.map(normalize).filter(it => it.title);
}

async function loadRemote() {
  const url = `${DATA_URL}?t=${Date.now()}`; // キャッシュバスター
  setStatus('最新データを読み込み中…', true);
  try {
    const res = await fetch(url, { cache: 'no-store', headers: { 'Cache-Control': 'no-cache' } });
    if (!res.ok) {
      const err = new Error(`data.json の取得に失敗しました（HTTP ${res.status} ${res.statusText}）`);
      err.detail = `URL: ${res.url || url}`;
      throw err;
    }
    const text = await res.text();
    let json;
    try { json = JSON.parse(text); }
    catch (e) {
      const err = new Error('data.json の書式（JSON）に誤りがあります: ' + e.message);
      err.detail = '先頭部分:\n' + text.slice(0, 500);
      throw err;
    }
    state.remote = extractItems(json);
    state.remoteUpdated = json.updated || '';
    state.loadedAt = new Date();
    state.fromCache = false;
    saveJSON(LS_REMOTE, { items: state.remote, updated: state.remoteUpdated, savedAt: state.loadedAt.toISOString() });
    setStatus(`最新データを読み込みました（${fmtTime(state.loadedAt)}）`);
  } catch (e) {
    const cached = loadJSON(LS_REMOTE, null);
    if (cached && Array.isArray(cached.items)) {
      state.remote = cached.items.map(normalize);
      state.remoteUpdated = cached.updated || '';
      state.loadedAt = cached.savedAt ? new Date(cached.savedAt) : null;
      state.fromCache = true;
      setStatus(`最新データを読み込めなかったため、前回読み込んだデータ（${fmtTime(state.loadedAt)}）を表示しています`, true);
    } else {
      setStatus('');
    }
    showError('データの読み込みエラー', e);
  }
}

function allItems() {
  const remoteIds = new Set(state.remote.map(i => i.id));
  const locals = state.local.map(normalize).filter(i => !remoteIds.has(i.id)).map(i => Object.assign(i, { _local: true }));
  return state.remote.concat(locals);
}
function findItem(id) { return allItems().find(i => i.id === id); }
function saveLocal() { saveJSON(LS_LOCAL, state.local); }

/* ---------- 表示部品 ---------- */
function formatClass(f) {
  if (/4k|uhd/i.test(f)) return 'f-uhd';
  if (/ブルーレイ|blu/i.test(f)) return 'f-bd';
  if (/dvd/i.test(f)) return 'f-dvd';
  return '';
}
function tagsHTML(it) {
  let h = '';
  if (it.format) h += `<span class="tag ${formatClass(it.format)}">${esc(it.format)}</span>`;
  it.tags.forEach(t => { h += `<span class="tag t">${esc(t)}</span>`; });
  if (it._local) h += `<span class="tag local">端末</span>`;
  return h;
}
/* ---------- ジャケット写真 ----------
   ・写真の下に「円盤の絵」を敷いておき、写真は読み込めた物から順に重ねて表示する（真っ暗にしない）
   ・画面に近い物から読み込む（IntersectionObserver）。検索・絞り込み・並び替えの後も確実に読み込みを始める
   ・読み込みに失敗したら少し待って1回だけ読み直し、それでも駄目なら「円盤の絵」のまま */
function imageURL(name) {
  return /^https?:|^data:/.test(name) ? name : IMAGE_DIR + encodeURIComponent(name).replace(/%2F/g, '/');
}
function coverHTML(it, big) {
  const noimg = `<div class="noimg"><div class="disc"></div>${big ? (it.image ? '' : '写真なし') : esc(it.format || '')}</div>`;
  if (!it.image) return `<div class="cover">${noimg}</div>`;
  return `<div class="cover">${noimg}<img class="jacket" data-src="${esc(imageURL(it.image))}" alt="${esc(it.title)}" decoding="async"></div>`;
}
function startImage(img) {
  if (!img || img.dataset.state) return;
  img.dataset.state = 'loading';
  if (imageObserver) imageObserver.unobserve(img);
  img.onload = () => { img.dataset.state = 'done'; img.classList.add('loaded'); };
  img.onerror = () => {
    if (!img.dataset.retried) {
      img.dataset.retried = '1';
      setTimeout(() => { img.src = img.dataset.src + (img.dataset.src.includes('?') ? '&' : '?') + 'r=' + Date.now(); }, 1500);
    } else {
      img.dataset.state = 'failed'; img.remove();
    }
  };
  img.src = img.dataset.src;
}
const imageObserver = ('IntersectionObserver' in window)
  ? new IntersectionObserver(entries => entries.forEach(e => { if (e.isIntersecting) startImage(e.target); }), { rootMargin: '600px 0px' })
  : null;
// root 内の写真の読み込みを準備する。画面に見えている（近い）物はすぐ読み込む
function watchImages(root) {
  if (!root) return;
  const vh = window.innerHeight;
  root.querySelectorAll('img.jacket').forEach(img => {
    if (img.dataset.state) return;
    if (!imageObserver) { startImage(img); return; }
    const r = img.getBoundingClientRect();
    if (r.bottom > -600 && r.top < vh + 600) startImage(img);
    else imageObserver.observe(img);
  });
}
function yearText(y) { return y ? `${y}年` : '制作年不明'; }

/* ---------- 一覧 ---------- */
function applyFilters(items) {
  const f = state.filters;
  const words = searchWords(f.q);
  let r = items.filter(it => {
    if (words.length) { const t = searchText(it); if (!words.every(w => t.includes(w))) return false; }
    if (f.genre && !it.genres.includes(f.genre)) return false;
    if (f.format && it.format !== f.format) return false;
    if (f.tag && !it.tags.includes(f.tag)) return false;
    if (f.country && it.country !== f.country) return false;
    if (f.storage && it.storage !== f.storage) return false;
    if (f.audio && it.audio !== f.audio) return false;
    if (f.importedOnly && !it.imported) return false;
    return true;
  });
  const collator = new Intl.Collator('ja');
  if (f.sort === 'title') r = r.slice().sort((a, b) => compareYomi(a, b, collator));
  if (f.sort === 'yearDesc') r = r.slice().sort((a, b) => (b.year ?? -1) - (a.year ?? -1));
  if (f.sort === 'yearAsc') r = r.slice().sort((a, b) => (a.year ?? 99999) - (b.year ?? 99999));
  return r;
}
// 並び順のキー：yomi（読み）。無ければ title。カタカナはひらがなにそろえる
function yomiKey(it) {
  return String(it.yomi || it.title || '').normalize('NFKC')
    .replace(/[\u30a1-\u30f6]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
}
function compareYomi(a, b, collator) {
  return collator.compare(yomiKey(a), yomiKey(b)) || collator.compare(a.title, b.title);
}
function activeFilterCount() {
  const f = state.filters;
  return ['genre', 'format', 'tag', 'country', 'storage', 'audio'].filter(k => f[k]).length + (f.importedOnly ? 1 : 0);
}
// データから選択肢を自動生成：件数の多い順、同数なら五十音順
function countValues(items, pick) {
  const counts = new Map();
  items.forEach(it => uniq([].concat(pick(it) || []).filter(Boolean)).forEach(v => counts.set(v, (counts.get(v) || 0) + 1)));
  const collator = new Intl.Collator('ja');
  return [...counts].map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || collator.compare(a.value, b.value));
}
function chipsHTML(key, label, list, selected) {
  if (!list.length) return '';
  return `<div class="chip-group"><div class="chip-label">${label}</div><div class="chips">` +
    list.map(o => `<button type="button" class="chip${o.value === selected ? ' on' : ''}" data-k="${key}" data-v="${esc(o.value)}">${esc(o.value)} <span class="n">(${o.count})</span></button>`).join('') +
    `</div></div>`;
}
function options(list, selected, allLabel) {
  return `<option value="">${allLabel}</option>` +
    list.map(v => `<option value="${esc(v)}"${v === selected ? ' selected' : ''}>${esc(v)}</option>`).join('');
}

const cardCache = new Map();
function cardElement(it) {
  const key = JSON.stringify(it);
  const hit = cardCache.get(it.id);
  if (hit && hit.key === key) return hit.el;
  const wrap = document.createElement('div');
  wrap.innerHTML = `<a class="card" href="#/item/${encodeURIComponent(it.id)}">
      ${coverHTML(it, false)}
      <div class="card-body">
        <div class="card-title">${esc(it.title)}</div>
        <div class="card-year">${esc(yearText(it.year))}</div>
        <div class="tags">${tagsHTML(it)}</div>
      </div>
    </a>`;
  const el = wrap.firstElementChild;
  cardCache.set(it.id, { key, el });
  return el;
}

function renderList() {
  const items = allItems();
  const f = state.filters;
  const genres = countValues(items, i => i.genres);
  const countries = countValues(items, i => i.country);
  const tags = countValues(items, i => i.tags);
  // データから消えた選択肢が残っていたら解除する
  [['genre', genres], ['country', countries], ['tag', tags]].forEach(([k, list]) => {
    if (f[k] && !list.some(o => o.value === f[k])) f[k] = '';
  });
  // 音声：データにある種類だけを、件数の多い順で（ジャンルと同じ）
  const audios = countValues(items, i => i.audio);
  if (f.audio && !audios.some(o => o.value === f.audio)) f.audio = '';
  const formats = uniq(FORMATS.concat(items.map(i => i.format).filter(Boolean)));
  const storages = STORAGES;
  $('#view').innerHTML = `
    <div id="filters" class="filters" ${state.showFilters ? '' : 'hidden'}>
      ${chipsHTML('genre', 'ジャンル', genres, f.genre)}
      ${chipsHTML('country', '製作国', countries, f.country)}
      ${chipsHTML('tag', '特記タグ', tags, f.tag)}
      ${chipsHTML('audio', '音声', audios, f.audio)}
      <label>種別<select data-k="format">${options(formats, f.format, 'すべて')}</select></label>
      <label>保管形態<select data-k="storage">${options(storages, f.storage, 'すべて')}</select></label>
      <label>並び順<select data-k="sort">
        <option value="order"${f.sort === 'order' ? ' selected' : ''}>登録順</option>
        <option value="title"${f.sort === 'title' ? ' selected' : ''}>タイトル順</option>
        <option value="yearDesc"${f.sort === 'yearDesc' ? ' selected' : ''}>制作年（新しい順）</option>
        <option value="yearAsc"${f.sort === 'yearAsc' ? ' selected' : ''}>制作年（古い順）</option>
      </select></label>
      <label class="check"><input type="checkbox" id="importedOnly" ${f.importedOnly ? 'checked' : ''}>輸入盤のみ</label>
      <button id="btn-clear" class="btn-small btn-ghost" type="button">条件をクリア</button>
    </div>
    <div class="count-row"><span id="count"></span></div>
    <div id="grid" class="grid"></div>`;

  const update = () => {
    saveJSON(LS_FILTER, state.filters);
    const list = applyFilters(items);
    const total = items.length;
    $('#count').innerHTML = (list.length === total && !norm(f.q) && !activeFilterCount())
      ? `登録数 <b>${total}</b> 件`
      : `登録数 <b>${total}</b> 件中 <b>${list.length}</b> 件を表示`;
    // カードは1件につき1回だけ作り、検索・絞り込み・並び替えでは並べ直すだけにする
    // （写真を読み込み直さないので、絞り込んだ後も写真がそのまま出る）
    const grid = $('#grid');
    grid.textContent = '';
    if (list.length) {
      const frag = document.createDocumentFragment();
      list.forEach(it => frag.appendChild(cardElement(it)));
      grid.appendChild(frag);
    } else {
      grid.innerHTML = `<div class="empty">該当するタイトルがありません</div>`;
    }
    watchImages(grid);
    const btn = $('#btn-filter'), n = activeFilterCount();
    btn.textContent = '絞り込み' + (n ? `（${n}）` : '');
    btn.classList.toggle('btn-ghost', !(state.showFilters || n));
  };

  // 検索欄と「絞り込み」ボタンは画面上部（固定ヘッダー）にあり、イベントは起動時に1回だけ登録
  if ($('#q').value !== f.q) $('#q').value = f.q;
  listUpdate = update;
  $('#filters').querySelectorAll('select').forEach(sel =>
    sel.addEventListener('change', () => { f[sel.dataset.k] = sel.value; update(); }));
  $('#filters').querySelectorAll('.chip').forEach(chip => chip.addEventListener('click', () => {
    const k = chip.dataset.k, v = chip.dataset.v;
    f[k] = f[k] === v ? '' : v; // もう一度押すと解除
    $('#filters').querySelectorAll(`.chip[data-k="${k}"]`).forEach(c => c.classList.toggle('on', c.dataset.v === f[k]));
    update();
  }));
  $('#importedOnly').addEventListener('change', e => { f.importedOnly = e.target.checked; update(); });
  $('#btn-clear').addEventListener('click', () => {
    state.filters = defaultFilters(); saveJSON(LS_FILTER, state.filters); renderList();
  });
  update();
}

/* ---------- 詳細 ---------- */
function renderDetail(id) {
  const it = findItem(id);
  if (!it) {
    $('#view').innerHTML = `<a class="back" href="#/">← 一覧へ</a><div class="empty">このタイトルは見つかりませんでした</div>`;
    return;
  }
  const jp = it.jpSubtitles === true ? 'あり' : it.jpSubtitles === false ? 'なし' : '未記入';
  const imp = it.imported ? `輸入盤${it.importCountry ? `（${esc(it.importCountry)}）` : ''}` : '国内盤';
  const rows = [
    ['制作年', esc(yearText(it.year))],
    ['製作国', esc(it.country) || '—'],
    ['ジャンル', it.genres.length ? esc(it.genres.join('／')) : '—'],
    ['種別', esc(it.format) || '—'],
    ['特記タグ', it.tags.length ? esc(it.tags.join('／')) : '—'],
    ['音声', esc(it.audio)],
    ['保管形態', esc(it.storage) || '—'],
    ['輸入盤', imp],
    ['日本語字幕', jp],
    ['備考', esc(it.notes) || '—'],
  ];
  $('#view').innerHTML = `
    <a class="back" href="#/" id="back">← 一覧へ</a>
    <div class="detail">
      <div id="detail-cover">${coverHTML(it, true)}</div>
      <div>
        <h1>${esc(it.title)}</h1>
        ${it.originalTitle ? `<div class="orig">${esc(it.originalTitle)}</div>` : ''}
        <div class="tags">${tagsHTML(it)}</div>
        ${it.story ? `<div class="story">${esc(it.story)}</div>` : ''}
        <dl class="props">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>
        ${it._local ? `<div class="row-actions">
          <a class="btn-small btn" href="#/edit/${encodeURIComponent(it.id)}">編集</a>
          <button id="btn-del" class="btn-small btn btn-danger" type="button">この端末から削除</button></div>` : ''}
      </div>
    </div>`;
  $('#back').addEventListener('click', e => { if (history.length > 1 && lastRoute === 'list') { e.preventDefault(); history.back(); } });
  $('#detail-cover').querySelectorAll('img.jacket').forEach(startImage);
  const del = $('#btn-del');
  if (del) del.addEventListener('click', () => {
    if (!confirm(`「${it.title}」をこの端末から削除しますか？`)) return;
    state.local = state.local.filter(x => x.id !== it.id); saveLocal();
    location.hash = '#/';
  });
}

/* ---------- 追加・編集（この端末） ---------- */
function renderForm(id) {
  const editing = id ? state.local.map(normalize).find(i => i.id === id) : null;
  const it = editing || normalize({ id: '' }, 0);
  const all = allItems();
  const knownGenres = countValues(all, i => i.genres).map(o => o.value);
  const knownTags = countValues(all, i => i.tags).map(o => o.value);
  const otherGenres = it.genres.filter(g => !knownGenres.includes(g)).join('、');
  const otherTags = it.tags.filter(t => !knownTags.includes(t)).join('、');
  $('#view').innerHTML = `
    <a class="back" href="${editing ? '#/item/' + encodeURIComponent(id) : '#/settings'}">← 戻る</a>
    <div class="section">
      <h2>${editing ? 'タイトルを編集' : 'タイトルを追加'}（この端末）</h2>
      <form id="f" class="form">
        <label>タイトル（日本語）*<input type="text" name="title" required value="${esc(it.title)}"></label>
        <label>原題<input type="text" name="originalTitle" value="${esc(it.originalTitle)}"></label>
        <div class="two">
          <label>制作年<input type="number" name="year" inputmode="numeric" value="${it.year ?? ''}" placeholder="不明なら空欄"></label>
          <label>製作国<input type="text" name="country" value="${esc(it.country)}"></label>
        </div>
        <label>ジャンル（複数可）</label>
        <div class="inline">${knownGenres.map(g => `<label><input type="checkbox" name="genre" value="${esc(g)}"${it.genres.includes(g) ? ' checked' : ''}>${esc(g)}</label>`).join('')}</div>
        <label>新しいジャンル（、区切り）<input type="text" name="genreOther" value="${esc(otherGenres)}"></label>
        <label>簡単なストーリー<textarea name="story">${esc(it.story)}</textarea></label>
        <div class="two">
          <label>種別<select name="format">${FORMATS.map(v => `<option${v === it.format ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
          <label>保管形態<select name="storage">${STORAGES.map(v => `<option${v === it.storage ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
        </div>
        <label>音声<select name="audio">${AUDIOS.map(v => `<option${v === it.audio ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
        <label>特記タグ</label>
        <div class="inline">${knownTags.map(t => `<label><input type="checkbox" name="tag" value="${esc(t)}"${it.tags.includes(t) ? ' checked' : ''}>${esc(t)}</label>`).join('')}</div>
        <label>新しいタグ（、区切り・例 HDR、3D）<input type="text" name="tagOther" value="${esc(otherTags)}"></label>
        <div class="inline"><label><input type="checkbox" name="imported"${it.imported ? ' checked' : ''}>輸入盤</label></div>
        <label>輸入盤の国名<input type="text" name="importCountry" value="${esc(it.importCountry)}"></label>
        <label>日本語字幕<select name="jp">
          <option value=""${it.jpSubtitles === null ? ' selected' : ''}>未記入</option>
          <option value="true"${it.jpSubtitles === true ? ' selected' : ''}>あり</option>
          <option value="false"${it.jpSubtitles === false ? ' selected' : ''}>なし</option></select></label>
        <label>パッケージ写真（images フォルダ内のファイル名）<input type="text" name="image" value="${esc(it.image)}" placeholder="例: batman.jpg"></label>
        <label>備考<textarea name="notes">${esc(it.notes)}</textarea></label>
        <button class="btn-small btn" type="submit">保存</button>
      </form>
    </div>`;
  $('#f').addEventListener('submit', e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const item = normalize({
      id: editing ? editing.id : undefined,
      title: fd.get('title'), originalTitle: fd.get('originalTitle'), year: fd.get('year'),
      country: fd.get('country'),
      genres: fd.getAll('genre').concat(splitList(fd.get('genreOther'))),
      story: fd.get('story'), format: fd.get('format'), storage: fd.get('storage'), audio: fd.get('audio'),
      tags: fd.getAll('tag').concat(splitList(fd.get('tagOther'))),
      imported: fd.get('imported') === 'on', importCountry: fd.get('importCountry'),
      jpSubtitles: fd.get('jp') === '' ? null : fd.get('jp'),
      image: fd.get('image'), notes: fd.get('notes'),
      yomi: editing ? editing.yomi : '', // 読みは今まで通り引き継ぐ
    });
    if (!item.title) { alert('タイトルを入力してください'); return; }
    item.genres = uniq(item.genres); item.tags = uniq(item.tags);
    const idx = state.local.findIndex(x => x.id === item.id);
    if (idx >= 0) state.local[idx] = item; else state.local.push(item);
    saveLocal();
    location.hash = '#/item/' + encodeURIComponent(item.id);
  });
}

/* ---------- 設定 ---------- */
function exportPayload(items) {
  return JSON.stringify({ app: APP_NAME, version: APP_VERSION, updated: today(),
    items: items.map(({ _local, ...rest }) => rest) }, null, 2);
}
function download(name, text) {
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function renderSettings() {
  const remoteIds = new Set(state.remote.map(i => i.id));
  const pending = state.local.filter(i => !remoteIds.has(i.id));
  const reflected = state.local.length - pending.length;
  $('#view').innerHTML = `
    <a class="back" href="#/">← 一覧へ</a>
    <div class="section">
      <h2>データの状態</h2>
      <p>GitHubのデータ：${state.remote.length} 件${state.remoteUpdated ? `（data.json 更新日 ${esc(state.remoteUpdated)}）` : ''}<br>
      最終読み込み：${state.loadedAt ? fmtTime(state.loadedAt) : '—'}${state.fromCache ? '（前回のデータを表示中）' : ''}<br>
      この端末で追加：${pending.length} 件${reflected ? `／GitHubに反映済み ${reflected} 件` : ''}</p>
    </div>
    <div class="section">
      <h2>タイトルを追加</h2>
      <p>この端末だけに保存されます。「更新」を押しても消えません。GitHubに載せるときは下の書き出しを使います。</p>
      <a class="btn-small btn" href="#/add">＋ タイトルを追加</a>
      ${pending.length ? `<ul class="small-list">${pending.map(i => `<li><a href="#/item/${encodeURIComponent(i.id)}">${esc(i.title)}</a><span class="tag ${formatClass(i.format)}">${esc(i.format)}</span></li>`).join('')}</ul>` : ''}
    </div>
    <div class="section">
      <h2>データの書き出し（JSON）</h2>
      <p>「全件」は GitHub のデータとこの端末の追加分を合わせた data.json です。リポジトリの data.json と置き換えると、どの端末でも見られるようになります。</p>
      <div class="row-actions">
        <button id="ex-all" class="btn-small btn" type="button">全件を書き出す（data.json）</button>
        <button id="ex-local" class="btn-small btn btn-ghost" type="button"${pending.length ? '' : ' disabled'}>端末の追加分だけ書き出す</button>
        <button id="ex-copy" class="btn-small btn btn-ghost" type="button">全件をコピー</button>
      </div>
    </div>
    <div class="section">
      <h2>データの読み込み（JSON）</h2>
      <p>書き出したJSONファイルを読み込み、この端末の追加分として取り込みます。同じIDのものは上書きされます。</p>
      <input id="im-file" type="file" accept="application/json,.json" hidden>
      <div class="row-actions">
        <button id="im-btn" class="btn-small btn" type="button">JSONファイルを選んで読み込む</button>
      </div>
    </div>
    <div class="section">
      <h2>整理</h2>
      <div class="row-actions">
        <button id="cl-reflected" class="btn-small btn btn-ghost" type="button"${reflected ? '' : ' disabled'}>GitHubに反映済みの分を端末から消す（${reflected}）</button>
        <button id="cl-all" class="btn-small btn btn-danger" type="button"${state.local.length ? '' : ' disabled'}>端末の追加分をすべて削除</button>
      </div>
    </div>
    <div class="section">
      <h2>このアプリについて</h2>
      <p>${esc(APP_NAME)}　v${APP_VERSION}</p>
    </div>`;

  $('#ex-all').addEventListener('click', () => download('data.json', exportPayload(allItems())));
  $('#ex-local').addEventListener('click', () => download(`bd-collection-local-${today()}.json`, exportPayload(pending.map(normalize))));
  $('#ex-copy').addEventListener('click', async () => {
    setStatus(await copyText(exportPayload(allItems())) ? 'JSONをコピーしました' : 'コピーできませんでした');
  });
  $('#im-btn').addEventListener('click', () => $('#im-file').click());
  $('#im-file').addEventListener('change', async e => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      let json;
      try { json = JSON.parse(text); } catch (err) { throw new Error(`「${file.name}」はJSONとして読めません: ${err.message}`); }
      const items = extractItems(json).map(i => { i.genres = uniq(i.genres); i.tags = uniq(i.tags); return i; });
      let added = 0, updated = 0;
      items.forEach(it => {
        const idx = state.local.findIndex(x => x.id === it.id);
        if (idx >= 0) { state.local[idx] = it; updated++; } else { state.local.push(it); added++; }
      });
      saveLocal();
      renderSettings();
      setStatus(`読み込みました：追加 ${added} 件／上書き ${updated} 件（GitHubと同じIDのものはGitHub側を表示）`);
    } catch (err) {
      showError('JSONの読み込みエラー', err);
    } finally { e.target.value = ''; }
  });
  $('#cl-reflected').addEventListener('click', () => {
    state.local = state.local.filter(i => !remoteIds.has(i.id)); saveLocal(); renderSettings();
    setStatus('反映済みの分を端末から消しました');
  });
  $('#cl-all').addEventListener('click', () => {
    if (!confirm('この端末で追加したタイトルをすべて削除します。よろしいですか？')) return;
    state.local = []; saveLocal(); renderSettings();
  });
}

/* ---------- ルーティング ---------- */
let lastRoute = '';
let listScroll = 0;
function route() {
  const h = location.hash || '#/';
  let m;
  clearTimeout(searchRestoreTimer); // 検索中に作品を開いた時は、位置の戻しを取り消す
  const isList = !/^#\/(item|edit|add|settings)/.test(h);
  $('#toolbar').hidden = !isList;
  if (!isList) listUpdate = null;
  if (lastRoute === 'list') listScroll = window.scrollY;
  if ((m = h.match(/^#\/item\/(.+)$/))) { renderDetail(decodeURIComponent(m[1])); window.scrollTo(0, 0); lastRoute = 'detail'; }
  else if ((m = h.match(/^#\/edit\/(.+)$/))) { renderForm(decodeURIComponent(m[1])); window.scrollTo(0, 0); lastRoute = 'form'; }
  else if (h === '#/add') { renderForm(null); window.scrollTo(0, 0); lastRoute = 'form'; }
  else if (h === '#/settings') { renderSettings(); window.scrollTo(0, 0); lastRoute = 'settings'; }
  else { const back = lastRoute === 'detail'; renderList(); if (back) window.scrollTo(0, listScroll); lastRoute = 'list'; }
}
function rerenderKeepScroll() {
  const y = window.scrollY;
  route();
  window.scrollTo(0, y);
}

/* ---------- 固定ヘッダー・検索欄・iPhoneのキーボード対策 ---------- */
let listUpdate = null;          // 一覧の再描画（一覧画面を表示中だけ入る）
let searchSavedScroll = null;   // 検索を始める前の一覧の位置
let searchRestoreTimer = null;

// ヘッダーの高さを CSS 変数に入れ、本文がヘッダーの下から始まるようにする
function syncHeaderHeight() {
  const h = $('#topbar').getBoundingClientRect().height;
  document.documentElement.style.setProperty('--header-h', Math.round(h) + 'px');
}
// iPhone でキーボードが出ると画面（表示領域）がずれるので、ヘッダーをその分だけ動かして常に見える位置に置く
function placeHeader() {
  const vv = window.visualViewport;
  const off = vv ? Math.max(0, vv.offsetTop) : 0;
  $('#topbar').style.transform = off > 0.5 ? `translate3d(0, ${off}px, 0)` : '';
}
function isTextField(el) {
  return el && (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' ||
    (el.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|file|hidden)$/.test(el.type)));
}
// 登録・編集などの入力欄：キーボードやヘッダーの下に隠れたら、見える位置まで動かす
function keepFieldVisible(el) {
  if (!el || !document.contains(el) || document.activeElement !== el) return;
  const vv = window.visualViewport;
  const off = vv ? vv.offsetTop : 0;                       // キーボードで表示領域がずれた量
  const top = $('#topbar').getBoundingClientRect().height;  // ヘッダーの下端（表示領域内）
  const bottom = vv ? vv.height : window.innerHeight;      // キーボードの上端（表示領域内）
  const r = el.getBoundingClientRect();
  const vTop = r.top - off, vBottom = r.bottom - off;
  if (vTop < top + 4 || vBottom > bottom - 4) {
    const target = window.scrollY + vTop - top - Math.max(16, (bottom - top - r.height) / 3);
    window.scrollTo(0, Math.max(0, target));
  }
}

function setupHeaderAndSearch() {
  const q = $('#q');
  syncHeaderHeight();
  if (window.ResizeObserver) new ResizeObserver(syncHeaderHeight).observe($('#topbar'));
  window.addEventListener('resize', syncHeaderHeight);
  if (window.visualViewport) {
    visualViewport.addEventListener('resize', placeHeader);
    visualViewport.addEventListener('scroll', placeHeader);
  }

  q.addEventListener('focus', () => {
    clearTimeout(searchRestoreTimer);
    if (searchSavedScroll === null) searchSavedScroll = window.scrollY;
    document.body.classList.add('searching');
  });
  q.addEventListener('input', () => {
    state.filters.q = q.value;
    if (listUpdate) listUpdate();
    window.scrollTo(0, 0); // 結果は一覧の先頭から。検索欄はヘッダーに固定なので動かない
    placeHeader();
  });
  q.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); q.blur(); } });
  q.addEventListener('blur', () => {
    document.body.classList.remove('searching');
    const y = searchSavedScroll;
    searchSavedScroll = null;
    // キーボードが閉じきってから、検索前の一覧の位置に戻す
    clearTimeout(searchRestoreTimer);
    searchRestoreTimer = setTimeout(() => {
      placeHeader();
      if (y !== null && listUpdate && document.activeElement !== q) window.scrollTo(0, y);
    }, 120);
  });
  $('#toolbar').addEventListener('submit', e => { e.preventDefault(); q.blur(); });

  $('#btn-filter').addEventListener('click', () => {
    if (!listUpdate) return;
    state.showFilters = !state.showFilters;
    const panel = $('#filters');
    if (panel) panel.hidden = !state.showFilters;
    listUpdate();
    if (state.showFilters) window.scrollTo(0, 0);
  });

  // 登録・編集・設定などの入力欄
  document.addEventListener('focusin', e => {
    const el = e.target;
    if (el === q || !isTextField(el)) return;
    setTimeout(() => { placeHeader(); keepFieldVisible(el); }, 350);
  });
  document.addEventListener('focusout', () => setTimeout(placeHeader, 120));
}

/* ---------- 起動 ---------- */
// データだけ読み直す（画面に戻ってきた時など）
async function reloadData() {
  await loadRemote();
  state.local = loadJSON(LS_LOCAL, state.local); // 端末の追加分は消さない
  rerenderKeepScroll();
}

// 「更新」ボタン：アプリ本体も最新にする
// 1) サーバーから最新の index.html を取れるか確認（オフラインなら中止してデータだけ読み直す）
// 2) Service Worker を解除し、古いキャッシュをすべて削除
// 3) アプリのファイルをブラウザのキャッシュを通さず取り直す
// 4) ページを読み直す → 起動時に data.json も読み直し、新しい Service Worker を登録
// ※ 端末で追加したデータ（localStorage）は消さない
const LS_UPDATE = 'bdc.updateFrom';
async function updateApp() {
  const btn = $('#btn-reload');
  btn.disabled = true; btn.textContent = '更新中';
  setStatus('アプリとデータを更新しています…', true);
  const base = location.href.split('#')[0].split('?')[0];
  try {
    let html;
    try {
      const res = await fetch(base + '?t=' + Date.now(), { cache: 'reload' });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
      html = await res.text();
    } catch (e) {
      const err = new Error('サーバーに接続できないため、アプリの更新を中止しました（データの読み直しのみ行います）: ' + (e.message || e));
      showError('アプリの更新エラー', err);
      await reloadData();
      return;
    }
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map(r => r.unregister()));
    }
    if (window.caches) {
      const keys = await caches.keys();
      await Promise.all(keys.map(k => caches.delete(k)));
    }
    // 新しい index.html が使うファイルを、ブラウザのキャッシュを通さず取り直す
    const assets = new Set(['index.html', 'sw.js', 'manifest.webmanifest']);
    html.replace(/(?:src|href)="([^"#:]+\.(?:js|css)(?:\?[^"]*)?)"/g, (_, u) => { assets.add(u); return _; });
    await Promise.all([...assets].map(u => fetch(new URL(u, base), { cache: 'reload' }).catch(() => {})));
    try { sessionStorage.setItem(LS_UPDATE, APP_VERSION); } catch (_) {}
    location.reload();
  } catch (e) {
    showError('アプリの更新エラー', e);
    btn.disabled = false; btn.textContent = '更新';
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  $('#app-version').textContent = 'v' + APP_VERSION;
  setupHeaderAndSearch();
  $('#btn-reload').addEventListener('click', updateApp);
  $('#btn-copy-error').addEventListener('click', async () => {
    const ok = await copyText($('#error-text').value);
    $('#btn-copy-error').textContent = ok ? 'コピーしました' : '手動で選択してください';
    if (!ok) { $('#error-text').focus(); $('#error-text').select(); }
    setTimeout(() => { $('#btn-copy-error').textContent = '全文をコピー'; }, 2000);
  });
  $('#btn-close-error').addEventListener('click', () => { errorLog.length = 0; $('#error-box').hidden = true; });
  window.addEventListener('hashchange', route);
  // ホーム画面から再度開いた時も最新を読む
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && state.loadedAt && Date.now() - state.loadedAt.getTime() > 5 * 60 * 1000) reloadData();
  });
  $('#view').innerHTML = '<div class="empty">読み込み中…</div>';
  await loadRemote();
  route();
  // 「更新」ボタンからの再読み込みなら、結果（バージョン）を表示
  let from = null;
  try { from = sessionStorage.getItem(LS_UPDATE); sessionStorage.removeItem(LS_UPDATE); } catch (_) {}
  if (from) {
    const data = state.fromCache ? 'データは前回のものを表示中' : `データも最新（${state.remote.length + state.local.length} 件）`;
    setStatus(from === APP_VERSION
      ? `アプリは最新です（v${APP_VERSION}）。${data}`
      : `アプリを v${from} から v${APP_VERSION} に更新しました。${data}`, true);
  }
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(e => showError('Service Worker の登録に失敗しました', e));
  }
});
