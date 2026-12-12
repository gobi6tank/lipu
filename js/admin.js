/* 管理工作台：物業人員（總幹事）與管委會委員使用 */
(function () {
  'use strict';
  var html = L.html, raw = L.raw, api = L.api;
  var STAFF = 2, COMMITTEE = 3, ADMIN = 4;

  var MENU = [
    { group: '日常', items: [
      { k: 'admin/pkg', icon: '📦', l: '包裹登記與領取', level: STAFF },
      { k: 'admin/cases', icon: '🛠', l: '報修與案件', level: STAFF },
      { k: 'admin/fd', icon: '🚪', l: '訪客與交辦', level: STAFF },
      { k: 'admin/bookings', icon: '📅', l: '公設預約審核', level: STAFF },
      { k: 'ann/edit/new', icon: '📢', l: '發布公告', level: STAFF }
    ] },
    { group: '財務', items: [
      { k: 'admin/bills', icon: '💰', l: '管理費收繳', level: STAFF },
      { k: 'admin/fin', icon: '📊', l: '收支與月報', level: COMMITTEE }
    ] },
    { group: '委員會', items: [
      { k: 'mtg', icon: '📝', l: '會議紀錄', level: COMMITTEE },
      { k: 'admin/res', icon: '✅', l: '決議追蹤', level: COMMITTEE },
      { k: 'vote', icon: '🗳', l: '表決', level: COMMITTEE }
    ] },
    { group: '設備與廠商', items: [
      { k: 'admin/mt', icon: '🔧', l: '保養與法定檢查', level: STAFF },
      { k: 'admin/vendors', icon: '🏢', l: '廠商通訊錄', level: STAFF }
    ] },
    { group: '社區資料', items: [
      { k: 'admin/units', icon: '🏠', l: '戶別與綁定碼', level: STAFF },
      { k: 'admin/users', icon: '👥', l: '住戶與帳號', level: STAFF },
      { k: 'admin/facilities', icon: '🏊', l: '公設設定', level: COMMITTEE },
      { k: 'admin/docs', icon: '📁', l: '文件管理', level: COMMITTEE },
      { k: 'admin/contacts', icon: '☎️', l: '常用電話', level: STAFF }
    ] },
    { group: '系統', items: [
      { k: 'admin/settings', icon: '⚙️', l: '系統與 LINE 設定', level: ADMIN },
      { k: 'admin/audit', icon: '🧾', l: '操作紀錄', level: ADMIN }
    ] }
  ];
  L.ADMIN_MENU = MENU;

  // 列表即時篩選：<input data-filter="#list-id">
  document.addEventListener('input', function (ev) {
    var t = ev.target.closest('[data-filter]');
    if (!t) return;
    var q = t.value.trim().toUpperCase();
    document.querySelectorAll(t.dataset.filter + ' > .row').forEach(function (r) {
      r.hidden = q && r.textContent.toUpperCase().indexOf(q) < 0;
    });
  });

  function lists() { return L.state.me.lists; }
  async function units() {
    if (!L.state.cache.units) L.state.cache.units = await api('unit.list');
    return L.state.cache.units;
  }
  function unitDatalist(list) {
    return html`<datalist id="unit-codes">${list.map(function (u) { return html`<option value="${u.code}">`; })}</datalist>`;
  }

  // ===================================================================
  // 工作台首頁
  // ===================================================================
  L.route('admin', async function () {
    var d = await api('home');
    var s = d.staff || {};
    var kpi = function (label, n, go, tone) { return html`<button class="kpi ${tone || ''}" data-go="${go}"><b>${n || 0}</b><span>${label}</span></button>`; };
    return html`${L.pageHead('管理工作台', { back: false })}
      <section class="card"><div class="kpis">
        ${kpi('新報修', s.newCases, 'admin/cases?t=new', s.newCases ? 'warn' : '')}
        ${kpi('處理中案件', s.openCases, 'admin/cases')}
        ${kpi('待領包裹', s.packagesWaiting, 'admin/pkg')}
        ${kpi('寄放待收', s.depositsExpected, 'admin/pkg?t=deposit', s.depositsExpected ? 'warn' : '')}
        ${kpi('待審預約', s.bookingsPending, 'admin/bookings', s.bookingsPending ? 'warn' : '')}
        ${kpi('今日訪客／交辦', s.visitorsToday, 'admin/fd')}
        ${kpi('待確認繳費', s.billsReported, 'admin/bills?t=reported', s.billsReported ? 'warn' : '')}
        ${kpi('保養將到期', s.maintenanceDue, 'admin/mt', s.maintenanceDue ? 'warn' : '')}
        ${s.resolutionsOpen !== undefined ? kpi('執行中決議', s.resolutionsOpen, 'admin/res') : ''}
        ${kpi('待審住戶', s.pendingUsers, 'admin/users', s.pendingUsers ? 'warn' : '')}
      </div></section>
      ${MENU.map(function (g) {
        var items = g.items.filter(function (i) { return L.rank() >= i.level; });
        if (!items.length) return '';
        return html`<section class="card list"><div class="card-head"><h2>${g.group}</h2></div>${items.map(function (i) {
          return html`<button class="row" data-go="${i.k}"><span class="row-icon">${i.icon}</span><div class="row-main"><b>${i.l}</b></div><span class="chev">›</span></button>`;
        })}</section>`;
      })}`;
  }, { level: STAFF });

  // ===================================================================
  // 包裹
  // ===================================================================
  L.route('admin/pkg', async function () {
    var tab = L.query().t || 'waiting';
    var r = await Promise.all([units(), api('pkg.list', { status: tab === 'deposit' ? 'expected' : tab === 'history' ? 'picked' : 'waiting' })]);
    var us = r[0], list = r[1];
    var last = L.state.cache.lastPkg || { carrier: '黑貓宅急便', kind: '一般' };
    L.after(function (root) { var f = root.querySelector('#pkg-unit'); if (f && window.innerWidth > 700) f.focus(); });
    return html`${L.pageHead('包裹登記與領取')}
      <form class="card form pkg-form" data-submit="pkg-create">
        <div class="card-head"><h2>登記到件</h2><span class="muted">登記後自動用 LINE 通知該戶</span></div>
        ${unitDatalist(us)}
        <div class="fields">
          <div class="field"><label for="pkg-unit">戶號<b class="req">*</b></label><input id="pkg-unit" name="unit_code" list="unit-codes" required autocomplete="off" placeholder="A-5F-1"></div>
          ${L.field({ k: 'recipient', label: '收件人', placeholder: '選填' })}
          ${L.field({ k: 'carrier', label: '物流', type: 'select', options: lists().carriers }, last.carrier)}
          ${L.field({ k: 'shelf', label: '放置位置', placeholder: '例：A-3、冰箱' })}
          ${L.field({ k: 'kind', label: '類型', type: 'chips', options: lists().pkgKinds.filter(function (k) { return k !== '寄放'; }), full: true }, last.kind)}
          ${L.field({ k: 'count', label: '件數', type: 'number', min: 1, max: 20, value: 1 })}
          ${L.field({ k: 'note', label: '備註' })}
        </div>
        <button class="btn primary block" type="submit">登記並通知</button>
      </form>
      ${L.tabs([{ k: 'waiting', l: '待領取' }, { k: 'deposit', l: '寄放待收' }, { k: 'history', l: '已領取' }], tab, 'admin/pkg?t=')}
      <input class="search" type="search" placeholder="搜尋戶號、收件人、取件碼…" data-filter="#pkg-list">
      <section class="card list" id="pkg-list">${list.length ? list.map(function (x) {
        var old = Math.floor((Date.now() - new Date(x.created_at).getTime()) / 86400000);
        return html`<div class="row pkg-admin ${old >= 7 && x.status === 'waiting' ? 'overdue' : ''}">
          <div class="unit-big">${x.unit_code}</div>
          <div class="row-main"><b>${x.direction === 'deposit' ? '寄放 → ' + x.recipient : (x.carrier || '') + '・' + x.kind}${x.recipient && x.direction !== 'deposit' ? '・' + x.recipient : ''}</b>
          <small>取件碼 <b class="mono">${x.code}</b>${x.shelf ? '・' + x.shelf : ''}・${L.fmtTime(x.created_at)}${old >= 7 && x.status === 'waiting' ? '・已放 ' + old + ' 天' : ''}${x.picked_at ? '・' + L.fmtTime(x.picked_at) + ' 由' + x.picked_by + '領取' : ''}${x.note ? '・' + x.note : ''}</small></div>
          <div class="row-actions">
            ${x.status === 'waiting' ? html`<button class="btn small primary" data-act="pkg-pickup" data-id="${x.id}" data-code="${x.code}" data-unit="${x.unit_code}">領取</button><button class="btn small ghost" data-act="pkg-remind" data-id="${x.id}">提醒</button>` : ''}
            ${x.status === 'expected' ? html`<button class="btn small primary" data-act="pkg-accept" data-id="${x.id}">收下</button>` : ''}
            ${x.status === 'picked' ? html`<button class="btn small ghost" data-act="pkg-undo" data-id="${x.id}">改回待領</button>` : ''}
          </div></div>`;
      }) : L.empty(tab === 'deposit' ? '沒有待收的寄放' : '沒有包裹')}</section>`;
  }, { level: STAFF });
  L.submit('pkg-create', async function (d, form) {
    var r = await api('pkg.create', d);
    L.state.cache.lastPkg = { carrier: d.carrier, kind: d.kind };
    L.toast('已登記 ' + r[0].unit_code + '，取件碼 ' + r.map(function (x) { return x.code; }).join('、'));
    L.refresh(true);
  });
  L.act('pkg-pickup', function (el) {
    L.modal('領取 ' + el.dataset.unit, html`<form class="form" data-submit="pkg-pickup"><input type="hidden" name="id" value="${el.dataset.id}">
      ${L.fields([{ k: 'code', label: '核對取件碼（選填）', inputmode: 'numeric', placeholder: '住戶出示的 4 位數', autocomplete: false }, { k: 'picked_by', label: '領取人', placeholder: '本人' }])}
      <button class="btn primary block" type="submit">確認領取</button></form>`);
  });
  L.submit('pkg-pickup', async function (d) { await api('pkg.pickup', d); L.closeModal(); L.toast('已領取'); L.refresh(true); });
  L.act('pkg-remind', async function (el) { await api('pkg.remind', { id: el.dataset.id }); L.toast('已再次通知'); });
  L.act('pkg-undo', async function (el) { await api('pkg.undo', { id: el.dataset.id }); L.refresh(true); });
  L.act('pkg-accept', function (el) {
    L.modal('收下寄放物品', html`<form class="form" data-submit="pkg-accept"><input type="hidden" name="id" value="${el.dataset.id}">
      ${L.fields([{ k: 'shelf', label: '放置位置', placeholder: '例：寄放區 2' }])}<button class="btn primary block" type="submit">確認收下</button></form>`);
  });
  L.submit('pkg-accept', async function (d) { await api('pkg.accept', d); L.closeModal(); L.toast('已收下'); L.refresh(true); });

  // ===================================================================
  // 案件
  // ===================================================================
  L.route('admin/cases', async function () {
    var tab = L.query().t || 'open';
    var list = await api('case.list', { scope: 'all', status: tab === 'all' ? '' : tab });
    return html`${L.pageHead('報修與案件', { actions: html`<button class="btn small primary" data-go="case/new">＋ 新增</button>` })}
      ${L.tabs([{ k: 'open', l: '未結案' }, { k: 'new', l: '待處理' }, { k: 'doing', l: '處理中' }, { k: 'waiting', l: '待料' }, { k: 'done', l: '已完成' }, { k: 'closed', l: '已結案' }, { k: 'all', l: '全部' }], tab, 'admin/cases?t=')}
      <input class="search" type="search" placeholder="搜尋案號、戶號、問題…" data-filter="#case-list">
      <section class="card list" id="case-list">${list.length ? list.map(L.caseRow) : L.empty('沒有案件')}</section>`;
  }, { level: STAFF });

  // ===================================================================
  // 公設預約
  // ===================================================================
  L.route('admin/bookings', async function () {
    var tab = L.query().t || 'pending';
    var list = await api('book.list', tab === 'pending' ? { status: 'pending' } : {});
    return html`${L.pageHead('公設預約審核', { actions: L.isCommittee() ? html`<button class="btn small" data-go="admin/facilities">公設設定</button>` : '' })}
      ${L.tabs([{ k: 'pending', l: '待審核' }, { k: 'upcoming', l: '即將到來' }], tab, 'admin/bookings?t=')}
      <section class="card list">${list.length ? list.map(function (b) {
        var st = L.BOOK_STATUS[b.status] || [b.status, ''];
        return html`<div class="row"><div class="unit-big">${b.unit_code || '—'}</div><div class="row-main"><b>${b.facility}</b>
          <small>${L.fmtDay(b.date)} ${b.start}–${b.end}${b.people > 1 ? '・' + b.people + ' 人' : ''}${b.note ? '・' + b.note : ''}</small></div>
          ${L.badge(st[0], st[1])}
          <div class="row-actions">${b.status === 'pending' ? html`<button class="btn small primary" data-act="book-review" data-id="${b.id}" data-ok="1">核准</button><button class="btn small ghost" data-act="book-review" data-id="${b.id}">婉拒</button>` : ''}
          ${b.status === 'approved' || b.status === 'blocked' ? html`<button class="btn small ghost" data-act="book-cancel" data-id="${b.id}">取消</button>` : ''}</div></div>`;
      }) : L.empty(tab === 'pending' ? '沒有待審核的預約' : '沒有預約')}</section>
      <p class="hint">要暫停某個時段（維修、例會使用），請到「公設預約」點選該公設，在頁面下方設定。</p>`;
  }, { level: STAFF });
  L.act('book-review', async function (el) {
    var ok = el.dataset.ok === '1';
    if (ok) { await api('book.review', { id: el.dataset.id, approve: true }); L.toast('已核准'); L.refresh(true); return; }
    L.modal('婉拒預約', html`<form class="form" data-submit="book-reject"><input type="hidden" name="id" value="${el.dataset.id}">
      ${L.fields([{ k: 'note', label: '原因（會通知住戶）', required: true, full: true }])}<button class="btn danger block" type="submit">婉拒</button></form>`);
  });
  L.submit('book-reject', async function (d) { d.approve = false; await api('book.review', d); L.closeModal(); L.refresh(true); });

  // ===================================================================
  // 訪客與交辦
  // ===================================================================
  L.route('admin/fd', async function () {
    var date = L.query().d || L.today();
    var list = await api('fd.list', { date: date });
    var days = [-1, 0, 1, 2].map(function (n) { return L.addDays(L.today(), n); });
    return html`${L.pageHead('訪客與交辦')}
      <div class="chips scroll">${days.map(function (d) { return html`<button class="chip-btn ${d === date ? 'on' : ''}" data-go="admin/fd?d=${d}">${d === L.today() ? '今天' : L.fmtDay(d)}</button>`; })}</div>
      <section class="card list">${list.length ? list.map(function (f) {
        return html`<div class="row ${f.status === 'done' ? 'done' : ''}"><div class="unit-big">${f.unit_code}</div>
          <div class="row-main"><b>${f.kind === 'visitor' ? '🚶 訪客：' + f.name : '📝 交辦'}</b><small>${f.plate ? '車牌 ' + f.plate + '・' : ''}${f.note}</small></div>
          ${f.status === 'expected' ? html`<button class="btn small primary" data-act="fd-handle" data-id="${f.id}">${f.kind === 'visitor' ? '登記抵達' : '標示完成'}</button>` : L.badge('✓ ' + (f.kind === 'visitor' ? '已抵達 ' : '已完成 ') + L.fmtTime(f.handled_at).replace(/^今天 /, ''), 'ok')}</div>`;
      }) : L.empty('這天沒有登記')}</section>`;
  }, { level: STAFF });
  L.act('fd-handle', async function (el) { await api('fd.handle', { id: el.dataset.id }); L.refresh(true); });

  // ===================================================================
  // 管理費
  // ===================================================================
  L.route('admin/bills', async function () {
    var q = L.query(), tab = q.t || 'open', period = q.p || '';
    var params = { status: tab === 'all' ? '' : tab };
    if (tab === 'all' || tab === 'paid') params.period = period || L.today().slice(0, 7);
    var r = tab === 'arrears' ? await api('bill.arrears') : await api('bill.list', params);
    var total = tab === 'arrears' ? 0 : r.reduce(function (s, b) { return s + b.amount; }, 0);
    return html`${L.pageHead('管理費收繳')}
      ${L.isCommittee() ? html`<form class="card form inline-form" data-submit="bill-generate">
        <div class="card-head"><h2>產生帳單</h2><span class="muted">依每戶設定的月管理費，已產生過的戶不會重複</span></div>
        <div class="fields">${L.field({ k: 'period', label: '月份', type: 'month', value: L.today().slice(0, 7), required: true })}</div>
        <button class="btn" type="submit">產生本月帳單</button></form>` : ''}
      ${L.tabs([{ k: 'open', l: '未入帳' }, { k: 'reported', l: '住戶已回報' }, { k: 'paid', l: '已入帳' }, { k: 'all', l: '依月份' }, { k: 'arrears', l: '欠費名單' }], tab, 'admin/bills?t=')}
      ${tab === 'all' || tab === 'paid' ? html`<div class="toolbar"><input type="month" value="${params.period}" data-act-change="bill-period"></div>` : ''}
      <input class="search" type="search" placeholder="搜尋戶號…" data-filter="#bill-list">
      ${tab === 'arrears' ? html`<section class="card list" id="bill-list">${r.length ? r.map(function (a) {
        return html`<div class="row ${a.periods.length >= 3 ? 'overdue' : ''}"><div class="unit-big">${a.unit_code}</div><div class="row-main"><b>欠 ${a.periods.length} 期，共 ${L.money(a.amount)}</b><small>${a.periods.join('、')}${a.reported ? '・其中 ' + a.reported + ' 期住戶已回報' : ''}</small></div></div>`;
      }) : L.empty('沒有欠費 🎉')}</section>`
      : html`<p class="muted">${r.length} 筆，合計 ${L.money(total)}</p>
      <section class="card list" id="bill-list">${r.length ? r.map(function (b) {
        var tone = b.status === 'paid' ? 'ok' : b.status === 'reported' ? 'warn' : 'danger';
        return html`<div class="row"><div class="unit-big">${b.unit_code}</div><div class="row-main"><b>${b.period}・${L.money(b.amount)}</b>
          <small>${b.status === 'paid' ? L.fmtTime(b.paid_at) + ' ' + b.method : b.report_note || '尚未繳費'}</small></div>
          ${L.badge(b.status === 'paid' ? '已入帳' : b.status === 'reported' ? '已回報' : '未繳', tone)}
          ${b.status !== 'paid' ? html`<button class="btn small primary" data-act="bill-pay" data-id="${b.id}" data-label="${b.unit_code} ${b.period} ${L.money(b.amount)}" data-note="${b.report_note}">入帳</button>` : html`<button class="btn small ghost" data-act="bill-undo" data-id="${b.id}">取消</button>`}</div>`;
      }) : L.empty('沒有帳單')}</section>`}`;
  }, { level: STAFF });
  document.addEventListener('change', function (ev) {
    if (ev.target.dataset && ev.target.dataset.actChange === 'bill-period') L.go('admin/bills?t=' + (L.query().t || 'all') + '&p=' + ev.target.value);
    if (ev.target.dataset && ev.target.dataset.actChange === 'fin-period') L.go('admin/fin?p=' + ev.target.value);
  });
  L.submit('bill-generate', async function (d) {
    if (!(await L.confirm('產生 ' + d.period + ' 的管理費帳單？'))) return;
    var r = await api('bill.generate', d);
    L.toast('已產生 ' + r.created + ' 戶');
    L.refresh(true);
  });
  L.act('bill-pay', function (el) {
    L.modal('管理費入帳', html`<form class="form" data-submit="bill-pay"><input type="hidden" name="id" value="${el.dataset.id}">
      <p class="confirm-text">${el.dataset.label}</p>${el.dataset.note ? html`<p class="note">住戶回報：${el.dataset.note}</p>` : ''}
      ${L.fields([{ k: 'method', label: '繳費方式', type: 'chips', options: ['現金', '轉帳', '超商', '其他'], value: el.dataset.note ? '轉帳' : '現金', full: true }, { k: 'date', label: '入帳日期', type: 'date', value: L.today() }])}
      <button class="btn primary block" type="submit">確認入帳</button></form>`);
  });
  L.submit('bill-pay', async function (d) { await api('bill.pay', d); L.closeModal(); L.toast('已入帳'); L.refresh(true); });
  L.act('bill-undo', async function (el) { if (!(await L.confirm('取消這筆入帳？'))) return; await api('bill.pay', { id: el.dataset.id, undo: true }); L.refresh(true); });

  // ===================================================================
  // 收支與月報
  // ===================================================================
  L.route('admin/fin', async function () {
    var period = L.query().p || L.today().slice(0, 7);
    var r = await Promise.all([api('fin.report', { period: period }), api('fin.ledger', { period: period })]);
    var rep = r[0], led = r[1];
    return html`${L.pageHead('收支與月報')}
      <div class="toolbar"><input type="month" value="${period}" data-act-change="fin-period"><button class="btn small primary" data-act="fin-edit" data-period="${period}">＋ 記一筆</button></div>
      <section class="card"><div class="card-head"><h2>${period.replace('-', ' 年 ')} 月報</h2>${rep.published ? L.badge('已公開', 'ok') : L.badge('未公開', 'muted')}</div>
        ${L.reportView(rep, false)}
        ${rep.published ? html`<p class="muted">公開於 ${L.fmtTime(rep.published.at)}。公開後該月收支與入帳鎖定，要修改請先撤回。</p><button class="btn ghost small" data-act="fin-unpublish" data-period="${period}">撤回公開</button>`
          : html`<form class="form" data-submit="fin-publish"><input type="hidden" name="period" value="${period}">
            ${L.fields([{ k: 'note', label: '給住戶的說明', type: 'textarea', rows: 2 }, { k: 'file_url', label: '完整報表或憑證連結（選填）', type: 'url', full: true }])}
            <button class="btn primary block" type="submit">公開本月月報給住戶</button></form>`}
      </section>
      <section class="card list"><div class="card-head"><h2>收支明細（不含管理費）</h2><span class="muted">管理費收入由「管理費收繳」的入帳自動計入</span></div>
        ${led.length ? led.map(function (e) {
          return html`<button class="row" data-act="fin-edit" data-json="${JSON.stringify(e)}"><div class="row-main"><b>${e.category}${e.note ? '・' + e.note : ''}</b><small>${L.fmtDay(e.date)}・${e.by}${e.voucher_url ? '・有憑證' : ''}</small></div>
            <b class="num ${e.type === 'income' ? 'pos' : 'neg'}">${e.type === 'income' ? '+' : '−'}${L.money(e.amount)}</b></button>`;
        }) : html`<p class="muted">這個月還沒有收支紀錄。</p>`}
      </section>`;
  }, { level: COMMITTEE });
  L.act('fin-edit', function (el) {
    var e = el.dataset.json ? JSON.parse(el.dataset.json) : { type: 'expense', date: L.today().slice(0, 7) === el.dataset.period ? L.today() : el.dataset.period + '-01' };
    var cats = lists().ledgerExpense.concat(lists().ledgerIncome);
    L.modal(e.id ? '修改收支' : '記一筆', html`<form class="form" data-submit="fin-save"><input type="hidden" name="id" value="${e.id || ''}">
      <datalist id="ledger-cats">${cats.map(function (c) { return html`<option value="${c}">`; })}</datalist>
      ${L.fields([
        { k: 'type', label: '收支', type: 'chips', options: [{ v: 'expense', l: '支出' }, { v: 'income', l: '收入' }], full: true },
        { k: 'date', label: '日期', type: 'date', required: true },
        { k: 'amount', label: '金額', type: 'number', min: 1, required: true, inputmode: 'numeric' },
        { k: 'category', label: '科目', list: 'ledger-cats', required: true, placeholder: '例：清潔費' },
        { k: 'note', label: '摘要' },
        { k: 'voucher_url', label: '憑證連結（選填）', type: 'url', full: true }
      ], e)}
      <div class="row-btns">${e.id ? html`<button class="btn ghost danger" type="button" data-act="fin-delete" data-id="${e.id}">刪除</button>` : ''}<button class="btn primary" type="submit">儲存</button></div></form>`);
  });
  L.submit('fin-save', async function (d) { await api('fin.save', d); L.closeModal(); L.toast('已儲存'); L.refresh(true); });
  L.act('fin-delete', async function (el) { if (!(await L.confirm('刪除這筆收支？', '刪除', true))) return; await api('fin.delete', { id: el.dataset.id }); L.closeModal(); L.refresh(true); });
  L.submit('fin-publish', async function (d) { if (!(await L.confirm('公開後全體住戶都看得到，確定公開？'))) return; await api('fin.publish', d); L.toast('已公開'); L.refresh(true); });
  L.act('fin-unpublish', async function (el) { if (!(await L.confirm('撤回後住戶就看不到這個月的月報，確定？'))) return; await api('fin.publish', { period: el.dataset.period, unpublish: true }); L.refresh(true); });

  // ===================================================================
  // 決議追蹤
  // ===================================================================
  L.route('admin/res', async function () {
    var tab = L.query().t || 'open';
    var list = await api('res.list', { status: tab === 'open' ? 'open' : tab === 'done' ? 'done' : '', mine: tab === 'mine' });
    return html`${L.pageHead('決議追蹤', { sub: '會議決議要有人負責、有期限，逾期的會排在最上面，並在每日提醒中通知管委會群組。' })}
      ${L.tabs([{ k: 'open', l: '執行中' }, { k: 'mine', l: '我負責的' }, { k: 'done', l: '已完成' }, { k: 'all', l: '全部' }], tab, 'admin/res?t=')}
      <section class="card list">${list.length ? list.map(function (r) {
        return html`<div class="res-wrap"><button class="link small" data-go="mtg/${r.meeting_id}">${r.meeting}</button>${L.resRow(r, true)}</div>`;
      }) : L.empty('沒有決議事項', '前往會議紀錄', 'mtg')}</section>`;
  }, { level: COMMITTEE });

  // ===================================================================
  // 戶別
  // ===================================================================
  L.route('admin/units', async function () {
    L.state.cache.units = null;
    var list = await units();
    var c = L.isCommittee();
    return html`${L.pageHead('戶別與綁定碼', { actions: c ? html`<button class="btn small" data-act="unit-edit">＋ 新增</button><button class="btn small" data-act="unit-import">匯入</button><button class="btn small" data-go="admin/units/print">列印綁定碼</button>` : '' })}
      <p class="page-sub">共 ${list.length} 戶，已有住戶綁定 ${list.filter(function (u) { return u.members; }).length} 戶。${c ? '綁定碼只有委員看得到，請印出後分送各戶。' : ''}</p>
      <input class="search" type="search" placeholder="搜尋戶號…" data-filter="#unit-list">
      <section class="card list" id="unit-list">${list.map(function (u) {
        return html`<div class="row"><div class="unit-big">${u.code}</div><div class="row-main"><b>${u.area ? u.area + ' 坪・' : ''}${L.money(u.fee)}／月${u.parking ? '・車位 ' + u.parking : ''}</b>
          <small>${u.members ? '已綁定 ' + u.members + ' 人' : '尚無住戶綁定'}${u.note ? '・' + u.note : ''}</small></div>
          ${c ? html`<span class="mono code-pill">${u.bind_code}</span><button class="btn small ghost" data-act="unit-edit" data-json="${JSON.stringify(u)}">編輯</button>` : ''}</div>`;
      })}</section>`;
  }, { level: STAFF });
  L.act('unit-edit', function (el) {
    var u = el.dataset.json ? JSON.parse(el.dataset.json) : {};
    L.modal(u.id ? '編輯 ' + u.code : '新增戶別', html`<form class="form" data-submit="unit-save"><input type="hidden" name="id" value="${u.id || ''}">
      ${L.fields([
        { k: 'code', label: '戶號', required: true, placeholder: 'A-5F-1' }, { k: 'area', label: '坪數', type: 'number', step: '0.01' },
        { k: 'fee', label: '每月管理費', type: 'number', min: 0 }, { k: 'parking', label: '車位' }, { k: 'note', label: '備註', full: true }
      ], u)}
      ${u.id ? html`<p class="muted">綁定碼：<b class="mono">${u.bind_code}</b></p>` : ''}
      <div class="row-btns">${u.id ? html`<button class="btn ghost danger" type="button" data-act="unit-delete" data-id="${u.id}">刪除</button><button class="btn ghost" type="button" data-act="unit-regen" data-id="${u.id}" data-code="${u.code}">重設綁定碼</button>` : ''}<button class="btn primary" type="submit">儲存</button></div></form>`);
  });
  L.submit('unit-save', async function (d) { await api('unit.save', d); L.closeModal(); L.toast('已儲存'); L.refresh(true); });
  L.act('unit-regen', async function (el) {
    if (!(await L.confirm('重設 ' + el.dataset.code + ' 的綁定碼？已綁定的住戶不受影響，但舊綁定碼會失效。'))) return;
    var r = await api('unit.regen', { id: el.dataset.id });
    L.toast('新綁定碼：' + r.bind_code);
    L.refresh(true);
  });
  L.act('unit-delete', async function (el) { if (!(await L.confirm('刪除這一戶？', '刪除', true))) return; await api('unit.delete', { id: el.dataset.id }); L.closeModal(); L.refresh(true); });
  L.act('unit-import', function () {
    L.modal('匯入戶別', html`<form class="form" data-submit="unit-import">
      <p class="hint">一行一戶，依序為：戶號, 坪數, 每月管理費, 車位。可以直接從 Excel 複製貼上（用逗號或 Tab 分隔都可以）。已存在的戶號會更新坪數、管理費與車位。</p>
      ${L.fields([{ k: 'text', label: '戶別資料', type: 'textarea', rows: 10, placeholder: 'A-2F-1, 38.5, 2503, B2-11\nA-2F-2, 29.2, 1898,' }])}
      <button class="btn primary block" type="submit">匯入</button></form>`);
  });
  L.submit('unit-import', async function (d) {
    var r = await api('unit.import', d);
    L.closeModal();
    L.toast('新增 ' + r.added + ' 戶、更新 ' + r.updated + ' 戶' + (r.skipped.length ? '，略過 ' + r.skipped.length + ' 行' : ''));
    L.refresh(true);
  });

  L.route('admin/units/print', async function () {
    L.state.cache.units = null;
    var list = await units();
    var name = L.state.me.settings.community_name;
    return html`<div class="no-print">${L.pageHead('列印綁定碼', { actions: html`<button class="btn small primary" data-act="print">列印</button>` })}
      <p class="page-sub">每戶一張，沿虛線剪開後放入各戶信箱。綁定碼等同鑰匙，請勿張貼在公共區域。</p></div>
      <div class="print-grid">${list.map(function (u) {
        return html`<div class="print-card"><p class="pc-name">${name} 社區平台</p><p class="pc-unit">${u.code}</p>
          <p class="pc-code">綁定碼 <b>${u.bind_code}</b></p>
          <ol><li>加入社區 LINE 官方帳號為好友</li><li>輸入「選單」開啟社區平台</li><li>到「我的」輸入戶號與綁定碼</li></ol>
          <p class="pc-foot">家人可用同一組綁定碼加入。遺失請洽管理室。</p></div>`;
      })}</div>`;
  }, { level: COMMITTEE });
  L.act('print', function () { window.print(); });

  // ===================================================================
  // 住戶與帳號
  // ===================================================================
  var STATUS_NAME = { active: ['使用中', 'ok'], pending: ['待審核', 'warn'], disabled: ['已停用', 'muted'] };
  L.route('admin/users', async function () {
    var tab = L.query().t || 'all';
    var list = await api('user.list', tab === 'staffs' ? { role: 'staffs' } : tab === 'pending' ? { status: 'pending' } : {});
    return html`${L.pageHead('住戶與帳號')}
      ${L.tabs([{ k: 'all', l: '全部' }, { k: 'pending', l: '待審核／未綁定' }, { k: 'staffs', l: '委員與物業' }], tab, 'admin/users?t=')}
      <input class="search" type="search" placeholder="搜尋姓名、戶號…" data-filter="#user-list">
      <section class="card list" id="user-list">${list.length ? list.map(function (u) {
        var st = STATUS_NAME[u.status] || [u.status, ''];
        return html`<div class="row">${u.picture ? html`<img class="avatar" src="${u.picture}" alt="">` : html`<span class="avatar">${u.name.slice(0, 1)}</span>`}
          <div class="row-main"><b>${u.display}</b><small>${u.role_name}${u.unit_code ? '・' + u.unit_code : '・未綁定'}${u.phone ? '・' + u.phone : ''}${u.last_seen ? '・' + L.ago(u.last_seen) + '使用' : ''}</small></div>
          ${L.badge(st[0], st[1])}
          <div class="row-actions">${u.status === 'pending' && u.unit_id ? html`<button class="btn small primary" data-act="user-approve" data-id="${u.id}">核准</button><button class="btn small ghost" data-act="user-approve" data-id="${u.id}" data-reject="1">退回</button>` : ''}
          ${L.isAdmin() ? html`<button class="btn small ghost" data-act="user-edit" data-json="${JSON.stringify(u)}">編輯</button>` : ''}</div></div>`;
      }) : L.empty('沒有資料')}</section>
      ${L.isAdmin() ? html`<p class="hint">指派委員：請委員先用 LINE 開啟平台（會自動建立帳號），再在這裡把身分改為「管委會委員」並填寫職稱。</p>` : ''}`;
  }, { level: STAFF });
  L.act('user-approve', async function (el) { await api('user.approve', { id: el.dataset.id, reject: el.dataset.reject === '1' }); L.refresh(true); });
  L.act('user-edit', async function (el) {
    var u = JSON.parse(el.dataset.json);
    var us = await units();
    var roles = lists().roles;
    L.modal('編輯 ' + u.name, html`<form class="form" data-submit="user-save"><input type="hidden" name="id" value="${u.id}">
      ${L.fields([
        { k: 'role', label: '身分', type: 'select', options: Object.keys(roles).map(function (k) { return { v: k, l: roles[k] }; }) },
        { k: 'title', label: '職稱', placeholder: '例：主任委員、財務委員、總幹事' },
        { k: 'unit_id', label: '戶號', type: 'select', options: [{ v: '', l: '（無）' }].concat(us.map(function (x) { return { v: x.id, l: x.code }; })) },
        { k: 'status', label: '狀態', type: 'select', options: [{ v: 'active', l: '使用中' }, { v: 'pending', l: '待審核' }, { v: 'disabled', l: '停用' }] }
      ], u)}
      <p class="hint">管理員：可修改系統設定與他人權限。管委會委員：財務、會議、表決。物業人員：包裹、報修、預約、收管理費。卸任委員請改回「住戶」。</p>
      <button class="btn primary block" type="submit">儲存</button></form>`);
  });
  L.submit('user-save', async function (d) { await api('user.save', d); L.closeModal(); L.state.cache.staff = null; L.toast('已儲存'); L.refresh(true); });

  // ===================================================================
  // 保養與法定檢查
  // ===================================================================
  L.route('admin/mt', async function () {
    var list = await api('mt.list');
    var c = L.isCommittee();
    return html`${L.pageHead('保養與法定檢查', { actions: c ? html`<button class="btn small primary" data-act="crud-edit" data-table="maintenance">＋ 新增</button>` : '' })}
      <p class="page-sub">到期前會在每日提醒通知管委會群組。按「完成」記錄後，系統依週期自動排下一次。週期請依社區實際狀況與主管機關規定調整。</p>
      <section class="card list">${list.map(function (m) {
        var tone = !m.active ? 'muted' : m.days_left === null ? '' : m.days_left < 0 ? 'danger' : m.days_left <= (m.remind_days || 14) ? 'warn' : 'ok';
        var label = !m.active ? '停用' : m.days_left === null ? '未排定' : m.days_left < 0 ? '逾期 ' + (-m.days_left) + ' 天' : m.days_left === 0 ? '今天到期' : m.days_left + ' 天後';
        return html`<div class="row"><span class="row-icon">🔧</span><div class="row-main"><b>${m.name}</b>
          <small>${m.period_months ? '每 ' + m.period_months + ' 個月' : '不定期'}${m.next_due ? '・下次 ' + L.fmtDay(m.next_due) : ''}${m.last_done ? '・上次 ' + L.fmtDay(m.last_done) : ''}</small>
          ${m.vendor ? html`<small>${m.vendor}${m.vendor_phone ? html` <a href="tel:${m.vendor_phone}">${m.vendor_phone}</a>` : ''}</small>` : ''}
          ${m.note ? html`<small class="progress">${m.note}</small>` : ''}</div>
          ${L.badge(label, tone)}
          <div class="row-actions"><button class="btn small primary" data-act="mt-done" data-id="${m.id}" data-name="${m.name}">完成</button>
          <button class="btn small ghost" data-act="mt-logs" data-id="${m.id}" data-name="${m.name}">紀錄</button>
          ${c ? html`<button class="btn small ghost" data-act="crud-edit" data-table="maintenance" data-json="${JSON.stringify(m)}">編輯</button>` : ''}</div></div>`;
      })}</section>`;
  }, { level: STAFF });
  L.act('mt-done', function (el) {
    L.modal('完成：' + el.dataset.name, html`<form class="form" data-submit="mt-done"><input type="hidden" name="id" value="${el.dataset.id}">
      ${L.fields([{ k: 'date', label: '完成日期', type: 'date', value: L.today(), required: true }, { k: 'cost', label: '費用', type: 'number', min: 0 }, { k: 'note', label: '紀錄', type: 'textarea', rows: 3, placeholder: '例：更換導靴，廠商保養單編號…' }])}
      <button class="btn primary block" type="submit">記錄完成</button></form>`);
  });
  L.submit('mt-done', async function (d) { var r = await api('mt.done', d); L.closeModal(); L.toast(r.next_due ? '已記錄，下次 ' + r.next_due : '已記錄'); L.refresh(true); });
  L.act('mt-logs', async function (el) {
    var logs = await api('mt.logs', { id: el.dataset.id });
    L.modal(el.dataset.name + ' 紀錄', logs.length ? html`<table class="table"><thead><tr><th>日期</th><th>紀錄</th><th>費用</th></tr></thead><tbody>${logs.map(function (l) { return html`<tr><td>${l.date}</td><td>${l.note}<br><small class="muted">${l.by}</small></td><td class="num">${l.cost ? L.money(l.cost) : ''}</td></tr>`; })}</tbody></table>` : html`<p class="muted">還沒有紀錄。</p>`, { noFocus: true });
  });

  // ===================================================================
  // 通用的簡單資料表頁面
  // ===================================================================
  var CRUD_FIELDS = {
    facilities: [
      { k: 'name', label: '名稱', required: true }, { k: 'location', label: '位置' },
      { k: 'description', label: '說明', type: 'textarea', rows: 2 },
      { k: 'open_time', label: '開放', type: 'time' }, { k: 'close_time', label: '結束', type: 'time' },
      { k: 'slot_minutes', label: '每格分鐘', type: 'number', min: 15, step: 15 },
      { k: 'capacity', label: '每時段容量', type: 'number', min: 1, hint: '1 = 整個時段由一戶使用；大於 1 = 每時段可容納人數（如健身房）' },
      { k: 'max_days_ahead', label: '可提前幾天預約', type: 'number', min: 0 },
      { k: 'max_per_week', label: '每戶每週上限', type: 'number', min: 0, hint: '0 = 不限' },
      { k: 'fee', label: '使用費', type: 'number', min: 0 }, { k: 'sort', label: '排序', type: 'number' },
      { k: 'rules', label: '使用規則', type: 'textarea', rows: 3 },
      { k: 'need_approval', label: '需管理室審核', type: 'checkbox' }, { k: 'active', label: '開放預約', type: 'checkbox' }
    ],
    vendors: [
      { k: 'name', label: '廠商名稱', required: true }, { k: 'category', label: '類別', placeholder: '電梯、消防、清潔…' },
      { k: 'contact', label: '聯絡人' }, { k: 'phone', label: '電話', type: 'tel' },
      { k: 'contract_end', label: '合約到期日', type: 'date', hint: '到期前 30 天會提醒' }, { k: 'note', label: '備註', type: 'textarea', rows: 2 }
    ],
    documents: [
      { k: 'title', label: '名稱', required: true }, { k: 'category', label: '分類', type: 'select', options: ['規約', '表單', '會議紀錄', '財務', '合約', '其他'] },
      { k: 'url', label: '連結（Google 雲端硬碟等）', type: 'url', required: true, full: true }, { k: 'note', label: '說明', full: true },
      { k: 'public', label: '公開給住戶', type: 'checkbox' }
    ],
    contacts: [
      { k: 'name', label: '名稱', required: true }, { k: 'phone', label: '電話', required: true, type: 'tel' },
      { k: 'note', label: '說明' }, { k: 'sort', label: '排序', type: 'number' }
    ],
    maintenance: [
      { k: 'name', label: '項目', required: true }, { k: 'category', label: '類別' },
      { k: 'vendor_id', label: '廠商', type: 'select', options: [] },
      { k: 'period_months', label: '週期（月）', type: 'number', min: 0, hint: '0 = 不定期' },
      { k: 'next_due', label: '下次到期', type: 'date' }, { k: 'last_done', label: '上次完成', type: 'date' },
      { k: 'remind_days', label: '提前幾天提醒', type: 'number', min: 0 },
      { k: 'note', label: '說明', type: 'textarea', rows: 2 }, { k: 'active', label: '啟用', type: 'checkbox' }
    ]
  };
  var CRUD_TITLE = { facilities: '公設', vendors: '廠商', documents: '文件', contacts: '常用電話', maintenance: '保養項目' };

  function crudRoute(path, table, title, level, rowFn, sub) {
    L.route(path, async function () {
      var list = await api('crud.list', { table: table });
      return html`${L.pageHead(title, { actions: html`<button class="btn small primary" data-act="crud-edit" data-table="${table}">＋ 新增</button>` })}
        ${sub ? html`<p class="page-sub">${sub}</p>` : ''}
        <section class="card list">${list.length ? list.map(function (r) {
          return html`<div class="row">${rowFn(r)}<button class="btn small ghost" data-act="crud-edit" data-table="${table}" data-json="${JSON.stringify(r)}">編輯</button></div>`;
        }) : L.empty('還沒有資料')}</section>`;
    }, { level: level });
  }
  crudRoute('admin/facilities', 'facilities', '公設設定', COMMITTEE, function (f) {
    return html`<div class="row-main"><b>${f.name}${f.active ? '' : '（停用）'}</b><small>${f.open_time}–${f.close_time}・每格 ${f.slot_minutes} 分・容量 ${f.capacity}${f.need_approval ? '・需審核' : ''}${f.max_per_week ? '・每週 ' + f.max_per_week + ' 次' : ''}</small></div>`;
  });
  crudRoute('admin/vendors', 'vendors', '廠商通訊錄', STAFF, function (v) {
    return html`<div class="row-main"><b>${v.name}</b><small>${v.category}${v.contact ? '・' + v.contact : ''}${v.phone ? html`・<a href="tel:${v.phone}">${v.phone}</a>` : ''}${v.contract_end ? '・合約至 ' + v.contract_end : ''}</small></div>`;
  });
  crudRoute('admin/docs', 'documents', '文件管理', COMMITTEE, function (d) {
    return html`<div class="row-main"><b>${d.title}</b><small>${d.category}・${d.public ? '公開' : '委員限定'}</small></div>`;
  }, '文件本身請放在 Google 雲端硬碟等處，並把共用連結貼在這裡。');
  crudRoute('admin/contacts', 'contacts', '常用電話', STAFF, function (c) {
    return html`<div class="row-main"><b>${c.name}</b><small>${c.phone}${c.note ? '・' + c.note : ''}</small></div>`;
  });

  L.act('crud-edit', async function (el) {
    var table = el.dataset.table;
    var row = el.dataset.json ? JSON.parse(el.dataset.json) : { active: true, public: true };
    var defs = CRUD_FIELDS[table].map(function (f) { return Object.assign({}, f); });
    if (table === 'maintenance') {
      var vs = await api('crud.list', { table: 'vendors' });
      defs.forEach(function (f) { if (f.k === 'vendor_id') f.options = [{ v: '', l: '（無）' }].concat(vs.map(function (v) { return { v: v.id, l: v.name }; })); });
    }
    var checks = defs.filter(function (f) { return f.type === 'checkbox'; });
    var others = defs.filter(function (f) { return f.type !== 'checkbox'; });
    L.modal((row.id ? '編輯' : '新增') + CRUD_TITLE[table], html`<form class="form" data-submit="crud-save">
      <input type="hidden" name="_table" value="${table}"><input type="hidden" name="id" value="${row.id || ''}">
      ${L.fields(others, row)}
      <div class="checks">${checks.map(function (f) { return L.field(f, row[f.k]); })}</div>
      <div class="row-btns">${row.id ? html`<button class="btn ghost danger" type="button" data-act="crud-delete" data-table="${table}" data-id="${row.id}">刪除</button>` : ''}<button class="btn primary" type="submit">儲存</button></div></form>`, { wide: table === 'facilities' });
  });
  L.submit('crud-save', async function (d) {
    var table = d._table; delete d._table;
    if (!d.id) delete d.id;
    await api('crud.save', { table: table, row: d });
    L.closeModal();
    L.toast('已儲存');
    L.refresh(true);
  });
  L.act('crud-delete', async function (el) {
    if (!(await L.confirm('刪除這筆資料？', '刪除', true))) return;
    await api('crud.delete', { table: el.dataset.table, id: el.dataset.id });
    L.closeModal();
    L.refresh(true);
  });

  // ===================================================================
  // 系統與 LINE 設定
  // ===================================================================
  var PUSH_SETTINGS = [
    ['push_pkg_unit', '包裹到件通知該戶住戶', '每件約 1–3 則（依同戶綁定人數）'],
    ['push_case_user', '報修進度更新通知報修人', '每次狀態改變 1 則'],
    ['push_bill_user', '管理費入帳通知該戶', '每次入帳 1–3 則'],
    ['push_visitor_user', '訪客抵達通知住戶', '每位訪客 1 則'],
    ['push_case_committee', '新報修通知管委會群組', '每件 × 群組人數'],
    ['push_vote_committee', '新的委員會表決通知管委會群組', '每次 × 群組人數'],
    ['push_booking_committee', '需審核的預約通知管委會群組', '每筆 × 群組人數'],
    ['push_digest_committee', '每日到期提醒（保養、合約、逾期決議）', '有新提醒的日子 × 群組人數'],
    ['push_ann_residents', '允許公告與住戶調查推播到住戶群組', '每次 × 群組人數，住戶群組人多時很快用完額度'],
    ['greet_new_members', '有人加入住戶群組時，小幫手打招呼', '回覆訊息不計費；預設關閉，避免在現有群組裡太吵']
  ];

  L.route('admin/settings', async function () {
    var r = await Promise.all([api('settings.get'), api('line.status').catch(function (e) { return { error: e.message }; })]);
    var s = r[0].settings, groups = r[0].groups, st = r[1];
    var counts = (st && st.memberCounts) || {};
    return html`${L.pageHead('系統與 LINE 設定')}
      <form class="card form" data-submit="settings-save">
        <div class="card-head"><h2>社區資料</h2></div>
        ${L.fields([
          { k: 'community_name', label: '社區名稱', required: true },
          { k: 'office_hours', label: '管理室服務時間' },
          { k: 'payment_info', label: '管理費繳費方式（住戶在「管理費」頁看到）', type: 'textarea', rows: 5 },
          { k: 'opening_balance', label: '期初結餘（元）', type: 'number', hint: '開始用本平台記帳時，社區帳戶的餘額' },
          { k: 'opening_date', label: '期初日期', type: 'date' }
        ], s)}
        <div class="checks">${L.field({ k: 'bind_requires_approval', label: '住戶綁定戶號後需管理室審核', type: 'checkbox', hint: '關閉時，輸入正確綁定碼即可直接使用' }, s.bind_requires_approval === '1')}</div>
        <div class="card-head"><h2>LINE 自動通知</h2></div>
        <p class="hint">LINE 官方帳號的免費訊息有每月上限。推播給一個人算 1 則；推播到群組時，<b>群組有幾個人就算幾則</b>。用 LINE 回覆指令（例如在群組輸入「選單」）不計費。公告建議用公告頁的「分享到 LINE 聊天室」，由委員自己轉貼，也不計費。</p>
        <div class="checks">${PUSH_SETTINGS.map(function (p) { return L.field({ k: p[0], label: p[1], type: 'checkbox', hint: p[2], full: true }, s[p[0]] === '1'); })}</div>
        <button class="btn primary block" type="submit">儲存設定</button>
      </form>

      <section class="card"><div class="card-head"><h2>LINE 群組</h2></div>
        ${groups.length ? groups.map(function (g) {
          return html`<form class="row" data-submit="group-save"><input type="hidden" name="id" value="${g.id}">
            <div class="row-main"><b>${g.name || '（未取得群組名稱）'}${g.active ? '' : '（已退出）'}</b><small class="mono">${g.id.slice(0, 12)}…${counts[g.id] ? '・' + counts[g.id] + ' 人（每次推播約 ' + counts[g.id] + ' 則）' : ''}</small></div>
            <select name="kind">${[['committee', '管委會群組'], ['residents', '住戶群組'], ['other', '其他（不通知）']].map(function (k) { return html`<option value="${k[0]}"${g.kind === k[0] ? raw(' selected') : ''}>${k[1]}</option>`; })}</select>
            <button class="btn small" type="submit">儲存</button></form>`;
        }) : html`<p class="muted">官方帳號還沒有被邀請進任何群組。不必另開新群組：把官方帳號邀請進現有的管委會群組、住戶群組，回到這裡為每個群組選用途即可（也可以由管理員在群組裡輸入「設定管委會群組」）。</p>`}
        ${groups.length ? html`<p class="hint">剛邀請進去的群組會出現在這裡，選好用途後按「儲存」。設為「其他」的群組不會收到任何通知，小幫手只回應「選單」等指令。</p>` : ''}
      </section>

      <section class="card"><div class="card-head"><h2>LINE 連線狀態</h2></div>
        ${st.error ? html`<p class="muted">${st.error}</p>` : html`
          <dl class="dl"><dt>Messaging API</dt><dd>${st.enabled ? '✅ 已設定' : '⚠️ 未設定（通知只會出現在下方預覽）'}</dd>
          <dt>LIFF</dt><dd>${r[0].line.liffId ? '✅ ' + r[0].line.liffId : '⚠️ 未設定（住戶無法用 LINE 登入）'}</dd>
          ${st.quota ? html`<dt>本月訊息</dt><dd>已用 ${st.quota.used === undefined ? '?' : st.quota.used} 則${st.quota.type === 'limited' ? '／上限 ' + st.quota.limit + ' 則' : '（無上限方案）'}</dd>` : ''}</dl>
          ${st.quota && st.quota.type === 'limited' ? html`<div class="meter"><div style="width:${Math.min(100, Math.round(100 * (st.quota.used || 0) / Math.max(1, st.quota.limit)))}%"></div></div>` : ''}
          <h3 class="sub-h">最近的通知${st.enabled ? '' : '（未送出，僅預覽）'}</h3>
          ${st.outbox && st.outbox.length ? html`<div class="outbox">${st.outbox.map(function (o) {
            return html`<div class="ob"><small>${L.fmtTime(o.at)} → ${o.to.slice(0, 10)}…</small>${o.messages.map(function (m) { return html`<p>${m.altText || m.text || ''}</p>`; })}</div>`;
          })}</div>` : html`<p class="muted">還沒有通知。</p>`}`}
      </section>
      <button class="btn block ghost" data-go="admin/audit">查看操作紀錄</button>`;
  }, { level: ADMIN });
  L.submit('settings-save', async function (d) {
    var out = {};
    Object.keys(d).forEach(function (k) { out[k] = typeof d[k] === 'boolean' ? (d[k] ? '1' : '0') : d[k]; });
    await api('settings.save', { settings: out });
    await window.LipuApp.loadMe();
    L.toast('已儲存');
    L.refresh(true);
  });
  L.submit('group-save', async function (d) { await api('group.set', d); L.toast('已儲存'); L.refresh(true); });

  L.route('admin/audit', async function () {
    var list = await api('audit.list', { limit: 300 });
    return html`${L.pageHead('操作紀錄', { sub: '重要的管理操作都會記錄誰在什麼時候做了什麼。' })}
      <section class="card"><table class="table"><thead><tr><th>時間</th><th>人員</th><th>操作</th></tr></thead><tbody>
        ${list.map(function (a) { return html`<tr><td class="nowrap">${L.fmtTime(a.created_at)}</td><td>${a.who}</td><td><b>${a.action}</b><br><small class="muted">${a.detail.slice(0, 200)}</small></td></tr>`; })}
      </tbody></table></section>`;
  }, { level: ADMIN });
})();
