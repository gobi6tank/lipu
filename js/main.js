/* 啟動：LINE 登入（LIFF）或示範帳號登入，然後畫出外框與導覽列 */
(function () {
  'use strict';
  var html = L.html, api = L.api, CFG = L.CFG;

  var NAV = [
    { k: '', icon: '🏠', l: '首頁' },
    { k: 'ann', icon: '📢', l: '公告', badge: 'ann' },
    { k: 'services', icon: '🧩', l: '服務' },
    { k: 'admin', icon: '🛎', l: '管理', staff: true },
    { k: 'me', icon: '👤', l: '我的' }
  ];

  function navActive(path, k) {
    if (k === '') return path === '';
    if (k === 'services') return L.SERVICES.some(function (s) { return s.k !== 'ann' && (path === s.k || path.indexOf(s.k + '/') === 0); }) || path === 'services';
    if (k === 'admin') return path === 'admin' || path.indexOf('admin/') === 0;
    return path === k || path.indexOf(k + '/') === 0;
  }

  function renderShell() {
    var me = L.state.me, u = me.user, b = L.state.badges || {};
    document.title = me.settings.community_name + ' 社區平台';
    var nav = NAV.filter(function (n) { return !n.staff || L.isStaff(); });
    document.getElementById('topbar').innerHTML = String(html`
      <button class="brand" data-go=""><span class="logo">力</span><span>${me.settings.community_name}</span></button>
      <button class="me-btn" data-go="me" aria-label="我的">${u.picture ? html`<img class="avatar" src="${u.picture}" alt="">` : html`<span class="avatar">${u.name.slice(0, 1)}</span>`}</button>`);
    document.getElementById('bottomnav').innerHTML = String(html`${nav.map(function (n) {
      var c = n.badge ? b[n.badge] : 0;
      return html`<button class="nav-item" data-go="${n.k}" data-nav="${n.k}"><span class="nav-icon">${n.icon}</span><span>${n.l}</span>${c ? html`<b class="badge">${c}</b>` : ''}</button>`;
    })}`);
    var side = html`
      <button class="brand" data-go=""><span class="logo">力</span><span>${me.settings.community_name}</span></button>
      <div class="side-user">${u.picture ? html`<img class="avatar" src="${u.picture}" alt="">` : html`<span class="avatar">${u.name.slice(0, 1)}</span>`}<div><b>${u.name}</b><small>${u.title || u.role_name}${u.unit_code ? '・' + u.unit_code : ''}</small></div></div>
      <nav>
        <button class="side-item" data-go="" data-nav="">🏠 首頁</button>
        ${L.SERVICES.map(function (s) { var c = s.badge ? b[s.badge] : 0; return html`<button class="side-item" data-go="${s.k}" data-nav="${s.k}">${s.icon} ${s.l}${c ? html`<b class="badge">${c}</b>` : ''}</button>`; })}
        <button class="side-item" data-go="me" data-nav="me">👤 我的</button>
        ${L.isStaff() ? html`<p class="side-group">管理</p><button class="side-item" data-go="admin" data-nav="admin">🛎 工作台</button>
          ${L.ADMIN_MENU.map(function (g) { return g.items.filter(function (i) { return L.rank() >= i.level && i.k.indexOf('admin/') === 0; }).map(function (i) { return html`<button class="side-item sub" data-go="${i.k}" data-nav="${i.k}">${i.icon} ${i.l}</button>`; }); })}` : ''}
      </nav>
      ${CFG.demo ? html`<p class="demo-note">示範模式・資料皆為虛構</p>` : ''}`;
    document.getElementById('sidebar').innerHTML = String(side);
    window.LipuApp.onRoute(L.currentPath());
  }

  window.LipuApp = {
    loadMe: async function () {
      L.state.me = await api('me');
      L.state.lists = L.state.me.lists;
      renderShell();
    },
    updateBadges: function () { if (L.state.me) renderShell(); },
    onRoute: function (path) {
      document.querySelectorAll('[data-nav]').forEach(function (el) {
        var k = el.dataset.nav;
        var on = el.classList.contains('side-item') ? (k === '' ? path === '' : path === k || path.indexOf(k + '/') === 0 || (k === 'admin' && path === 'admin')) : navActive(path, k);
        if (el.classList.contains('side-item') && k === 'admin') on = path === 'admin';
        el.classList.toggle('on', on);
      });
    }
  };

  // ---------------------------------------------------------------
  // 示範登入
  // ---------------------------------------------------------------
  async function demoLogin() {
    var users = await api('auth.demoUsers');
    document.body.classList.add('bare');
    document.getElementById('main').innerHTML = String(html`
      <section class="login">
        <div class="login-logo">力</div>
        <h1>青埔力璞棧 社區平台</h1>
        <p class="muted">示範模式：請選一個身分體驗。正式上線後，住戶是用 LINE 直接登入，不會看到這個畫面。</p>
        <div class="card list">${users.map(function (u) {
          return html`<button class="row" data-act="demo-login" data-id="${u.id}"><span class="avatar">${u.name.slice(0, 1)}</span><div class="row-main"><b>${u.name}</b><small>${u.role_name}${u.unit_code ? '・' + u.unit_code : u.role_name === '住戶' ? '・尚未綁定戶號（可體驗綁定流程）' : ''}</small></div><span class="chev">›</span></button>`;
        })}</div>
        <p class="footnote">所有姓名、戶號、電話、帳號都是虛構的示範資料。</p>
      </section>`);
  }
  L.act('demo-login', async function (el) {
    var r = await api('auth.demo', { userId: el.dataset.id });
    L.setToken(r.token);
    document.body.classList.remove('bare');
    await window.LipuApp.loadMe();
    location.hash = '#/';
    L.refresh();
  });

  function fatal(msg) {
    document.body.classList.add('bare');
    document.getElementById('main').innerHTML = String(html`<div class="empty"><div class="empty-icon">⚠️</div><p>${msg}</p><button class="btn" data-act="reload">重新整理</button></div>`);
  }

  // LINE 通知的連結是 ?p=路徑，轉成畫面路由
  // 只拿掉 p，保留 LINE 登入回來時帶的其他參數（code、state…），否則 LIFF 會登入失敗
  function takeDeepLink() {
    var u = new URL(location.href);
    var p = u.searchParams.get('p');
    if (p) {
      u.searchParams.delete('p');
      u.hash = '#/' + p;
      history.replaceState(null, '', u.toString());
    }
  }

  // 用 LIFF 的 ID token 換平台的登入；ID token 過期時重新走一次 LINE 登入（最多一次，避免無限循環）
  async function lineLogin() {
    try {
      var r = await api('auth.line', { idToken: liff.getIDToken() });
      L.setToken(r.token);
      sessionStorage.removeItem('lipu_relogin');
      return true;
    } catch (e) {
      if (!sessionStorage.getItem('lipu_relogin')) {
        sessionStorage.setItem('lipu_relogin', '1');
        liff.logout();
        liff.login({ redirectUri: location.href });
        return false;
      }
      sessionStorage.removeItem('lipu_relogin');
      throw e;
    }
  }

  async function boot() {
    takeDeepLink();
    try {
      if (CFG.liffId) {
        await L.loadScript('https://static.line-scdn.net/liff/edge/2/sdk.js');
        await liff.init({ liffId: CFG.liffId });
        takeDeepLink();
        if (!liff.isLoggedIn()) { liff.login({ redirectUri: location.href }); return; }
        L.state.liff = true;
        if (!L.state.token && !(await lineLogin())) return;
      } else if (!L.state.token) {
        if (CFG.demo) return demoLogin();
        return fatal('這個平台需要從 LINE 開啟。請加入社區 LINE 官方帳號，輸入「選單」。');
      }
      try {
        await window.LipuApp.loadMe();
      } catch (e) {
        if (e.code !== 'AUTH') throw e;
        L.setToken('');
        if (L.state.liff) {
          if (!(await lineLogin())) return;
          await window.LipuApp.loadMe();
        } else if (CFG.demo) return demoLogin();
        else return fatal('登入已過期，請從 LINE 重新開啟。');
      }
      L.refresh();
    } catch (e) {
      console.error(e);
      fatal(e.message || '啟動失敗');
    }
  }

  boot();
})();
