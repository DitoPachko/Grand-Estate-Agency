'use strict';

/* =====================================================================
   GRAND ESTATE CRM — FRONTEND (API CLIENT)
   ===================================================================== */
(function () {
  const TOKEN_KEY = 'ge_token';
  const USER_KEY = 'ge_user';

  let token = localStorage.getItem(TOKEN_KEY) || null;
  let currentUser = null;
  try {
    currentUser = JSON.parse(localStorage.getItem(USER_KEY) || 'null');
  } catch (e) {
    currentUser = null;
  }

  let flatsCache = [];
  let usersCache = [];
  let contractsCache = [];
  let activeTab = 'flats';
  let confirmCallback = null;

  /* ---------------- API client ---------------- */

  async function api(path, options = {}) {
    const opts = {
      method: options.method || 'GET',
      headers: { 'Content-Type': 'application/json' },
    };
    if (token) opts.headers['Authorization'] = 'Bearer ' + token;
    if (options.body !== undefined) opts.body = JSON.stringify(options.body);

    const res = await fetch(path, opts);
    let data = null;
    try {
      data = await res.json();
    } catch (e) {
      /* non-JSON response */
    }
    if (res.status === 401 && token) {
      forceLogout();
      throw new Error((data && data.error) || 'Session expired');
    }
    if (!res.ok) {
      throw new Error((data && data.error) || 'Request failed (' + res.status + ')');
    }
    return data;
  }

  /* ---------------- DOM helpers ---------------- */

  const $ = (id) => document.getElementById(id);

  function showToast(message, isError = false) {
    const container = $('toastContainer');
    const toast = document.createElement('div');
    toast.className = 'toast' + (isError ? ' error' : '');
    toast.innerHTML = `<span></span><span>${isError ? '!' : '✓'}</span>`;
    toast.firstElementChild.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transition = 'opacity 0.25s';
      setTimeout(() => toast.remove(), 260);
    }, 2600);
  }

  function escapeHtml(val) {
    if (val === null || val === undefined) return '';
    return String(val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function copyToClipboard(text, label) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      showToast(`${label} დაკოპირდა: ${text}`);
    } catch (err) {
      showToast('კოპირება ვერ მოხერხდა', true);
    }
    document.body.removeChild(ta);
  }

  /* ---------------- Data normalization ---------------- */

  function normalizeFlat(f) {
    return {
      id: f.id,
      myhomeId: f.myhome_id || '',
      ssId: f.ss_id || '',
      landlordName: f.landlord_name || '',
      landlordPhone: f.landlord_phone || '',
      address: f.address || '',
      rooms: f.rooms || '',
      floor: f.floor || '',
      price: f.price,
      currency: f.currency || '$',
      status: f.status || 'თავისუფალი',
      notes: f.notes || '',
      agentId: f.agent_id || '',
      agentEmail: f.agent_email || '',
      agentName: f.agent_name || '',
      createdAt: f.created_at || '',
      updatedAt: f.updated_at || '',
    };
  }

  function flatPayload(flat) {
    return {
      myhomeId: flat.myhomeId,
      ssId: flat.ssId,
      landlordName: flat.landlordName,
      landlordPhone: flat.landlordPhone,
      address: flat.address,
      rooms: flat.rooms,
      floor: flat.floor,
      price: flat.price,
      currency: flat.currency,
      status: flat.status,
      notes: flat.notes,
    };
  }

  /* ---------------- Auth ---------------- */

  const authScreen = $('authScreen');
  const appShell = $('appShell');
  const authError = $('authError');
  const authSubmitBtn = $('authSubmitBtn');

  $('authForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    authError.classList.add('hidden');
    authSubmitBtn.disabled = true;

    const email = $('authEmail').value.trim().toLowerCase();
    const password = $('authPassword').value;

    try {
      const data = await api('/api/auth/login', {
        method: 'POST',
        body: { email, password },
      });
      token = data.token;
      currentUser = data.user;
      localStorage.setItem(TOKEN_KEY, token);
      localStorage.setItem(USER_KEY, JSON.stringify(currentUser));
      $('authForm').reset();
      await enterWorkspace();
      showToast(`მოგესალმებით, ${currentUser.name}!`);
    } catch (err) {
      authError.textContent = err.message;
      authError.classList.remove('hidden');
    } finally {
      authSubmitBtn.disabled = false;
    }
  });

  function forceLogout() {
    token = null;
    currentUser = null;
    flatsCache = [];
    usersCache = [];
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    appShell.classList.add('hidden');
    authScreen.classList.remove('hidden');
    $('authForm').reset();
  }

  $('logoutBtn').addEventListener('click', () => {
    forceLogout();
    showToast('თქვენ გამოხვედით სისტემიდან');
  });

  /* ---------------- Workspace ---------------- */

  async function loadData() {
    const isAdmin = currentUser.role === 'admin';
    const requests = [api('/api/flats').then((d) => { flatsCache = (d.flats || []).map(normalizeFlat); })];
    requests.push(api('/api/contracts').then((d) => { contractsCache = d.contracts || []; }));
    if (isAdmin) {
      requests.push(api('/api/users').then((d) => { usersCache = d.users || []; }));
    } else {
      usersCache = [];
    }
    await Promise.all(requests);
  }

  async function enterWorkspace() {
    authScreen.classList.add('hidden');
    appShell.classList.remove('hidden');

    const isAdmin = currentUser.role === 'admin';
    $('sidebarUserName').textContent = currentUser.name;

    const roleBadge = $('sidebarRoleBadge');
    roleBadge.textContent = isAdmin ? 'ადმინისტრატორი' : 'აგენტი';
    roleBadge.className = 'role-badge ' + (isAdmin ? 'admin' : 'agent');

    $('navAgentsBtn').classList.toggle('hidden', !isAdmin);
    $('agentFilter').classList.toggle('hidden', !isAdmin);
    $('thAgentCol').classList.toggle('hidden', !isAdmin);
    $('openPasswordBtn').classList.toggle('hidden', !isAdmin);
    $('contractsScopeText').textContent = isAdmin
      ? 'სააგენტოს ყველა ხელშეკრულება'
      : 'თქვენ მიერ შექმნილი ხელშეკრულებები';
    $('flatsScopeText').textContent = isAdmin
      ? 'სააგენტოს სრული ბაზა — ყველა აგენტის მიერ ატვირთული ბინები'
      : 'თქვენ მიერ ატვირთული განცხადებების ბაზა';

    if (isAdmin) populateAgentFilter();

    switchWorkspaceTab('flats');
    await loadData();
    renderAll();
  }

  function switchWorkspaceTab(tabName) {
    activeTab = tabName;
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });

    const viewFlats = $('viewFlats');
    const viewAgents = $('viewAgents');
    const viewContracts = $('viewContracts');

    viewFlats.classList.add('hidden');
    viewAgents.classList.add('hidden');
    viewContracts.classList.add('hidden');

    if (tabName === 'agents' && currentUser.role === 'admin') {
      viewAgents.classList.remove('hidden');
      renderAgentsTable();
    } else if (tabName === 'contracts') {
      viewContracts.classList.remove('hidden');
      renderContractsTable();
      // Attach button listener now that the button is in DOM
      const openContractBtn = $('openContractBtn');
      if (openContractBtn && !openContractBtn.hasAttribute('data-listener-attached')) {
        openContractBtn.addEventListener('click', () => openContractModal());
        openContractBtn.setAttribute('data-listener-attached', 'true');
      }
    } else {
      viewFlats.classList.remove('hidden');
      renderFlatsTable();
    }
    closeMobileSidebar();
  }

  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchWorkspaceTab(btn.dataset.tab));
  });

  // Mobile Sidebar Drawer
  const sidebar = $('sidebar');
  const sidebarOverlay = $('sidebarOverlay');
  $('mobileMenuBtn').addEventListener('click', () => {
    sidebar.classList.add('open');
    sidebarOverlay.classList.remove('hidden');
  });
  function closeMobileSidebar() {
    sidebar.classList.remove('open');
    sidebarOverlay.classList.add('hidden');
  }
  sidebarOverlay.addEventListener('click', closeMobileSidebar);

  /* ---------------- Flats table ---------------- */

  function renderAll() {
    renderFlatsTable();
    if (currentUser && currentUser.role === 'admin') {
      populateAgentFilter();
      renderAgentsTable();
    }
  }

  function renderFlatsTable() {
    const isAdmin = currentUser.role === 'admin';
    const accessibleFlats = flatsCache;

    const total = accessibleFlats.length;
    const available = accessibleFlats.filter((f) => f.status === 'თავისუფალი').length;
    const rented = accessibleFlats.filter((f) => f.status === 'გაქირავებული').length;

    const usdPrices = accessibleFlats
      .filter((f) => (f.currency || '$') === '$' && Number(f.price) > 0)
      .map((f) => Number(f.price));
    const avgUsd = usdPrices.length
      ? Math.round(usdPrices.reduce((acc, v) => acc + v, 0) / usdPrices.length)
      : 0;

    $('kpiTotal').textContent = total;
    $('kpiAvailable').textContent = available;
    $('kpiRented').textContent = rented;
    $('kpiAvgPrice').textContent = `$${avgUsd.toLocaleString()}`;

    const searchTerm = $('searchInput').value.trim().toLowerCase();
    const statusVal = $('statusFilter').value;
    const agentVal = $('agentFilter').value;

    const filtered = accessibleFlats.filter((flat) => {
      if (statusVal !== 'all' && flat.status !== statusVal) return false;
      if (isAdmin && agentVal !== 'all' && (flat.agentEmail || '').toLowerCase() !== agentVal.toLowerCase()) {
        return false;
      }
      if (searchTerm) {
        const searchable = [
          flat.myhomeId,
          flat.ssId,
          flat.landlordName,
          flat.landlordPhone,
          flat.address,
          flat.agentName,
          flat.notes,
          flat.rooms,
          flat.floor,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!searchable.includes(searchTerm)) return false;
      }
      return true;
    });

    const tbody = $('flatsTableBody');
    const emptyState = $('emptyFlatsState');
    tbody.innerHTML = '';

    if (filtered.length === 0) {
      emptyState.classList.remove('hidden');
      return;
    }
    emptyState.classList.add('hidden');

    filtered.forEach((flat) => {
      const isAvail = flat.status === 'თავისუფალი';
      const myhomeCell = flat.myhomeId
        ? `<div class="id-chip tabular">
             <a href="https://www.myhome.ge/pr/${encodeURIComponent(flat.myhomeId)}" target="_blank" rel="noopener">${escapeHtml(flat.myhomeId)}</a>
             <button type="button" class="copy-mini-btn" data-copy="${escapeHtml(flat.myhomeId)}" data-label="MyHome ID" title="კოპირება">
               <svg width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>
             </button>
           </div>`
        : '<span style="color: var(--text-muted);">—</span>';

      const ssCell = flat.ssId
        ? `<div class="id-chip tabular">
             <a href="https://home.ss.ge/ka/udzravi-qoneba/${encodeURIComponent(flat.ssId)}" target="_blank" rel="noopener">${escapeHtml(flat.ssId)}</a>
             <button type="button" class="copy-mini-btn" data-copy="${escapeHtml(flat.ssId)}" data-label="SS.ge ID" title="კოპირება">
               <svg width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>
             </button>
           </div>`
        : '<span style="color: var(--text-muted);">—</span>';

      const priceFormatted =
        (flat.currency || '$') === '$'
          ? `$${Number(flat.price).toLocaleString()}`
          : `${Number(flat.price).toLocaleString()} ₾`;

      const agentTd = isAdmin
        ? `<td><span class="agent-tag">${escapeHtml(flat.agentName || flat.agentEmail)}</span></td>`
        : '';

      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${myhomeCell}</td>
        <td>${ssCell}</td>
        <td style="font-weight: 700; color: var(--navy);">${escapeHtml(flat.landlordName)}</td>
        <td class="tabular">
          <div style="display: inline-flex; align-items: center; gap: 6px;">
            <a href="tel:${escapeHtml(flat.landlordPhone)}" style="font-weight: 700; color: var(--navy); text-decoration: none;">${escapeHtml(flat.landlordPhone)}</a>
            <button type="button" class="copy-mini-btn" data-copy="${escapeHtml(flat.landlordPhone)}" data-label="ტელეფონი" title="ნომრის კოპირება">
              <svg width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>
            </button>
          </div>
        </td>
        <td style="max-width: 240px;">
          <div style="font-weight: 600; color: var(--navy);">${escapeHtml(flat.address)}</div>
          ${flat.notes ? `<div style="font-size: 11px; color: var(--text-muted); margin-top: 2px;">${escapeHtml(flat.notes)}</div>` : ''}
        </td>
        <td style="text-align: center;" class="tabular"><span class="metric-pill">${escapeHtml(flat.rooms)}</span></td>
        <td style="text-align: center;" class="tabular"><span class="metric-pill">${escapeHtml(flat.floor)}</span></td>
        <td class="tabular" style="font-weight: 800; color: var(--gold-dark); font-size: 14px;">${priceFormatted}</td>
        <td>
          <button type="button" class="status-pill ${isAvail ? 'available' : 'rented'}" data-action="toggle-status" data-id="${escapeHtml(flat.id)}" title="დააჭირეთ სტატუსის შესაცვლელად">
            ${escapeHtml(flat.status)}
          </button>
        </td>
        ${agentTd}
        <td style="text-align: right;">
          <div class="row-actions">
            <button type="button" class="icon-action-btn" data-action="contract" data-id="${escapeHtml(flat.id)}" title="ხელშეკრულების შექმნა">
              <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
            </button>
            <button type="button" class="icon-action-btn" data-action="edit" data-id="${escapeHtml(flat.id)}" title="რედაქტირება">
              <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
            </button>
            <button type="button" class="icon-action-btn delete" data-action="delete" data-id="${escapeHtml(flat.id)}" title="წაშლა">
              <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
            </button>
          </div>
        </td>
      `;
      tbody.appendChild(tr);
    });
  }

  $('flatsTableBody').addEventListener('click', async (e) => {
    const copyBtn = e.target.closest('[data-copy]');
    if (copyBtn) {
      copyToClipboard(copyBtn.dataset.copy, copyBtn.dataset.label || 'ტექსტი');
      return;
    }

    const actionBtn = e.target.closest('[data-action]');
    if (!actionBtn) return;

    const action = actionBtn.dataset.action;
    const flatId = actionBtn.dataset.id;
    const flat = flatsCache.find((f) => f.id === flatId);
    if (!flat) return;

    try {
      if (action === 'toggle-status') {
        const newStatus = flat.status === 'თავისუფალი' ? 'გაქირავებული' : 'თავისუფალი';
        const payload = flatPayload(flat);
        payload.status = newStatus;
        await api('/api/flats/' + encodeURIComponent(flatId), { method: 'PUT', body: payload });
        await refreshFlats();
        showToast(`სტატუსი შეიცვალა: ${newStatus}`);
      } else if (action === 'contract') {
        openContractModal(null, flat);
      } else if (action === 'edit') {
        openFlatModal(flat);
      } else if (action === 'delete') {
        openConfirmModal(
          'ბინის წაშლა',
          'დარწმუნებული ხართ, რომ გსურთ ამ ბინის წაშლა ბაზიდან? ეს მოქმედება შეუქცევადია.',
          async () => {
            try {
              await api('/api/flats/' + encodeURIComponent(flatId), { method: 'DELETE' });
              await loadData();
              renderAll();
              showToast('ბინა წაიშალა ბაზიდან');
            } catch (err) {
              showToast(err.message, true);
            }
          }
        );
      }
    } catch (err) {
      showToast(err.message, true);
    }
  });

  async function refreshFlats() {
    const data = await api('/api/flats');
    flatsCache = (data.flats || []).map(normalizeFlat);
    if (currentUser.role === 'admin') {
      const udata = await api('/api/users');
      usersCache = udata.users || [];
    }
  }

  $('searchInput').addEventListener('input', renderFlatsTable);
  $('statusFilter').addEventListener('change', renderFlatsTable);
  $('agentFilter').addEventListener('change', renderFlatsTable);

  /* ---------------- Agents table (admin) ---------------- */

  function populateAgentFilter() {
    const select = $('agentFilter');
    const prev = select.value;
    select.innerHTML = '<option value="all">ყველა აგენტი</option>';
    usersCache.forEach((u) => {
      const opt = document.createElement('option');
      opt.value = u.email;
      opt.textContent = u.name;
      select.appendChild(opt);
    });
    select.value = prev || 'all';
  }

  function renderAgentsTable() {
    if (currentUser.role !== 'admin') return;
    const tbody = $('agentsTableBody');
    tbody.innerHTML = '';

    const adminEmail = (currentUser.email || '').toLowerCase();
    const isMaster = (u) => (u.email || '').toLowerCase() === 'pachkoriadito5@gmail.com';

    usersCache.forEach((u) => {
      const count = u.flatsCount || 0;
      const isUserAdmin = u.role === 'admin';
      const master = isMaster(u);

      const controlsHtml = master
        ? '<span style="font-size: 11px; font-weight: 700; color: var(--text-muted);">მთავარი ადმინისტრატორი</span>'
        : `<div class="row-actions">
             <button type="button" class="btn btn-outline" style="padding: 6px 10px; font-size: 11px;" data-user-action="toggle-role" data-id="${escapeHtml(u.id)}" data-role="${isUserAdmin ? 'agent' : 'admin'}">
               ${isUserAdmin ? 'აგენტად გადაყვანა' : 'ადმინის მინიჭება'}
             </button>
             <button type="button" class="icon-action-btn delete" data-user-action="delete-user" data-id="${escapeHtml(u.id)}" data-name="${escapeHtml(u.name)}" title="მომხმარებლის წაშლა">
               <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
             </button>
           </div>`;

      const passwordPlain = u.password_plain || '';
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td style="font-weight: 700; color: var(--navy);">${escapeHtml(u.name)}</td>
        <td class="tabular">${escapeHtml(u.phone || '—')}</td>
        <td>${escapeHtml(u.email)}</td>
        <td>
          <div style="display: inline-flex; align-items: center; gap: 6px;">
            ${passwordPlain
              ? `<span class="agent-password-blur" data-password="${escapeHtml(passwordPlain)}" style="filter: blur(4px); user-select: none; transition: filter 0.2s;">••••••••</span>
                 <button type="button" class="icon-action-btn" data-toggle-password title="პაროლის ჩვენება">
                   <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path stroke-linecap="round" stroke-linejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>
                 </button>`
              : `<span style="font-size: 11px; color: var(--text-muted); font-style: italic;">არ არის შენახული</span>`
            }
          </div>
        </td>
        <td><span class="role-badge ${isUserAdmin ? 'admin' : 'agent'}">${isUserAdmin ? 'ადმინისტრატორი' : 'აგენტი'}</span></td>
        <td style="text-align: center; font-weight: 800; color: var(--navy);" class="tabular">${count}</td>
        <td style="text-align: right;">${controlsHtml}</td>
      `;
      tbody.appendChild(tr);
    });
    void adminEmail;
  }

  $('agentsTableBody').addEventListener('click', async (e) => {
    const toggleBtn = e.target.closest('[data-toggle-password]');
    if (toggleBtn) {
      const container = toggleBtn.parentElement;
      const blurSpan = container.querySelector('.agent-password-blur');
      if (blurSpan) {
        const isBlurred = blurSpan.style.filter !== 'none';
        blurSpan.style.filter = isBlurred ? 'none' : 'blur(4px)';
        blurSpan.textContent = isBlurred ? blurSpan.dataset.password : '••••••••';
      }
      return;
    }

    const btn = e.target.closest('[data-user-action]');
    if (!btn) return;
    const action = btn.dataset.userAction;
    const userId = btn.dataset.id;

    try {
      if (action === 'toggle-role') {
        await api('/api/users/' + encodeURIComponent(userId), {
          method: 'PUT',
          body: { role: btn.dataset.role },
        });
        await refreshFlats();
        renderAgentsTable();
        showToast('მომხმარებლის როლი განახლდა');
      } else if (action === 'delete-user') {
        openConfirmModal(
          'მომხმარებლის წაშლა',
          `ნამდვილად გსურთ მომხმარებლის (${btn.dataset.name}) წაშლა? მისი ბინები გადაეცემა ადმინისტრატორს.`,
          async () => {
            try {
              await api('/api/users/' + encodeURIComponent(userId), { method: 'DELETE' });
              await refreshFlats();
              renderAgentsTable();
              showToast('მომხმარებელი წაიშალა');
            } catch (err) {
              showToast(err.message, true);
            }
          }
        );
      }
    } catch (err) {
      showToast(err.message, true);
    }
  });

  /* ---------------- Create agent modal (admin) ---------------- */

  const agentModal = $('agentModal');
  const agentForm = $('agentForm');
  const agentFormError = $('agentFormError');

  $('openAddAgentBtn').addEventListener('click', () => {
    agentFormError.classList.add('hidden');
    agentForm.reset();
    agentModal.classList.remove('hidden');
  });

  agentForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    agentFormError.classList.add('hidden');
    try {
      await api('/api/users', {
        method: 'POST',
        body: {
          name: $('aName').value.trim(),
          phone: $('aPhone').value.trim(),
          email: $('aEmail').value.trim().toLowerCase(),
          password: $('aPassword').value,
          role: 'agent',
        },
      });
      agentModal.classList.add('hidden');
      await refreshFlats();
      renderAgentsTable();
      showToast('ახალი აგენტი დამატებულია!');
    } catch (err) {
      agentFormError.textContent = err.message;
      agentFormError.classList.remove('hidden');
    }
  });

  /* ---------------- Flat modal ---------------- */

  const flatModal = $('flatModal');
  const flatForm = $('flatForm');
  const flatFormError = $('flatFormError');

  function openFlatModal(flat = null) {
    flatFormError.classList.add('hidden');
    flatForm.reset();

    if (flat) {
      $('flatModalTitle').textContent = 'ბინის რედაქტირება';
      $('editFlatId').value = flat.id;
      $('fMyhomeId').value = flat.myhomeId || '';
      $('fSsId').value = flat.ssId || '';
      $('fLandlordName').value = flat.landlordName || '';
      $('fLandlordPhone').value = flat.landlordPhone || '';
      $('fAddress').value = flat.address || '';
      $('fRooms').value = flat.rooms || '';
      $('fFloor').value = flat.floor || '';
      $('fPrice').value = flat.price || '';
      $('fCurrency').value = flat.currency || '$';
      $('fStatus').value = flat.status || 'თავისუფალი';
      $('fNotes').value = flat.notes || '';
    } else {
      $('flatModalTitle').textContent = 'ახალი ბინის დამატება';
      $('editFlatId').value = '';
      $('fCurrency').value = '$';
      $('fStatus').value = 'თავისუფალი';
    }

    flatModal.classList.remove('hidden');
  }

  function closeFlatModal() {
    flatModal.classList.add('hidden');
  }

  $('openAddFlatBtn').addEventListener('click', () => openFlatModal(null));
  $('closeFlatModalBtn').addEventListener('click', closeFlatModal);
  $('cancelFlatModalBtn').addEventListener('click', closeFlatModal);

  flatForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    flatFormError.classList.add('hidden');

    const roomsVal = $('fRooms').value.trim();
    const floorVal = $('fFloor').value.trim();
    const slashRegex = /^\d+\s*\/\s*\d+$/;

    if (!slashRegex.test(roomsVal)) {
      flatFormError.textContent = 'ოთახები/საძინებელი მიუთითეთ ფორმატით: 3/2';
      flatFormError.classList.remove('hidden');
      return;
    }
    if (!slashRegex.test(floorVal)) {
      flatFormError.textContent = 'სართული მიუთითეთ ფორმატით: 14/3';
      flatFormError.classList.remove('hidden');
      return;
    }

    const editId = $('editFlatId').value;
    const payload = {
      myhomeId: $('fMyhomeId').value.trim(),
      ssId: $('fSsId').value.trim(),
      landlordName: $('fLandlordName').value.trim(),
      landlordPhone: $('fLandlordPhone').value.trim(),
      address: $('fAddress').value.trim(),
      rooms: roomsVal.replace(/\s+/g, ''),
      floor: floorVal.replace(/\s+/g, ''),
      price: Number($('fPrice').value),
      currency: $('fCurrency').value,
      status: $('fStatus').value,
      notes: $('fNotes').value.trim(),
    };

    try {
      if (editId) {
        await api('/api/flats/' + encodeURIComponent(editId), { method: 'PUT', body: payload });
        showToast('ბინის მონაცემები განახლდა!');
      } else {
        await api('/api/flats', { method: 'POST', body: payload });
        showToast('ახალი ბინა დაემატა ბაზაში!');
      }
      closeFlatModal();
      await loadData();
      renderAll();
    } catch (err) {
      flatFormError.textContent = err.message;
      flatFormError.classList.remove('hidden');
    }
  });

  /* ---------------- Confirm modal ---------------- */

  const confirmModal = $('confirmModal');

  function openConfirmModal(title, message, onYes) {
    $('confirmTitle').textContent = title;
    $('confirmMessage').textContent = message;
    confirmCallback = onYes;
    confirmModal.classList.remove('hidden');
  }

  $('confirmCancelBtn').addEventListener('click', () => {
    confirmCallback = null;
    confirmModal.classList.add('hidden');
  });

  $('confirmYesBtn').addEventListener('click', async () => {
    const cb = confirmCallback;
    confirmCallback = null;
    confirmModal.classList.add('hidden');
    if (typeof cb === 'function') await cb();
  });

  // Generic modal close via data-close-modal + backdrop click + Escape
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      $(btn.dataset.closeModal).classList.add('hidden');
    });
  });
  document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) backdrop.classList.add('hidden');
    });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      document.querySelectorAll('.modal-backdrop').forEach((m) => m.classList.add('hidden'));
    }
  });

  /* ---------------- Change password modal ---------------- */

  const passwordModal = $('passwordModal');
  const passwordForm = $('passwordForm');
  const passwordFormError = $('passwordFormError');

  $('openPasswordBtn').addEventListener('click', () => {
    passwordFormError.classList.add('hidden');
    passwordForm.reset();
    passwordModal.classList.remove('hidden');
  });

  passwordForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    passwordFormError.classList.add('hidden');

    const current = $('pCurrent').value;
    const next = $('pNew').value;
    const confirm = $('pConfirm').value;

    if (next !== confirm) {
      passwordFormError.textContent = 'ახალი პაროლები არ ემთხვევა.';
      passwordFormError.classList.remove('hidden');
      return;
    }

    try {
      await api('/api/account/password', {
        method: 'POST',
        body: { currentPassword: current, newPassword: next },
      });
      passwordModal.classList.add('hidden');
      showToast('პაროლი წარმატებით შეიცვალა');
    } catch (err) {
      passwordFormError.textContent = err.message;
      passwordFormError.classList.remove('hidden');
    }
  });

  /* ---------------- Contracts table ---------------- */

  function renderContractsTable() {
    const tbody = $('contractsTableBody');
    const emptyState = $('emptyContractsState');
    tbody.innerHTML = '';

    const isAdmin = currentUser.role === 'admin';
    const filtered = isAdmin ? contractsCache : contractsCache.filter(c => c.agent_id === currentUser.id);

    if (filtered.length === 0) {
      emptyState.classList.remove('hidden');
      return;
    }
    emptyState.classList.add('hidden');

    filtered.forEach((c) => {
      const isSigned = c.status === 'signed';
      const statusBadge = isSigned
        ? `<span class="status-pill rented" style="font-size: 11px;">ხელმოწერილი</span>`
        : `<span class="status-pill available" style="font-size: 11px;">მონახაზი</span>`;

      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td class="tabular" style="font-weight: 700; color: var(--navy);">${escapeHtml(c.contract_no || '')}</td>
        <td>${escapeHtml(c.contract_type === 'lease' ? 'ბინის ქირავნობა' : 'სააგენტოს ხელშეკრულება')}</td>
        <td style="font-weight: 600;">${escapeHtml(c.landlord_name || '')} / ${escapeHtml(c.tenant_name || '—')}</td>
        <td style="font-weight: 700; color: var(--gold-dark);">${escapeHtml(c.property_address || '')}</td>
        <td class="tabular" style="font-size: 12px; color: var(--text-muted);">${escapeHtml(c.created_at || '').slice(0, 10)}</td>
        <td>${statusBadge}</td>
        <td style="text-align: right;">
          <div class="row-actions">
            <button type="button" class="icon-action-btn" data-contract-action="view" data-id="${escapeHtml(c.id)}" title="ნახვა">
              <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path stroke-linecap="round" stroke-linejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>
            </button>
            ${isSigned ? `
              <button type="button" class="icon-action-btn" data-contract-action="pdf" data-id="${escapeHtml(c.id)}" title="PDF გადმოწერა">
                <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
              </button>
            ` : ''}
            <button type="button" class="icon-action-btn delete" data-contract-action="delete" data-id="${escapeHtml(c.id)}" title="წაშლა">
              <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
            </button>
          </div>
        </td>
      `;
      tbody.appendChild(tr);
    });
  }

  $('contractsTableBody').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-contract-action]');
    if (!btn) return;
    const action = btn.dataset.contractAction;
    const contractId = btn.dataset.id;

    try {
      if (action === 'view') {
        const contract = contractsCache.find(c => c.id === contractId);
        if (contract) openContractModal(contract);
      } else if (action === 'pdf') {
        const contract = contractsCache.find(c => c.id === contractId);
        if (contract) generateContractPDF(contract);
      } else if (action === 'delete') {
        openConfirmModal(
          'ხელშეკრულების წაშლა',
          'დარწმუნებული ხართ, რომ გსურთ ამ ხელშეკრულების წაშლა?',
          async () => {
            try {
              await api('/api/contracts/' + encodeURIComponent(contractId), { method: 'DELETE' });
              contractsCache = contractsCache.filter(c => c.id !== contractId);
              renderContractsTable();
              showToast('ხელშეკრულება წაიშალა');
            } catch (err) {
              showToast(err.message, true);
            }
          }
        );
      }
    } catch (err) {
      showToast(err.message, true);
    }
  });

  /* ---------------- Contract modal ---------------- */

  const contractModal = $('contractModal') || document.getElementById('contractModal');
  const contractForm = $('contractForm') || document.getElementById('contractForm');
  const contractFormError = $('contractFormError');

  console.log('Contract modal elements:', { contractModal, contractForm, contractFormError });

  let signaturePads = { landlord: null, tenant: null, agency: null };

  function initSignaturePad(canvasId, name) {
    const canvas = $(canvasId);
    if (!canvas) return null;
    const ctx = canvas.getContext('2d');
    let drawing = false;

    canvas.width = canvas.offsetWidth;
    canvas.height = canvas.offsetHeight;

    ctx.strokeStyle = '#0F1E36';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';

    const getPos = (e) => {
      const rect = canvas.getBoundingClientRect();
      const clientX = e.touches ? e.touches[0].clientX : e.clientX;
      const clientY = e.touches ? e.touches[0].clientY : e.clientY;
      return { x: clientX - rect.left, y: clientY - rect.top };
    };

    const start = (e) => {
      e.preventDefault();
      drawing = true;
      const pos = getPos(e);
      ctx.beginPath();
      ctx.moveTo(pos.x, pos.y);
    };

    const move = (e) => {
      if (!drawing) return;
      e.preventDefault();
      const pos = getPos(e);
      ctx.lineTo(pos.x, pos.y);
      ctx.stroke();
    };

    const end = () => { drawing = false; };

    canvas.addEventListener('mousedown', start);
    canvas.addEventListener('mousemove', move);
    canvas.addEventListener('mouseup', end);
    canvas.addEventListener('mouseleave', end);
    canvas.addEventListener('touchstart', start, { passive: false });
    canvas.addEventListener('touchmove', move, { passive: false });
    canvas.addEventListener('touchend', end);

    return { canvas, ctx, clear: () => ctx.clearRect(0, 0, canvas.width, canvas.height) };
  }

  function openContractModal(contract = null, flat = null) {
    console.log('openContractModal called', { contract, flat });
    contractFormError.classList.add('hidden');
    if (contractForm) contractForm.reset();

    if (contract) {
      $('contractModalTitle').textContent = 'ხელშეკრულების ნახვა';
      $('cEditId').value = contract.id;
      $('cType').value = contract.contract_type || 'lease';
      $('cLang').value = contract.language || 'ge';
      $('cDate').value = contract.contract_date || new Date().toISOString().slice(0, 10);
      $('cCity').value = contract.city || 'თბილისი';
      $('cLName').value = contract.landlord_name || '';
      $('cLId').value = contract.landlord_id || '';
      $('cLPhone').value = contract.landlord_phone || '';
      $('cTName').value = contract.tenant_name || '';
      $('cTId').value = contract.tenant_id || '';
      $('cTPhone').value = contract.tenant_phone || '';
      $('cAddress').value = contract.property_address || '';
      $('cCadastre').value = contract.cadastral_code || '';
      $('cRent').value = contract.monthly_rent || '';
      $('cCurrency').value = contract.currency || '$';
      $('cDeposit').value = contract.deposit || '';
      $('cPayDay').value = contract.payment_day || '1';
      $('cTerm').value = contract.lease_term || '12';
      $('cRep').value = contract.agency_rep || '';
      $('cTerms').value = contract.terms || '';
      $('cConsent').checked = contract.status === 'signed';
      $('saveContractDraftBtn').classList.toggle('hidden', contract.status === 'signed');
      $('signContractBtn').classList.toggle('hidden', contract.status === 'signed');
    } else {
      $('contractModalTitle').textContent = 'ხელშეკრულების შექმნა';
      $('cEditId').value = '';
      $('cType').value = 'lease';
      $('cLang').value = 'ge';
      $('cDate').value = new Date().toISOString().slice(0, 10);
      $('cCity').value = 'თბილისი';
      $('cCurrency').value = '$';
      $('cPayDay').value = '1';
      $('cTerm').value = '12';
      $('cConsent').checked = false;
      $('saveContractDraftBtn').classList.remove('hidden');
      $('signContractBtn').classList.remove('hidden');

      if (flat) {
        $('cAddress').value = flat.address || '';
        $('cLName').value = flat.landlordName || '';
        $('cLPhone').value = flat.landlordPhone || '';
        $('cRent').value = flat.price || '';
        $('cCurrency').value = flat.currency || '$';
      }
    }

    console.log('contractModal element:', contractModal);
    if (!contractModal) {
      console.error('contractModal element not found!');
      return;
    }
    contractModal.classList.remove('hidden');
    console.log('Modal hidden class removed');

    setTimeout(() => {
      signaturePads.landlord = initSignaturePad('sigLandlord', 'landlord');
      signaturePads.tenant = initSignaturePad('sigTenant', 'tenant');
      signaturePads.agency = initSignaturePad('sigAgency', 'agency');
      attachContractFormListeners();
      updateContractPreview();
    }, 100);
  }

  function closeContractModal() {
    contractModal.classList.add('hidden');
    signaturePads = { landlord: null, tenant: null, agency: null };
  }

  // Expose to window for onclick fallback
  window.openContractModal = openContractModal;
  console.log('openContractModal exposed to window');

  const openContractBtn = $('openContractBtn');
  if (openContractBtn) {
    openContractBtn.addEventListener('click', () => {
      console.log('Button clicked via addEventListener');
      openContractModal();
    });
  } else {
    console.log('openContractBtn not found yet, will retry when contracts tab is shown');
  }
  $('closeContractModalBtn')?.addEventListener('click', closeContractModal);

  document.querySelectorAll('[data-clear-sig]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const padName = btn.dataset.clearSig;
      if (signaturePads[padName]) signaturePads[padName].clear();
    });
  });

  // Attach contract form event listeners only when elements exist
  function attachContractFormListeners() {
    const fields = ['cType', 'cLang', 'cDate', 'cCity', 'cLName', 'cLId', 'cLPhone',
                    'cTName', 'cTId', 'cTPhone', 'cAddress', 'cCadastre', 'cRent',
                    'cCurrency', 'cDeposit', 'cPayDay', 'cTerm', 'cRep', 'cTerms'];
    fields.forEach(id => {
      const el = $(id);
      if (el) {
        const eventType = (id === 'cType' || id === 'cLang' || id === 'cCurrency') ? 'change' : 'input';
        el.removeEventListener(eventType, updateContractPreview);
        el.addEventListener(eventType, updateContractPreview);
      }
    });
  }

  function updateContractPreview() {
    const type = $('cType').value;
    const lang = $('cLang').value;
    const date = $('cDate').value;
    const city = $('cCity').value;
    const landlord = $('cLName').value;
    const landlordId = $('cLId').value;
    const landlordPhone = $('cLPhone').value;
    const tenant = $('cTName').value;
    const tenantId = $('cTId').value;
    const tenantPhone = $('cTPhone').value;
    const address = $('cAddress').value;
    const cadastral = $('cCadastre').value;
    const rent = $('cRent').value;
    const currency = $('cCurrency').value;
    const deposit = $('cDeposit').value;
    const payDay = $('cPayDay').value;
    const term = $('cTerm').value;
    const rep = $('cRep').value;
    const terms = $('cTerms').value;

    const isLease = type === 'lease';
    const isBilingual = lang === 'bilingual';

    let html = '';
    if (isLease) {
      html = `
        <div style="text-align: center; margin-bottom: 20px;">
          <h3 style="color: var(--navy); margin-bottom: 5px;">ბინის ქირავნობის ხელშეკრულება</h3>
          ${isBilingual ? '<h4 style="color: var(--text-muted); font-size: 13px;">Residential Lease Agreement</h4>' : ''}
        </div>
        <p><strong>ხელშეკრულების №:</strong> <span id="contractLiveNo">CONTRACT-${Date.now()}</span></p>
        <p><strong>თარიღი:</strong> ${date} | <strong>ქალაქი:</strong> ${city}</p>
        <hr style="margin: 12px 0; border: none; border-top: 1px solid var(--border);">
        <p><strong>მესაკუთრე (Landlord):</strong> ${landlord} (პირადი №: ${landlordId}, ტელ: ${landlordPhone})</p>
        ${isBilingual ? `<p style="font-size: 12px; color: var(--text-muted);">Landlord: ${landlord} (ID: ${landlordId}, Phone: ${landlordPhone})</p>` : ''}
        <p><strong>დამქირავებელი (Tenant):</strong> ${tenant} (პირადი №: ${tenantId}, ტელ: ${tenantPhone})</p>
        ${isBilingual ? `<p style="font-size: 12px; color: var(--text-muted);">Tenant: ${tenant} (ID: ${tenantId}, Phone: ${tenantPhone})</p>` : ''}
        <p><strong>მისამართი:</strong> ${address} ${cadastral ? `(კადასტრი: ${cadastral})` : ''}</p>
        <p><strong>ყოველთვიური ქირა:</strong> ${rent} ${currency}</p>
        <p><strong>დანაზღაურების ხარჯი (Deposit):</strong> ${deposit} ${currency}</p>
        <p><strong>გადახდის დღე:</strong> თვის ${payDay}-ე რიცხვი</p>
        <p><strong>ხელშეკრულების ვადა:</strong> ${term} თვე</p>
        <p><strong>სააგენტოს წარმომადგენელი:</strong> ${rep}</p>
        ${terms ? `<p><strong>დამატებითი პირობები:</strong><br><span style="white-space: pre-wrap;">${terms}</span></p>` : ''}
      `;
    } else {
      html = `
        <div style="text-align: center; margin-bottom: 20px;">
          <h3 style="color: var(--navy); margin-bottom: 5px;">სააგენტოს მომსახურების ხელშეკრულება</h3>
          ${isBilingual ? '<h4 style="color: var(--text-muted); font-size: 13px;">Agency Service Agreement</h4>' : ''}
        </div>
        <p><strong>ხელშეკრულების №:</strong> <span id="contractLiveNo">CONTRACT-${Date.now()}</span></p>
        <p><strong>თარიღი:</strong> ${date} | <strong>ქალაქი:</strong> ${city}</p>
        <hr style="margin: 12px 0; border: none; border-top: 1px solid var(--border);">
        <p><strong>კლიენტი:</strong> ${landlord} (პირადი №: ${landlordId}, ტელ: ${landlordPhone})</p>
        ${isBilingual ? `<p style="font-size: 12px; color: var(--text-muted);">Client: ${landlord} (ID: ${landlordId}, Phone: ${landlordPhone})</p>` : ''}
        <p><strong>სააგენტოს წარმომადგენელი:</strong> ${rep}</p>
        <p><strong>მისამართი:</strong> ${address}</p>
        ${terms ? `<p><strong>დამატებითი პირობები:</strong><br><span style="white-space: pre-wrap;">${terms}</span></p>` : ''}
      `;
    }

    $('contractPreview').innerHTML = html;
  }

  function getSignatureData(canvasId) {
    const canvas = $(canvasId);
    return canvas ? canvas.toDataURL('image/png') : '';
  }

  $('saveContractDraftBtn').addEventListener('click', async () => {
    contractFormError.classList.add('hidden');
    try {
      const payload = {
        contractType: $('cType').value,
        language: $('cLang').value,
        contractDate: $('cDate').value,
        city: $('cCity').value,
        landlordName: $('cLName').value,
        landlordId: $('cLId').value,
        landlordPhone: $('cLPhone').value,
        tenantName: $('cTName').value,
        tenantId: $('cTId').value,
        tenantPhone: $('cTPhone').value,
        propertyAddress: $('cAddress').value,
        cadastralCode: $('cCadastre').value,
        monthlyRent: Number($('cRent').value),
        currency: $('cCurrency').value,
        deposit: Number($('cDeposit').value),
        paymentDay: Number($('cPayDay').value),
        leaseTerm: $('cTerm').value,
        agencyRep: $('cRep').value,
        terms: $('cTerms').value,
        status: 'draft',
        signatureLandlord: getSignatureData('sigLandlord'),
        signatureTenant: getSignatureData('sigTenant'),
        signatureAgency: getSignatureData('sigAgency'),
      };

      const editId = $('cEditId').value;
      if (editId) {
        await api('/api/contracts/' + encodeURIComponent(editId), { method: 'PUT', body: payload });
        showToast('ხელშეკრულების მონახაზი განახლდა');
      } else {
        const data = await api('/api/contracts', { method: 'POST', body: payload });
        contractsCache.push(data.contract);
        showToast('ხელშეკრულების მონახაზი შენახულია');
      }
      closeContractModal();
      renderContractsTable();
    } catch (err) {
      contractFormError.textContent = err.message;
      contractFormError.classList.remove('hidden');
    }
  });

  $('signContractBtn').addEventListener('click', async () => {
    if (!$('cConsent').checked) {
      showToast('გთხოვთ დაეთანხმოთ ხელშეკრულების პირობებს', true);
      return;
    }
    contractFormError.classList.add('hidden');
    try {
      const now = new Date();
      const contractId = $('contractLiveNo')?.textContent || `CONTRACT-${now.getTime()}`;
      const payload = {
        contractType: $('cType').value,
        language: $('cLang').value,
        contractDate: $('cDate').value,
        city: $('cCity').value,
        landlordName: $('cLName').value,
        landlordId: $('cLId').value,
        landlordPhone: $('cLPhone').value,
        tenantName: $('cTName').value,
        tenantId: $('cTId').value,
        tenantPhone: $('cTPhone').value,
        propertyAddress: $('cAddress').value,
        cadastralCode: $('cCadastre').value,
        monthlyRent: Number($('cRent').value),
        currency: $('cCurrency').value,
        deposit: Number($('cDeposit').value),
        paymentDay: Number($('cPayDay').value),
        leaseTerm: $('cTerm').value,
        agencyRep: $('cRep').value,
        terms: $('cTerms').value,
        status: 'signed',
        signatureLandlord: getSignatureData('sigLandlord'),
        signatureTenant: getSignatureData('sigTenant'),
        signatureAgency: getSignatureData('sigAgency'),
      };

      const editId = $('cEditId').value;
      if (editId) {
        await api('/api/contracts/' + encodeURIComponent(editId), { method: 'PUT', body: payload });
        showToast('ხელშეკრულება ხელმოწერილია და შენახულია');
      } else {
        const data = await api('/api/contracts', { method: 'POST', body: payload });
        contractsCache.push(data.contract);
        showToast('ხელშეკრულება ხელმოწერილია და შენახულია');
      }
      closeContractModal();
      renderContractsTable();
    } catch (err) {
      contractFormError.textContent = err.message;
      contractFormError.classList.remove('hidden');
    }
  });

  function generateContractPDF(contract) {
    const element = $('contractPreview');
    if (!element || !window.html2pdf) {
      showToast('PDF გენერაცია შეუძლებელია', true);
      return;
    }
    const opt = {
      margin: 10,
      filename: `Contract_${contract.contract_no || contract.id}.pdf`,
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: { scale: 2 },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
    };
    window.html2pdf().set(opt).from(element).save();
  }

  /* ---------------- Exports ---------------- */

  $('exportCsvBtn').addEventListener('click', () => {
    const flats = flatsCache;
    if (flats.length === 0) {
      showToast('საექსპორტო ბინები არ არის', true);
      return;
    }

    const headers = [
      'MyHome ID', 'SS.ge ID', 'მეპატრონე', 'ტელეფონი', 'მისამართი',
      'ოთახები', 'სართული', 'ფასი', 'ვალუტა', 'სტატუსი', 'აგენტი', 'შენიშვნა',
    ];

    const rows = flats.map((f) => [
      f.myhomeId || '', f.ssId || '', f.landlordName || '', f.landlordPhone || '',
      f.address || '', f.rooms || '', f.floor || '', f.price || '',
      f.currency || '$', f.status || '', f.agentName || '', f.notes || '',
    ]);

    const csvString =
      '﻿' +
      [headers, ...rows]
        .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
        .join('\n');

    downloadBlob(csvString, 'text/csv;charset=utf-8;', 'Grand_Estate_Baza.csv');
    showToast('Excel / CSV ფაილი გადმოიწერა!');
  });

  $('exportJsonBtn').addEventListener('click', () => {
    const backupPayload = {
      exportedAt: new Date().toISOString(),
      agency: 'Grand Estate Agency',
      users: currentUser.role === 'admin' ? usersCache : [],
      flats: flatsCache,
    };
    const dateTag = new Date().toISOString().slice(0, 10);
    downloadBlob(
      JSON.stringify(backupPayload, null, 2),
      'application/json',
      `Grand_Estate_Backup_${dateTag}.json`
    );
    showToast('სარეზერვო ასლი (JSON) შენახულია!');
  });

  function downloadBlob(content, mimeType, filename) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  /* ---------------- Bootstrap ---------------- */

  (async function init() {
    if (token) {
      try {
        const data = await api('/api/auth/me');
        currentUser = data.user;
        localStorage.setItem(USER_KEY, JSON.stringify(currentUser));
        await enterWorkspace();
        return;
      } catch (e) {
        // token invalid -> show login
      }
    }
    authScreen.classList.remove('hidden');
    appShell.classList.add('hidden');
  })();
})();
