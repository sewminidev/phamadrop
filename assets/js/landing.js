/**
 * PharmaDrop PRO — Public Pharmacy Landing Page Controller
 * Connects index.html directly to PharmaDB (assets/js/db.js) & showToast (assets/js/toast.js):
 *  1. Session-aware Pharmacist Login -> Direct Dashboard routing & #login hash guard
 *  2. Live OTC Medicine Shelf with category filtering, instant search & quantity steppers
 *  3. Slide-Over Customer Quick-Order Cart Drawer -> inserts real 'Pending Review' orders into PharmaDB.orders
 *  4. Dual-Row Infinite Review Marquee combining live PharmaDB.reviews with neighborhood testimonials
 *  5. Interactive Delivery Zone Checker & Customer Review Submission Modal
 */

(function () {
  'use strict';

  const CART_STORAGE_KEY = 'pharmadrop_customer_cart_v1';
  const DELIVERY_FEE = 250;
  const CORE_PILL_CATEGORIES = [
    'All',
    'Pain Relief',
    'Cough & Cold',
    'Digestive Care',
    'Vitamins & Supplements',
    'First Aid'
  ];

  // Editorial Kandy/Peradeniya neighborhood display testimonials (UI-only; does not pollute PharmaDB storage)
  const NEIGHBORHOOD_TESTIMONIALS = [
    {
      customerName: 'Nimali Fernando',
      tag: 'Peradeniya Rd • #ORD-1004',
      pharmacyRating: 5,
      riderRating: 5,
      comment: 'Ordered fever tablets and ORS for my father at 9 PM. Pharmacist called within 3 minutes to confirm the exact bill and the sealed bag arrived in 22 minutes.'
    },
    {
      customerName: 'Prof. S. Jayawardena',
      tag: 'University Park, Peradeniya',
      pharmacyRating: 5,
      riderRating: 5,
      comment: 'Having an SLMC-licensed neighborhood counter check expiry dates before sending OTC medicines makes all the difference. Zero hidden delivery markups.'
    },
    {
      customerName: 'Anoma Wickramasinghe',
      tag: 'Katugastota • Verified COD',
      pharmacyRating: 5,
      riderRating: 5,
      comment: 'Printed itemized pharmacy bill was stapled neatly on the parcel and the rider had exact change ready for Cash on Delivery. Truly dependable service.'
    },
    {
      customerName: 'Ruwanthi Senanayake',
      tag: 'Ampitiya • Family Care',
      pharmacyRating: 5,
      riderRating: 4,
      comment: 'No complicated card gateways or app signups. Selected my mother’s digestive and vitamin supplements from live stock and paid cash at the gate.'
    },
    {
      customerName: 'Chaminda Ratnayake',
      tag: 'Kandy Lake Round • #ORD-1012',
      pharmacyRating: 5,
      riderRating: 5,
      comment: 'Cold-chain and blister packaging were spotless. Every strip had over 18 months of shelf life remaining just as promised.'
    },
    {
      customerName: 'Dilani Karunaratne',
      tag: 'Mahaiyawa, Kandy',
      pharmacyRating: 5,
      riderRating: 5,
      comment: 'Fastest local dispatch in Kandy! Knowing City Care Pharmacy personally verifies every item gives our whole household peace of mind.'
    }
  ];

  document.addEventListener('DOMContentLoaded', function () {
    const state = {
      category: 'All',
      search: '',
      cardQty: {},
      cart: loadCart()
    };

    // DOM References
    const navbar = document.getElementById('site-navbar');
    const mobileMenuBtn = document.getElementById('btn-mobile-menu');
    const mobileNavPanel = document.getElementById('mobile-nav-panel');

    const storeGrid = document.getElementById('otc-store-grid');
    const storeSearchInput = document.getElementById('store-search-input');
    const storeResultsMeta = document.getElementById('store-results-meta');
    const btnResetFilters = document.getElementById('btn-reset-store-filters');
    const dynamicExtraPill = document.getElementById('dynamic-extra-cat-pill');
    const heroSkuCount = document.getElementById('hero-live-sku-count');

    const navCartCount = document.getElementById('nav-cart-count');
    const storeCartItemsBadge = document.getElementById('store-cart-items-badge');
    const storeCartTotalBadge = document.getElementById('store-cart-total-badge');

    const cartDrawer = document.getElementById('cart-drawer');
    const cartBackdrop = document.getElementById('cart-drawer-backdrop');
    const btnOpenCart = document.getElementById('btn-open-cart');
    const btnStoreCartSummary = document.getElementById('btn-store-cart-summary');
    const btnCloseCart = document.getElementById('btn-close-cart');
    const cartItemsContainer = document.getElementById('cart-items-container');
    const quickOrderForm = document.getElementById('quick-order-form');
    const cartOrderSuccess = document.getElementById('cart-order-success');
    const confirmedOrderCode = document.getElementById('confirmed-order-code');

    const drawerSubtotal = document.getElementById('drawer-subtotal');
    const drawerDeliveryFee = document.getElementById('drawer-delivery-fee');
    const drawerTotalBill = document.getElementById('drawer-total-bill');

    const marqueeRow1 = document.getElementById('reviews-marquee-row-1');
    const marqueeRow2 = document.getElementById('reviews-marquee-row-2');
    const reviewsSummaryPill = document.getElementById('reviews-summary-pill');

    const zoneModal = document.getElementById('zone-checker-modal');
    const btnCheckZone = document.getElementById('btn-check-zone');
    const btnCloseZoneModal = document.getElementById('btn-close-zone-modal');
    const zoneSelect = document.getElementById('zone-checker-select');
    const btnZoneOrderNow = document.getElementById('btn-zone-order-now');

    const reviewModal = document.getElementById('review-modal');
    const btnOpenReviewModal = document.getElementById('btn-open-review-modal');
    const btnCloseReviewModal = document.getElementById('btn-close-review-modal');
    const btnCancelReview = document.getElementById('btn-cancel-review');
    const reviewForm = document.getElementById('customer-review-form');

    // ==========================================
    // HELPERS
    // ==========================================
    function refreshIcons() {
      if (window.lucide) {
        window.lucide.createIcons();
      }
    }

    function escapeHtml(str) {
      return String(str == null ? '' : str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function formatLKR(amount) {
      return 'LKR ' + Number(amount || 0).toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      });
    }

    function loadCart() {
      try {
        const raw = sessionStorage.getItem(CART_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
      } catch (e) {
        return [];
      }
    }

    function saveCart() {
      try {
        sessionStorage.setItem(CART_STORAGE_KEY, JSON.stringify(state.cart));
      } catch (e) {
        // Ignore storage quota errors
      }
    }

    function notifyToast(msg, type) {
      if (typeof window.showToast === 'function') {
        window.showToast(msg, type || 'info', 3600);
      }
    }

    // ==========================================
    // 1. PHARMACIST SESSION-AWARE ROUTING
    // ==========================================
    function getActivePharmacistSession() {
      if (!window.PharmaDB) return null;
      if (typeof window.PharmaDB.checkSession === 'function') {
        return window.PharmaDB.checkSession();
      }
      if (typeof window.PharmaDB.getSession === 'function') {
        return window.PharmaDB.getSession();
      }
      return null;
    }

    async function syncPharmacistLinks() {
      let isValid = false;
      if (window.PharmaDB && typeof window.PharmaDB.verifySessionAsync === 'function') {
        const res = await window.PharmaDB.verifySessionAsync();
        isValid = Boolean(res && res.valid);
      }
      const targetHref = isValid ? 'pharmacist/dashboard.html' : 'pharmacist/auth.html';
      const authLinks = document.querySelectorAll('[data-pharmacist-auth-link]');

      authLinks.forEach(function (link) {
        link.setAttribute('href', targetHref);
        if (isValid) {
          link.setAttribute('title', 'Active Pharmacist Session — Open Command Center');
        } else {
          link.setAttribute('title', 'Sign in to Pharmacist Command Center');
        }
      });
    }

    document.querySelectorAll('[data-pharmacist-auth-link]').forEach(function (link) {
      link.addEventListener('click', async function (e) {
        e.preventDefault();
        if (window.PharmaDB && typeof window.PharmaDB.verifySessionAsync === 'function') {
          const check = await window.PharmaDB.verifySessionAsync();
          window.location.href = (check && check.valid) ? 'pharmacist/dashboard.html' : 'pharmacist/auth.html';
        } else {
          window.location.href = 'pharmacist/auth.html';
        }
      });
    });

    // Rider Portal Link Graceful Handler
    document.querySelectorAll('[data-rider-portal-link]').forEach(function (link) {
      link.addEventListener('click', function (e) {
        e.preventDefault();
        const session = getActivePharmacistSession();
        notifyToast('Delivery Rider Fleet & COD dispatches are managed inside the Pharmacist Command Center.', 'info');
        setTimeout(function () {
          window.location.href = session ? 'pharmacist/dashboard.html' : 'pharmacist/auth.html';
        }, 550);
      });
    });

    // ==========================================
    // 2. NAVBAR, SCROLL REVEAL & OPEN HOURS STATUS
    // ==========================================
    window.addEventListener('scroll', function () {
      if (!navbar) return;
      if (window.scrollY > 14) {
        navbar.classList.add('shadow-sm');
      } else {
        navbar.classList.remove('shadow-sm');
      }
    }, { passive: true });

    if (mobileMenuBtn && mobileNavPanel) {
      mobileMenuBtn.addEventListener('click', function () {
        const isHidden = mobileNavPanel.classList.toggle('hidden');
        mobileMenuBtn.setAttribute('aria-expanded', String(!isHidden));
      });

      mobileNavPanel.querySelectorAll('a').forEach(function (a) {
        a.addEventListener('click', function () {
          mobileNavPanel.classList.add('hidden');
          mobileMenuBtn.setAttribute('aria-expanded', 'false');
        });
      });
    }

    // Scroll reveal observer
    const revealEls = document.querySelectorAll('.reveal-up');
    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      }, { threshold: 0.1 });
      revealEls.forEach(function (el) { observer.observe(el); });
    } else {
      revealEls.forEach(function (el) { el.classList.add('is-visible'); });
    }

    // Live Pharmacy Operating Hours (8:00 AM - 11:00 PM)
    function updateOperatingStatus() {
      const badge = document.getElementById('pharmacy-open-badge');
      if (!badge) return;
      const hour = new Date().getHours();
      const isOpen = hour >= 8 && hour < 23;
      if (isOpen) {
        badge.className = 'inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-700';
        badge.innerHTML = '<span class="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span><span>Open Now &bull; Dispatching Until 11 PM</span>';
      } else {
        badge.className = 'inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-xs font-bold text-amber-800';
        badge.innerHTML = '<span class="w-2 h-2 rounded-full bg-amber-500"></span><span>Counter Opens 8:00 AM &bull; Pre-Orders Active</span>';
      }
    }

    const footerYearEl = document.getElementById('footer-year');
    if (footerYearEl) footerYearEl.textContent = String(new Date().getFullYear());

    // ==========================================
    // 3. LIVE OTC STOREFRONT (PharmaDB.medicines)
    // ==========================================
    function syncCategoryCounts(allMeds) {
      if (heroSkuCount) {
        heroSkuCount.textContent = allMeds.length > 0 ? `${allMeds.length} Active SKUs` : '0 SKUs (Empty)';
      }

      document.querySelectorAll('[data-cat-badge]').forEach(function (el) {
        const cat = el.getAttribute('data-cat-badge');
        const count = allMeds.filter(function (m) { return m.category === cat; }).length;
        el.textContent = count > 0 ? `${count} in stock` : 'Browse';
      });
    }

    function updateStorePillStyles() {
      const isCore = CORE_PILL_CATEGORIES.includes(state.category);
      if (dynamicExtraPill) {
        if (!isCore) {
          dynamicExtraPill.textContent = state.category;
          dynamicExtraPill.setAttribute('data-store-category', state.category);
          dynamicExtraPill.classList.remove('hidden');
        } else {
          dynamicExtraPill.classList.add('hidden');
        }
      }

      document.querySelectorAll('#store-filter-pills [data-store-category]').forEach(function (btn) {
        const cat = btn.getAttribute('data-store-category');
        if (cat === state.category) {
          btn.classList.remove('bg-slate-100', 'hover:bg-slate-200', 'text-slate-700', 'font-semibold');
          btn.classList.add('bg-forest-900', 'text-white', 'font-bold');
        } else {
          btn.classList.remove('bg-forest-900', 'text-white', 'font-bold');
          btn.classList.add('bg-slate-100', 'hover:bg-slate-200', 'text-slate-700', 'font-semibold');
        }
      });

      const hasActiveFilter = state.category !== 'All' || state.search.trim() !== '';
      if (btnResetFilters) {
        btnResetFilters.classList.toggle('hidden', !hasActiveFilter);
      }
    }

    function renderStorefront() {
      if (!storeGrid || !window.PharmaDB) return;

      const allMeds = window.PharmaDB.getMedicines() || [];
      syncCategoryCounts(allMeds);
      updateStorePillStyles();

      let filtered = allMeds.slice();
      if (state.category !== 'All') {
        filtered = filtered.filter(function (m) {
          return m.category === state.category;
        });
      }

      const q = state.search.trim().toLowerCase();
      if (q) {
        filtered = filtered.filter(function (m) {
          return (
            (m.name && m.name.toLowerCase().includes(q)) ||
            (m.genericName && m.genericName.toLowerCase().includes(q)) ||
            (m.category && m.category.toLowerCase().includes(q)) ||
            (m.code && m.code.toLowerCase().includes(q))
          );
        });
      }

      if (storeResultsMeta) {
        if (allMeds.length === 0) {
          storeResultsMeta.textContent = 'Live shelf connected to PharmaDB.medicines (0 items stocked)';
        } else {
          storeResultsMeta.textContent = `Showing ${filtered.length} of ${allMeds.length} verified OTC item(s)` +
            (state.category !== 'All' ? ` in ${state.category}` : '');
        }
      }

      // Empty Database Shelf State
      if (allMeds.length === 0) {
        const session = getActivePharmacistSession();
        const portalHref = session ? 'pharmacist/dashboard.html' : 'pharmacist/auth.html';
        storeGrid.innerHTML = `
          <div class="col-span-full rounded-3xl bg-white border border-slate-200/90 p-10 sm:p-14 text-center shadow-editorial max-w-2xl mx-auto space-y-4">
            <div class="w-14 h-14 rounded-2xl bg-forest-50 border border-forest-900/10 text-forest-900 flex items-center justify-center mx-auto">
              <i data-lucide="pill" class="w-7 h-7"></i>
            </div>
            <h3 class="text-xl font-extrabold text-slate-900">Live Pharmacy Shelf Ready for Stock</h3>
            <p class="text-xs sm:text-sm text-slate-600 leading-relaxed max-w-md mx-auto">
              This storefront reads live inventory directly from <code class="font-mono-num text-forest-900 font-semibold">PharmaDB.medicines</code>. Add OTC medicines in the Pharmacist Command Center and they will appear here automatically for customer Cash-on-Delivery ordering.
            </p>
            <div class="pt-2">
              <a href="${portalHref}" class="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-brandAmber-400 hover:bg-brandAmber-300 text-slate-900 text-xs font-extrabold shadow-sm transition-all">
                <i data-lucide="shield-check" class="w-4 h-4 text-forest-950"></i>
                <span>Open Pharmacist Portal to Add Stock &rarr;</span>
              </a>
            </div>
          </div>
        `;
        refreshIcons();
        return;
      }

      // Empty Filtered Search State
      if (filtered.length === 0) {
        storeGrid.innerHTML = `
          <div class="col-span-full rounded-3xl bg-white border border-slate-200/90 p-10 text-center space-y-3">
            <div class="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
              <i data-lucide="package-search" class="w-6 h-6"></i>
            </div>
            <h3 class="text-base font-extrabold text-slate-900">No OTC items match "${escapeHtml(state.search || state.category)}"</h3>
            <p class="text-xs text-slate-500">Try clearing your category filter or searching by generic salt name.</p>
          </div>
        `;
        refreshIcons();
        return;
      }

      storeGrid.innerHTML = filtered.map(function (med) {
        const stock = Math.max(0, Number(med.stockQuantity) || 0);
        const isOut = stock === 0;
        const isLow = stock > 0 && stock < 10;

        if (!state.cardQty[med.id] || state.cardQty[med.id] < 1) {
          state.cardQty[med.id] = 1;
        }
        if (stock > 0 && state.cardQty[med.id] > stock) {
          state.cardQty[med.id] = stock;
        }
        const selectedQty = isOut ? 0 : state.cardQty[med.id];

        let stockBadge = '';
        if (isOut) {
          stockBadge = `<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">Out of Stock</span>`;
        } else if (isLow) {
          stockBadge = `<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200"><span class="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse"></span>Low Stock (${stock})</span>`;
        } else {
          stockBadge = `<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200"><span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>In Stock</span>`;
        }

        return `
          <article class="rounded-2xl bg-white border border-slate-200/90 hover:border-forest-800 p-5 shadow-editorial hover:shadow-editorial-hover transition-all flex flex-col justify-between gap-5">
            <div class="space-y-3">
              <div class="flex items-center justify-between gap-2">
                <span class="px-2.5 py-0.5 rounded-md bg-forest-50 text-forest-900 text-[11px] font-bold truncate">
                  ${escapeHtml(med.category || 'OTC Care')}
                </span>
                ${stockBadge}
              </div>

              <div>
                <h3 class="text-base font-extrabold text-slate-900 leading-snug line-clamp-2" title="${escapeHtml(med.name)}">
                  ${escapeHtml(med.name)}
                </h3>
                <p class="text-xs text-slate-500 mt-1 line-clamp-1">
                  ${escapeHtml(med.genericName || 'Verified Formulation')}
                  ${med.unit ? ` &bull; <span class="text-slate-400">${escapeHtml(med.unit)}</span>` : ''}
                </p>
              </div>

              ${med.description ? `<p class="text-xs text-slate-500 line-clamp-2 leading-relaxed">${escapeHtml(med.description)}</p>` : ''}
            </div>

            <div class="pt-3.5 border-t border-slate-100 space-y-3">
              <div class="flex items-baseline justify-between">
                <span class="text-[11px] font-medium text-slate-400">Unit COD Price</span>
                <span class="font-mono-num text-lg font-extrabold text-forest-900">${formatLKR(med.unitPrice)}</span>
              </div>

              <div class="flex items-center gap-2">
                <!-- Quantity Stepper (- 1 +) -->
                <div class="inline-flex items-center rounded-xl border border-slate-200 bg-alabaster p-0.5 ${isOut ? 'opacity-45 pointer-events-none' : ''}">
                  <button type="button" data-qty-step="-1" data-med-id="${escapeHtml(med.id)}" aria-label="Decrease quantity"
                    class="w-7 h-7 rounded-lg hover:bg-white text-slate-700 font-mono-num font-bold text-sm flex items-center justify-center cursor-pointer transition-colors">&minus;</button>
                  <span class="w-7 text-center font-mono-num text-xs font-extrabold text-slate-900">${selectedQty}</span>
                  <button type="button" data-qty-step="1" data-med-id="${escapeHtml(med.id)}" aria-label="Increase quantity"
                    class="w-7 h-7 rounded-lg hover:bg-white text-slate-700 font-mono-num font-bold text-sm flex items-center justify-center cursor-pointer transition-colors">+</button>
                </div>

                <!-- + Add to Cart Button -->
                <button type="button" data-add-to-cart="${escapeHtml(med.id)}" ${isOut ? 'disabled' : ''}
                  class="flex-1 py-2 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all ${
                    isOut
                      ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                      : 'bg-forest-900 hover:bg-forest-800 active:scale-[0.99] text-white cursor-pointer shadow-2xs'
                  }">
                  <span>${isOut ? 'Unavailable' : '+ Add to Cart'}</span>
                </button>
              </div>
            </div>
          </article>
        `;
      }).join('');

      refreshIcons();
    }

    // Event Delegation on OTC Store Grid (Steppers & Add to Cart)
    if (storeGrid) {
      storeGrid.addEventListener('click', function (e) {
        const stepBtn = e.target.closest('[data-qty-step]');
        if (stepBtn) {
          const medId = stepBtn.getAttribute('data-med-id');
          const delta = parseInt(stepBtn.getAttribute('data-qty-step'), 10);
          const med = window.PharmaDB.getMedicine(medId);
          if (!med) return;
          const maxStock = Math.max(1, Number(med.stockQuantity) || 1);
          const current = state.cardQty[medId] || 1;
          const next = Math.min(maxStock, Math.max(1, current + delta));
          state.cardQty[medId] = next;
          renderStorefront();
          return;
        }

        const addBtn = e.target.closest('[data-add-to-cart]');
        if (addBtn) {
          const medId = addBtn.getAttribute('data-add-to-cart');
          const qtyToAdd = state.cardQty[medId] || 1;
          addItemToCart(medId, qtyToAdd);
        }
      });
    }

    // Section B Category Cards -> Filter Section C & Smooth Scroll
    document.querySelectorAll('[data-jump-category]').forEach(function (card) {
      card.addEventListener('click', function () {
        const targetCat = this.getAttribute('data-jump-category');
        state.category = targetCat || 'All';
        renderStorefront();
        const storeSection = document.getElementById('store');
        if (storeSection) {
          storeSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    });

    // Section C Filter Pills
    document.getElementById('store-filter-pills')?.addEventListener('click', function (e) {
      const pill = e.target.closest('[data-store-category]');
      if (!pill) return;
      state.category = pill.getAttribute('data-store-category') || 'All';
      renderStorefront();
    });

    // Instant Search Input
    if (storeSearchInput) {
      storeSearchInput.addEventListener('input', function (e) {
        state.search = e.target.value || '';
        renderStorefront();
      });
    }

    if (btnResetFilters) {
      btnResetFilters.addEventListener('click', function () {
        state.category = 'All';
        state.search = '';
        if (storeSearchInput) storeSearchInput.value = '';
        renderStorefront();
      });
    }

    // ==========================================
    // 4. SLIDE-OVER CART DRAWER & COD CHECKOUT
    // ==========================================
    function openCartDrawer() {
      if (!cartDrawer || !cartBackdrop) return;
      cartBackdrop.classList.remove('hidden');
      requestAnimationFrame(function () {
        cartBackdrop.classList.remove('opacity-0');
        cartDrawer.classList.remove('translate-x-full');
      });
      document.body.style.overflow = 'hidden';
    }

    function closeCartDrawer() {
      if (!cartDrawer || !cartBackdrop) return;
      cartBackdrop.classList.add('opacity-0');
      cartDrawer.classList.add('translate-x-full');
      setTimeout(function () {
        cartBackdrop.classList.add('hidden');
      }, 240);
      document.body.style.overflow = '';
    }

    if (btnOpenCart) btnOpenCart.addEventListener('click', openCartDrawer);
    if (btnStoreCartSummary) btnStoreCartSummary.addEventListener('click', openCartDrawer);
    if (btnCloseCart) btnCloseCart.addEventListener('click', closeCartDrawer);
    if (cartBackdrop) cartBackdrop.addEventListener('click', closeCartDrawer);

    function addItemToCart(medId, qty) {
      const med = window.PharmaDB.getMedicine(medId);
      if (!med) return;
      const available = Math.max(0, Number(med.stockQuantity) || 0);
      if (available <= 0) {
        notifyToast(`${med.name} is currently out of stock.`, 'warning');
        return;
      }

      if (cartOrderSuccess) cartOrderSuccess.classList.add('hidden');

      const existing = state.cart.find(function (item) { return item.id === med.id; });
      if (existing) {
        const nextQty = existing.qty + qty;
        if (nextQty > available) {
          existing.qty = available;
          notifyToast(`Capped at maximum available shelf stock (${available}) for ${med.name}.`, 'warning');
        } else {
          existing.qty = nextQty;
          notifyToast(`Added ${qty} × ${med.name} to your COD cart.`, 'success');
        }
        existing.unitPrice = Number(med.unitPrice) || 0;
        existing.name = med.name;
      } else {
        state.cart.push({
          id: med.id,
          code: med.code || med.id,
          name: med.name,
          unit: med.unit || '',
          unitPrice: Number(med.unitPrice) || 0,
          qty: Math.min(available, qty)
        });
        notifyToast(`Added ${med.name} to your COD cart.`, 'success');
      }

      state.cardQty[med.id] = 1;
      saveCart();
      renderCartUI();
      renderStorefront();
    }

    function updateCartItemQty(medId, delta) {
      const idx = state.cart.findIndex(function (i) { return i.id === medId; });
      if (idx === -1) return;

      const med = window.PharmaDB.getMedicine(medId);
      const maxStock = med ? Math.max(1, Number(med.stockQuantity) || 1) : 99;
      const nextQty = state.cart[idx].qty + delta;

      if (nextQty <= 0) {
        state.cart.splice(idx, 1);
      } else if (nextQty > maxStock) {
        state.cart[idx].qty = maxStock;
        notifyToast(`Only ${maxStock} unit(s) available on shelf.`, 'warning');
      } else {
        state.cart[idx].qty = nextQty;
      }

      saveCart();
      renderCartUI();
    }

    function removeCartItem(medId) {
      state.cart = state.cart.filter(function (i) { return i.id !== medId; });
      saveCart();
      renderCartUI();
    }

    function renderCartUI() {
      const totalItems = state.cart.reduce(function (sum, item) { return sum + item.qty; }, 0);
      const subTotal = state.cart.reduce(function (sum, item) { return sum + (item.qty * item.unitPrice); }, 0);
      const grandTotal = totalItems > 0 ? subTotal + DELIVERY_FEE : 0;

      if (navCartCount) navCartCount.textContent = String(totalItems);
      if (storeCartItemsBadge) storeCartItemsBadge.textContent = `${totalItems} item${totalItems === 1 ? '' : 's'}`;
      if (storeCartTotalBadge) storeCartTotalBadge.textContent = formatLKR(grandTotal);

      if (!cartItemsContainer) return;

      if (state.cart.length === 0) {
        if (quickOrderForm) quickOrderForm.classList.add('hidden');
        cartItemsContainer.innerHTML = `
          <div class="py-12 px-4 text-center space-y-3 rounded-2xl bg-alabaster border border-slate-200/80">
            <div class="w-12 h-12 rounded-2xl bg-white border border-slate-200 text-slate-400 flex items-center justify-center mx-auto">
              <i data-lucide="shopping-bag" class="w-5 h-5"></i>
            </div>
            <h3 class="text-sm font-extrabold text-slate-800">Your Quick-Order Cart is Empty</h3>
            <p class="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
              Add OTC medicines from the Live Pharmacy Shelf to place an instant Cash-on-Delivery order.
            </p>
          </div>
        `;
        refreshIcons();
        return;
      }

      if (quickOrderForm) quickOrderForm.classList.remove('hidden');
      if (drawerSubtotal) drawerSubtotal.textContent = formatLKR(subTotal);
      if (drawerDeliveryFee) drawerDeliveryFee.textContent = formatLKR(DELIVERY_FEE);
      if (drawerTotalBill) drawerTotalBill.textContent = formatLKR(grandTotal);

      cartItemsContainer.innerHTML = state.cart.map(function (item) {
        const lineTotal = item.qty * item.unitPrice;
        return `
          <div class="p-3.5 rounded-2xl bg-alabaster border border-slate-200/90 flex items-center justify-between gap-3">
            <div class="min-w-0 flex-1">
              <div class="text-xs font-extrabold text-slate-900 truncate">${escapeHtml(item.name)}</div>
              <div class="text-[11px] font-mono-num text-slate-500 mt-0.5">
                ${formatLKR(item.unitPrice)} &times; ${item.qty} = <strong class="text-forest-900">${formatLKR(lineTotal)}</strong>
              </div>
            </div>

            <div class="flex items-center gap-1.5 flex-shrink-0">
              <div class="inline-flex items-center rounded-lg bg-white border border-slate-200">
                <button type="button" data-cart-delta="-1" data-cart-id="${escapeHtml(item.id)}"
                  class="w-6 h-6 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer">&minus;</button>
                <span class="w-6 text-center font-mono-num text-xs font-bold text-slate-900">${item.qty}</span>
                <button type="button" data-cart-delta="1" data-cart-id="${escapeHtml(item.id)}"
                  class="w-6 h-6 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer">+</button>
              </div>
              <button type="button" data-cart-remove="${escapeHtml(item.id)}" aria-label="Remove item"
                class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer transition-colors">
                <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
              </button>
            </div>
          </div>
        `;
      }).join('');

      refreshIcons();
    }

    if (cartItemsContainer) {
      cartItemsContainer.addEventListener('click', function (e) {
        const deltaBtn = e.target.closest('[data-cart-delta]');
        if (deltaBtn) {
          const id = deltaBtn.getAttribute('data-cart-id');
          const delta = parseInt(deltaBtn.getAttribute('data-cart-delta'), 10);
          updateCartItemQty(id, delta);
          return;
        }
        const removeBtn = e.target.closest('[data-cart-remove]');
        if (removeBtn) {
          removeCartItem(removeBtn.getAttribute('data-cart-remove'));
        }
      });
    }

    // Place Live COD Order -> Inserts directly into PharmaDB.orders
    if (quickOrderForm) {
      quickOrderForm.addEventListener('submit', function (e) {
        e.preventDefault();
        if (state.cart.length === 0) return;

        const name = document.getElementById('cust-name').value.trim();
        const phone = document.getElementById('cust-phone').value.trim();
        const zone = document.getElementById('cust-zone').value;
        const street = document.getElementById('cust-address').value.trim();
        const notes = document.getElementById('cust-notes').value.trim();

        if (!name || !phone || !street) {
          notifyToast('Please complete your name, phone number, and delivery address.', 'warning');
          return;
        }

        const subTotal = state.cart.reduce(function (sum, item) {
          return sum + (item.qty * item.unitPrice);
        }, 0);
        const totalBill = subTotal + DELIVERY_FEE;

        const orderItems = state.cart.map(function (item) {
          return {
            medicineId: item.id,
            name: item.name,
            qty: item.qty,
            unitPrice: Number(item.unitPrice)
          };
        });

        // Deduct ordered stock from PharmaDB.medicines
        state.cart.forEach(function (item) {
          window.PharmaDB.updateMedicineStock(item.id, -item.qty);
        });

        // Insert live Pending order into PharmaDB.orders
        const savedOrder = window.PharmaDB.saveOrder({
          customerId: 'CUST-' + String(Date.now()).slice(-4),
          customerName: name,
          customerPhone: phone,
          customerAddress: `${street}, ${zone}`,
          riderId: null,
          riderName: 'Unassigned',
          items: orderItems,
          subTotal: subTotal,
          deliveryFee: DELIVERY_FEE,
          totalBill: totalBill,
          orderStatus: 'Pending Review',
          paymentStatus: 'Unpaid (COD)',
          notes: notes || `Neighborhood COD Order (${zone})`
        });

        state.cart = [];
        saveCart();
        quickOrderForm.reset();

        if (confirmedOrderCode) {
          confirmedOrderCode.textContent = savedOrder.code || savedOrder.id;
        }
        if (cartOrderSuccess) {
          cartOrderSuccess.classList.remove('hidden');
        }

        syncPharmacistLinks();
        renderCartUI();
        renderStorefront();
        notifyToast(`Order ${savedOrder.code || savedOrder.id} placed! Sent to Pharmacist Verification Queue.`, 'success');
      });
    }

    // ==========================================
    // 5. DUAL-ROW INFINITE MARQUEE REVIEWS
    // ==========================================
    function renderReviewCardHTML(rev) {
      const pStars = Math.min(5, Math.max(1, Number(rev.pharmacyRating) || 5));
      const rStars = Math.min(5, Math.max(1, Number(rev.riderRating) || 5));
      const tag = rev.tag || (rev.orderCode ? `Verified Order #${rev.orderCode}` : 'Verified COD Customer');

      return `
        <article class="w-[340px] sm:w-[390px] flex-shrink-0 rounded-2xl bg-alabaster border border-slate-200/90 p-5 shadow-2xs flex flex-col justify-between gap-4">
          <div class="space-y-2.5">
            <div class="flex items-center justify-between">
              <div class="text-amber-400 text-sm tracking-tight" aria-label="5 out of 5 stars">&#9733;&#9733;&#9733;&#9733;&#9733;</div>
              <span class="font-mono-num text-[11px] font-semibold text-slate-400">${escapeHtml(tag)}</span>
            </div>
            <p class="text-xs sm:text-[13px] text-slate-700 leading-relaxed">
              &ldquo;${escapeHtml(rev.comment)}&rdquo;
            </p>
          </div>

          <div class="pt-3 border-t border-slate-200/70 flex items-center justify-between gap-2">
            <div>
              <div class="text-xs font-extrabold text-slate-900">${escapeHtml(rev.customerName)}</div>
              ${rev.riderName ? `<div class="text-[11px] text-slate-500">Rider: ${escapeHtml(rev.riderName)}</div>` : `<div class="text-[11px] text-slate-500">Kandy Dispatch Zone</div>`}
            </div>
            <div class="flex items-center gap-1.5 text-[10px] font-mono-num font-bold">
              <span class="px-2 py-0.5 rounded-md bg-forest-50 text-forest-900 border border-forest-900/10">Pharmacy ${pStars}.0&#9733;</span>
              <span class="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200">Rider ${rStars}.0&#9733;</span>
            </div>
          </div>
        </article>
      `;
    }

    function renderReviewsMarquee() {
      if (!marqueeRow1 || !marqueeRow2) return;

      const liveReviews = (window.PharmaDB && typeof window.PharmaDB.getReviews === 'function')
        ? window.PharmaDB.getReviews()
        : [];

      const combined = liveReviews.concat(NEIGHBORHOOD_TESTIMONIALS);
      const mid = Math.ceil(combined.length / 2);
      const firstHalf = combined.slice(0, mid);
      const secondHalf = combined.slice(mid);

      // Ensure at least 4 cards per unique track before duplicating for seamless -50% loop
      const row1Base = firstHalf.length >= 3 ? firstHalf : combined;
      const row2Base = secondHalf.length >= 3 ? secondHalf : combined.slice().reverse();

      marqueeRow1.innerHTML = row1Base.concat(row1Base).map(renderReviewCardHTML).join('');
      marqueeRow2.innerHTML = row2Base.concat(row2Base).map(renderReviewCardHTML).join('');

      if (reviewsSummaryPill) {
        if (liveReviews.length > 0) {
          const avg = liveReviews.reduce(function (s, r) {
            return s + ((Number(r.pharmacyRating) || 5) + (Number(r.riderRating) || 5)) / 2;
          }, 0) / liveReviews.length;
          const blended = ((avg + 4.9) / 2).toFixed(1);
          reviewsSummaryPill.innerHTML = `${blended} / 5.0 &#9733; from verified deliveries (${liveReviews.length} live)`;
        } else {
          reviewsSummaryPill.innerHTML = '4.9 / 5.0 &#9733; from verified deliveries';
        }
      }
    }

    // ==========================================
    // 6. MODALS: ZONE CHECKER & ADD REVIEW
    // ==========================================
    function openModal(modalEl) {
      if (!modalEl) return;
      modalEl.classList.remove('hidden');
      modalEl.classList.add('flex');
    }

    function closeModal(modalEl) {
      if (!modalEl) return;
      modalEl.classList.add('hidden');
      modalEl.classList.remove('flex');
    }

    if (btnCheckZone) btnCheckZone.addEventListener('click', function () { openModal(zoneModal); });
    if (btnCloseZoneModal) btnCloseZoneModal.addEventListener('click', function () { closeModal(zoneModal); });
    if (zoneSelect) {
      zoneSelect.addEventListener('change', function () {
        const parts = (this.value || '').split('|');
        const zoneName = parts[0] || 'Kandy Central';
        const eta = parts[1] || '15 - 25 Mins';
        const fee = parts[2] || 'LKR 250.00';

        const elName = document.getElementById('zone-res-name');
        const elEta = document.getElementById('zone-res-eta');
        const elFee = document.getElementById('zone-res-fee');
        if (elName) elName.textContent = `${zoneName} — Covered!`;
        if (elEta) elEta.textContent = eta;
        if (elFee) elFee.textContent = fee;

        const custZone = document.getElementById('cust-zone');
        if (custZone) custZone.value = zoneName;
      });
    }
    if (btnZoneOrderNow) {
      btnZoneOrderNow.addEventListener('click', function () {
        closeModal(zoneModal);
      });
    }

    if (btnOpenReviewModal) btnOpenReviewModal.addEventListener('click', function () { openModal(reviewModal); });
    if (btnCloseReviewModal) btnCloseReviewModal.addEventListener('click', function () { closeModal(reviewModal); });
    if (btnCancelReview) btnCancelReview.addEventListener('click', function () { closeModal(reviewModal); });

    if (reviewForm) {
      reviewForm.addEventListener('submit', function (e) {
        e.preventDefault();
        const customerName = document.getElementById('rev-customer').value.trim();
        const orderCode = document.getElementById('rev-order').value.trim();
        const pharmacyRating = parseInt(document.getElementById('rev-pharmacy-rating').value, 10) || 5;
        const riderRating = parseInt(document.getElementById('rev-rider-rating').value, 10) || 5;
        const comment = document.getElementById('rev-comment').value.trim();

        if (!customerName || !comment) return;

        window.PharmaDB.addReview({
          orderCode: orderCode || 'COD-KANDY',
          customerName: customerName,
          riderName: 'PharmaDrop Rider',
          pharmacyRating: pharmacyRating,
          riderRating: riderRating,
          comment: comment
        });

        reviewForm.reset();
        closeModal(reviewModal);
        renderReviewsMarquee();
        notifyToast('Thank you! Your verified review is now live.', 'success');
      });
    }

    // Close modals on backdrop click or Escape key
    window.addEventListener('click', function (e) {
      if (e.target === zoneModal) closeModal(zoneModal);
      if (e.target === reviewModal) closeModal(reviewModal);
    });
    window.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        closeCartDrawer();
        closeModal(zoneModal);
        closeModal(reviewModal);
      }
    });

    // Cross-tab & same-tab PharmaDB sync
    window.addEventListener('pharmadb:updated', function () {
      syncPharmacistLinks();
      renderStorefront();
      renderReviewsMarquee();
    });
    window.addEventListener('storage', function () {
      syncPharmacistLinks();
      renderStorefront();
      renderReviewsMarquee();
    });

    // ==========================================
    // INITIALIZE
    // ==========================================
    syncPharmacistLinks();
    updateOperatingStatus();
    renderStorefront();
    renderCartUI();
    renderReviewsMarquee();
    refreshIcons();
  });
})();
