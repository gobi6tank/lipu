/* 前端共用工具：呼叫後端、畫面切換、表單、對話框、圖片上傳。
 * Node.js 版與 Apps Script 版共用同一份前端，只有 config.js 裡的 apiUrl 不同。 */
(function () {
  'use strict';
  var CFG = window.LIPU_CONFIG || {};
  var state = { token: localStorage.getItem('lipu_token') || '', me: null, lists: {}, liff: false, routes: [], acts: {}, submits: {}, afters: [], cache: {} };

  // ---------------------------------------------------------------
  // HTML 樣板：自動跳脫，raw() 包起來的才是原始 HTML
  // ---------------------------------------------------------------
  function Raw(s) { this.s = s; }
  Raw.prototype.toString = function () { return this.s; };
  function raw(s) { return new Raw(s == null ? '' : String(s)); }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function render(v) {
    if (v === null || v === undefined || v === false) return '';
    if (v instanceof Raw) return v.s;
    if (Array.isArray(v)) return v.map(render).join('');
    return esc(v);
  }
  function html(strings) {
    var out = strings[0];
    for (var i = 1; i < arguments.length; i++) out += render(arguments[i]) + strings[i];
    return new Raw(out);
  }

  // ---------------------------------------------------------------
  // 後端
  // ---------------------------------------------------------------
  function setToken(t) {
    if ((t || '') !== state.token) swrReset(t || '');
    state.token = t || '';
    if (t) localStorage.setItem('lipu_token', t); else localStorage.removeItem('lipu_token');
  }

  // ---------------------------------------------------------------
  // 讀取快取（先顯示上次的內容，背景更新後再換成最新）
  //   - 只用在讀取類操作；存在這台裝置，換帳號或登出就清掉。
  //   - 寫入成功後，相關的資料直接丟掉（下次重新讀），其他的標成過期（先顯示、背景更新）。
  // ---------------------------------------------------------------
  // 只讀不寫的操作（逐一列出：例如 bill.report 是住戶回報繳費，屬於寫入，不能放進來）。
  // ann.get 第一次開啟會記錄已讀，但快取裡只會有已經開啟過的公告，所以不受影響。
  // 沒登入時不快取（例如示範帳號清單，伺服器重開後就不同了）。
  var READS = ('me me.unit home ann.list ann.get case.list case.get fac.list book.slots book.mine book.list ' +
    'pkg.mine pkg.list fd.mine fd.list vote.list vote.get mtg.list mtg.get res.list fin.ledger fin.report fin.reports ' +
    'bill.mine bill.list bill.arrears unit.list user.list mt.list mt.logs crud.list settings.get audit.list line.status').split(' ');
  var SWR_KEY = 'lipu_swr1';
  var SWR_FRESH_MS = 20000; // 20 秒內更新過的就不再背景更新
  var SWR_MAX = 80; // 最多存幾筆
  var SWR_MAX_CHARS = 300000; // 太大的回應不存
  var LINKS = {
    bill: ['bill', 'fin'], fin: ['fin', 'bill'], vote: ['vote', 'mtg', 'res'], mtg: ['mtg', 'res', 'vote'], res: ['res', 'mtg'],
    book: ['book', 'fac'], fac: ['fac', 'book'], crud: ['crud', 'fac', 'mt', 'book'], mt: ['mt', 'crud'],
    unit: ['unit', 'user', 'bill'], user: ['user', 'unit'], settings: ['settings', 'line', 'group'], group: ['settings', 'line', 'group'],
    me: ['me', 'unit', 'user']
  };
  var swr = swrLoad();
  var inflight = {};
  var swrChanged = {};
  var swrTimer = null;

  function swrLoad() {
    try {
      var o = JSON.parse(localStorage.getItem(SWR_KEY) || 'null');
      if (o && o.token === state.token && o.e) return o;
    } catch (e) { /* 忽略 */ }
    return { token: state.token, e: {} };
  }
  function swrSave() {
    try {
      var keys = Object.keys(swr.e);
      if (keys.length > SWR_MAX) {
        keys.sort(function (a, b) { return swr.e[a].t - swr.e[b].t; });
        keys.slice(0, keys.length - SWR_MAX).forEach(function (k) { delete swr.e[k]; });
      }
      localStorage.setItem(SWR_KEY, JSON.stringify(swr));
    } catch (e) {
      try { localStorage.removeItem(SWR_KEY); } catch (e2) { /* 忽略 */ }
    }
  }
  function swrReset(token) {
    swr = { token: token, e: {} };
    try { localStorage.removeItem(SWR_KEY); } catch (e) { /* 忽略 */ }
  }
  function domainOf(action) { return action.split('.')[0]; }
  // 寫入成功：同類資料丟掉，其他標成過期
  function swrAfterWrite(action) {
    var d = domainOf(action);
    var hit = (LINKS[d] || [d]).concat(['me', 'home']);
    Object.keys(swr.e).forEach(function (k) {
      if (hit.indexOf(domainOf(k.split(' ')[0])) >= 0) delete swr.e[k];
      else swr.e[k].t = 0;
    });
    swrSave();
  }
  function swrBar() {
    var bar = document.getElementById('swr-bar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'swr-bar';
      bar.setAttribute('aria-hidden', 'true');
      document.body.appendChild(bar);
    }
    bar.classList.toggle('on', Object.keys(inflight).length > 0);
  }
  function swrStore(key, data) {
    var s = JSON.stringify(data === undefined ? null : data);
    var old = swr.e[key];
    if (s.length <= SWR_MAX_CHARS) swr.e[key] = { t: Date.now(), s: s };
    else delete swr.e[key];
    swrSave();
    return !old || old.s !== s;
  }
  // 背景更新；內容有變而且使用者沒有在填表單，就重畫目前的畫面
  function swrRevalidate(key, action, params) {
    if (inflight[key]) return;
    var hash = location.hash;
    var token = state.token;
    inflight[key] = request(action, params).then(function (data) {
      if (token !== state.token) return;
      if (swrStore(key, data)) {
        swrChanged[key] = hash;
        clearTimeout(swrTimer);
        swrTimer = setTimeout(swrRerender, 150);
      }
    }).catch(function () { /* 背景更新失敗就繼續顯示原本的內容 */ }).then(function () {
      delete inflight[key];
      swrBar();
    });
    swrBar();
  }
  function swrRerender() {
    var keys = Object.keys(swrChanged);
    var sameRoute = keys.some(function (k) { return swrChanged[k] === location.hash; });
    swrChanged = {};
    var modalOpen = document.getElementById('modal') && document.getElementById('modal').classList.contains('open');
    var a = document.activeElement;
    var typing = a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName);
    if (modalOpen || typing) return; // 不打斷正在填寫的內容；下次進來就是最新的
    var meChanged = keys.some(function (k) { return k.split(' ')[0] === 'me'; });
    var next = meChanged && window.LipuApp && state.me ? window.LipuApp.loadMe() : Promise.resolve();
    next.then(function () { if (sameRoute) refresh(true); });
  }

  async function api(action, params) {
    params = params || {};
    if (READS.indexOf(action) < 0) {
      var r = await request(action, params);
      if (action.indexOf('auth.') !== 0) swrAfterWrite(action);
      return r;
    }
    if (!state.token) return request(action, params);
    var key = action + ' ' + JSON.stringify(params);
    var hit = swr.e[key];
    if (hit) {
      if (Date.now() - hit.t > SWR_FRESH_MS) swrRevalidate(key, action, params);
      return JSON.parse(hit.s);
    }
    var data = await request(action, params);
    swrStore(key, data);
    return data;
  }

  async function request(action, params) {
    var res;
    try {
      res = await fetch(CFG.apiUrl || '/api', {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: action, params: params || {}, token: state.token })
      });
    } catch (e) {
      throw new Error('連線失敗，請確認網路後再試一次');
    }
    var j;
    try { j = await res.json(); } catch (e) { throw new Error('伺服器回應異常（' + res.status + '）'); }
    if (!j.ok) {
      var err = new Error(j.error || '發生錯誤');
      err.code = j.code;
      // 使用中登入失效：清掉後重新整理（啟動階段由 main.js 自己處理）
      if (j.code === 'AUTH') { setToken(''); if (state.me) setTimeout(function () { location.reload(); }, 1200); }
      throw err;
    }
    return j.data;
  }

  // ---------------------------------------------------------------
  // 格式
  // ---------------------------------------------------------------
  var WEEK = ['日', '一', '二', '三', '四', '五', '六'];
  function tw(d) { return new Date(new Date(d).getTime() + 8 * 3600 * 1000); }
  function today() { return tw(Date.now()).toISOString().slice(0, 10); }
  function addDays(s, n) { var d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function fmtDay(s) {
    if (!s) return '';
    var d = new Date(s.slice(0, 10) + 'T00:00:00Z');
    return (d.getUTCMonth() + 1) + '/' + d.getUTCDate() + '（' + WEEK[d.getUTCDay()] + '）';
  }
  function fmtTime(iso) {
    if (!iso) return '';
    var t = tw(iso), now = tw(Date.now());
    var hm = t.toISOString().slice(11, 16);
    var day = t.toISOString().slice(0, 10), td = now.toISOString().slice(0, 10);
    if (day === td) return '今天 ' + hm;
    if (day === addDays(td, -1)) return '昨天 ' + hm;
    var y = t.getUTCFullYear() === now.getUTCFullYear() ? '' : t.getUTCFullYear() + '/';
    return y + (t.getUTCMonth() + 1) + '/' + t.getUTCDate() + ' ' + hm;
  }
  function fmtLocal(s) { return s ? fmtDay(s.slice(0, 10)) + ' ' + s.slice(11, 16) : ''; }
  function money(n) { return '$' + Number(n || 0).toLocaleString('en-US'); }
  function ago(iso) {
    var m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (m < 1) return '剛剛';
    if (m < 60) return m + ' 分鐘前';
    if (m < 1440) return Math.round(m / 60) + ' 小時前';
    if (m < 1440 * 7) return Math.round(m / 1440) + ' 天前';
    return fmtTime(iso);
  }
  function nl(s) { return raw(esc(s || '').replace(/\n/g, '<br>')); }

  // ---------------------------------------------------------------
  // 角色
  // ---------------------------------------------------------------
  var RANK = { resident: 1, staff: 2, committee: 3, admin: 4 };
  function rank() { var u = state.me && state.me.user; return u && u.status === 'active' ? RANK[u.role] || 0 : 0; }
  function isStaff() { return rank() >= 2; }
  function isCommittee() { return rank() >= 3; }
  function isAdmin() { return rank() >= 4; }

  // ---------------------------------------------------------------
  // 路由：#/path/param
  // ---------------------------------------------------------------
  function route(pattern, fn, opts) {
    var keys = [];
    var re = new RegExp('^' + pattern.replace(/:(\w+)/g, function (_, k) { keys.push(k); return '([^/]+)'; }) + '$');
    state.routes.push({ re: re, keys: keys, fn: fn, opts: opts || {} });
  }
  function currentPath() { return decodeURIComponent((location.hash || '#/').replace(/^#\/?/, '').split('?')[0]); }
  function go(path) {
    if (('#/' + path) === location.hash) refresh();
    else location.hash = '#/' + path;
  }
  var renderSeq = 0;
  async function refresh(keepScroll) {
    var path = currentPath();
    var seq = ++renderSeq;
    var main = document.getElementById('main');
    var match = null, params = {};
    for (var i = 0; i < state.routes.length; i++) {
      var m = state.routes[i].re.exec(path);
      if (m) { match = state.routes[i]; match.keys.forEach(function (k, j) { params[k] = decodeURIComponent(m[j + 1]); }); break; }
    }
    if (window.LipuApp && window.LipuApp.onRoute) window.LipuApp.onRoute(path);
    if (!match) { main.innerHTML = String(empty('找不到這個頁面', '回首頁', '')); return; }
    if (match.opts.level && rank() < match.opts.level) {
      main.innerHTML = String(empty(rank() === 0 ? '請先到「我的」綁定戶號' : '沒有權限查看這個頁面', rank() === 0 ? '前往綁定' : '回首頁', rank() === 0 ? 'me' : ''));
      return;
    }
    var y = window.scrollY;
    if (!keepScroll) main.innerHTML = '<div class="loading"><span></span><span></span><span></span></div>';
    state.afters = [];
    try {
      var out = await match.fn(params);
      if (seq !== renderSeq) return;
      main.innerHTML = String(out);
      window.scrollTo(0, keepScroll ? y : 0);
      state.afters.forEach(function (f) { try { f(main); } catch (e) { console.error(e); } });
    } catch (e) {
      if (seq !== renderSeq) return;
      console.error(e);
      main.innerHTML = String(html`<div class="empty"><div class="empty-icon">⚠️</div><p>${e.message}</p><button class="btn" data-act="reload">重新整理</button></div>`);
    }
  }
  function after(fn) { state.afters.push(fn); }

  // ---------------------------------------------------------------
  // 事件：data-go、data-act、data-submit
  // ---------------------------------------------------------------
  function act(name, fn) { state.acts[name] = fn; }
  function submit(name, fn) { state.submits[name] = fn; }

  function formData(form) {
    var out = {};
    Array.prototype.forEach.call(form.elements, function (el) {
      if (!el.name || el.disabled) return;
      if (el.type === 'checkbox') out[el.name] = el.checked;
      else if (el.type === 'radio') { if (el.checked) out[el.name] = el.value; }
      else if (el.dataset.json) { try { out[el.name] = JSON.parse(el.value || 'null'); } catch (e) { out[el.name] = null; } }
      else out[el.name] = el.value;
    });
    return out;
  }

  async function busy(el, fn) {
    if (el && el.dataset.busy) return;
    if (el) { el.dataset.busy = '1'; el.classList.add('is-busy'); }
    try { return await fn(); }
    catch (e) { toast(e.message, 'error'); }
    finally { if (el) { delete el.dataset.busy; el.classList.remove('is-busy'); } }
  }

  document.addEventListener('click', function (ev) {
    var g = ev.target.closest('[data-go]');
    if (g) { ev.preventDefault(); closeModal(); go(g.dataset.go); return; }
    var a = ev.target.closest('[data-act]');
    if (a) {
      var fn = state.acts[a.dataset.act];
      if (fn) { ev.preventDefault(); busy(a, function () { return fn(a, ev); }); }
    }
  });
  document.addEventListener('submit', function (ev) {
    var f = ev.target.closest('form[data-submit]');
    if (!f) return;
    ev.preventDefault();
    var fn = state.submits[f.dataset.submit];
    if (!fn) return;
    var btn = f.querySelector('[type=submit]');
    busy(btn || f, function () { return fn(formData(f), f); });
  });
  window.addEventListener('hashchange', function () { closeModal(); refresh(); });
  act('reload', function () { location.reload(); });
  act('back', function () { history.length > 1 ? history.back() : go(''); });

  // ---------------------------------------------------------------
  // 提示、對話框
  // ---------------------------------------------------------------
  var toastTimer;
  function toast(msg, type) {
    var el = document.getElementById('toast');
    el.textContent = msg;
    el.className = 'toast show ' + (type || '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.className = 'toast'; }, type === 'error' ? 4500 : 2500);
  }

  function modal(title, body, opts) {
    opts = opts || {};
    var root = document.getElementById('modal');
    root.innerHTML = String(html`<div class="sheet-backdrop" data-act="close-modal"></div>
      <div class="sheet ${opts.wide ? 'sheet-wide' : ''}" role="dialog" aria-modal="true" aria-label="${title}">
        <div class="sheet-head"><h3>${title}</h3><button class="icon-btn" data-act="close-modal" aria-label="關閉">✕</button></div>
        <div class="sheet-body">${body}</div>
      </div>`);
    root.classList.add('open');
    document.body.classList.add('no-scroll');
    var first = root.querySelector('input:not([type=hidden]),select,textarea');
    if (first && !opts.noFocus && window.innerWidth > 700) setTimeout(function () { first.focus(); }, 50);
    if (opts.after) opts.after(root);
    return root;
  }
  function closeModal() {
    var root = document.getElementById('modal');
    if (!root || !root.classList.contains('open')) return;
    root.classList.remove('open');
    root.innerHTML = '';
    document.body.classList.remove('no-scroll');
  }
  act('close-modal', function () { closeModal(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeModal(); });

  function confirmBox(message, okLabel, danger) {
    return new Promise(function (resolve) {
      modal('請確認', html`<p class="confirm-text">${message}</p>
        <div class="row-btns"><button class="btn ghost" data-act="confirm-no">取消</button><button class="btn ${danger ? 'danger' : 'primary'}" data-act="confirm-yes">${okLabel || '確定'}</button></div>`, { noFocus: true });
      state.acts['confirm-yes'] = function () { closeModal(); resolve(true); };
      state.acts['confirm-no'] = function () { closeModal(); resolve(false); };
    });
  }

  // ---------------------------------------------------------------
  // 表單欄位
  //   { k, label, type, options, required, placeholder, hint, rows, min, max, step, full }
  // ---------------------------------------------------------------
  function opt(o) { return typeof o === 'object' ? o : { v: o, l: o }; }
  function field(f, v) {
    if (v === undefined || v === null) v = f.value !== undefined ? f.value : '';
    var id = 'f_' + f.k + '_' + Math.random().toString(36).slice(2, 6);
    var req = f.required ? raw(' required') : '';
    var input;
    switch (f.type) {
      case 'hidden': return html`<input type="hidden" name="${f.k}" value="${v}">`;
      case 'textarea':
        input = html`<textarea id="${id}" name="${f.k}" rows="${f.rows || 4}" placeholder="${f.placeholder || ''}"${req}>${v}</textarea>`; break;
      case 'select':
        input = html`<select id="${id}" name="${f.k}"${req}>${(f.options || []).map(function (o) { o = opt(o); return html`<option value="${o.v}"${String(o.v) === String(v) ? raw(' selected') : ''}>${o.l}</option>`; })}</select>`; break;
      case 'chips':
        input = html`<div class="chips">${(f.options || []).map(function (o) { o = opt(o); return html`<label class="chip"><input type="radio" name="${f.k}" value="${o.v}"${String(o.v) === String(v) ? raw(' checked') : ''}${req}><span>${o.l}</span></label>`; })}</div>`; break;
      case 'checkbox':
        return html`<label class="check ${f.full ? 'full' : ''}"><input type="checkbox" name="${f.k}"${v ? raw(' checked') : ''}><span>${f.label}</span>${f.hint ? html`<small>${f.hint}</small>` : ''}</label>`;
      case 'photos':
        return html`<div class="field full"><label>${f.label}</label>${photoInput(f.k, v || [], f.max || 4)}${f.hint ? html`<small class="hint">${f.hint}</small>` : ''}</div>`;
      default:
        input = html`<input id="${id}" name="${f.k}" type="${f.type || 'text'}" value="${v}" placeholder="${f.placeholder || ''}"${f.min !== undefined ? raw(' min="' + esc(f.min) + '"') : ''}${f.max !== undefined ? raw(' max="' + esc(f.max) + '"') : ''}${f.step ? raw(' step="' + esc(f.step) + '"') : ''}${f.list ? raw(' list="' + esc(f.list) + '"') : ''}${f.inputmode ? raw(' inputmode="' + esc(f.inputmode) + '"') : ''}${f.autocomplete === false ? raw(' autocomplete="off"') : ''}${req}>`;
    }
    return html`<div class="field ${f.full || f.type === 'textarea' ? 'full' : ''}"><label for="${id}">${f.label}${f.required ? html`<b class="req">*</b>` : ''}</label>${input}${f.hint ? html`<small class="hint">${f.hint}</small>` : ''}</div>`;
  }
  function fields(defs, values) {
    values = values || {};
    return html`<div class="fields">${defs.map(function (f) { return field(f, values[f.k]); })}</div>`;
  }

  // ---------------------------------------------------------------
  // 圖片：先在手機端縮小成 1600px JPEG 再上傳
  // ---------------------------------------------------------------
  function photoInput(name, urls, max) {
    return html`<div class="photos" data-photos="${name}" data-max="${max}">
      <input type="hidden" name="${name}" data-json="1" value="${JSON.stringify(urls)}">
      <div class="photo-list">${urls.map(function (u) { return html`<div class="photo"><img src="${u}" alt=""><button type="button" class="photo-x" data-act="photo-remove" data-url="${u}" aria-label="移除">✕</button></div>`; })}</div>
      <label class="photo-add"${urls.length >= max ? raw(' hidden') : ''}><input type="file" accept="image/*" multiple hidden><span>＋ 加照片</span></label>
    </div>`;
  }
  function compress(file) {
    return new Promise(function (resolve, reject) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var max = 1600, w = img.width, h = img.height;
        if (w > max || h > max) { var r = Math.min(max / w, max / h); w = Math.round(w * r); h = Math.round(h * r); }
        var c = document.createElement('canvas'); c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL('image/jpeg', 0.8));
      };
      img.onerror = function () { reject(new Error('無法讀取這張圖片')); };
      img.src = url;
    });
  }
  function photosRedraw(box) {
    var input = box.querySelector('input[type=hidden]');
    var urls = JSON.parse(input.value || '[]');
    var max = Number(box.dataset.max || 4);
    box.querySelector('.photo-list').innerHTML = urls.map(function (u) { return '<div class="photo"><img src="' + esc(u) + '" alt=""><button type="button" class="photo-x" data-act="photo-remove" data-url="' + esc(u) + '" aria-label="移除">✕</button></div>'; }).join('');
    box.querySelector('.photo-add').hidden = urls.length >= max;
  }
  document.addEventListener('change', async function (ev) {
    var box = ev.target.closest('[data-photos]');
    if (!box || ev.target.type !== 'file') return;
    var input = box.querySelector('input[type=hidden]');
    var urls = JSON.parse(input.value || '[]');
    var max = Number(box.dataset.max || 4);
    var files = Array.prototype.slice.call(ev.target.files || [], 0, Math.max(0, max - urls.length));
    var label = box.querySelector('.photo-add span');
    for (var i = 0; i < files.length; i++) {
      label.textContent = '上傳中 ' + (i + 1) + '/' + files.length + '…';
      try {
        var data = await compress(files[i]);
        var r = await api('upload', { data: data });
        urls.push(r.url);
        input.value = JSON.stringify(urls);
        photosRedraw(box);
      } catch (e) { toast(e.message, 'error'); }
    }
    label.textContent = '＋ 加照片';
    ev.target.value = '';
  });
  act('photo-remove', function (el) {
    var box = el.closest('[data-photos]');
    var input = box.querySelector('input[type=hidden]');
    input.value = JSON.stringify(JSON.parse(input.value || '[]').filter(function (u) { return u !== el.dataset.url; }));
    photosRedraw(box);
  });
  act('photo-view', function (el) {
    modal('照片', html`<img class="photo-full" src="${el.dataset.src}" alt="">`, { wide: true, noFocus: true });
  });

  // ---------------------------------------------------------------
  // 常用畫面元件
  // ---------------------------------------------------------------
  function empty(text, btnLabel, btnGo) {
    return html`<div class="empty"><div class="empty-icon">🍃</div><p>${text}</p>${btnLabel ? html`<button class="btn" data-go="${btnGo || ''}">${btnLabel}</button>` : ''}</div>`;
  }
  function pageHead(title, opts) {
    opts = opts || {};
    return html`<div class="page-head">
      ${opts.back !== false ? html`<button class="icon-btn back" data-act="back" aria-label="返回">‹</button>` : ''}
      <h1>${title}</h1>
      <div class="page-head-actions">${opts.actions || ''}</div>
    </div>${opts.sub ? html`<p class="page-sub">${opts.sub}</p>` : ''}`;
  }
  function tabs(items, active, prefix) {
    return html`<div class="tabs" role="tablist">${items.map(function (t) {
      return html`<button role="tab" class="tab ${t.k === active ? 'on' : ''}" data-go="${prefix}${t.k}">${t.l}${t.n ? html`<b class="badge">${t.n}</b>` : ''}</button>`;
    })}</div>`;
  }
  function badge(text, tone) { return html`<span class="tag ${tone || ''}">${text}</span>`; }
  function photosView(list) {
    if (!list || !list.length) return '';
    return html`<div class="photo-row">${list.map(function (u) { return html`<button class="photo-thumb" data-act="photo-view" data-src="${u}"><img src="${u}" alt="照片" loading="lazy"></button>`; })}</div>`;
  }

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script'); s.src = src; s.onload = resolve; s.onerror = function () { reject(new Error('無法載入 ' + src)); };
      document.head.appendChild(s);
    });
  }

  function query() {
    var q = (location.hash.split('?')[1] || '');
    var out = {};
    q.split('&').forEach(function (p) { if (!p) return; var kv = p.split('='); out[decodeURIComponent(kv[0])] = decodeURIComponent(kv[1] || ''); });
    return out;
  }

  window.L = {
    CFG: CFG, state: state, html: html, raw: raw, esc: esc, api: api, setToken: setToken,
    route: route, go: go, refresh: refresh, after: after, act: act, submit: submit, query: query, currentPath: currentPath,
    toast: toast, modal: modal, closeModal: closeModal, confirm: confirmBox,
    field: field, fields: fields, photoInput: photoInput, photosView: photosView, formData: formData,
    empty: empty, pageHead: pageHead, tabs: tabs, badge: badge, nl: nl, loadScript: loadScript,
    today: today, addDays: addDays, fmtDay: fmtDay, fmtTime: fmtTime, fmtLocal: fmtLocal, money: money, ago: ago,
    rank: rank, isStaff: isStaff, isCommittee: isCommittee, isAdmin: isAdmin
  };
})();
