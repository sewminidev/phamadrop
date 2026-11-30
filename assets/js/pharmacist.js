/**
 * PharmaDrop - Pharmacist Portal Controller (v2.0)
 * Manages:
 * 1. Admin Authentication Guard & Session
 * 2. 5-Tab Navigation (Overview, Orders, Inventory, Riders, Reviews)
 * 3. Re-Architected Medicine Inventory (Linear/Stripe Density, Inline Steppers, Value Calculations, Full CRUD)
 * 4. Dedicated Delivery Rider Fleet CRUD & Live Status Switcher
 * 5. Order Verification & Dynamic Rider Assignment
 * 6. Live XAMPP SQL Backup Downloader
 */

document.addEventListener('DOMContentLoaded', function () {
  // Ensure Lucide icons can render
  function refreshIcons() {
    if (window.lucide) {
      window.lucide.createIcons();
    }
  }

  // ==========================================
  // 1. AUTH GUARD & ADMIN PROFILE SETUP
  // ==========================================
  const activeSession = PharmaDB.requireAuth('auth.html');
  if (!activeSession) {
    return;
  }

  const elAdminUsername = document.getElementById('sidebar-admin-username');
  const elAdminRole = document.getElementById('sidebar-admin-role');
  const elSessionBadge = document.getElementById('sidebar-session-badge');
  if (elAdminUsername) elAdminUsername.textContent = activeSession.email || activeSession.username || '-';
  if (elAdminRole) elAdminRole.textContent = 'Pharmacist';
  if (elSessionBadge) elSessionBadge.textContent = 'Session Active';

  const btnAdminLogout = document.getElementById('btn-admin-logout');
  if (btnAdminLogout) {
    btnAdminLogout.addEventListener('click', function () {
      if (confirm('Sign out of Pharmacist Command Center?')) {
        PharmaDB.logoutPharmacist('auth.html');
      }
    });
  }

  // Live Server & XAMPP Apache/MySQL Session Guard (forces re-login on server restart or timeout)
  let sessionCheckInFlight = false;
  async function verifyLivePortalSession() {
    if (sessionCheckInFlight) return;
    sessionCheckInFlight = true;
    try {
      // 1. Check if frontend web server (e.g. VS Code Live Server) stopped/disconnected
      if (window.location.protocol === 'http:' || window.location.protocol === 'https:') {
        try {
          const originPing = await fetch(window.location.pathname + '?_ping=' + Date.now(), {
            method: 'HEAD',
            cache: 'no-store'
          });
          if (!originPing.ok && originPing.status !== 405) {
            PharmaDB.logoutPharmacist(null);
            return;
          }
        } catch (pingErr) {
          // Live Server stopped -> wipe session immediately so restarting server requires fresh login
          PharmaDB.logoutPharmacist(null);
          return;
        }
      }

      // 2. Verify active session token against XAMPP PHP + MySQL boot state
      const check = await PharmaDB.verifySessionAsync();
      if (!check || !check.valid) {
        window.location.replace('auth.html?reason=session_expired');
        return;
      }

      if (elAdminUsername && check.session && check.session.email) {
        elAdminUsername.textContent = check.session.email;
      }
      if (elSessionBadge) {
        elSessionBadge.textContent = 'Session Verified';
      }
    } finally {
      sessionCheckInFlight = false;
    }
  }

  verifyLivePortalSession();
  setInterval(verifyLivePortalSession, 8000);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') {
      verifyLivePortalSession();
    }
  });

  // ==========================================
  // 2. STATE MANAGEMENT
  // ==========================================
  const state = {
    activeTab: 'overview',
    orderFilter: 'All',
    inventoryCategory: 'All',
    inventoryStockFilter: 'All',
    inventorySearch: '',
    riderSearch: '',
    riderFilter: 'All',
    globalSearch: '',
    selectedOrderForInspection: null,
    editingMedicineId: null,
    editingRiderId: null
  };

  // DOM Elements
  const tabButtons = document.querySelectorAll('[data-tab-target]');
  const tabViews = document.querySelectorAll('.tab-view');
  const globalSearchInput = document.getElementById('global-search-input');
  const liveClockEl = document.getElementById('live-clock');
  const liveDateEl = document.getElementById('live-date');

  // Modals
  const orderModal = document.getElementById('order-inspection-modal');
  const orderModalClose = document.getElementById('close-order-modal');
  const btnApproveDispatch = document.getElementById('btn-approve-dispatch');
  const btnRejectOrder = document.getElementById('btn-reject-order');
  const riderSelect = document.getElementById('assign-rider-select');

  const medicineModal = document.getElementById('medicine-modal');
  const medicineModalClose = document.getElementById('close-medicine-modal');
  const medicineForm = document.getElementById('medicine-form');
  const btnOpenAddMedicine = document.getElementById('btn-open-add-medicine');

  const riderModal = document.getElementById('rider-modal');
  const riderModalClose = document.getElementById('close-rider-modal');
  const riderForm = document.getElementById('rider-form');
  const btnOpenAddRider = document.getElementById('btn-open-add-rider');

  // Format Currency (LKR)
  function formatLKR(amount) {
    return 'LKR ' + Number(amount || 0).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  // Format Relative Time / Short Date
  function formatDateTime(isoString) {
    if (!isoString) return 'N/A';
    const date = new Date(isoString);
    return date.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  // Calculate Days Remaining from today
  function getDaysUntilExpiry(expiryDateStr) {
    if (!expiryDateStr) return 999;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const expiry = new Date(expiryDateStr);
    const diffTime = expiry - today;
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  }

  // Live Clock updater
  function initClock() {
    function update() {
      const now = new Date();
      if (liveClockEl) {
        liveClockEl.textContent = now.toLocaleTimeString('en-US', { hour12: true });
      }
      if (liveDateEl) {
        liveDateEl.textContent = now.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
      }
    }
    update();
    setInterval(update, 1000);
  }

  // Tab Switching
  function switchTab(targetTabId) {
    state.activeTab = targetTabId;

    tabButtons.forEach((btn) => {
      const target = btn.getAttribute('data-tab-target');
      if (target === targetTabId) {
        btn.classList.add('nav-tab-active', 'bg-teal-50', 'text-teal-700', 'border-l-4', 'border-teal-600');
        btn.classList.remove('text-slate-600', 'hover:bg-slate-50');
      } else {
        btn.classList.remove('nav-tab-active', 'bg-teal-50', 'text-teal-700', 'border-l-4', 'border-teal-600');
        btn.classList.add('text-slate-600', 'hover:bg-slate-50');
      }
    });

    tabViews.forEach((view) => {
      if (view.id === `view-${targetTabId}`) {
        view.classList.remove('hidden');
        view.classList.add('fade-in');
      } else {
        view.classList.add('hidden');
        view.classList.remove('fade-in');
      }
    });

    renderCurrentTab();
    refreshIcons();
  }

  // Update Live Sidebar Counter Badges
  function updateSidebarBadges() {
    const kpis = PharmaDB.getDashboardKPIs();
    const reviews = PharmaDB.getReviews();

    const pendingBadge = document.getElementById('badge-nav-pending');
    if (pendingBadge) {
      pendingBadge.textContent = kpis.pendingOrdersCount;
      pendingBadge.style.display = kpis.pendingOrdersCount > 0 ? 'inline-flex' : 'none';
    }

    const ordersNavBadge = document.getElementById('badge-nav-orders');
    if (ordersNavBadge) {
      ordersNavBadge.textContent = kpis.pendingOrdersCount;
      ordersNavBadge.style.display = kpis.pendingOrdersCount > 0 ? 'inline-flex' : 'none';
    }

    const inventoryAlertBadge = document.getElementById('badge-nav-inventory');
    if (inventoryAlertBadge) {
      inventoryAlertBadge.textContent = kpis.criticalAlertsCount;
      inventoryAlertBadge.style.display = kpis.criticalAlertsCount > 0 ? 'inline-flex' : 'none';
    }

    const ridersNavBadge = document.getElementById('badge-nav-riders');
    if (ridersNavBadge) {
      ridersNavBadge.textContent = kpis.availableRidersCount;
    }

    const reviewsNavBadge = document.getElementById('badge-nav-reviews');
    if (reviewsNavBadge) {
      reviewsNavBadge.textContent = reviews.length;
    }
  }

  // ==========================================
  // TAB 1: OVERVIEW & COMMAND CENTER
  // ==========================================
  function renderOverview() {
    const kpis = PharmaDB.getDashboardKPIs();

    const elKpiPending = document.getElementById('kpi-pending-orders');
    const elKpiDispatches = document.getElementById('kpi-active-dispatches');
    const elKpiAlerts = document.getElementById('kpi-inventory-alerts');
    const elKpiRevenue = document.getElementById('kpi-cod-revenue');

    if (elKpiPending) elKpiPending.textContent = kpis.pendingOrdersCount;
    if (elKpiDispatches) elKpiDispatches.textContent = kpis.activeDispatchesCount;
    if (elKpiAlerts) elKpiAlerts.textContent = kpis.criticalAlertsCount;
    if (elKpiRevenue) elKpiRevenue.textContent = formatLKR(kpis.totalRevenue);

    // Render Recent Pending Orders Queue
    const recentOrdersContainer = document.getElementById('overview-recent-orders-list');
    if (recentOrdersContainer) {
      const pendingOrders = kpis.pendingOrdersList;

      if (pendingOrders.length === 0) {
        recentOrdersContainer.innerHTML = `
          <div class="py-12 px-4 text-center">
            <div class="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-3">
              <i data-lucide="check-circle" class="w-6 h-6"></i>
            </div>
            <h4 class="text-sm font-semibold text-slate-800">All Clear! No Pending Orders</h4>
            <p class="text-xs text-slate-500 mt-1 max-w-xs mx-auto">Every customer order has been verified and dispatched to riders.</p>
          </div>
        `;
      } else {
        recentOrdersContainer.innerHTML = pendingOrders.slice(0, 5).map((order) => {
          const itemCount = order.items.reduce((acc, it) => acc + it.qty, 0);
          const itemsSummary = order.items.map((i) => `${i.name} (×${i.qty})`).join(', ');

          return `
            <div class="p-4 bg-white rounded-xl border border-slate-200/80 hover:border-teal-300 transition-all duration-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div class="flex items-start gap-3.5">
                <div class="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center flex-shrink-0 mt-0.5 border border-amber-200">
                  <i data-lucide="clock" class="w-5 h-5"></i>
                </div>
                <div>
                  <div class="flex items-center gap-2">
                    <span class="font-mono-num font-semibold text-sm text-slate-900">${order.code || order.id}</span>
                    <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                      <span class="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse"></span> Pending Review
                    </span>
                    <span class="text-xs text-slate-400 font-mono-num">${formatDateTime(order.orderDate)}</span>
                  </div>
                  <div class="text-sm font-medium text-slate-700 mt-1">
                    ${order.customerName} &bull; <span class="text-xs text-slate-500">${order.customerAddress}</span>
                  </div>
                  <div class="text-xs text-slate-500 mt-0.5 line-clamp-1">
                    <span class="font-medium text-slate-600">${itemCount} item(s):</span> ${itemsSummary}
                  </div>
                </div>
              </div>

              <div class="flex items-center justify-between md:justify-end gap-3 pt-2 md:pt-0 border-t md:border-t-0 border-slate-100">
                <div class="text-right">
                  <div class="text-xs text-slate-400">Total COD Bill</div>
                  <div class="font-mono-num font-bold text-slate-900 text-sm">${formatLKR(order.totalBill)}</div>
                </div>
                <button type="button" 
                  onclick="window.pharmacistApp.openOrderInspection('${order.id}')"
                  class="px-3.5 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 active:bg-teal-800 text-white text-xs font-semibold shadow-sm flex items-center gap-1.5 transition-colors cursor-pointer">
                  <i data-lucide="clipboard-check" class="w-4 h-4"></i>
                  <span>Inspect & Assign</span>
                </button>
              </div>
            </div>
          `;
        }).join('');
      }
    }

    // Render Critical Inventory Alerts
    const criticalAlertsContainer = document.getElementById('overview-inventory-alerts-list');
    if (criticalAlertsContainer) {
      const lowStock = kpis.lowStockList;
      const expiring = kpis.expiringList;

      const combinedMap = new Map();
      lowStock.forEach((m) => combinedMap.set(m.id, { ...m, isLowStock: true }));
      expiring.forEach((m) => {
        if (combinedMap.has(m.id)) {
          combinedMap.get(m.id).isExpiring = true;
        } else {
          combinedMap.set(m.id, { ...m, isExpiring: true });
        }
      });

      const combinedAlerts = Array.from(combinedMap.values());

      if (combinedAlerts.length === 0) {
        criticalAlertsContainer.innerHTML = `
          <div class="py-12 px-4 text-center">
            <div class="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-3">
              <i data-lucide="shield-check" class="w-6 h-6"></i>
            </div>
            <h4 class="text-sm font-semibold text-slate-800">Healthy Stock Levels</h4>
            <p class="text-xs text-slate-500 mt-1 max-w-xs mx-auto">No medicines are running dangerously low or expiring within 30 days.</p>
          </div>
        `;
      } else {
        criticalAlertsContainer.innerHTML = combinedAlerts.map((med) => {
          return `
            <div class="p-3.5 bg-white rounded-xl border border-slate-200/80 hover:border-amber-300 transition-all duration-200 flex items-center justify-between gap-3">
              <div class="flex items-start gap-3">
                <div class="w-9 h-9 rounded-lg ${med.isLowStock ? 'bg-rose-50 text-rose-600 border border-rose-200' : 'bg-amber-50 text-amber-600 border border-amber-200'} flex items-center justify-center flex-shrink-0 mt-0.5">
                  <i data-lucide="${med.isLowStock ? 'alert-triangle' : 'calendar-alert'}" class="w-4 h-4"></i>
                </div>
                <div>
                  <div class="flex items-center gap-2">
                    <span class="font-medium text-sm text-slate-900">${med.name}</span>
                    <span class="text-xs font-mono-num text-slate-400">#${med.code || med.id}</span>
                  </div>
                  <div class="flex items-center gap-2 mt-1">
                    ${med.isLowStock ? `
                      <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 font-mono-num">
                        Only ${med.stockQuantity} Left
                      </span>
                    ` : ''}
                    ${med.isExpiring ? `
                      <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 font-mono-num">
                        Expires ${med.expiryDate}
                      </span>
                    ` : ''}
                    <span class="text-xs text-slate-400">&bull; ${med.category}</span>
                  </div>
                </div>
              </div>

              <button type="button" 
                onclick="window.pharmacistApp.adjustMedicineStock('${med.id}', 20)"
                class="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:border-teal-500 hover:text-teal-600 active:bg-teal-50 text-xs font-medium text-slate-600 transition-colors flex items-center gap-1 cursor-pointer">
                <i data-lucide="plus" class="w-3.5 h-3.5"></i>
                <span>+20 Stock</span>
              </button>
            </div>
          `;
        }).join('');
      }
    }
  }

  // ==========================================
  // TAB 2: ORDER & BILL VERIFICATION QUEUE
  // ==========================================
  function renderOrders() {
    const ordersContainer = document.getElementById('orders-list-table-body');
    if (!ordersContainer) return;

    let orders = PharmaDB.getOrders();

    // Filter by status tab
    if (state.orderFilter !== 'All') {
      orders = orders.filter((o) => {
        if (state.orderFilter === 'Pending Review') {
          return o.orderStatus === 'Pending Review' || o.orderStatus === 'Pending';
        }
        return o.orderStatus === state.orderFilter;
      });
    }

    // Filter by search query
    if (state.globalSearch.trim()) {
      const q = state.globalSearch.toLowerCase();
      orders = orders.filter((o) =>
        (o.code && o.code.toLowerCase().includes(q)) ||
        (o.id && o.id.toLowerCase().includes(q)) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerAddress.toLowerCase().includes(q) ||
        (o.riderName && o.riderName.toLowerCase().includes(q))
      );
    }

    if (orders.length === 0) {
      ordersContainer.innerHTML = `
        <tr>
          <td colspan="7" class="py-12 text-center text-slate-400">
            <div class="w-12 h-12 rounded-full bg-slate-50 text-slate-400 flex items-center justify-center mx-auto mb-2">
              <i data-lucide="inbox" class="w-6 h-6"></i>
            </div>
            <p class="text-sm font-medium text-slate-600">No orders found matching filter "${state.orderFilter}"</p>
          </td>
        </tr>
      `;
      return;
    }

    ordersContainer.innerHTML = orders.map((order) => {
      let statusBadge = '';
      if (order.orderStatus === 'Pending Review' || order.orderStatus === 'Pending') {
        statusBadge = `<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
          <span class="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse"></span> Pending Review
        </span>`;
      } else if (order.orderStatus === 'Out for Delivery') {
        statusBadge = `<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
          <span class="w-1.5 h-1.5 rounded-full bg-indigo-500"></span> Out for Delivery
        </span>`;
      } else if (order.orderStatus === 'Delivered') {
        statusBadge = `<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span> Delivered (COD)
        </span>`;
      } else {
        statusBadge = `<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
          Cancelled
        </span>`;
      }

      const itemCount = order.items.reduce((acc, it) => acc + it.qty, 0);

      return `
        <tr class="border-b border-slate-100 hover:bg-slate-50/70 transition-colors">
          <td class="py-3.5 px-4 font-mono-num font-semibold text-xs text-slate-900">${order.code || order.id}</td>
          <td class="py-3.5 px-4">
            <div class="text-xs font-semibold text-slate-900">${order.customerName}</div>
            <div class="text-[11px] text-slate-500">${order.customerPhone} &bull; ${order.customerAddress}</div>
          </td>
          <td class="py-3.5 px-4 text-xs font-mono-num text-slate-500">
            ${formatDateTime(order.orderDate)}
          </td>
          <td class="py-3.5 px-4">
            <span class="text-xs font-medium text-slate-700">${itemCount} items</span>
            <div class="text-[11px] text-slate-400 truncate max-w-[180px]" title="${order.items.map(i => i.name).join(', ')}">
              ${order.items.map(i => i.name).join(', ')}
            </div>
          </td>
          <td class="py-3.5 px-4">
            <div class="font-mono-num font-bold text-xs text-slate-900">${formatLKR(order.totalBill)}</div>
            <div class="text-[10px] ${order.paymentStatus.includes('Paid') ? 'text-emerald-600 font-semibold' : 'text-amber-600'}">${order.paymentStatus}</div>
          </td>
          <td class="py-3.5 px-4">
            ${statusBadge}
            ${order.riderName && order.riderName !== 'Unassigned' ? `<div class="text-[11px] text-slate-500 mt-1 flex items-center gap-1"><i data-lucide="bike" class="w-3 h-3 text-slate-400"></i>${order.riderName}</div>` : ''}
          </td>
          <td class="py-3.5 px-4 text-right">
            <div class="flex items-center justify-end gap-1.5">
              ${(order.orderStatus === 'Pending Review' || order.orderStatus === 'Pending') ? `
                <button type="button" 
                  onclick="window.pharmacistApp.openOrderInspection('${order.id}')"
                  class="px-2.5 py-1 rounded bg-teal-600 hover:bg-teal-700 text-white text-xs font-medium flex items-center gap-1 cursor-pointer transition-colors shadow-sm">
                  <i data-lucide="clipboard-check" class="w-3.5 h-3.5"></i>
                  <span>Inspect</span>
                </button>
              ` : `
                <button type="button" 
                  onclick="window.pharmacistApp.openOrderInspection('${order.id}')"
                  class="px-2.5 py-1 rounded border border-slate-200 hover:border-teal-500 hover:text-teal-600 text-slate-600 text-xs font-medium flex items-center gap-1 cursor-pointer transition-colors">
                  <i data-lucide="eye" class="w-3.5 h-3.5"></i>
                  <span>View Bill</span>
                </button>
              `}
              ${order.orderStatus === 'Out for Delivery' ? `
                <button type="button" 
                  onclick="window.pharmacistApp.markOrderDelivered('${order.id}')"
                  class="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium flex items-center gap-1 cursor-pointer transition-colors shadow-sm"
                  title="Simulate Rider Cash Collection & Completion">
                  <i data-lucide="check" class="w-3.5 h-3.5"></i>
                  <span>Complete</span>
                </button>
              ` : ''}
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  // ==========================================
  // TAB 3: MEDICINE INVENTORY (RE-ARCHITECTED FULL CRUD)
  // ==========================================
  function renderInventory() {
    const tableBody = document.getElementById('inventory-table-body');
    const allMeds = PharmaDB.getMedicines();

    // 1. Update Category Pill Counts
    const catCounts = {
      'All': allMeds.length,
      'Pain Relief': allMeds.filter((m) => m.category === 'Pain Relief').length,
      'Cough & Cold': allMeds.filter((m) => m.category === 'Cough & Cold').length,
      'Digestive Care': allMeds.filter((m) => m.category === 'Digestive Care').length,
      'Vitamins & Supplements': allMeds.filter((m) => m.category === 'Vitamins & Supplements').length,
      'First Aid': allMeds.filter((m) => m.category === 'First Aid').length
    };

    const elAll = document.getElementById('cat-count-all');
    const elPain = document.getElementById('cat-count-pain');
    const elCough = document.getElementById('cat-count-cough');
    const elDig = document.getElementById('cat-count-digestive');
    const elVit = document.getElementById('cat-count-vitamins');
    const elAid = document.getElementById('cat-count-firstaid');

    if (elAll) elAll.textContent = catCounts['All'];
    if (elPain) elPain.textContent = catCounts['Pain Relief'];
    if (elCough) elCough.textContent = catCounts['Cough & Cold'];
    if (elDig) elDig.textContent = catCounts['Digestive Care'];
    if (elVit) elVit.textContent = catCounts['Vitamins & Supplements'];
    if (elAid) elAid.textContent = catCounts['First Aid'];

    // 2. Update Top Inventory KPI Strip
    const totalInventoryValue = allMeds.reduce((sum, m) => sum + ((Number(m.stockQuantity) || 0) * (Number(m.unitPrice) || 0)), 0);
    const lowStockCount = allMeds.filter((m) => m.stockQuantity < 10).length;
    const expiringCount = allMeds.filter((m) => getDaysUntilExpiry(m.expiryDate) <= 30).length;

    const elKpiSkus = document.getElementById('inv-kpi-total-skus');
    const elKpiVal = document.getElementById('inv-kpi-total-value');
    const elKpiLow = document.getElementById('inv-kpi-low-stock');
    const elKpiExp = document.getElementById('inv-kpi-expiring');

    if (elKpiSkus) elKpiSkus.textContent = `${allMeds.length} Items`;
    if (elKpiVal) elKpiVal.textContent = formatLKR(totalInventoryValue);
    if (elKpiLow) elKpiLow.textContent = lowStockCount;
    if (elKpiExp) elKpiExp.textContent = expiringCount;

    // 3. Apply Filters
    let medicines = [...allMeds];

    // Category filter
    if (state.inventoryCategory !== 'All') {
      medicines = medicines.filter((m) => m.category === state.inventoryCategory);
    }

    // Stock Status Filter
    if (state.inventoryStockFilter === 'In Stock') {
      medicines = medicines.filter((m) => m.stockQuantity >= 10);
    } else if (state.inventoryStockFilter === 'Low Stock') {
      medicines = medicines.filter((m) => m.stockQuantity < 10);
    } else if (state.inventoryStockFilter === 'Expiring Soon') {
      medicines = medicines.filter((m) => getDaysUntilExpiry(m.expiryDate) <= 30);
    }

    // Search query
    const q = (state.inventorySearch || state.globalSearch).trim().toLowerCase();
    if (q) {
      medicines = medicines.filter((m) =>
        (m.name && m.name.toLowerCase().includes(q)) ||
        (m.genericName && m.genericName.toLowerCase().includes(q)) ||
        (m.code && m.code.toLowerCase().includes(q)) ||
        (m.shelfLocation && m.shelfLocation.toLowerCase().includes(q)) ||
        (m.category && m.category.toLowerCase().includes(q))
      );
    }

    if (!tableBody) return;

    if (medicines.length === 0) {
      tableBody.innerHTML = `
        <tr>
          <td colspan="7" class="py-12 text-center text-slate-400">
            <div class="w-10 h-10 rounded-full bg-slate-50 text-slate-400 flex items-center justify-center mx-auto mb-2">
              <i data-lucide="package-search" class="w-5 h-5"></i>
            </div>
            <p class="text-sm font-medium text-slate-600">No medicines found matching the active filters.</p>
          </td>
        </tr>
      `;
      return;
    }

    tableBody.innerHTML = medicines.map((med) => {
      const isLow = med.stockQuantity < 10;
      const daysRemaining = getDaysUntilExpiry(med.expiryDate);
      const isExpiring = daysRemaining <= 30;
      const lineTotalValue = (med.stockQuantity || 0) * (med.unitPrice || 0);

      // Category semantic badge color
      let catBadgeClass = 'bg-slate-100 text-slate-700';
      if (med.category === 'Pain Relief') catBadgeClass = 'bg-blue-50 text-blue-700 border border-blue-200';
      else if (med.category === 'Cough & Cold') catBadgeClass = 'bg-cyan-50 text-cyan-700 border border-cyan-200';
      else if (med.category === 'Digestive Care') catBadgeClass = 'bg-amber-50 text-amber-700 border border-amber-200';
      else if (med.category === 'Vitamins & Supplements') catBadgeClass = 'bg-emerald-50 text-emerald-700 border border-emerald-200';
      else if (med.category === 'First Aid') catBadgeClass = 'bg-rose-50 text-rose-700 border border-rose-200';

      return `
        <tr class="border-b border-slate-100 hover:bg-slate-50/70 transition-colors">
          
          <!-- 1. Code & Shelf -->
          <td class="py-3 px-4">
            <div class="font-mono-num font-bold text-xs text-slate-900">${med.code || med.id}</div>
            <div class="text-[11px] font-mono-num text-slate-500 flex items-center gap-1 mt-0.5">
              <i data-lucide="map-pin" class="w-3 h-3 text-slate-400"></i>
              <span>${med.shelfLocation || '-'}</span>
            </div>
          </td>

          <!-- 2. Medicine Details -->
          <td class="py-3 px-4 max-w-[260px]">
            <div class="text-xs font-bold text-slate-900 truncate" title="${med.name}">${med.name}</div>
            <div class="text-[11px] text-slate-500 truncate" title="${med.genericName} &bull; ${med.unit}">
              ${med.genericName} &bull; <span class="text-slate-400">${med.unit}</span>
            </div>
          </td>

          <!-- 3. Category -->
          <td class="py-3 px-4">
            <span class="inline-flex px-2 py-0.5 rounded-md text-[11px] font-semibold ${catBadgeClass}">
              ${med.category}
            </span>
          </td>

          <!-- 4. Stock Level & Quick Stepper -->
          <td class="py-3 px-4">
            <div class="flex items-center gap-2 mb-1.5">
              <span class="font-mono-num font-bold text-xs ${isLow ? 'text-rose-600' : 'text-slate-900'}">${med.stockQuantity}</span>
              ${isLow ? `
                <span class="inline-flex items-center px-1.5 py-0.2 rounded text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                  Low Stock
                </span>
              ` : `
                <span class="text-[11px] text-emerald-600 font-semibold">In Stock</span>
              `}
            </div>
            
            <!-- Quick Stepper Controls -->
            <div class="flex items-center gap-1">
              <button type="button" 
                onclick="window.pharmacistApp.adjustMedicineStock('${med.id}', -1)"
                title="Decrease stock by 1"
                class="w-6 h-6 rounded bg-slate-100 hover:bg-slate-200 active:bg-slate-300 text-slate-700 font-bold text-xs flex items-center justify-center transition-colors cursor-pointer">
                -
              </button>
              <button type="button" 
                onclick="window.pharmacistApp.adjustMedicineStock('${med.id}', 1)"
                title="Increase stock by 1"
                class="w-6 h-6 rounded bg-slate-100 hover:bg-slate-200 active:bg-slate-300 text-slate-700 font-bold text-xs flex items-center justify-center transition-colors cursor-pointer">
                +
              </button>
              <button type="button" 
                onclick="window.pharmacistApp.adjustMedicineStock('${med.id}', 20)"
                title="Restock +20 units"
                class="px-1.5 h-6 rounded bg-teal-50 hover:bg-teal-100 text-teal-700 font-mono-num font-bold text-[10px] border border-teal-200 flex items-center justify-center transition-colors cursor-pointer">
                +20
              </button>
            </div>
          </td>

          <!-- 5. Unit Price & Value -->
          <td class="py-3 px-4">
            <div class="font-mono-num font-bold text-xs text-slate-900">${formatLKR(med.unitPrice)}</div>
            <div class="text-[10px] font-mono-num text-slate-400" title="Total line stock value">
              Val: ${formatLKR(lineTotalValue)}
            </div>
          </td>

          <!-- 6. Expiry Status -->
          <td class="py-3 px-4">
            <div class="font-mono-num text-xs text-slate-800">${med.expiryDate}</div>
            <div class="mt-0.5">
              ${isExpiring ? `
                <span class="inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 font-mono-num">
                  <i data-lucide="alert-triangle" class="w-3 h-3"></i> Exp in ${daysRemaining}d
                </span>
              ` : `
                <span class="text-[10px] font-medium text-slate-400">Safe (${daysRemaining}d left)</span>
              `}
            </div>
          </td>

          <!-- 7. Actions -->
          <td class="py-3 px-4 text-right">
            <div class="flex items-center justify-end gap-1.5">
              <button type="button" 
                onclick="window.pharmacistApp.openEditMedicine('${med.id}')"
                class="px-2.5 py-1 rounded-lg border border-slate-200 hover:border-teal-500 hover:text-teal-700 text-slate-600 text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors shadow-2xs">
                <i data-lucide="edit-3" class="w-3.5 h-3.5"></i>
                <span>Edit</span>
              </button>
              <button type="button" 
                onclick="window.pharmacistApp.deleteMedicineItem('${med.id}')"
                class="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                title="Delete Medicine">
                <i data-lucide="trash-2" class="w-4 h-4"></i>
              </button>
            </div>
          </td>

        </tr>
      `;
    }).join('');
  }

  // ==========================================
  // TAB 4: DELIVERY RIDERS (DEDICATED FULL CRUD)
  // ==========================================
  function renderRiders() {
    const tableBody = document.getElementById('riders-table-body');
    const allRiders = PharmaDB.getRiders();

    // 1. Update Top Rider KPIs
    const availableCount = allRiders.filter((r) => r.status === 'Available').length;
    const busyCount = allRiders.filter((r) => r.status === 'Busy').length;
    const totalDelivered = allRiders.reduce((sum, r) => sum + (r.totalDelivered || 0), 0);

    const elRiderTotal = document.getElementById('rider-kpi-total');
    const elRiderAvail = document.getElementById('rider-kpi-available');
    const elRiderBusy = document.getElementById('rider-kpi-busy');
    const elRiderDeliv = document.getElementById('rider-kpi-delivered');

    if (elRiderTotal) elRiderTotal.textContent = allRiders.length;
    if (elRiderAvail) elRiderAvail.textContent = availableCount;
    if (elRiderBusy) elRiderBusy.textContent = busyCount;
    if (elRiderDeliv) elRiderDeliv.textContent = totalDelivered;

    // 2. Filter Riders
    let riders = [...allRiders];

    if (state.riderFilter !== 'All') {
      riders = riders.filter((r) => r.status === state.riderFilter);
    }

    const q = (state.riderSearch || state.globalSearch).trim().toLowerCase();
    if (q) {
      riders = riders.filter((r) =>
        (r.name && r.name.toLowerCase().includes(q)) ||
        (r.code && r.code.toLowerCase().includes(q)) ||
        (r.phone && r.phone.toLowerCase().includes(q)) ||
        (r.vehicle && r.vehicle.toLowerCase().includes(q)) ||
        (r.area && r.area.toLowerCase().includes(q))
      );
    }

    if (!tableBody) return;

    if (riders.length === 0) {
      tableBody.innerHTML = `
        <tr>
          <td colspan="8" class="py-12 text-center text-slate-400">
            <div class="w-10 h-10 rounded-full bg-slate-50 text-slate-400 flex items-center justify-center mx-auto mb-2">
              <i data-lucide="bike" class="w-5 h-5"></i>
            </div>
            <p class="text-sm font-medium text-slate-600">No riders found matching the filter.</p>
          </td>
        </tr>
      `;
      return;
    }

    tableBody.innerHTML = riders.map((rider) => {
      return `
        <tr class="border-b border-slate-100 hover:bg-slate-50/70 transition-colors">
          
          <!-- 1. Rider Code -->
          <td class="py-3 px-4 font-mono-num font-bold text-xs text-slate-900">
            ${rider.code || rider.id}
          </td>

          <!-- 2. Full Name & Phone -->
          <td class="py-3 px-4">
            <div class="text-xs font-bold text-slate-900">${rider.name}</div>
            <div class="text-[11px] font-mono-num text-slate-500">${rider.phone}</div>
          </td>

          <!-- 3. Vehicle Plate -->
          <td class="py-3 px-4 font-mono-num text-xs font-semibold text-slate-700">
            ${rider.vehicle}
          </td>

          <!-- 4. Area -->
          <td class="py-3 px-4 text-xs font-medium text-slate-600">
            ${rider.area}
          </td>

          <!-- 5. Live Status Selector -->
          <td class="py-3 px-4">
            <select onchange="window.pharmacistApp.changeRiderStatus('${rider.id}', this.value)"
              class="px-2 py-1 text-xs font-semibold rounded-lg border focus:outline-none cursor-pointer ${
                rider.status === 'Available' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                rider.status === 'Busy' ? 'bg-indigo-50 text-indigo-700 border-indigo-200' :
                'bg-slate-100 text-slate-600 border-slate-200'
              }">
              <option value="Available" ${rider.status === 'Available' ? 'selected' : ''}>Available</option>
              <option value="Busy" ${rider.status === 'Busy' ? 'selected' : ''}>Busy (On Delivery)</option>
              <option value="Off-Duty" ${rider.status === 'Off-Duty' ? 'selected' : ''}>Off-Duty</option>
            </select>
          </td>

          <!-- 6. Active & Total -->
          <td class="py-3 px-4 font-mono-num text-xs">
            <span class="font-bold text-slate-900">${rider.activeOrders || 0}</span> active &bull; 
            <span class="text-slate-500">${rider.totalDelivered || 0} drops</span>
          </td>

          <!-- 7. Rating -->
          <td class="py-3 px-4 font-mono-num text-xs font-bold text-amber-600">
            <div class="flex items-center gap-1">
              <i data-lucide="star" class="w-3.5 h-3.5 fill-amber-400 text-amber-400"></i>
              <span>${Number(rider.rating || 5.0).toFixed(2)}</span>
            </div>
          </td>

          <!-- 8. Actions -->
          <td class="py-3 px-4 text-right">
            <div class="flex items-center justify-end gap-1.5">
              <button type="button" 
                onclick="window.pharmacistApp.openEditRider('${rider.id}')"
                class="px-2.5 py-1 rounded-lg border border-slate-200 hover:border-teal-500 hover:text-teal-700 text-slate-600 text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors shadow-2xs">
                <i data-lucide="edit-3" class="w-3.5 h-3.5"></i>
                <span>Edit</span>
              </button>
              <button type="button" 
                onclick="window.pharmacistApp.deleteRiderItem('${rider.id}')"
                class="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                title="Delete Rider">
                <i data-lucide="trash-2" class="w-4 h-4"></i>
              </button>
            </div>
          </td>

        </tr>
      `;
    }).join('');
  }

  // ==========================================
  // TAB 5: CUSTOMER REVIEWS
  // ==========================================
  function renderReviews() {
    const reviewsContainer = document.getElementById('customer-reviews-stream');
    if (!reviewsContainer) return;

    const reviews = PharmaDB.getReviews();
    if (reviews.length === 0) {
      reviewsContainer.innerHTML = `<p class="text-sm text-slate-400 text-center py-8">No customer reviews yet.</p>`;
      return;
    }

    reviewsContainer.innerHTML = reviews.map((rev) => {
      return `
        <div class="p-4 bg-white rounded-xl border border-slate-200/80 hover:border-slate-300 transition-all shadow-2xs">
          <div class="flex items-start justify-between gap-4">
            <div>
              <div class="flex items-center gap-2">
                <span class="text-sm font-semibold text-slate-900">${rev.customerName}</span>
                <span class="text-xs text-slate-400 font-mono-num">&bull; Order #${rev.orderCode || rev.orderId}</span>
              </div>
              <div class="text-xs text-slate-500 mt-0.5">Delivered by rider <span class="font-medium text-slate-700">${rev.riderName}</span></div>
            </div>
            <div class="text-xs font-mono-num text-slate-400">${formatDateTime(rev.date || rev.createdAt)}</div>
          </div>

          <div class="flex items-center gap-4 mt-3">
            <div class="flex items-center gap-1.5 text-xs text-slate-600">
              <span class="text-slate-400">Pharmacy:</span>
              <span class="flex text-amber-400">
                ${'★'.repeat(rev.pharmacyRating)}${'☆'.repeat(5 - rev.pharmacyRating)}
              </span>
            </div>
            <div class="flex items-center gap-1.5 text-xs text-slate-600">
              <span class="text-slate-400">Rider:</span>
              <span class="flex text-amber-400">
                ${'★'.repeat(rev.riderRating)}${'☆'.repeat(5 - rev.riderRating)}
              </span>
            </div>
          </div>

          <p class="text-xs text-slate-700 mt-2.5 bg-slate-50 p-2.5 rounded-lg border border-slate-100 italic">
            "${rev.comment}"
          </p>
        </div>
      `;
    }).join('');
  }

  // Unified Renderer
  function renderCurrentTab() {
    updateSidebarBadges();
    if (state.activeTab === 'overview') {
      renderOverview();
    } else if (state.activeTab === 'orders') {
      renderOrders();
    } else if (state.activeTab === 'inventory') {
      renderInventory();
    } else if (state.activeTab === 'riders') {
      renderRiders();
    } else if (state.activeTab === 'reviews') {
      renderReviews();
    }
    refreshIcons();
  }

  // ==========================================
  // MODAL: ORDER INSPECTION & RIDER ASSIGNMENT
  // ==========================================
  function openOrderInspection(orderId) {
    const order = PharmaDB.getOrder(orderId);
    if (!order) {
      window.showToast('Order not found!', 'error');
      return;
    }

    state.selectedOrderForInspection = order;

    document.getElementById('modal-order-id').textContent = order.code || order.id;
    document.getElementById('modal-customer-name').textContent = order.customerName;
    document.getElementById('modal-customer-phone').textContent = order.customerPhone;
    document.getElementById('modal-customer-address').textContent = order.customerAddress;
    document.getElementById('modal-order-date').textContent = formatDateTime(order.orderDate);
    document.getElementById('modal-order-notes').textContent = order.notes || 'None provided';

    // Populate Items
    const itemsListContainer = document.getElementById('modal-order-items-list');
    itemsListContainer.innerHTML = order.items.map((item) => {
      const lineTotal = item.qty * item.unitPrice;
      return `
        <div class="flex items-center justify-between py-2 border-b border-slate-100 text-xs">
          <div>
            <span class="font-medium text-slate-800">${item.name}</span>
            <div class="text-[11px] text-slate-400 font-mono-num">${item.qty} × ${formatLKR(item.unitPrice)}</div>
          </div>
          <div class="font-mono-num font-semibold text-slate-900">${formatLKR(lineTotal)}</div>
        </div>
      `;
    }).join('');

    // Totals
    document.getElementById('modal-subtotal').textContent = formatLKR(order.subTotal);
    document.getElementById('modal-delivery-fee').textContent = formatLKR(order.deliveryFee);
    document.getElementById('modal-total-bill').textContent = formatLKR(order.totalBill);

    // Populate dynamic Riders dropdown
    const riders = PharmaDB.getRiders();
    riderSelect.innerHTML = `
      <option value="">-- Choose Rider from Fleet --</option>
      ${riders.map((r) => `
        <option value="${r.id}" ${order.riderId === r.id ? 'selected' : ''}>
          ${r.code || r.id} - ${r.name} (${r.status} &bull; ${r.area})
        </option>
      `).join('')}
    `;

    // Disable buttons if already processed
    const isPending = order.orderStatus === 'Pending Review' || order.orderStatus === 'Pending';
    if (!isPending) {
      btnApproveDispatch.classList.add('opacity-50', 'pointer-events-none');
      btnRejectOrder.classList.add('opacity-50', 'pointer-events-none');
      riderSelect.disabled = true;
    } else {
      btnApproveDispatch.classList.remove('opacity-50', 'pointer-events-none');
      btnRejectOrder.classList.remove('opacity-50', 'pointer-events-none');
      riderSelect.disabled = false;
    }

    orderModal.classList.remove('hidden');
    refreshIcons();
  }

  function closeOrderModal() {
    orderModal.classList.add('hidden');
    state.selectedOrderForInspection = null;
  }

  if (btnApproveDispatch) {
    btnApproveDispatch.addEventListener('click', function () {
      if (!state.selectedOrderForInspection) return;
      const riderId = riderSelect.value;
      if (!riderId) {
        window.showToast('Please select a delivery rider before dispatching.', 'warning');
        return;
      }

      const updated = PharmaDB.updateOrderStatus(state.selectedOrderForInspection.id, 'Out for Delivery', riderId);
      if (updated) {
        window.showToast(`Order ${updated.code || updated.id} approved & dispatched to ${updated.riderName}!`, 'success');
        closeOrderModal();
        renderCurrentTab();
      }
    });
  }

  if (btnRejectOrder) {
    btnRejectOrder.addEventListener('click', function () {
      if (!state.selectedOrderForInspection) return;
      if (confirm(`Are you sure you want to cancel Order ${state.selectedOrderForInspection.code || state.selectedOrderForInspection.id}?`)) {
        PharmaDB.updateOrderStatus(state.selectedOrderForInspection.id, 'Cancelled');
        window.showToast(`Order ${state.selectedOrderForInspection.code || state.selectedOrderForInspection.id} cancelled.`, 'info');
        closeOrderModal();
        renderCurrentTab();
      }
    });
  }

  function markOrderDelivered(orderId) {
    const updated = PharmaDB.updateOrderStatus(orderId, 'Delivered', null, 'Paid (Cash)');
    if (updated) {
      window.showToast(`Order ${updated.code || orderId} marked Delivered. COD Cash Collected: ${formatLKR(updated.totalBill)}`, 'success');
      renderCurrentTab();
    }
  }

  // ==========================================
  // INLINE STEPRER & MEDICINE CRUD
  // ==========================================
  function adjustMedicineStock(medicineId, delta) {
    const updated = PharmaDB.updateMedicineStock(medicineId, delta);
    if (updated) {
      window.showToast(`${updated.name} stock: ${updated.stockQuantity} units (${delta > 0 ? '+' : ''}${delta})`, delta > 0 ? 'success' : 'info', 2000);
      renderCurrentTab();
    }
  }

  function openAddMedicineModal() {
    state.editingMedicineId = null;
    document.getElementById('med-modal-title').textContent = 'Add New Medicine';
    medicineForm.reset();
    
    // Auto-generate next MED code
    const meds = PharmaDB.getMedicines();
    document.getElementById('med-code').value = 'MED-' + (100 + meds.length + 1);
    document.getElementById('med-shelf').value = '';

    medicineModal.classList.remove('hidden');
    refreshIcons();
  }

  function openEditMedicine(id) {
    const med = PharmaDB.getMedicine(id);
    if (!med) return;
    state.editingMedicineId = med.id;
    document.getElementById('med-modal-title').textContent = 'Edit Medicine Stock & Details';

    document.getElementById('med-code').value = med.code || med.id;
    document.getElementById('med-name').value = med.name || '';
    document.getElementById('med-generic').value = med.genericName || '';
    document.getElementById('med-category').value = med.category || 'Pain Relief';
    document.getElementById('med-unit').value = med.unit || '';
    document.getElementById('med-shelf').value = med.shelfLocation || '';
    document.getElementById('med-price').value = med.unitPrice || 0;
    document.getElementById('med-stock').value = med.stockQuantity || 0;
    document.getElementById('med-expiry').value = med.expiryDate || '';
    document.getElementById('med-description').value = med.description || '';

    medicineModal.classList.remove('hidden');
    refreshIcons();
  }

  function deleteMedicineItem(id) {
    const med = PharmaDB.getMedicine(id);
    if (!med) return;
    if (confirm(`Delete "${med.name}" (${med.code || med.id}) from inventory?`)) {
      PharmaDB.deleteMedicine(id);
      window.showToast(`Deleted ${med.name}`, 'info');
      renderCurrentTab();
    }
  }

  if (medicineForm) {
    medicineForm.addEventListener('submit', function (e) {
      e.preventDefault();
      const medData = {
        code: document.getElementById('med-code').value.trim(),
        name: document.getElementById('med-name').value.trim(),
        genericName: document.getElementById('med-generic').value.trim(),
        category: document.getElementById('med-category').value,
        unit: document.getElementById('med-unit').value.trim(),
        shelfLocation: document.getElementById('med-shelf').value.trim(),
        unitPrice: parseFloat(document.getElementById('med-price').value) || 0,
        stockQuantity: parseInt(document.getElementById('med-stock').value, 10) || 0,
        expiryDate: document.getElementById('med-expiry').value,
        description: document.getElementById('med-description').value.trim()
      };

      if (state.editingMedicineId) {
        medData.id = state.editingMedicineId;
        PharmaDB.saveMedicine(medData);
        window.showToast(`Updated ${medData.name} successfully!`, 'success');
      } else {
        PharmaDB.saveMedicine(medData);
        window.showToast(`Added ${medData.name} to pharmacy inventory!`, 'success');
      }

      medicineModal.classList.add('hidden');
      renderCurrentTab();
    });
  }

  // ==========================================
  // RIDER CRUD
  // ==========================================
  function openAddRiderModal() {
    state.editingRiderId = null;
    document.getElementById('rider-modal-title').textContent = 'Add New Delivery Rider';
    riderForm.reset();

    // Auto-generate next Rider code
    const riders = PharmaDB.getRiders();
    document.getElementById('rider-code').value = 'R-' + (100 + riders.length + 1);

    riderModal.classList.remove('hidden');
    refreshIcons();
  }

  function openEditRider(id) {
    const rider = PharmaDB.getRider(id);
    if (!rider) return;
    state.editingRiderId = rider.id;
    document.getElementById('rider-modal-title').textContent = 'Edit Rider Details';

    document.getElementById('rider-code').value = rider.code || rider.id;
    document.getElementById('rider-name').value = rider.name || '';
    document.getElementById('rider-phone').value = rider.phone || '';
    document.getElementById('rider-vehicle').value = rider.vehicle || '';
    document.getElementById('rider-area').value = rider.area || 'Kandy Central';
    document.getElementById('rider-status').value = rider.status || 'Available';

    riderModal.classList.remove('hidden');
    refreshIcons();
  }

  function deleteRiderItem(id) {
    const rider = PharmaDB.getRider(id);
    if (!rider) return;
    if (confirm(`Remove rider "${rider.name}" (${rider.code || rider.id}) from fleet?`)) {
      PharmaDB.deleteRider(id);
      window.showToast(`Removed rider ${rider.name}`, 'info');
      renderCurrentTab();
    }
  }

  function changeRiderStatus(riderId, newStatus) {
    const updated = PharmaDB.updateRiderStatus(riderId, newStatus);
    if (updated) {
      window.showToast(`Rider ${updated.name} status updated to ${newStatus}`, 'success', 2000);
      renderCurrentTab();
    }
  }

  if (riderForm) {
    riderForm.addEventListener('submit', function (e) {
      e.preventDefault();
      const riderData = {
        code: document.getElementById('rider-code').value.trim(),
        name: document.getElementById('rider-name').value.trim(),
        phone: document.getElementById('rider-phone').value.trim(),
        vehicle: document.getElementById('rider-vehicle').value.trim(),
        area: document.getElementById('rider-area').value,
        status: document.getElementById('rider-status').value
      };

      if (state.editingRiderId) {
        riderData.id = state.editingRiderId;
        PharmaDB.saveRider(riderData);
        window.showToast(`Updated rider ${riderData.name}!`, 'success');
      } else {
        PharmaDB.saveRider(riderData);
        window.showToast(`Registered rider ${riderData.name} to fleet!`, 'success');
      }

      riderModal.classList.add('hidden');
      renderCurrentTab();
    });
  }

  // ==========================================
  // EVENT LISTENERS & FILTER WIRING
  // ==========================================
  
  // Global search input
  if (globalSearchInput) {
    globalSearchInput.addEventListener('input', function (e) {
      state.globalSearch = e.target.value;
      renderCurrentTab();
    });
  }

  // Inventory local search
  const invSearchInput = document.getElementById('inventory-search-input');
  if (invSearchInput) {
    invSearchInput.addEventListener('input', function (e) {
      state.inventorySearch = e.target.value;
      renderInventory();
    });
  }

  // Inventory Stock filter dropdown
  const invStockFilter = document.getElementById('inventory-stock-filter');
  if (invStockFilter) {
    invStockFilter.addEventListener('change', function (e) {
      state.inventoryStockFilter = e.target.value;
      renderInventory();
    });
  }

  // Clickable KPI cards in Inventory
  const cardLowStock = document.getElementById('card-filter-low-stock');
  if (cardLowStock) {
    cardLowStock.addEventListener('click', function () {
      if (invStockFilter) invStockFilter.value = 'Low Stock';
      state.inventoryStockFilter = 'Low Stock';
      renderInventory();
      window.showToast('Filtered by Low Stock (< 10 units)', 'info', 2000);
    });
  }

  const cardExpiring = document.getElementById('card-filter-expiring');
  if (cardExpiring) {
    cardExpiring.addEventListener('click', function () {
      if (invStockFilter) invStockFilter.value = 'Expiring Soon';
      state.inventoryStockFilter = 'Expiring Soon';
      renderInventory();
      window.showToast('Filtered by Expiring Soon (< 30 days)', 'info', 2000);
    });
  }

  // Inventory category pills
  const categoryPills = document.querySelectorAll('[data-category-filter]');
  categoryPills.forEach((pill) => {
    pill.addEventListener('click', function () {
      categoryPills.forEach((p) => {
        p.classList.remove('bg-teal-600', 'text-white', 'font-semibold');
        p.classList.add('bg-slate-100', 'text-slate-600', 'font-medium', 'hover:bg-slate-200');
      });
      this.classList.remove('bg-slate-100', 'text-slate-600', 'font-medium', 'hover:bg-slate-200');
      this.classList.add('bg-teal-600', 'text-white', 'font-semibold');

      state.inventoryCategory = this.getAttribute('data-category-filter');
      renderInventory();
    });
  });

  // Rider search input
  const riderSearchInput = document.getElementById('rider-search-input');
  if (riderSearchInput) {
    riderSearchInput.addEventListener('input', function (e) {
      state.riderSearch = e.target.value;
      renderRiders();
    });
  }

  // Rider filter pills
  const riderFilterPills = document.querySelectorAll('[data-rider-filter]');
  riderFilterPills.forEach((pill) => {
    pill.addEventListener('click', function () {
      riderFilterPills.forEach((p) => {
        p.classList.remove('bg-teal-600', 'text-white', 'font-semibold');
        p.classList.add('bg-slate-100', 'text-slate-600', 'font-medium', 'hover:bg-slate-200');
      });
      this.classList.remove('bg-slate-100', 'text-slate-600', 'font-medium', 'hover:bg-slate-200');
      this.classList.add('bg-teal-600', 'text-white', 'font-semibold');

      state.riderFilter = this.getAttribute('data-rider-filter');
      renderRiders();
    });
  });

  // Orders Filter Tabs
  const orderFilterButtons = document.querySelectorAll('[data-order-filter]');
  orderFilterButtons.forEach((btn) => {
    btn.addEventListener('click', function () {
      orderFilterButtons.forEach((b) => {
        b.classList.remove('bg-teal-600', 'text-white', 'shadow-sm');
        b.classList.add('bg-slate-100', 'text-slate-600', 'hover:bg-slate-200');
      });
      this.classList.remove('bg-slate-100', 'text-slate-600', 'hover:bg-slate-200');
      this.classList.add('bg-teal-600', 'text-white', 'shadow-sm');

      state.orderFilter = this.getAttribute('data-order-filter');
      renderOrders();
    });
  });

  // Tab Buttons
  tabButtons.forEach((btn) => {
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      const target = this.getAttribute('data-tab-target');
      switchTab(target);
    });
  });

  // Modal Buttons
  if (orderModalClose) orderModalClose.addEventListener('click', closeOrderModal);
  if (medicineModalClose) medicineModalClose.addEventListener('click', () => medicineModal.classList.add('hidden'));
  if (btnOpenAddMedicine) btnOpenAddMedicine.addEventListener('click', openAddMedicineModal);

  if (riderModalClose) riderModalClose.addEventListener('click', () => riderModal.classList.add('hidden'));
  if (btnOpenAddRider) btnOpenAddRider.addEventListener('click', openAddRiderModal);

  // Close modals on clicking outside
  window.addEventListener('click', function (e) {
    if (e.target === orderModal) closeOrderModal();
    if (e.target === medicineModal) medicineModal.classList.add('hidden');
    if (e.target === riderModal) riderModal.classList.add('hidden');
  });

  // Cross-tab sync listener
  window.addEventListener('pharmadb:updated', function () {
    renderCurrentTab();
  });

  // Global window functions for inline HTML event handlers
  window.pharmacistApp = {
    switchTab,
    openOrderInspection,
    markOrderDelivered,
    adjustMedicineStock,
    openEditMedicine,
    deleteMedicineItem,
    openEditRider,
    deleteRiderItem,
    changeRiderStatus,
    clearAllData: PharmaDB.clearAllData
  };

  // Initialize
  initClock();
  switchTab('overview');
});
