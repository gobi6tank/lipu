/* 住戶端畫面（委員與物業人員也看得到，並在部分畫面多出管理按鈕） */
(function () {
  'use strict';
  var html = L.html, raw = L.raw, api = L.api;
  var MEMBER = 1, STAFF = 2, COMMITTEE = 3;

  var SERVICES = [
    { k: 'pkg', icon: '📦', l: '包裹與寄放', badge: 'pkg' },
    { k: 'case', icon: '🛠', l: '報修與反映' },
    { k: 'book', icon: '📅', l: '公設預約' },
    { k: 'ann', icon: '📢', l: '社區公告', badge: 'ann' },
    { k: 'vote', icon: '🗳', l: '表決與問卷', badge: 'vote' },
    { k: 'bill', icon: '💰', l: '管理費', badge: 'bill' },
    { k: 'fd', icon: '🚪', l: '訪客與交辦' },
    { k: 'fin', icon: '📊', l: '財務公開' },
    { k: 'mtg', icon: '📝', l: '會議紀錄' },
    { k: 'docs', icon: '📁', l: '文件下載' },
    { k: 'contacts', icon: '☎️', l: '常用電話' }
  ];
  var CASE_TONE = { new: 'warn', doing: 'info', waiting: 'info', done: 'ok', closed: 'muted', rejected: 'muted' };
  var BOOK_STATUS = { pending: ['待審核', 'warn'], approved: ['已預約', 'ok'], cancelled: ['已取消', 'muted'], rejected: ['未核准', 'danger'], blocked: ['暫停開放', 'muted'] };
  var PKG_STATUS = { waiting: ['待領取', 'warn'], picked: ['已領取', 'muted'], expected: ['待交給管理室', 'info'], cancelled: ['已取消', 'muted'], returned: ['已退回', 'muted'] };

  function me() { return L.state.me.user; }
  function lists() { return L.state.me.lists; }

  // ===================================================================
  // 首頁
  // ===================================================================
  L.route('', async function () {
    var u = me();
    var d = await api('home');
    L.state.badges = d.badges || {};
    window.LipuApp.updateBadges();
    var tiles = SERVICES.slice(0, 7).concat([{ k: 'services', icon: '⋯', l: '全部服務' }]);
    var s = d.staff;
    return html`
      <section class="hello">
        <div>
          <p class="hello-sub">${L.state.me.settings.community_name}</p>
          <h1>${greet()}，${u.name}</h1>
          <p class="hello-meta">${u.unit_code ? '🏠 ' + u.unit_code : ''}${u.title ? '　' + u.title : u.role !== 'resident' ? '　' + u.role_name : ''}</p>
        </div>
      </section>
      ${L.rank() === 0 ? html`<a class="banner warn" data-go="me"><b>還差一步：綁定戶號</b><span>綁定後才能收包裹通知、報修、預約公設。綁定碼在管委會發給各戶的通知單上。</span></a>` : ''}
      ${u.status === 'pending' && u.unit_id ? html`<div class="banner info"><b>綁定申請審核中</b><span>管理室確認後即可使用全部功能。</span></div>` : ''}
      ${d.badges && d.badges.bill ? html`<a class="banner warn" data-go="bill"><b>管理費尚未繳納 ${d.badges.bill} 期，共 ${L.money(d.unpaidTotal)}</b><span>點這裡查看繳費方式</span></a>` : ''}

      <nav class="grid-tiles" aria-label="服務">
        ${tiles.map(function (t) {
          var n = t.badge && d.badges ? d.badges[t.badge] : 0;
          return html`<button class="tile" data-go="${t.k}"><span class="tile-icon">${t.icon}</span><span>${t.l}</span>${n ? html`<b class="badge">${n}</b>` : ''}</button>`;
        })}
      </nav>

      ${s ? html`<section class="card">
        <div class="card-head"><h2>今日工作</h2><button class="link" data-go="admin">工作台 ›</button></div>
        <div class="kpis">
          ${kpi('新報修', s.newCases, 'admin/cases', s.newCases ? 'warn' : '')}
          ${kpi('待領包裹', s.packagesWaiting, 'admin/pkg')}
          ${kpi('待審預約', s.bookingsPending, 'admin/bookings', s.bookingsPending ? 'warn' : '')}
          ${kpi('今日訪客／交辦', s.visitorsToday, 'admin/fd')}
          ${kpi('待確認繳費', s.billsReported, 'admin/bills', s.billsReported ? 'warn' : '')}
          ${kpi('保養將到期', s.maintenanceDue, 'admin/mt', s.maintenanceDue ? 'warn' : '')}
          ${s.resolutionsOpen !== undefined ? kpi('執行中決議', s.resolutionsOpen, 'admin/res') : ''}
          ${s.pendingUsers ? kpi('待審住戶', s.pendingUsers, 'admin/users', 'warn') : ''}
        </div>
      </section>` : ''}

      ${d.packages && d.packages.length ? html`<section class="card">
        <div class="card-head"><h2>📦 待領包裹</h2><button class="link" data-go="pkg">全部 ›</button></div>
        ${d.packages.map(pkgRow)}
      </section>` : ''}

      ${d.votes && d.votes.length ? html`<section class="card">
        <div class="card-head"><h2>🗳 等你投票</h2></div>
        ${d.votes.map(function (v) { return html`<button class="row" data-go="vote/${v.id}"><div class="row-main"><b>${v.title}</b><small>${v.audience === 'committee' ? '委員會表決' : '住戶意見調查'}${v.deadline ? '・截止 ' + L.fmtLocal(v.deadline) : ''}</small></div><span class="chev">›</span></button>`; })}
      </section>` : ''}

      ${d.announcements && d.announcements.length ? html`<section class="card">
        <div class="card-head"><h2>📢 最新公告</h2><button class="link" data-go="ann">全部 ›</button></div>
        ${d.announcements.map(annRow)}
      </section>` : ''}

      ${d.bookings && d.bookings.length ? html`<section class="card">
        <div class="card-head"><h2>📅 我的預約</h2><button class="link" data-go="book">預約 ›</button></div>
        ${d.bookings.map(bookingRow)}
      </section>` : ''}

      ${d.cases && d.cases.length ? html`<section class="card">
        <div class="card-head"><h2>🛠 我的報修</h2><button class="link" data-go="case">全部 ›</button></div>
        ${d.cases.map(caseRow)}
      </section>` : ''}
    `;
  });

  function greet() {
    var h = new Date(Date.now() + 8 * 3600e3).getUTCHours();
    return h < 5 ? '夜深了' : h < 11 ? '早安' : h < 14 ? '午安' : h < 18 ? '午安' : '晚安';
  }
  function kpi(label, n, go, tone) {
    return html`<button class="kpi ${tone || ''}" data-go="${go}"><b>${n || 0}</b><span>${label}</span></button>`;
  }

  L.route('services', async function () {
    var b = L.state.badges || {};
    return html`${L.pageHead('全部服務', { back: false })}
      <nav class="grid-tiles big">${SERVICES.map(function (t) {
        var n = t.badge ? b[t.badge] : 0;
        return html`<button class="tile" data-go="${t.k}"><span class="tile-icon">${t.icon}</span><span>${t.l}</span>${n ? html`<b class="badge">${n}</b>` : ''}</button>`;
      })}</nav>
      ${L.isStaff() ? html`<button class="btn block primary" data-go="admin">進入管理工作台</button>` : ''}`;
  });

  // ===================================================================
  // 公告
  // ===================================================================
  function annRow(a) {
    var tone = a.category === '重要通知' || a.category === '停水停電' ? 'danger' : a.category === '活動' ? 'ok' : '';
    return html`<button class="row ${a.read ? '' : 'unread'}" data-go="ann/${a.id}">
      <div class="row-main"><b>${a.pinned ? '📌 ' : ''}${a.title}</b>
      <small>${L.badge(a.category, tone)}${a.audience === 'committee' ? L.badge('委員限定', 'info') : ''}${a.rsvp ? L.badge('開放報名', 'ok') : ''} ${L.fmtTime(a.created_at)}</small></div>
      <span class="chev">›</span></button>`;
  }

  L.route('ann', async function () {
    var list = await api('ann.list');
    var q = L.query(), cat = q.c || '';
    var cats = lists().annCategories.filter(function (c) { return list.some(function (a) { return a.category === c; }); });
    var shown = cat ? list.filter(function (a) { return a.category === cat; }) : list;
    return html`${L.pageHead('社區公告', { back: false, actions: L.isStaff() ? html`<button class="btn small primary" data-go="ann/edit/new">＋ 發布</button>` : '' })}
      <div class="chips scroll">${[''].concat(cats).map(function (c) { return html`<button class="chip-btn ${c === cat ? 'on' : ''}" data-go="ann${c ? '?c=' + encodeURIComponent(c) : ''}">${c || '全部'}</button>`; })}</div>
      <section class="card list">${shown.length ? shown.map(annRow) : L.empty('目前沒有公告')}</section>`;
  }, { level: MEMBER });

  L.route('ann/edit/:id', async function (p) {
    var a = p.id === 'new' ? { category: '一般公告', audience: 'all' } : await api('ann.get', { id: p.id });
    var cats = lists().annCategories;
    return html`${L.pageHead(p.id === 'new' ? '發布公告' : '修改公告')}
      <form class="card form" data-submit="ann-save">
        <input type="hidden" name="id" value="${p.id === 'new' ? '' : p.id}">
        ${L.fields([
          { k: 'title', label: '標題', required: true, full: true },
          { k: 'category', label: '類別', type: 'chips', options: cats, full: true },
          { k: 'body', label: '內容', type: 'textarea', rows: 10, required: true },
          { k: 'audience', label: '對象', type: 'select', options: [{ v: 'all', l: '全體住戶' }].concat(L.isCommittee() ? [{ v: 'committee', l: '僅委員' }] : []) },
          { k: 'rsvp_limit', label: '報名名額（開放報名時）', type: 'number', min: 0, placeholder: '不限' }
        ], a)}
        <div class="checks">
          ${L.field({ k: 'pinned', label: '置頂', type: 'checkbox' }, a.pinned)}
          ${L.field({ k: 'rsvp', label: '開放報名（活動）', type: 'checkbox', hint: '住戶以戶為單位填寫人數' }, a.rsvp)}
          ${p.id === 'new' ? L.field({ k: 'push', label: '推播到 LINE 群組', type: 'checkbox', hint: '住戶群組需在系統設定開啟；推播依群組人數計入每月訊息則數' }, false) : ''}
        </div>
        <button class="btn primary block" type="submit">${p.id === 'new' ? '發布' : '儲存'}</button>
      </form>`;
  }, { level: STAFF });
  L.submit('ann-save', async function (d) {
    var r = await api('ann.save', d);
    L.toast('已儲存');
    L.go('ann/' + r.id);
  });

  L.route('ann/:id', async function (p) {
    var a = await api('ann.get', { id: p.id });
    var s = a.stats;
    return html`${L.pageHead('公告', { actions: L.isStaff() ? html`<button class="btn small" data-go="ann/edit/${a.id}">修改</button>` : '' })}
      <article class="card article">
        <div class="tags">${L.badge(a.category, a.category === '重要通知' || a.category === '停水停電' ? 'danger' : '')}${a.audience === 'committee' ? L.badge('委員限定', 'info') : ''}${a.pinned ? L.badge('置頂') : ''}</div>
        <h1>${a.title}</h1>
        <p class="meta">${a.author}・${L.fmtTime(a.created_at)}${a.updated_at && a.updated_at !== a.created_at ? '（已修改）' : ''}</p>
        <div class="prose">${L.nl(a.body)}</div>
      </article>
      ${a.rsvp ? html`<section class="card">
        <div class="card-head"><h2>報名</h2><span class="muted">已報名 ${a.rsvp_total} 人${a.rsvp_limit ? ' / 名額 ' + a.rsvp_limit : ''}</span></div>
        ${me().unit_id ? html`<form class="form inline-form" data-submit="ann-rsvp">
          <input type="hidden" name="id" value="${a.id}">
          ${L.fields([{ k: 'count', label: '人數', type: 'number', min: 1, max: 20, required: true }, { k: 'note', label: '備註', placeholder: '例：一位素食' }], a.my_rsvp || { count: 1 })}
          <div class="row-btns">${a.my_rsvp ? html`<button class="btn ghost" type="button" data-act="ann-rsvp-cancel" data-id="${a.id}">取消報名</button>` : ''}<button class="btn primary" type="submit">${a.my_rsvp ? '更新報名' : '我要報名'}</button></div>
        </form>` : html`<p class="muted">綁定戶號後才能報名。</p>`}
      </section>` : ''}
      ${L.state.liff && window.liff && liff.isApiAvailable && liff.isApiAvailable('shareTargetPicker') ? html`<button class="btn block" data-act="ann-share" data-id="${a.id}" data-title="${a.title}" data-body="${a.body.slice(0, 80)}">分享到 LINE 聊天室（不計訊息則數）</button>` : ''}
      ${s ? html`<section class="card">
        <div class="card-head"><h2>閱讀狀況（管理人員可見）</h2></div>
        <div class="meter"><div style="width:${Math.round(100 * s.units_read / Math.max(1, s.units_total))}%"></div></div>
        <p class="muted">${s.units_read} / ${s.units_total} 戶已讀（${s.reads} 人次）</p>
        ${s.rsvps ? html`<table class="table"><thead><tr><th>戶號</th><th>人數</th><th>備註</th></tr></thead><tbody>${s.rsvps.map(function (r) { return html`<tr><td>${r.unit}</td><td>${r.count}</td><td>${r.note}</td></tr>`; })}</tbody></table>` : ''}
        <button class="btn danger ghost small" data-act="ann-delete" data-id="${a.id}">刪除公告</button>
      </section>` : ''}`;
  }, { level: MEMBER });
  L.submit('ann-rsvp', async function (d) { await api('ann.rsvp', d); L.toast('已報名'); L.refresh(true); });
  L.act('ann-rsvp-cancel', async function (el) { if (!(await L.confirm('確定取消報名？'))) return; await api('ann.rsvp', { id: el.dataset.id, cancel: true }); L.toast('已取消'); L.refresh(true); });
  L.act('ann-delete', async function (el) { if (!(await L.confirm('刪除後無法復原，確定刪除？', '刪除', true))) return; await api('ann.delete', { id: el.dataset.id }); L.toast('已刪除'); L.go('ann'); });
  L.act('ann-share', async function (el) {
    var url = 'https://liff.line.me/' + L.CFG.liffId + '?p=' + encodeURIComponent('ann/' + el.dataset.id);
    await liff.shareTargetPicker([{
      type: 'flex', altText: el.dataset.title, contents: {
        type: 'bubble', size: 'kilo',
        body: { type: 'box', layout: 'vertical', spacing: 'sm', contents: [
          { type: 'text', text: '📢 ' + L.state.me.settings.community_name + ' 公告', size: 'xs', color: '#0E7C66' },
          { type: 'text', text: el.dataset.title, weight: 'bold', wrap: true },
          { type: 'text', text: el.dataset.body, size: 'sm', color: '#555555', wrap: true }] },
        footer: { type: 'box', layout: 'vertical', contents: [{ type: 'button', style: 'primary', color: '#0E7C66', height: 'sm', action: { type: 'uri', label: '查看公告', uri: url } }] }
      }
    }]);
  });

  // ===================================================================
  // 報修與反映
  // ===================================================================
  function caseRow(c) {
    return html`<button class="row" data-go="case/${c.id}">
      ${c.photo ? html`<img class="row-thumb" src="${c.photo}" alt="" loading="lazy">` : html`<span class="row-icon">${c.priority === 'urgent' ? '🚨' : '🛠'}</span>`}
      <div class="row-main"><b>${c.title}</b>
      <small><span class="mono">${c.no}</span>・${c.category}${c.unit_code ? '・' + c.unit_code : ''}${c.internal ? '・內部' : ''}・${L.ago(c.updated_at)}</small></div>
      ${L.badge(c.status_name, CASE_TONE[c.status])}</button>`;
  }

  L.route('case', async function () {
    var tab = L.query().t || 'mine';
    var list = await api('case.list', { scope: tab });
    return html`${L.pageHead('報修與反映', { back: false, actions: html`<button class="btn small primary" data-go="case/new">＋ 我要報修</button>` })}
      ${L.tabs([{ k: 'mine', l: '我家的' }, { k: 'public', l: '社區公共報修進度' }], tab, 'case?t=')}
      ${tab === 'public' ? html`<p class="page-sub">公共區域的報修所有住戶都看得到處理進度（不顯示報修人），發現同樣問題就不必重複報修。</p>` : ''}
      <section class="card list">${list.length ? list.map(caseRow) : L.empty(tab === 'mine' ? '還沒有報修紀錄' : '目前沒有公共報修')}</section>`;
  }, { level: MEMBER });

  L.route('case/new', async function () {
    var cats = lists().caseCategories;
    return html`${L.pageHead('我要報修／反映')}
      <form class="card form" data-submit="case-create">
        ${L.fields([
          { k: 'category', label: '類別', type: 'chips', options: cats.map(function (c) { return c.key; }), required: true, full: true },
          { k: 'title', label: '問題摘要', required: true, placeholder: '例：B1 停車場燈管不亮', full: true },
          { k: 'location', label: '地點', placeholder: '例：B 棟 B1 車道', full: true },
          { k: 'body', label: '詳細說明', type: 'textarea', placeholder: '發生時間、狀況…' },
          { k: 'photos', label: '照片（最多 4 張）', type: 'photos', max: 4 }
        ], {})}
        <div class="checks">
          ${L.field({ k: 'priority', label: '緊急（影響安全或大範圍住戶）', type: 'checkbox' }, false)}
          ${L.isStaff() ? L.field({ k: 'internal', label: '內部待辦（住戶看不到）', type: 'checkbox' }, false) : ''}
        </div>
        <p class="hint">「公共設施、環境清潔、停車場、門禁與安全」的處理進度會公開給全體住戶參考（不顯示報修人）；「噪音與鄰里、建議與意見」只有您與管委會看得到。</p>
        <button class="btn primary block" type="submit">送出</button>
      </form>`;
  }, { level: MEMBER });
  L.submit('case-create', async function (d) {
    d.priority = d.priority ? 'urgent' : 'normal';
    var r = await api('case.create', d);
    L.toast('已送出，案號 ' + r.no);
    L.go('case/' + r.id);
  });

  L.route('case/:id', async function (p) {
    var c = await api('case.get', { id: p.id });
    var staffUsers = L.isStaff() ? await staffList() : [];
    var steps = ['new', 'doing', 'done', 'closed'];
    var at = c.status === 'waiting' ? 1 : c.status === 'rejected' ? -1 : steps.indexOf(c.status);
    return html`${L.pageHead('案件 ' + c.no)}
      <article class="card article">
        <div class="tags">${L.badge(c.status_name, CASE_TONE[c.status])}${L.badge(c.category)}${c.priority === 'urgent' ? L.badge('緊急', 'danger') : ''}${c.internal ? L.badge('內部待辦', 'info') : ''}</div>
        <h1>${c.title}</h1>
        <dl class="dl">
          ${c.location ? html`<dt>地點</dt><dd>${c.location}</dd>` : ''}
          ${c.reporter ? html`<dt>提報</dt><dd>${c.reporter}${c.unit_code ? '（' + c.unit_code + '）' : ''}</dd>` : ''}
          <dt>時間</dt><dd>${L.fmtTime(c.created_at)}</dd>
          ${c.assignee ? html`<dt>負責</dt><dd>${c.assignee}</dd>` : ''}
          ${c.due_date ? html`<dt>預計完成</dt><dd>${L.fmtDay(c.due_date)}</dd>` : ''}
        </dl>
        ${c.body ? html`<div class="prose">${L.nl(c.body)}</div>` : ''}
        ${L.photosView(c.photos)}
        ${at >= 0 ? html`<ol class="stepper">${['待處理', '處理中', '已完成', '已結案'].map(function (s, i) { return html`<li class="${i <= at ? 'on' : ''}">${s}</li>`; })}</ol>` : ''}
      </article>

      ${c.mine && c.status === 'done' ? html`<form class="card form" data-submit="case-rate">
        <div class="card-head"><h2>問題解決了嗎？請給個評分</h2></div>
        <input type="hidden" name="id" value="${c.id}">
        <div class="stars">${[5, 4, 3, 2, 1].map(function (n) { return html`<input type="radio" name="rating" value="${n}" id="star${n}" required><label for="star${n}" title="${n} 顆星">★</label>`; })}</div>
        ${L.fields([{ k: 'note', label: '想說的話（選填）', type: 'textarea', rows: 2 }])}
        <button class="btn primary block" type="submit">確認完成</button>
      </form>` : ''}
      ${c.rating ? html`<section class="card"><p>住戶評分：<span class="stars-view">${'★'.repeat(c.rating)}${'☆'.repeat(5 - c.rating)}</span></p>${c.rating_note ? html`<p class="muted">${c.rating_note}</p>` : ''}</section>` : ''}

      ${L.isStaff() ? html`<form class="card form staff-panel" data-submit="case-update">
        <div class="card-head"><h2>處理（管理人員）</h2></div>
        <input type="hidden" name="id" value="${c.id}">
        ${L.fields([
          { k: 'status', label: '狀態', type: 'select', options: Object.keys(lists().caseStatus).map(function (k) { return { v: k, l: lists().caseStatus[k] }; }) },
          { k: 'assignee_id', label: '負責人', type: 'select', options: [{ v: '', l: '（未指派）' }].concat(staffUsers.map(function (u) { return { v: u.id, l: u.display }; })) },
          { k: 'assignee', label: '委外廠商', placeholder: '例：青禾電梯工程' },
          { k: 'due_date', label: '預計完成日', type: 'date' },
          { k: 'priority', label: '優先', type: 'select', options: [{ v: 'normal', l: '一般' }, { v: 'urgent', l: '緊急' }] },
          { k: 'note', label: '處理說明（住戶看得到，狀態改變時會通知報修人）', type: 'textarea', rows: 3 },
          { k: 'photos', label: '處理照片', type: 'photos', max: 4 }
        ], { status: c.status, assignee_id: c.assignee_id, assignee: c.assignee_id ? '' : c.assignee, due_date: c.due_date, priority: c.priority })}
        <button class="btn primary block" type="submit">更新</button>
      </form>` : ''}

      <section class="card">
        <div class="card-head"><h2>處理紀錄</h2></div>
        <ol class="timeline">${c.logs.map(function (l) {
          return html`<li class="${l.public ? '' : 'internal'}"><div class="tl-head"><b>${l.who}</b><small>${L.fmtTime(l.created_at)}${l.public ? '' : '・內部備註'}</small></div>${l.body ? html`<p>${L.nl(l.body)}</p>` : ''}${L.photosView(l.photos)}</li>`;
        })}</ol>
        ${c.mine || L.isStaff() ? html`<form class="form" data-submit="case-comment">
          <input type="hidden" name="id" value="${c.id}">
          ${L.fields([{ k: 'body', label: L.isStaff() ? '回覆或備註' : '補充說明', type: 'textarea', rows: 2 }, { k: 'photos', label: '照片', type: 'photos', max: 4 }])}
          ${L.isStaff() ? L.field({ k: 'internal', label: '內部備註（住戶看不到）', type: 'checkbox' }, false) : ''}
          <button class="btn block" type="submit">送出</button>
        </form>` : ''}
      </section>`;
  }, { level: MEMBER });

  async function staffList() {
    if (!L.state.cache.staff) L.state.cache.staff = await api('user.list', { role: 'staffs' });
    return L.state.cache.staff;
  }
  L.submit('case-update', async function (d) { await api('case.update', d); L.toast('已更新'); L.refresh(true); });
  L.submit('case-comment', async function (d) { await api('case.comment', d); L.toast('已送出'); L.refresh(true); });
  L.submit('case-rate', async function (d) { await api('case.rate', d); L.toast('謝謝您的回饋'); L.refresh(true); });

  // ===================================================================
  // 公設預約
  // ===================================================================
  function bookingRow(b) {
    var st = BOOK_STATUS[b.status] || [b.status, ''];
    var canCancel = (b.status === 'pending' || b.status === 'approved') && b.date >= L.today();
    return html`<div class="row"><span class="row-icon">📅</span><div class="row-main"><b>${b.facility}</b>
      <small>${L.fmtDay(b.date)} ${b.start}–${b.end}${b.people > 1 ? '・' + b.people + ' 人' : ''}${b.review_note ? '・' + b.review_note : ''}</small></div>
      ${L.badge(st[0], st[1])}${canCancel ? html`<button class="btn small ghost" data-act="book-cancel" data-id="${b.id}">取消</button>` : ''}</div>`;
  }

  L.route('book', async function () {
    var r = await Promise.all([api('fac.list'), api('book.mine')]);
    var facs = r[0].filter(function (f) { return f.active; }), mine = r[1];
    var upcoming = mine.filter(function (b) { return b.date >= L.today() && (b.status === 'pending' || b.status === 'approved'); });
    return html`${L.pageHead('公設預約', { back: false })}
      <div class="fac-grid">${facs.map(function (f) {
        return html`<button class="fac" data-go="book/${f.id}"><b>${f.name}</b><small>${f.location}</small>
          <small>${f.open_time}–${f.close_time}・每格 ${f.slot_minutes} 分鐘${f.capacity > 1 ? '・每時段 ' + f.capacity + ' 人' : ''}</small>
          <span class="tags">${f.need_approval ? L.badge('需審核', 'warn') : L.badge('即時預約', 'ok')}${f.fee ? L.badge('使用費 ' + L.money(f.fee)) : ''}${f.max_per_week ? L.badge('每週 ' + f.max_per_week + ' 次') : ''}</span></button>`;
      })}</div>
      <section class="card"><div class="card-head"><h2>我的預約</h2></div>
        ${upcoming.length ? upcoming.map(bookingRow) : html`<p class="muted">目前沒有預約。</p>`}
        ${mine.length > upcoming.length ? html`<details><summary>過去與已取消的預約</summary>${mine.filter(function (b) { return upcoming.indexOf(b) < 0; }).map(bookingRow)}</details>` : ''}
      </section>`;
  }, { level: MEMBER });

  L.route('book/:id', async function (p) {
    var date = L.query().d || L.today();
    var r = await api('book.slots', { facility_id: p.id, date: date });
    var f = r.facility;
    var days = [];
    for (var i = 0; i <= Math.min(f.max_days_ahead || 14, 30); i++) days.push(L.addDays(L.today(), i));
    return html`${L.pageHead(f.name, { sub: f.description })}
      <div class="chips scroll days">${days.map(function (d) {
        return html`<button class="day ${d === date ? 'on' : ''}" data-go="book/${f.id}?d=${d}"><small>${L.fmtDay(d).replace(/^\d+\/\d+/, '').replace(/[（）]/g, '')}</small><b>${Number(d.slice(8))}</b><small>${Number(d.slice(5, 7))}月</small></button>`;
      })}</div>
      <section class="card">
        <div class="card-head"><h2>${L.fmtDay(date)}</h2><span class="muted">${f.need_approval ? '送出後需管理室審核' : '送出即完成預約'}</span></div>
        ${r.too_far ? html`<p class="muted">最多只能預約 ${f.max_days_ahead} 天內的時段。</p>` : html`<div class="slots">${r.slots.map(function (s) {
          var cls = s.mine ? 'mine' : s.blocked ? 'blocked' : s.past || s.full ? 'off' : 'free';
          var label = s.mine ? (s.mine.status === 'pending' ? '待審核' : '我的預約') : s.blocked ? s.blocked : s.past ? '已過' : s.full ? '已滿' : f.capacity > 1 ? '剩 ' + (s.capacity - s.used) + ' 位' : '可預約';
          var attrs = s.mine ? raw(' data-act="book-cancel" data-id="' + L.esc(s.mine.id) + '"') : cls === 'free' ? raw(' data-act="book-slot" data-start="' + s.start + '" data-end="' + s.end + '" data-left="' + (s.capacity - s.used) + '"') : raw(' disabled');
          return html`<button class="slot ${cls}"${attrs}><b>${s.start}–${s.end}</b><small>${label}</small>${s.who && s.who.length ? html`<small class="who">${s.who.join('、')}</small>` : ''}</button>`;
        })}</div>`}
      </section>
      ${f.rules ? html`<section class="card"><div class="card-head"><h2>使用規則</h2></div><p class="prose">${L.nl(f.rules)}</p>
        ${f.fee ? html`<p class="muted">使用費 ${L.money(f.fee)}</p>` : ''}</section>` : ''}
      ${L.isStaff() ? html`<section class="card"><div class="card-head"><h2>暫停開放（管理人員）</h2></div>
        <form class="form" data-submit="book-block"><input type="hidden" name="facility_id" value="${f.id}">
          ${L.fields([{ k: 'date', label: '日期', type: 'date', value: date, required: true }, { k: 'start', label: '開始', type: 'time', value: f.open_time, required: true }, { k: 'end', label: '結束', type: 'time', value: f.close_time, required: true }, { k: 'note', label: '原因', placeholder: '例：設備維修', full: true }])}
          <button class="btn block" type="submit">設定暫停時段</button></form></section>` : ''}`;
  }, { level: MEMBER });

  L.act('book-slot', async function (el) {
    var p = L.currentPath().split('/')[1], date = L.query().d || L.today();
    var left = Number(el.dataset.left);
    L.modal('確認預約', html`<form class="form" data-submit="book-create">
      <input type="hidden" name="facility_id" value="${p}"><input type="hidden" name="date" value="${date}"><input type="hidden" name="start" value="${el.dataset.start}">
      <p class="confirm-text">${L.fmtDay(date)} ${el.dataset.start}–${el.dataset.end}</p>
      ${L.fields([left > 1 ? { k: 'people', label: '人數', type: 'number', min: 1, max: left, value: 1, required: true } : null, { k: 'note', label: '備註（選填）', full: true }].filter(Boolean))}
      <button class="btn primary block" type="submit">確認預約</button></form>`);
  });
  L.submit('book-create', async function (d) {
    var r = await api('book.create', d);
    L.closeModal();
    L.toast(r.status === 'pending' ? '已送出，等待審核' : '預約成功');
    L.refresh(true);
  });
  L.act('book-cancel', async function (el) {
    if (!(await L.confirm('確定取消這個預約？'))) return;
    await api('book.cancel', { id: el.dataset.id });
    L.toast('已取消');
    L.refresh(true);
  });
  L.submit('book-block', async function (d) { await api('book.block', d); L.toast('已設定'); L.refresh(true); });

  // ===================================================================
  // 包裹與寄放
  // ===================================================================
  function pkgRow(x) {
    var st = PKG_STATUS[x.status] || [x.status, ''];
    var icon = x.kind === '冷藏' ? '🧊' : x.kind === '掛號信' ? '✉️' : x.kind === '寄放' ? '🤝' : x.kind === '大型' ? '📦' : '📦';
    var live = x.status === 'waiting' || x.status === 'expected';
    return html`<div class="row pkg ${live ? 'live' : ''}"><span class="row-icon">${icon}</span>
      <div class="row-main"><b>${x.direction === 'deposit' ? '寄放給 ' + x.recipient : (x.carrier || x.kind)}${x.kind !== '一般' && x.direction !== 'deposit' ? '・' + x.kind : ''}</b>
      <small>${x.recipient && x.direction !== 'deposit' ? x.recipient + '・' : ''}${x.shelf ? '放在 ' + x.shelf + '・' : ''}${L.fmtTime(x.created_at)}${x.picked_at ? '・' + L.fmtTime(x.picked_at) + ' 領取' : ''}${x.note ? '・' + x.note : ''}</small></div>
      ${live ? html`<div class="pick-code"><small>取件碼</small><b>${x.code}</b></div>` : L.badge(st[0], st[1])}
      ${x.direction === 'deposit' && x.status === 'expected' ? html`<button class="btn small ghost" data-act="pkg-cancel" data-id="${x.id}">取消</button>` : ''}</div>`;
  }

  L.route('pkg', async function () {
    var list = await api('pkg.mine');
    var waiting = list.filter(function (x) { return x.direction === 'in' && x.status === 'waiting'; });
    var deposits = list.filter(function (x) { return x.direction === 'deposit' && (x.status === 'expected' || x.status === 'waiting'); });
    var history = list.filter(function (x) { return waiting.indexOf(x) < 0 && deposits.indexOf(x) < 0; });
    return html`${L.pageHead('包裹與寄放', { back: false })}
      <section class="card"><div class="card-head"><h2>待領包裹</h2><span class="muted">${L.state.me.settings.office_hours}</span></div>
        ${waiting.length ? waiting.map(pkgRow) : html`<p class="muted">目前沒有待領包裹 👍</p>`}
        <p class="hint">到管理室出示取件碼即可領取，家人也能用同一組取件碼代領。</p>
      </section>
      <section class="card"><div class="card-head"><h2>寄放物品</h2><button class="btn small" data-act="pkg-deposit">＋ 登記寄放</button></div>
        <p class="hint">要把東西交給朋友或廠商？先登記，再把物品交給管理室，對方憑取件碼領取。</p>
        ${deposits.map(pkgRow)}
      </section>
      ${history.length ? html`<section class="card"><details><summary>領取紀錄（${history.length}）</summary>${history.map(pkgRow)}</details></section>` : ''}`;
  }, { level: MEMBER });
  L.act('pkg-deposit', function () {
    L.modal('登記寄放', html`<form class="form" data-submit="pkg-deposit">
      ${L.fields([{ k: 'recipient', label: '領取人', required: true, placeholder: '例：王小姐（朋友）', full: true }, { k: 'note', label: '物品與說明', type: 'textarea', rows: 2, placeholder: '例：一袋書，晚上 8 點後來拿' }])}
      <button class="btn primary block" type="submit">登記，產生取件碼</button></form>`);
  });
  L.submit('pkg-deposit', async function (d) {
    var r = await api('pkg.deposit', d);
    L.closeModal();
    L.modal('寄放已登記', html`<p class="confirm-text">請把物品交給管理室，並把取件碼告訴領取人：</p><div class="big-code">${r.code}</div><button class="btn primary block" data-act="close-modal">好</button>`, { noFocus: true });
    L.refresh(true);
  });
  L.act('pkg-cancel', async function (el) { if (!(await L.confirm('取消這筆寄放登記？'))) return; await api('pkg.cancel', { id: el.dataset.id }); L.refresh(true); });

  // ===================================================================
  // 訪客與交辦管理室
  // ===================================================================
  L.route('fd', async function () {
    var list = await api('fd.mine');
    return html`${L.pageHead('訪客與交辦', { back: false, sub: '事先登記訪客或交代管理室幫忙的事，管理室當天會看到。' })}
      <form class="card form" data-submit="fd-create">
        ${L.fields([
          { k: 'kind', label: '類型', type: 'chips', options: [{ v: 'visitor', l: '訪客預約' }, { v: 'instruction', l: '交辦管理室' }], value: 'visitor', full: true },
          { k: 'date', label: '日期', type: 'date', value: L.today(), min: L.today(), required: true },
          { k: 'name', label: '訪客稱呼', placeholder: '例：張媽媽' },
          { k: 'plate', label: '車牌（開車才填）', placeholder: 'ABC-1234' },
          { k: 'note', label: '說明', type: 'textarea', rows: 2, placeholder: '例：下午 2 點清潔阿姨會來，請讓她上樓' }
        ])}
        <button class="btn primary block" type="submit">送出登記</button>
      </form>
      <section class="card"><div class="card-head"><h2>我的登記</h2></div>
        ${list.length ? list.map(function (f) {
          var st = f.status === 'expected' ? ['待處理', 'warn'] : f.status === 'done' ? [f.kind === 'visitor' ? '已到訪' : '已處理', 'ok'] : ['已取消', 'muted'];
          return html`<div class="row"><span class="row-icon">${f.kind === 'visitor' ? '🚶' : '📝'}</span><div class="row-main"><b>${f.kind === 'visitor' ? f.name : f.note}</b>
            <small>${L.fmtDay(f.date)}${f.plate ? '・' + f.plate : ''}${f.kind === 'visitor' && f.note ? '・' + f.note : ''}</small></div>${L.badge(st[0], st[1])}
            ${f.status === 'expected' ? html`<button class="btn small ghost" data-act="fd-cancel" data-id="${f.id}">取消</button>` : ''}</div>`;
        }) : html`<p class="muted">沒有登記紀錄。</p>`}
      </section>`;
  }, { level: MEMBER });
  L.submit('fd-create', async function (d) { await api('fd.create', d); L.toast('已登記'); L.refresh(); });
  L.act('fd-cancel', async function (el) { await api('fd.cancel', { id: el.dataset.id }); L.refresh(true); });

  // ===================================================================
  // 表決與問卷
  // ===================================================================
  L.route('vote', async function () {
    var list = await api('vote.list');
    var open = list.filter(function (v) { return v.open; }), closed = list.filter(function (v) { return !v.open; });
    var row = function (v) {
      return html`<button class="row" data-go="vote/${v.id}"><span class="row-icon">${v.audience === 'committee' ? '⚖️' : '🗳'}</span>
        <div class="row-main"><b>${v.title}</b><small>${v.audience === 'committee' ? '委員會表決' : '住戶意見調查'}${v.method === 'unit' ? '（一戶一票）' : ''}・已投 ${v.ballots} 票${v.deadline ? '・截止 ' + L.fmtLocal(v.deadline) : ''}</small></div>
        ${v.open ? (v.voted ? L.badge('已投票', 'ok') : v.can_vote ? L.badge('待投票', 'warn') : L.badge('進行中')) : L.badge('已結束', 'muted')}</button>`;
    };
    return html`${L.pageHead('表決與問卷', { back: false, actions: L.isCommittee() ? html`<button class="btn small primary" data-go="vote/edit/new">＋ 發起</button>` : '' })}
      <section class="card list"><div class="card-head"><h2>進行中</h2></div>${open.length ? open.map(row) : html`<p class="muted">目前沒有進行中的表決。</p>`}</section>
      ${closed.length ? html`<section class="card list"><div class="card-head"><h2>已結束</h2></div>${closed.map(row)}</section>` : ''}`;
  }, { level: MEMBER });

  L.route('vote/edit/:id', async function (p) {
    var v = p.id === 'new' ? { audience: 'committee', options: ['同意', '不同意'], method: 'unit' } : await api('vote.get', { id: p.id });
    var meetings = await api('mtg.list');
    return html`${L.pageHead(p.id === 'new' ? '發起表決' : '修改表決')}
      <form class="card form" data-submit="vote-save"><input type="hidden" name="id" value="${p.id === 'new' ? '' : p.id}">
        ${L.fields([
          { k: 'audience', label: '對象', type: 'chips', options: [{ v: 'committee', l: '委員會表決' }, { v: 'residents', l: '住戶意見調查' }], full: true },
          { k: 'title', label: '表決事項', required: true, full: true },
          { k: 'description', label: '說明', type: 'textarea', rows: 5 },
          { k: 'options', label: '選項（一行一個）', type: 'textarea', rows: 4, required: true },
          { k: 'deadline', label: '截止時間', type: 'datetime-local' },
          { k: 'quorum', label: '最低投票數（選填）', type: 'number', min: 0 },
          { k: 'method', label: '住戶調查計票方式', type: 'select', options: [{ v: 'unit', l: '一戶一票' }, { v: 'person', l: '一人一票' }] },
          { k: 'meeting_id', label: '關聯會議（選填）', type: 'select', options: [{ v: '', l: '（無）' }].concat(meetings.map(function (m) { return { v: m.id, l: m.title }; })) }
        ], { audience: v.audience, title: v.title, description: v.description, options: (v.options || []).join('\n'), deadline: v.deadline, quorum: v.quorum, method: v.method, meeting_id: v.meeting_id })}
        <div class="checks">${L.field({ k: 'anonymous', label: '不記名（委員也看不到誰投什麼）', type: 'checkbox' }, v.anonymous)}
          ${p.id === 'new' ? L.field({ k: 'push', label: '住戶調查推播到住戶群組', type: 'checkbox', hint: '依群組人數計入每月訊息則數；委員會表決固定通知管委會群組' }, false) : ''}</div>
        <p class="hint">法定的區分所有權人會議表決仍須依公寓大廈管理條例與規約辦理；這裡的住戶意見調查僅供參考。</p>
        <button class="btn primary block" type="submit">${p.id === 'new' ? '發起' : '儲存'}</button></form>`;
  }, { level: COMMITTEE });
  L.submit('vote-save', async function (d) { var r = await api('vote.save', d); L.toast('已儲存'); L.go('vote/' + r.id); });

  L.route('vote/:id', async function (p) {
    var v = await api('vote.get', { id: p.id });
    var total = v.counts ? v.counts.reduce(function (s, n) { return s + n; }, 0) : 0;
    return html`${L.pageHead(v.audience === 'committee' ? '委員會表決' : '住戶意見調查', { actions: L.isCommittee() && v.ballots === 0 ? html`<button class="btn small" data-go="vote/edit/${v.id}">修改</button>` : '' })}
      <article class="card article">
        <div class="tags">${v.open ? L.badge('進行中', 'ok') : L.badge('已結束', 'muted')}${L.badge(v.method === 'unit' ? '一戶一票' : '一人一票')}${v.anonymous ? L.badge('不記名') : ''}</div>
        <h1>${v.title}</h1>
        <p class="meta">發起：${v.created_by}・${v.deadline ? '截止 ' + L.fmtLocal(v.deadline) : '未設截止時間'}</p>
        ${v.description ? html`<div class="prose">${L.nl(v.description)}</div>` : ''}
        ${v.meeting_id ? html`<button class="link" data-go="mtg/${v.meeting_id}">查看相關會議 ›</button>` : ''}
      </article>
      ${v.can_vote ? html`<form class="card form" data-submit="vote-cast"><input type="hidden" name="id" value="${v.id}">
        <div class="card-head"><h2>${v.my_choice !== null ? '您已投票，可在截止前更改' : '請投票'}</h2></div>
        <div class="options">${v.options.map(function (o, i) { return html`<label class="option"><input type="radio" name="choice" value="${i}"${v.my_choice === i ? raw(' checked') : ''} required><span>${o}</span></label>`; })}</div>
        <button class="btn primary block" type="submit">${v.my_choice !== null ? '更改投票' : '送出投票'}</button></form>`
        : v.my_choice !== null ? html`<section class="card"><p>您投給：<b>${v.options[v.my_choice]}</b></p></section>` : ''}
      ${v.counts ? html`<section class="card">
        <div class="card-head"><h2>${v.open ? '目前結果（委員可見）' : '結果'}</h2><span class="muted">${v.ballots} / ${v.eligible} ${v.method === 'unit' ? '戶' : '人'}${v.quorum ? '・最低 ' + v.quorum + ' 票' + (v.ballots >= v.quorum ? ' ✓' : '') : ''}</span></div>
        ${v.options.map(function (o, i) { var n = v.counts[i], pct = total ? Math.round(100 * n / total) : 0; return html`<div class="bar-row"><div class="bar-label"><span>${o}</span><b>${n} 票（${pct}%）</b></div><div class="meter"><div style="width:${pct}%"></div></div></div>`; })}
        ${v.detail ? html`<details><summary>投票明細</summary><table class="table"><tbody>${v.detail.map(function (d) { return html`<tr><td>${d.who}</td><td>${v.options[d.choice]}</td><td class="muted">${L.fmtTime(d.at)}</td></tr>`; })}</tbody></table></details>` : ''}
        ${v.result_note ? html`<div class="note"><b>結論：</b>${L.nl(v.result_note)}</div>` : ''}
      </section>` : html`<section class="card"><p class="muted">結果將在表決結束後公布。目前已有 ${v.ballots} ${v.method === 'unit' ? '戶' : '人'}投票。</p></section>`}
      ${L.isCommittee() && v.status === 'open' ? html`<form class="card form" data-submit="vote-close"><input type="hidden" name="id" value="${v.id}">
        ${L.fields([{ k: 'result_note', label: '結論（結束表決時填寫）', type: 'textarea', rows: 2 }])}
        <div class="row-btns">${v.ballots === 0 ? html`<button class="btn ghost danger" type="button" data-act="vote-delete" data-id="${v.id}">刪除</button>` : ''}<button class="btn" type="submit">結束表決</button></div></form>` : ''}`;
  }, { level: MEMBER });
  L.submit('vote-cast', async function (d) { await api('vote.cast', d); L.toast('已投票'); L.refresh(true); });
  L.submit('vote-close', async function (d) { if (!(await L.confirm('結束後就不能再投票，確定？'))) return; await api('vote.close', d); L.toast('已結束'); L.refresh(true); });
  L.act('vote-delete', async function (el) { if (!(await L.confirm('刪除這個表決？', '刪除', true))) return; await api('vote.delete', { id: el.dataset.id }); L.go('vote'); });

  // ===================================================================
  // 管理費
  // ===================================================================
  var BILL_STATUS = { unpaid: ['未繳', 'danger'], reported: ['已回報，待確認', 'warn'], paid: ['已入帳', 'ok'] };
  L.route('bill', async function () {
    var r = await api('bill.mine');
    var unit = await api('me.unit');
    return html`${L.pageHead('管理費', { back: false })}
      ${unit ? html`<section class="card"><dl class="dl"><dt>戶號</dt><dd>${unit.code}</dd>${unit.area ? html`<dt>坪數</dt><dd>${unit.area} 坪</dd>` : ''}<dt>每月</dt><dd>${L.money(unit.fee)}</dd>${unit.parking ? html`<dt>車位</dt><dd>${unit.parking}</dd>` : ''}</dl></section>` : ''}
      <section class="card"><div class="card-head"><h2>繳費方式</h2></div><p class="prose">${L.nl(r.payment_info)}</p></section>
      <section class="card list"><div class="card-head"><h2>繳費紀錄</h2></div>
        ${r.bills.length ? r.bills.map(function (b) {
          var st = BILL_STATUS[b.status];
          return html`<div class="row"><div class="row-main"><b>${b.period.replace('-', ' 年 ')} 月</b><small>${L.money(b.amount)}${b.paid_at ? '・' + L.fmtTime(b.paid_at) + ' ' + b.method : ''}${b.report_note ? '・' + b.report_note : ''}</small></div>
            ${L.badge(st[0], st[1])}${b.status === 'unpaid' ? html`<button class="btn small primary" data-act="bill-report" data-id="${b.id}" data-period="${b.period}" data-amount="${b.amount}">我已繳費</button>` : ''}</div>`;
        }) : html`<p class="muted">沒有帳單紀錄。</p>`}
      </section>`;
  }, { level: MEMBER });
  L.act('bill-report', function (el) {
    L.modal('回報已繳費', html`<form class="form" data-submit="bill-report"><input type="hidden" name="id" value="${el.dataset.id}">
      <p class="confirm-text">${el.dataset.period} 管理費 ${L.money(el.dataset.amount)}</p>
      ${L.fields([{ k: 'note', label: '繳費方式與日期', required: true, placeholder: '例：12/5 轉帳，帳號末五碼 12345', full: true }])}
      <p class="hint">管理室或財委核對入帳後，狀態會改為「已入帳」。</p>
      <button class="btn primary block" type="submit">送出</button></form>`);
  });
  L.submit('bill-report', async function (d) { await api('bill.report', d); L.closeModal(); L.toast('已回報'); L.refresh(true); });

  // ===================================================================
  // 財務公開
  // ===================================================================
  function reportView(s, open) {
    var maxE = Math.max.apply(null, s.expense.map(function (x) { return x.amount; }).concat([1]));
    return html`
      <div class="fin-sum">
        <div><small>收入</small><b class="pos">${L.money(s.total_income)}</b></div>
        <div><small>支出</small><b class="neg">${L.money(s.total_expense)}</b></div>
        <div><small>本月結餘</small><b class="${s.net < 0 ? 'neg' : 'pos'}">${(s.net < 0 ? '−' : '+') + L.money(Math.abs(s.net))}</b></div>
        <div><small>月底累計結餘</small><b>${L.money(s.balance)}</b></div>
      </div>
      <details${open ? raw(' open') : ''}><summary>收支明細</summary>
        <h3 class="sub-h">收入</h3>
        <table class="table">${s.income.map(function (x) { return html`<tr><td>${x.category}</td><td class="num">${L.money(x.amount)}</td></tr>`; })}</table>
        <h3 class="sub-h">支出</h3>
        ${s.expense.map(function (x) { return html`<div class="bar-row"><div class="bar-label"><span>${x.category}</span><b>${L.money(x.amount)}</b></div><div class="meter neg"><div style="width:${Math.round(100 * x.amount / maxE)}%"></div></div></div>`; })}
        <p class="muted">管理費：應收 ${s.fee.billed_units} 戶 ${L.money(s.fee.billed_amount)}，已繳 ${s.fee.paid_units} 戶，未繳 ${s.fee.unpaid_units} 戶。</p>
      </details>`;
  }
  L.reportView = reportView;

  L.route('fin', async function () {
    var list = await api('fin.reports');
    return html`${L.pageHead('財務公開', { back: false, sub: '管委會每月公開的收支報告。' })}
      ${list.length ? list.map(function (r, i) {
        return html`<section class="card"><div class="card-head"><h2>${r.period.replace('-', ' 年 ')} 月</h2><span class="muted">${L.fmtTime(r.published_at)} 公開</span></div>
          ${reportView(r.summary, i === 0)}
          ${r.note ? html`<div class="note">${L.nl(r.note)}</div>` : ''}
          ${r.file_url ? html`<a class="link" href="${r.file_url}" target="_blank" rel="noopener">查看完整報表與憑證 ›</a>` : ''}</section>`;
      }) : L.empty('尚未公開任何月報')}
      ${L.isCommittee() ? html`<button class="btn block" data-go="admin/fin">前往財務管理</button>` : ''}`;
  }, { level: MEMBER });

  // ===================================================================
  // 會議紀錄
  // ===================================================================
  L.route('mtg', async function () {
    var list = await api('mtg.list');
    return html`${L.pageHead('會議紀錄', { back: false, actions: L.isCommittee() ? html`<button class="btn small primary" data-go="mtg/edit/new">＋ 新增會議</button>` : '' })}
      <section class="card list">${list.length ? list.map(function (m) {
        return html`<button class="row" data-go="mtg/${m.id}"><span class="row-icon">📝</span><div class="row-main"><b>${m.title}</b><small>${L.fmtLocal(m.date)}・${m.kind}${m.resolutions ? '・決議 ' + m.resolutions + ' 項' + (m.open ? '（' + m.open + ' 項執行中）' : '') : ''}</small></div>
          ${L.isCommittee() && !m.public ? L.badge('未公開', 'muted') : ''}<span class="chev">›</span></button>`;
      }) : L.empty('沒有會議紀錄')}</section>`;
  }, { level: MEMBER });

  L.route('mtg/:id', async function (p) {
    var m = await api('mtg.get', { id: p.id });
    var c = L.isCommittee();
    return html`${L.pageHead('會議紀錄', { actions: c ? html`<button class="btn small" data-go="mtg/edit/${m.id}">修改</button>` : '' })}
      <article class="card article">
        <div class="tags">${L.badge(m.kind)}${c ? (m.public ? L.badge('已公開給住戶', 'ok') : L.badge('僅委員可見', 'muted')) : ''}</div>
        <h1>${m.title}</h1>
        <p class="meta">${L.fmtLocal(m.date)}${m.place ? '・' + m.place : ''}</p>
        ${m.attendees ? html`<p class="muted">出席：${m.attendees}</p>` : ''}
        ${m.agenda ? html`<h3 class="sub-h">議程</h3><div class="prose">${L.nl(m.agenda)}</div>` : ''}
        ${m.minutes ? html`<h3 class="sub-h">會議紀錄</h3><div class="prose">${L.nl(m.minutes)}</div>` : ''}
        ${m.file_url ? html`<a class="link" href="${m.file_url}" target="_blank" rel="noopener">附件 ›</a>` : ''}
      </article>
      <section class="card"><div class="card-head"><h2>決議事項追蹤</h2>${c ? html`<button class="btn small" data-act="res-edit" data-meeting="${m.id}">＋ 新增</button>` : ''}</div>
        ${m.resolutions.length ? m.resolutions.map(function (r) { return resRow(r, c); }) : html`<p class="muted">沒有決議事項。</p>`}
      </section>
      ${m.votes.length ? html`<section class="card"><div class="card-head"><h2>相關表決</h2></div>${m.votes.map(function (v) { return html`<button class="row" data-go="vote/${v.id}"><div class="row-main"><b>${v.title}</b></div>${v.open ? L.badge('進行中', 'ok') : L.badge('已結束', 'muted')}</button>`; })}</section>` : ''}`;
  }, { level: MEMBER });

  var RES_TONE = { todo: 'warn', doing: 'info', done: 'ok', dropped: 'muted' };
  function resRow(r, editable) {
    return html`<div class="row ${r.overdue ? 'overdue' : ''}"><div class="row-main"><b>${r.title}</b>
      <small>${r.owner ? '負責：' + r.owner : '未指定負責人'}${r.due_date ? '・期限 ' + L.fmtDay(r.due_date) : ''}${r.overdue ? '・已逾期' : ''}${r.meeting && !editable ? '' : ''}</small>
      ${r.progress ? html`<small class="progress">進度：${r.progress}</small>` : ''}</div>
      ${L.badge(r.status_name, r.overdue ? 'danger' : RES_TONE[r.status])}
      ${editable ? html`<button class="btn small ghost" data-act="res-edit" data-id="${r.id}" data-json="${JSON.stringify(r)}">更新</button>` : ''}</div>`;
  }
  L.resRow = resRow;

  L.act('res-edit', async function (el) {
    var r = el.dataset.json ? JSON.parse(el.dataset.json) : { meeting_id: el.dataset.meeting, status: 'todo' };
    var people = L.state.cache.staff || (L.state.cache.staff = await api('user.list', { role: 'staffs' }));
    L.modal(r.id ? '更新決議追蹤' : '新增決議事項', html`<form class="form" data-submit="res-save">
      <input type="hidden" name="id" value="${r.id || ''}"><input type="hidden" name="meeting_id" value="${r.meeting_id || ''}">
      ${L.fields([
        { k: 'title', label: '決議內容', required: true, full: true },
        { k: 'owner_id', label: '負責人', type: 'select', options: [{ v: '', l: '（未指定）' }].concat(people.map(function (u) { return { v: u.id, l: u.display }; })) },
        { k: 'due_date', label: '期限', type: 'date' },
        { k: 'status', label: '狀態', type: 'select', options: [{ v: 'todo', l: '未開始' }, { v: 'doing', l: '執行中' }, { v: 'done', l: '已完成' }, { v: 'dropped', l: '取消' }] },
        { k: 'progress', label: '進度說明', type: 'textarea', rows: 3 }
      ], r)}
      <div class="row-btns">${r.id ? html`<button class="btn ghost danger" type="button" data-act="res-delete" data-id="${r.id}">刪除</button>` : ''}<button class="btn primary" type="submit">儲存</button></div></form>`);
  });
  L.submit('res-save', async function (d) { await api('res.save', d); L.closeModal(); L.toast('已儲存'); L.refresh(true); });
  L.act('res-delete', async function (el) { if (!(await L.confirm('刪除這項決議？', '刪除', true))) return; await api('res.delete', { id: el.dataset.id }); L.closeModal(); L.refresh(true); });

  L.route('mtg/edit/:id', async function (p) {
    var m = p.id === 'new' ? { kind: '管理委員會例會', date: L.today() + 'T19:30' } : await api('mtg.get', { id: p.id });
    return html`${L.pageHead(p.id === 'new' ? '新增會議' : '修改會議')}
      <form class="card form" data-submit="mtg-save"><input type="hidden" name="id" value="${p.id === 'new' ? '' : p.id}">
        ${L.fields([
          { k: 'title', label: '會議名稱', required: true, full: true, placeholder: '例：2026 年 12 月 管理委員會例會' },
          { k: 'kind', label: '類型', type: 'select', options: ['管理委員會例會', '臨時委員會', '區分所有權人會議', '住戶座談會'] },
          { k: 'date', label: '時間', type: 'datetime-local', required: true },
          { k: 'place', label: '地點' },
          { k: 'attendees', label: '出席人員', type: 'textarea', rows: 2 },
          { k: 'agenda', label: '議程', type: 'textarea', rows: 5 },
          { k: 'minutes', label: '會議紀錄', type: 'textarea', rows: 10 },
          { k: 'file_url', label: '附件連結（簽到表、簽核版 PDF）', type: 'url', full: true }
        ], m)}
        <div class="checks">${L.field({ k: 'public', label: '公開給住戶', type: 'checkbox', hint: '公開後住戶可在「會議紀錄」看到議程、紀錄與決議追蹤' }, m.public)}</div>
        <div class="row-btns">${p.id !== 'new' ? html`<button class="btn ghost danger" type="button" data-act="mtg-delete" data-id="${p.id}">刪除</button>` : ''}<button class="btn primary" type="submit">儲存</button></div>
      </form>`;
  }, { level: COMMITTEE });
  L.submit('mtg-save', async function (d) { var r = await api('mtg.save', d); L.toast('已儲存'); L.go('mtg/' + r.id); });
  L.act('mtg-delete', async function (el) { if (!(await L.confirm('刪除這場會議？', '刪除', true))) return; await api('mtg.delete', { id: el.dataset.id }); L.go('mtg'); });

  // ===================================================================
  // 文件、常用電話
  // ===================================================================
  L.route('docs', async function () {
    var list = await api('crud.list', { table: 'documents' });
    var cats = {};
    list.forEach(function (d) { (cats[d.category || '其他'] = cats[d.category || '其他'] || []).push(d); });
    return html`${L.pageHead('文件下載', { back: false, actions: L.isCommittee() ? html`<button class="btn small" data-go="admin/docs">管理</button>` : '' })}
      ${Object.keys(cats).length ? Object.keys(cats).map(function (c) {
        return html`<section class="card list"><div class="card-head"><h2>${c}</h2></div>${cats[c].map(function (d) {
          return html`<a class="row" href="${d.url}" target="_blank" rel="noopener"><span class="row-icon">📄</span><div class="row-main"><b>${d.title}</b>${d.note ? html`<small>${d.note}</small>` : ''}</div>${!d.public ? L.badge('委員限定', 'muted') : ''}<span class="chev">↗</span></a>`;
        })}</section>`;
      }) : L.empty('還沒有文件')}`;
  }, { level: MEMBER });

  L.route('contacts', async function () {
    var list = await api('crud.list', { table: 'contacts' });
    return html`${L.pageHead('常用電話', { back: false, actions: L.isStaff() ? html`<button class="btn small" data-go="admin/contacts">管理</button>` : '' })}
      <section class="card list">${list.map(function (c) {
        return html`<a class="row" href="tel:${c.phone.replace(/[^\d+#*]/g, '')}"><span class="row-icon">☎️</span><div class="row-main"><b>${c.name}</b><small>${c.phone}${c.note ? '・' + c.note : ''}</small></div><span class="btn small">撥打</span></a>`;
      })}</section>`;
  }, { level: MEMBER });

  // ===================================================================
  // 我的
  // ===================================================================
  L.route('me', async function () {
    var u = me();
    var unit = L.rank() >= 1 && u.unit_id ? await api('me.unit') : null;
    var nk = lists().notifyKeys;
    return html`${L.pageHead('我的', { back: false })}
      <section class="card profile">
        ${u.picture ? html`<img class="avatar lg" src="${u.picture}" alt="">` : html`<span class="avatar lg">${u.name.slice(0, 1)}</span>`}
        <div><h2>${u.name}</h2><p class="muted">${u.title || u.role_name}${u.unit_code ? '・' + u.unit_code : ''}${u.status === 'pending' ? '・待審核' : ''}</p></div>
      </section>

      ${!u.unit_id || u.status === 'pending' ? html`<form class="card form" data-submit="me-bind">
        <div class="card-head"><h2>${u.unit_id ? '重新綁定戶號' : '綁定戶號'}</h2></div>
        <p class="hint">戶號格式例如 <b>A-5F-1</b>（A 棟 5 樓之 1）。綁定碼是 6 碼英數字，印在管委會發給各戶的通知單上；遺失請洽管理室。</p>
        ${L.fields([{ k: 'unitCode', label: '戶號', required: true, placeholder: 'A-5F-1', autocomplete: false }, { k: 'bindCode', label: '綁定碼', required: true, placeholder: '6 碼', autocomplete: false }])}
        <button class="btn primary block" type="submit">綁定</button>
      </form>` : ''}

      ${unit ? html`<section class="card"><div class="card-head"><h2>🏠 ${unit.code}</h2></div>
        <p class="muted">同戶成員（${unit.members.length}）</p>
        <div class="members">${unit.members.map(function (m) { return html`<span class="member">${m.picture ? html`<img class="avatar" src="${m.picture}" alt="">` : html`<span class="avatar">${m.name.slice(0, 1)}</span>`}${m.name}${m.me ? '（我）' : ''}${m.status === 'pending' ? '（待審）' : ''}</span>`; })}</div>
        <p class="hint">家人用自己的 LINE 開啟平台，輸入同一組戶號與綁定碼即可加入。</p></section>` : ''}

      <form class="card form" data-submit="me-update">
        <div class="card-head"><h2>個人資料與通知</h2></div>
        ${L.fields([{ k: 'name', label: '稱呼', required: true }, { k: 'phone', label: '聯絡電話（只有管委會看得到）', type: 'tel' }], u)}
        <p class="muted">LINE 通知</p>
        <div class="checks">${Object.keys(nk).map(function (k) { return html`<label class="check"><input type="checkbox" name="n_${k}"${u.notify[k] !== false ? raw(' checked') : ''}><span>${nk[k]}</span></label>`; })}</div>
        <p class="hint">要收到通知，請先把社區 LINE 官方帳號加為好友。</p>
        <button class="btn block" type="submit">儲存</button>
      </form>

      <section class="card">
        <details><summary>管理員啟用</summary>
          <form class="form" data-submit="me-claim">${L.fields([{ k: 'code', label: '啟用碼', type: 'password', autocomplete: false }])}<button class="btn block" type="submit">啟用</button></form>
          <p class="hint">第一位管理員用伺服器設定的啟用碼開通，之後由管理員在「住戶與帳號」指派其他委員。</p>
        </details>
      </section>
      <button class="btn block ghost" data-act="logout">${L.CFG.demo ? '切換示範帳號' : '登出'}</button>
      <p class="footnote">青埔力璞棧社區平台 v${L.state.me.version}</p>`;
  }, {});
  L.submit('me-bind', async function (d) {
    var r = await api('me.bind', d);
    if (r.error) { L.toast(r.error, 'error'); return; }
    await window.LipuApp.loadMe();
    L.toast(r.pending ? '已送出，待管理室審核' : '綁定完成：' + r.unit_code);
    L.go('');
  });
  L.submit('me-update', async function (d) {
    var notify = {};
    Object.keys(lists().notifyKeys).forEach(function (k) { notify[k] = !!d['n_' + k]; });
    await api('me.update', { name: d.name, phone: d.phone, notify: notify });
    await window.LipuApp.loadMe();
    L.toast('已儲存');
    L.refresh(true);
  });
  L.submit('me-claim', async function (d) {
    var r = await api('me.claimAdmin', d);
    if (r && r.error) { L.toast(r.error, 'error'); return; }
    await window.LipuApp.loadMe(); L.toast('已成為管理員'); L.go('admin');
  });
  L.act('logout', async function () {
    try { await api('auth.logout'); } catch (e) { /* 忽略 */ }
    L.setToken('');
    if (L.state.liff && window.liff && liff.isLoggedIn()) liff.logout();
    location.hash = '';
    location.reload();
  });

  L.SERVICES = SERVICES;
  L.pkgRow = pkgRow;
  L.caseRow = caseRow;
  L.bookingRow = bookingRow;
  L.BOOK_STATUS = BOOK_STATUS;
  L.CASE_TONE = CASE_TONE;
})();
