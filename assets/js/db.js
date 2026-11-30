/**
 * PharmaDrop - Shared LocalStorage Database Engine (v2.0)
 * Tables: pharmacists, riders, medicines, orders, reviews
 * Features: Single-Pharmacist Auth & Recovery, Complete CRUD for Medicines & Riders, Live SQL Generator
 */

const PharmaDB = (function () {
  const STORAGE_KEYS = {
    PHARMACISTS: 'pharmadrop_pharmacists',
    ACTIVE_SESSION: 'pharma_active_session',
    PHARMA_SESSION: 'pharma_session',
    RIDERS: 'pharmadrop_riders',
    MEDICINES: 'pharmadrop_medicines',
    ORDERS: 'pharmadrop_orders',
    REVIEWS: 'pharmadrop_reviews',
    INITIALIZED: 'pharmadrop_initialized_v2'
  };

  // Seed Data strictly aligned with database/pharmadrop_db.sql (Single Pharmacist Role, empty until registered)
  const INITIAL_SEED = {
    pharmacists: [],

    riders: [
      {
        id: 'R-101',
        code: 'R-101',
        name: 'Kamal Silva',
        phone: '077-1234567',
        vehicle: 'CP BIK-4521',
        area: 'Kandy Central',
        status: 'Available',
        activeOrders: 1,
        totalDelivered: 142,
        rating: 4.90
      },
      {
        id: 'R-102',
        code: 'R-102',
        name: 'Dinesh Bandara',
        phone: '071-4567890',
        vehicle: 'CP ABK-9021',
        area: 'Peradeniya',
        status: 'Busy',
        activeOrders: 1,
        totalDelivered: 98,
        rating: 4.80
      },
      {
        id: 'R-103',
        code: 'R-103',
        name: 'Pradeep Kumara',
        phone: '076-9876543',
        vehicle: 'WP CAJ-1188',
        area: 'Katugastota',
        status: 'Available',
        activeOrders: 0,
        totalDelivered: 215,
        rating: 4.95
      },
      {
        id: 'R-104',
        code: 'R-104',
        name: 'Suresh Madushanka',
        phone: '075-8899112',
        vehicle: 'CP BDF-8812',
        area: 'Galle Road / Kandy',
        status: 'Off-Duty',
        activeOrders: 0,
        totalDelivered: 74,
        rating: 4.75
      }
    ],

    medicines: [
      {
        id: 'MED-101',
        code: 'MED-101',
        name: 'Panadol Advance 500mg',
        genericName: 'Paracetamol',
        category: 'Pain Relief',
        unitPrice: 240,
        stockQuantity: 150,
        reorderLevel: 15,
        expiryDate: '2027-10-15',
        shelfLocation: 'Rack A-01',
        unit: 'Pack of 20 Tablets',
        description: 'Fast effective relief of headaches, body ache, feverishness and dental pain.'
      },
      {
        id: 'MED-102',
        code: 'MED-102',
        name: 'Cetirizine Hydrochloride 10mg',
        genericName: 'Cetirizine HCl',
        category: 'Cough & Cold',
        unitPrice: 180,
        stockQuantity: 6, // LOW STOCK (< 10)
        reorderLevel: 15,
        expiryDate: '2027-04-20',
        shelfLocation: 'Rack B-03',
        unit: 'Strip of 10 Tablets',
        description: 'Non-drowsy antihistamine for allergic rhinitis, sneezing and itching.'
      },
      {
        id: 'MED-103',
        code: 'MED-103',
        name: 'Amoxicillin Trihydrate 500mg',
        genericName: 'Amoxicillin',
        category: 'Pain Relief',
        unitPrice: 650,
        stockQuantity: 45,
        reorderLevel: 15,
        expiryDate: '2026-11-25', // EXPIRING SOON (< 30 days)
        shelfLocation: 'Rack A-04',
        unit: 'Box of 10 Capsules',
        description: 'Broad spectrum antibacterial oral medication.'
      },
      {
        id: 'MED-104',
        code: 'MED-104',
        name: 'Gaviscon Double Action Liquid',
        genericName: 'Sodium Alginate + Potassium Bicarbonate',
        category: 'Digestive Care',
        unitPrice: 1350,
        stockQuantity: 28,
        reorderLevel: 15,
        expiryDate: '2027-09-01',
        shelfLocation: 'Rack C-02',
        unit: '150ml Glass Bottle',
        description: 'Soothing relief from heartburn, acid reflux and indigestion.'
      },
      {
        id: 'MED-105',
        code: 'MED-105',
        name: 'Salbutamol Inhaler 100mcg',
        genericName: 'Salbutamol Sulfate',
        category: 'Cough & Cold',
        unitPrice: 950,
        stockQuantity: 4, // LOW STOCK (< 10)
        reorderLevel: 15,
        expiryDate: '2027-06-30',
        shelfLocation: 'Rack B-01',
        unit: '200 Doses Canister',
        description: 'Fast-acting bronchodilator for wheezing, asthma symptoms and shortness of breath.'
      },
      {
        id: 'MED-106',
        code: 'MED-106',
        name: 'Vitamin C 500mg Chewable',
        genericName: 'Ascorbic Acid',
        category: 'Vitamins & Supplements',
        unitPrice: 480,
        stockQuantity: 85,
        reorderLevel: 15,
        expiryDate: '2028-01-10',
        shelfLocation: 'Rack D-01',
        unit: 'Bottle of 60 Tabs',
        description: 'Daily immune system booster and antioxidant health supplement.'
      },
      {
        id: 'MED-107',
        code: 'MED-107',
        name: 'Dextromethorphan HBr Cough Syrup',
        genericName: 'Dextromethorphan HBr',
        category: 'Cough & Cold',
        unitPrice: 520,
        stockQuantity: 34,
        reorderLevel: 15,
        expiryDate: '2027-03-12',
        shelfLocation: 'Rack B-02',
        unit: '100ml Bottle',
        description: 'Cough suppressant for dry, tickly and irritating bronchial coughs.'
      },
      {
        id: 'MED-108',
        code: 'MED-108',
        name: 'Betadine Antiseptic Ointment 10%',
        genericName: 'Povidone-Iodine',
        category: 'First Aid',
        unitPrice: 420,
        stockQuantity: 40,
        reorderLevel: 15,
        expiryDate: '2027-12-31',
        shelfLocation: 'Rack E-01',
        unit: '20g Topical Tube',
        description: 'Broad spectrum microbicide for minor cuts, scrapes and wound dressing.'
      },
      {
        id: 'MED-109',
        code: 'MED-109',
        name: 'Omeprazole Capsules 20mg',
        genericName: 'Omeprazole Delayed-Release',
        category: 'Digestive Care',
        unitPrice: 380,
        stockQuantity: 62,
        reorderLevel: 15,
        expiryDate: '2027-08-14',
        shelfLocation: 'Rack C-01',
        unit: 'Strip of 14 Capsules',
        description: 'Proton pump inhibitor for severe gastritis, stomach ulcers and acid reflux.'
      },
      {
        id: 'MED-110',
        code: 'MED-110',
        name: 'Deep Heat Rub Pain Relieving Cream',
        genericName: 'Menthol & Methyl Salicylate',
        category: 'Pain Relief',
        unitPrice: 750,
        stockQuantity: 22,
        reorderLevel: 15,
        expiryDate: '2027-11-20',
        shelfLocation: 'Rack A-02',
        unit: '50g Tube',
        description: 'Fast relief from muscular aches, stiff joints, sprains and backache.'
      },
      {
        id: 'MED-111',
        code: 'MED-111',
        name: 'Oral Rehydration Salts (ORS)',
        genericName: 'Electrolyte Hydration Formula',
        category: 'First Aid',
        unitPrice: 120,
        stockQuantity: 180,
        reorderLevel: 25,
        expiryDate: '2028-05-15',
        shelfLocation: 'Rack E-03',
        unit: 'Sachet (Makes 1L)',
        description: 'WHO-standard dehydration recovery for diarrhea, vomiting and heat exhaustion.'
      },
      {
        id: 'MED-112',
        code: 'MED-112',
        name: 'Multivitamin & Mineral Complex',
        genericName: 'A-Z Micronutrients',
        category: 'Vitamins & Supplements',
        unitPrice: 1250,
        stockQuantity: 55,
        reorderLevel: 15,
        expiryDate: '2027-07-25',
        shelfLocation: 'Rack D-02',
        unit: 'Bottle of 30 Softgels',
        description: 'Complete nutritional balance, physical stamina and vitality booster.'
      }
    ],

    orders: [
      {
        id: 'ORD-1001',
        code: 'ORD-1001',
        customerId: 'C-1',
        customerName: 'Nimali Fernando',
        customerPhone: '071-9876543',
        customerAddress: '42 Peradeniya Rd, Kandy',
        riderId: null,
        riderName: 'Unassigned',
        orderDate: '2026-11-06T00:45:00',
        items: [
          { medicineId: 'MED-101', name: 'Panadol Advance 500mg', qty: 2, unitPrice: 240 },
          { medicineId: 'MED-104', name: 'Gaviscon Double Action Liquid', qty: 1, unitPrice: 1350 }
        ],
        subTotal: 1830,
        deliveryFee: 250,
        totalBill: 2080,
        orderStatus: 'Pending Review',
        paymentStatus: 'Unpaid (COD)',
        notes: 'Urgent requirement for elderly parent. Please verify quickly.'
      },
      {
        id: 'ORD-1002',
        code: 'ORD-1002',
        customerId: 'C-2',
        customerName: 'Sunil Jayawardena',
        customerPhone: '077-5551234',
        customerAddress: '15/3 Temple Road, Peradeniya',
        riderId: null,
        riderName: 'Unassigned',
        orderDate: '2026-11-06T00:52:00',
        items: [
          { medicineId: 'MED-106', name: 'Vitamin C 500mg Chewable', qty: 1, unitPrice: 480 },
          { medicineId: 'MED-107', name: 'Dextromethorphan HBr Cough Syrup', qty: 2, unitPrice: 520 }
        ],
        subTotal: 1520,
        deliveryFee: 250,
        totalBill: 1770,
        orderStatus: 'Pending Review',
        paymentStatus: 'Unpaid (COD)',
        notes: 'Ring front gate bell upon arrival.'
      },
      {
        id: 'ORD-1003',
        code: 'ORD-1003',
        customerId: 'C-3',
        customerName: 'Anoma Wickramasinghe',
        customerPhone: '072-3334455',
        customerAddress: '88 William Gopallawa Mawatha, Kandy',
        riderId: 'R-101',
        riderName: 'Kamal Silva',
        orderDate: '2026-11-05T23:15:00',
        items: [
          { medicineId: 'MED-109', name: 'Omeprazole Capsules 20mg', qty: 2, unitPrice: 380 },
          { medicineId: 'MED-110', name: 'Deep Heat Rub Pain Relieving Cream', qty: 1, unitPrice: 750 },
          { medicineId: 'MED-108', name: 'Betadine Antiseptic Ointment 10%', qty: 1, unitPrice: 420 }
        ],
        subTotal: 1930,
        deliveryFee: 250,
        totalBill: 2180,
        orderStatus: 'Out for Delivery',
        paymentStatus: 'Unpaid (COD)',
        notes: 'Keep change for 5000 note ready if possible.'
      },
      {
        id: 'ORD-1004',
        code: 'ORD-1004',
        customerId: 'C-1',
        customerName: 'Nimali Fernando',
        customerPhone: '071-9876543',
        customerAddress: '42 Peradeniya Rd, Kandy',
        riderId: 'R-102',
        riderName: 'Dinesh Bandara',
        orderDate: '2026-11-05T20:30:00',
        items: [
          { medicineId: 'MED-101', name: 'Panadol Advance 500mg', qty: 1, unitPrice: 240 },
          { medicineId: 'MED-112', name: 'Multivitamin & Mineral Complex', qty: 1, unitPrice: 1250 }
        ],
        subTotal: 1490,
        deliveryFee: 250,
        totalBill: 1740,
        orderStatus: 'Delivered',
        paymentStatus: 'Paid (Cash)',
        deliveredAt: '2026-11-05T21:10:00',
        notes: 'Cash collected in full by rider.'
      },
      {
        id: 'ORD-1005',
        code: 'ORD-1005',
        customerId: 'C-2',
        customerName: 'Sunil Jayawardena',
        customerPhone: '077-5551234',
        customerAddress: '15/3 Temple Road, Peradeniya',
        riderId: 'R-103',
        riderName: 'Pradeep Kumara',
        orderDate: '2026-11-05T18:10:00',
        items: [
          { medicineId: 'MED-104', name: 'Gaviscon Double Action Liquid', qty: 2, unitPrice: 1350 },
          { medicineId: 'MED-111', name: 'Oral Rehydration Salts (ORS)', qty: 4, unitPrice: 120 }
        ],
        subTotal: 3180,
        deliveryFee: 250,
        totalBill: 3430,
        orderStatus: 'Delivered',
        paymentStatus: 'Paid (Cash)',
        deliveredAt: '2026-11-05T19:00:00',
        notes: 'Delivered on time. Collected LKR 3430.'
      },
      {
        id: 'ORD-1006',
        code: 'ORD-1006',
        customerId: 'C-3',
        customerName: 'Anoma Wickramasinghe',
        customerPhone: '072-3334455',
        customerAddress: '88 William Gopallawa Mawatha, Kandy',
        riderId: null,
        riderName: 'Unassigned',
        orderDate: '2026-11-04T14:20:00',
        items: [
          { medicineId: 'MED-102', name: 'Cetirizine Hydrochloride 10mg', qty: 1, unitPrice: 180 }
        ],
        subTotal: 180,
        deliveryFee: 250,
        totalBill: 430,
        orderStatus: 'Cancelled',
        paymentStatus: 'Unpaid (COD)',
        notes: 'Customer cancelled due to alternate purchase.'
      }
    ],

    reviews: [
      {
        id: 'REV-201',
        orderCode: 'ORD-1004',
        customerName: 'Nimali Fernando',
        riderName: 'Dinesh Bandara',
        pharmacyRating: 5,
        riderRating: 5,
        comment: 'Super fast delivery in Kandy! Medicines were sealed, authentic and nicely packed with the computerized printed bill.',
        date: '2026-11-05T21:25:00'
      },
      {
        id: 'REV-202',
        orderCode: 'ORD-1005',
        customerName: 'Sunil Jayawardena',
        riderName: 'Pradeep Kumara',
        pharmacyRating: 5,
        riderRating: 4,
        comment: 'Very polite rider and smooth COD cash collection. Really glad we have this local pharmacy delivery service in Peradeniya.',
        date: '2026-11-05T19:15:00'
      },
      {
        id: 'REV-203',
        orderCode: 'ORD-1000',
        customerName: 'Malkanthi Silva',
        riderName: 'Kamal Silva',
        pharmacyRating: 5,
        riderRating: 5,
        comment: 'Prompt verification by Pharmacist. Received correct brand tablets within 35 minutes.',
        date: '2026-11-04T17:40:00'
      }
    ]
  };

  // Internal Helper Functions
  function loadTable(key, fallback = []) {
    try {
      const data = localStorage.getItem(key);
      return data ? JSON.parse(data) : fallback;
    } catch (e) {
      console.error(`Error reading ${key} from localStorage:`, e);
      return fallback;
    }
  }

  function saveTable(key, data) {
    try {
      localStorage.setItem(key, JSON.stringify(data));
      notify();
      return true;
    } catch (e) {
      console.error(`Error writing ${key} to localStorage:`, e);
      return false;
    }
  }

  function notify() {
    window.dispatchEvent(new CustomEvent('pharmadb:updated', { detail: { timestamp: Date.now() } }));
  }

  // Initialize DB if not already populated
  function init() {
    localStorage.removeItem('pharmadrop_admins');
    localStorage.removeItem('pharmadrop_active_admin');
    const isInitialized = localStorage.getItem(STORAGE_KEYS.INITIALIZED);
    if (!isInitialized) {
      resetDatabase();
    } else if (!localStorage.getItem(STORAGE_KEYS.PHARMACISTS)) {
      localStorage.setItem(STORAGE_KEYS.PHARMACISTS, JSON.stringify(INITIAL_SEED.pharmacists));
    }
  }

  // Hard Reset function for demo testing
  function resetDatabase() {
    localStorage.setItem(STORAGE_KEYS.PHARMACISTS, JSON.stringify([]));
    localStorage.removeItem('pharmadrop_admins');
    localStorage.removeItem('pharmadrop_active_admin');
    localStorage.setItem(STORAGE_KEYS.RIDERS, JSON.stringify(INITIAL_SEED.riders));
    localStorage.setItem(STORAGE_KEYS.MEDICINES, JSON.stringify(INITIAL_SEED.medicines));
    localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify(INITIAL_SEED.orders));
    localStorage.setItem(STORAGE_KEYS.REVIEWS, JSON.stringify(INITIAL_SEED.reviews));
    localStorage.removeItem(STORAGE_KEYS.ACTIVE_SESSION);
    localStorage.removeItem(STORAGE_KEYS.PHARMA_SESSION);
    sessionStorage.removeItem(STORAGE_KEYS.ACTIVE_SESSION);
    sessionStorage.removeItem(STORAGE_KEYS.PHARMA_SESSION);
    localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    notify();
    return true;
  }

  // Clear all dummy data (Empty tables without data)
  function clearAllData(keepCurrentPharmacist = true) {
    const currentSession = getSession();
    const pharmacists = getPharmacists();
    const keptPharmacist = currentSession
      ? pharmacists.filter((p) => p.email === currentSession.email)
      : [];
    localStorage.setItem(STORAGE_KEYS.PHARMACISTS, JSON.stringify(keepCurrentPharmacist ? keptPharmacist : []));
    localStorage.removeItem('pharmadrop_admins');
    localStorage.removeItem('pharmadrop_active_admin');
    localStorage.setItem(STORAGE_KEYS.RIDERS, JSON.stringify([]));
    localStorage.setItem(STORAGE_KEYS.MEDICINES, JSON.stringify([]));
    localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify([]));
    localStorage.setItem(STORAGE_KEYS.REVIEWS, JSON.stringify([]));
    if (!keepCurrentPharmacist || !currentSession) {
      clearStoredSessions();
    }
    localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    notify();
    return true;
  }

  // ==========================================
  // --- PHARMACIST AUTH, RECOVERY & PHP BRIDGE ---
  // ==========================================
  function normalizeEmail(email) {
    return String(email || '').trim().toLowerCase();
  }

  function normalizeAnswer(answer) {
    return String(answer || '').trim().toLowerCase();
  }

  function getAuthApiUrl(action) {
    const port = window.location.port || '';
    const isStandardHttp =
      (window.location.protocol === 'http:' || window.location.protocol === 'https:') &&
      (port === '' || port === '80' || port === '443');

    if (isStandardHttp) {
      const path = window.location.pathname || '';
      const base = path.includes('/pharmacist/') ? '../api/auth_api.php' : 'api/auth_api.php';
      return `${base}?action=${encodeURIComponent(action)}`;
    }

    return `http://localhost/PharmaDrop/api/auth_api.php?action=${encodeURIComponent(action)}`;
  }

  async function callAuthApi(action, payload = null, method = 'POST') {
    if (typeof fetch !== 'function') {
      return { networkError: true };
    }
    try {
      let url = getAuthApiUrl(action);
      const options = { method: method };
      if (method === 'GET' && payload && typeof payload === 'object') {
        const qs = new URLSearchParams(payload).toString();
        if (qs) url += '&' + qs;
      } else if (method !== 'GET') {
        options.headers = { 'Content-Type': 'application/json' };
        options.body = JSON.stringify(payload || {});
      }

      const res = await fetch(url, options);
      const data = await res.json();
      return { networkError: false, status: res.status, data };
    } catch (err) {
      return { networkError: true, error: err };
    }
  }

  function syncWithAuthApi(action, payload) {
    if (typeof fetch !== 'function') {
      return;
    }
    fetch(getAuthApiUrl(action), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {})
    }).catch(() => {
      // Offline fallback
    });
  }

  function upsertLocalPharmacist(record) {
    if (!record || !record.email) return;
    const list = getPharmacists();
    const cleanEmail = normalizeEmail(record.email);
    const idx = list.findIndex((p) => normalizeEmail(p.email) === cleanEmail);
    if (idx !== -1) {
      list[idx] = { ...list[idx], ...record, email: cleanEmail };
    } else {
      list.push({ ...record, email: cleanEmail });
    }
    saveTable(STORAGE_KEYS.PHARMACISTS, list);
  }

  function getPharmacists() {
    return loadTable(STORAGE_KEYS.PHARMACISTS, INITIAL_SEED.pharmacists);
  }

  function getPharmacistByEmail(email) {
    const cleanEmail = normalizeEmail(email);
    if (!cleanEmail) return null;
    return getPharmacists().find((p) => normalizeEmail(p.email) === cleanEmail) || null;
  }

  function createPharmacistSession(pharmacist, rememberMe = true, serverToken = null) {
    const ttlMs = rememberMe ? 7 * 24 * 3600 * 1000 : 8 * 3600 * 1000;
    const session = {
      pharmacist_id: pharmacist.pharmacist_id,
      email: pharmacist.email,
      username: pharmacist.email.split('@')[0],
      fullName: pharmacist.email.split('@')[0],
      role: 'Pharmacist',
      loginTime: new Date().toISOString(),
      expiresAt: new Date(Date.now() + ttlMs).toISOString(),
      token: serverToken || ('pharma_' + Math.random().toString(36).slice(2) + '_' + Date.now().toString(36)),
      rememberMe: Boolean(rememberMe)
    };

    const serialized = JSON.stringify(session);
    sessionStorage.setItem(STORAGE_KEYS.ACTIVE_SESSION, serialized);
    sessionStorage.setItem(STORAGE_KEYS.PHARMA_SESSION, serialized);
    if (rememberMe) {
      localStorage.setItem(STORAGE_KEYS.ACTIVE_SESSION, serialized);
      localStorage.setItem(STORAGE_KEYS.PHARMA_SESSION, serialized);
    } else {
      localStorage.removeItem(STORAGE_KEYS.ACTIVE_SESSION);
      localStorage.removeItem(STORAGE_KEYS.PHARMA_SESSION);
    }
    notify();
    return session;
  }

  function registerPharmacist({ email, password, q1, a1, q2, a2, autoSession = false }) {
    const pharmacists = getPharmacists();
    if (pharmacists.length >= 1) {
      return {
        success: false,
        code: 'ALREADY_REGISTERED',
        message: 'Pharmacist account is already registered. Please sign in or recover your password.'
      };
    }

    const cleanEmail = normalizeEmail(email);
    const cleanQ1 = String(q1 || '').trim();
    const cleanA1 = normalizeAnswer(a1);
    const cleanQ2 = String(q2 || '').trim();
    const cleanA2 = normalizeAnswer(a2);

    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return { success: false, message: 'Please enter a valid email address.' };
    }
    if (!password || password.length < 4) {
      return { success: false, message: 'Password must be at least 4 characters.' };
    }
    if (!cleanQ1 || !cleanA1 || !cleanQ2 || !cleanA2) {
      return { success: false, message: 'Both security questions and answers are required.' };
    }
    if (cleanQ1 === cleanQ2) {
      return { success: false, message: 'Please select two different security questions.' };
    }
    if (pharmacists.some((p) => normalizeEmail(p.email) === cleanEmail)) {
      return { success: false, message: 'An account with this email already exists.' };
    }

    const nextId = pharmacists.reduce((max, p) => Math.max(max, Number(p.pharmacist_id) || 0), 0) + 1;
    const nowIso = new Date().toISOString();

    const newPharmacist = {
      pharmacist_id: nextId,
      email: cleanEmail,
      password_hash: password,
      security_q1: cleanQ1,
      security_a1_hash: cleanA1,
      security_q2: cleanQ2,
      security_a2_hash: cleanA2,
      role: 'Pharmacist',
      created_at: nowIso,
      last_login: autoSession ? nowIso : null
    };

    pharmacists.push(newPharmacist);
    saveTable(STORAGE_KEYS.PHARMACISTS, pharmacists);

    const session = autoSession ? createPharmacistSession(newPharmacist, true) : null;
    syncWithAuthApi('register', {
      email: cleanEmail,
      password,
      q1: cleanQ1,
      a1: cleanA1,
      q2: cleanQ2,
      a2: cleanA2,
      role: 'Pharmacist'
    });

    return { success: true, pharmacist: newPharmacist, session };
  }

  function loginPharmacist(email, password, rememberMe = true) {
    const cleanEmail = normalizeEmail(email);
    const pharmacists = getPharmacists();
    const idx = pharmacists.findIndex(
      (p) => normalizeEmail(p.email) === cleanEmail && p.password_hash === password
    );

    if (idx === -1) {
      return { success: false, message: 'Invalid email or password!' };
    }

    pharmacists[idx].last_login = new Date().toISOString();
    saveTable(STORAGE_KEYS.PHARMACISTS, pharmacists);

    const session = createPharmacistSession(pharmacists[idx], rememberMe);
    syncWithAuthApi('login', { email: cleanEmail, password });

    return { success: true, pharmacist: pharmacists[idx], session };
  }

  function getSecurityQuestions(email) {
    const pharmacist = getPharmacistByEmail(email);
    if (!pharmacist) {
      return { success: false, message: 'No pharmacist account found with that email.' };
    }
    return {
      success: true,
      email: pharmacist.email,
      q1: pharmacist.security_q1,
      q2: pharmacist.security_q2
    };
  }

  function verifySecurityQuestions(email, a1, a2) {
    const pharmacist = getPharmacistByEmail(email);
    if (!pharmacist) {
      return { success: false, message: 'No pharmacist account found with that email.' };
    }

    const ans1Ok = normalizeAnswer(a1) === normalizeAnswer(pharmacist.security_a1_hash);
    const ans2Ok = normalizeAnswer(a2) === normalizeAnswer(pharmacist.security_a2_hash);

    if (!ans1Ok || !ans2Ok) {
      return { success: false, message: 'Security answers do not match our records.' };
    }

    return { success: true, message: 'Security answers verified!' };
  }

  function resetPharmacistPassword(email, newPassword, a1 = null, a2 = null) {
    const cleanEmail = normalizeEmail(email);
    const pharmacists = getPharmacists();
    const idx = pharmacists.findIndex((p) => normalizeEmail(p.email) === cleanEmail);

    if (idx === -1) {
      return { success: false, message: 'No pharmacist account found with that email.' };
    }

    if (a1 !== null && a2 !== null) {
      const verification = verifySecurityQuestions(cleanEmail, a1, a2);
      if (!verification.success) {
        return verification;
      }
    }

    if (!newPassword || newPassword.length < 4) {
      return { success: false, message: 'New password must be at least 4 characters.' };
    }

    pharmacists[idx].password_hash = newPassword;
    saveTable(STORAGE_KEYS.PHARMACISTS, pharmacists);

    syncWithAuthApi('reset_password', {
      email: cleanEmail,
      newPassword,
      a1,
      a2
    });

    return { success: true, message: 'Password reset successfully! You can now sign in.' };
  }

  async function checkPharmacistStatusAsync() {
    const apiRes = await callAuthApi('status', null, 'GET');
    if (!apiRes.networkError && apiRes.data && apiRes.data.success) {
      const hasPharmacist = Boolean(apiRes.data.hasPharmacist);
      const serverPharmacist = apiRes.data.pharmacist || null;
      if (!hasPharmacist) {
        localStorage.setItem(STORAGE_KEYS.PHARMACISTS, JSON.stringify([]));
      } else if (serverPharmacist && serverPharmacist.email) {
        const localUpdate = {
          pharmacist_id: serverPharmacist.pharmacist_id,
          email: serverPharmacist.email,
          role: 'Pharmacist'
        };
        if (serverPharmacist.security_q1) localUpdate.security_q1 = serverPharmacist.security_q1;
        if (serverPharmacist.security_q2) localUpdate.security_q2 = serverPharmacist.security_q2;
        upsertLocalPharmacist(localUpdate);
      }
      return {
        success: true,
        hasPharmacist: hasPharmacist,
        pharmacist: serverPharmacist
      };
    }

    const localList = getPharmacists();
    return {
      success: true,
      hasPharmacist: localList.length > 0,
      pharmacist: localList[0] || null
    };
  }

  async function registerPharmacistAsync({ email, password, q1, a1, q2, a2, autoSession = false }) {
    const cleanEmail = normalizeEmail(email);
    const cleanQ1 = String(q1 || '').trim();
    const cleanA1 = normalizeAnswer(a1);
    const cleanQ2 = String(q2 || '').trim();
    const cleanA2 = normalizeAnswer(a2);

    const apiRes = await callAuthApi('register', {
      email: cleanEmail,
      password,
      q1: cleanQ1,
      a1: cleanA1,
      q2: cleanQ2,
      a2: cleanA2,
      role: 'Pharmacist'
    });

    if (apiRes.networkError) {
      return registerPharmacist({ email, password, q1, a1, q2, a2, autoSession });
    }

    const payload = apiRes.data || {};
    if (!payload.success) {
      return {
        success: false,
        code: payload.code || 'REGISTER_FAILED',
        message: payload.message || 'Unable to create account.'
      };
    }

    const p = payload.pharmacist || {
      pharmacist_id: payload.session ? payload.session.pharmacist_id : Date.now(),
      email: cleanEmail,
      security_q1: cleanQ1,
      security_q2: cleanQ2,
      role: 'Pharmacist'
    };

    upsertLocalPharmacist({
      ...p,
      role: 'Pharmacist',
      password_hash: password,
      security_a1_hash: cleanA1,
      security_a2_hash: cleanA2,
      created_at: new Date().toISOString()
    });

    const session = autoSession
      ? createPharmacistSession(p, true, payload.session ? payload.session.token : null)
      : null;

    return { success: true, pharmacist: p, session };
  }

  async function loginPharmacistAsync(email, password, rememberMe = true) {
    const cleanEmail = normalizeEmail(email);
    const apiRes = await callAuthApi('login', { email: cleanEmail, password });

    if (apiRes.networkError) {
      return loginPharmacist(email, password, rememberMe);
    }

    const payload = apiRes.data || {};
    if (!payload.success) {
      return {
        success: false,
        code: payload.code || 'LOGIN_FAILED',
        message: payload.message || 'Invalid email or password!'
      };
    }

    const p = payload.pharmacist || {
      pharmacist_id: payload.session.pharmacist_id,
      email: payload.session.email,
      role: payload.session.role
    };

    upsertLocalPharmacist({
      ...p,
      password_hash: password,
      last_login: new Date().toISOString()
    });

    const session = createPharmacistSession(
      p,
      rememberMe,
      payload.session ? payload.session.token : null
    );

    return { success: true, pharmacist: p, session };
  }

  async function getSecurityQuestionsAsync(email) {
    const cleanEmail = normalizeEmail(email);
    const apiRes = await callAuthApi('get_questions', { email: cleanEmail }, 'GET');

    if (apiRes.networkError) {
      return getSecurityQuestions(email);
    }

    const payload = apiRes.data || {};
    if (!payload.success) {
      return {
        success: false,
        code: payload.code || 'USER_NOT_FOUND',
        message: payload.message || 'No account found for this email.'
      };
    }

    return {
      success: true,
      email: payload.email,
      q1: payload.q1,
      q2: payload.q2
    };
  }

  async function verifySecurityQuestionsAsync(email, a1, a2) {
    const cleanEmail = normalizeEmail(email);
    const apiRes = await callAuthApi('verify_questions', { email: cleanEmail, a1, a2 });

    if (apiRes.networkError) {
      return verifySecurityQuestions(email, a1, a2);
    }

    const payload = apiRes.data || {};
    if (!payload.success) {
      return {
        success: false,
        code: payload.code || 'INVALID_ANSWERS',
        message: payload.message || 'One or both security answers do not match.'
      };
    }

    return { success: true, message: payload.message || 'Recovery keys verified.' };
  }

  async function resetPharmacistPasswordAsync(email, newPassword, a1 = null, a2 = null) {
    const cleanEmail = normalizeEmail(email);
    const apiRes = await callAuthApi('reset_password', {
      email: cleanEmail,
      newPassword,
      a1,
      a2
    });

    if (apiRes.networkError) {
      return resetPharmacistPassword(email, newPassword, a1, a2);
    }

    const payload = apiRes.data || {};
    if (!payload.success) {
      return {
        success: false,
        code: payload.code || 'RESET_FAILED',
        message: payload.message || 'Unable to reset password.'
      };
    }

    const localList = getPharmacists();
    const idx = localList.findIndex((p) => normalizeEmail(p.email) === cleanEmail);
    if (idx !== -1) {
      localList[idx].password_hash = newPassword;
      saveTable(STORAGE_KEYS.PHARMACISTS, localList);
    }

    return { success: true, message: payload.message || 'Password reset successfully.' };
  }

  function clearStoredSessions() {
    sessionStorage.removeItem(STORAGE_KEYS.ACTIVE_SESSION);
    sessionStorage.removeItem(STORAGE_KEYS.PHARMA_SESSION);
    localStorage.removeItem(STORAGE_KEYS.ACTIVE_SESSION);
    localStorage.removeItem(STORAGE_KEYS.PHARMA_SESSION);
    localStorage.removeItem('pharmadrop_active_admin');
  }

  function getSession() {
    try {
      const raw =
        sessionStorage.getItem(STORAGE_KEYS.ACTIVE_SESSION) ||
        localStorage.getItem(STORAGE_KEYS.ACTIVE_SESSION) ||
        sessionStorage.getItem(STORAGE_KEYS.PHARMA_SESSION) ||
        localStorage.getItem(STORAGE_KEYS.PHARMA_SESSION);

      if (!raw) return null;

      const session = JSON.parse(raw);
      if (!session || !session.email || !session.token) {
        clearStoredSessions();
        return null;
      }

      if (session.expiresAt && new Date(session.expiresAt).getTime() <= Date.now()) {
        clearStoredSessions();
        return null;
      }

      sessionStorage.setItem(STORAGE_KEYS.ACTIVE_SESSION, JSON.stringify(session));
      sessionStorage.setItem(STORAGE_KEYS.PHARMA_SESSION, JSON.stringify(session));
      return session;
    } catch (e) {
      console.error('Error reading pharma_active_session:', e);
      clearStoredSessions();
    }
    return null;
  }

  function requireAuth(redirectUrl = '../login.html') {
    const session = getSession();
    if (session && session.token) {
      return session;
    }
    if (redirectUrl) {
      window.location.href = redirectUrl;
    }
    return null;
  }

  function logoutPharmacist(redirectUrl = '../login.html') {
    clearStoredSessions();
    syncWithAuthApi('logout', {});
    notify();
    if (redirectUrl) {
      window.location.href = redirectUrl;
    }
    return true;
  }

  // ==========================================
  // --- MEDICINE INVENTORY CRUD API ---
  // ==========================================
  function getMedicines() {
    return loadTable(STORAGE_KEYS.MEDICINES, INITIAL_SEED.medicines);
  }

  function getMedicine(id) {
    return getMedicines().find((m) => m.id === id || m.code === id) || null;
  }

  function saveMedicine(med) {
    const meds = getMedicines();
    if (!med.code && !med.id) {
      const nextNum = 100 + meds.length + 1;
      med.id = 'MED-' + nextNum;
      med.code = med.id;
      meds.unshift(med);
    } else {
      const searchKey = med.id || med.code;
      const idx = meds.findIndex((m) => m.id === searchKey || m.code === searchKey);
      if (idx !== -1) {
        meds[idx] = { ...meds[idx], ...med };
      } else {
        if (!med.id) med.id = med.code;
        if (!med.code) med.code = med.id;
        meds.unshift(med);
      }
    }
    saveTable(STORAGE_KEYS.MEDICINES, meds);
    return med;
  }

  function deleteMedicine(id) {
    const meds = getMedicines().filter((m) => m.id !== id && m.code !== id);
    saveTable(STORAGE_KEYS.MEDICINES, meds);
    return true;
  }

  function updateMedicineStock(id, change) {
    const meds = getMedicines();
    const item = meds.find((m) => m.id === id || m.code === id);
    if (item) {
      item.stockQuantity = Math.max(0, item.stockQuantity + change);
      saveTable(STORAGE_KEYS.MEDICINES, meds);
      return item;
    }
    return null;
  }

  function getLowStockMedicines(threshold = 10) {
    return getMedicines().filter((m) => m.stockQuantity < threshold);
  }

  function getExpiringMedicines(daysWindow = 30) {
    const today = new Date('2026-11-06T00:00:00');
    const targetDate = new Date(today);
    targetDate.setDate(targetDate.getDate() + daysWindow);

    return getMedicines().filter((m) => {
      if (!m.expiryDate) return false;
      const expiry = new Date(m.expiryDate);
      return expiry <= targetDate;
    });
  }

  // ==========================================
  // --- DELIVERY RIDERS CRUD API ---
  // ==========================================
  function getRiders() {
    return loadTable(STORAGE_KEYS.RIDERS, INITIAL_SEED.riders);
  }

  function getRider(id) {
    return getRiders().find((r) => r.id === id || r.code === id) || null;
  }

  function saveRider(rider) {
    const riders = getRiders();
    if (!rider.code && !rider.id) {
      const nextNum = 100 + riders.length + 1;
      rider.id = 'R-' + nextNum;
      rider.code = rider.id;
      rider.activeOrders = rider.activeOrders || 0;
      rider.totalDelivered = rider.totalDelivered || 0;
      rider.rating = rider.rating || 5.0;
      riders.unshift(rider);
    } else {
      const searchKey = rider.id || rider.code;
      const idx = riders.findIndex((r) => r.id === searchKey || r.code === searchKey);
      if (idx !== -1) {
        riders[idx] = { ...riders[idx], ...rider };
      } else {
        if (!rider.id) rider.id = rider.code;
        if (!rider.code) rider.code = rider.id;
        riders.unshift(rider);
      }
    }
    saveTable(STORAGE_KEYS.RIDERS, riders);
    return rider;
  }

  function deleteRider(id) {
    const riders = getRiders().filter((r) => r.id !== id && r.code !== id);
    saveTable(STORAGE_KEYS.RIDERS, riders);
    return true;
  }

  function updateRiderStatus(riderId, status, activeOrdersChange = 0) {
    const riders = getRiders();
    const rider = riders.find((r) => r.id === riderId || r.code === riderId);
    if (rider) {
      rider.status = status;
      if (activeOrdersChange !== 0) {
        rider.activeOrders = Math.max(0, (rider.activeOrders || 0) + activeOrdersChange);
      }
      saveTable(STORAGE_KEYS.RIDERS, riders);
      return rider;
    }
    return null;
  }

  // ==========================================
  // --- ORDERS API ---
  // ==========================================
  function getOrders() {
    return loadTable(STORAGE_KEYS.ORDERS, INITIAL_SEED.orders);
  }

  function getOrder(id) {
    return getOrders().find((o) => o.id === id || o.code === id) || null;
  }

  function saveOrder(order) {
    const orders = getOrders();
    if (!order.id && !order.code) {
      const nextNum = 1000 + orders.length + 1;
      order.id = 'ORD-' + nextNum;
      order.code = order.id;
      order.orderDate = new Date().toISOString();
      orders.unshift(order);
    } else {
      const searchKey = order.id || order.code;
      const idx = orders.findIndex((o) => o.id === searchKey || o.code === searchKey);
      if (idx !== -1) {
        orders[idx] = { ...orders[idx], ...order };
      } else {
        orders.unshift(order);
      }
    }
    saveTable(STORAGE_KEYS.ORDERS, orders);
    return order;
  }

  function updateOrderStatus(orderId, newStatus, riderId = null, paymentStatus = null) {
    const orders = getOrders();
    const order = orders.find((o) => o.id === orderId || o.code === orderId);
    if (!order) return null;

    const previousStatus = order.orderStatus;
    const previousRiderId = order.riderId;

    order.orderStatus = newStatus;
    if (paymentStatus) {
      order.paymentStatus = paymentStatus;
    }

    if (riderId) {
      const rider = getRider(riderId);
      if (rider) {
        order.riderId = rider.id;
        order.riderName = rider.name;
        updateRiderStatus(rider.id, 'Busy', 1);
      }
    }

    // Free up rider if delivered or cancelled
    if ((newStatus === 'Delivered' || newStatus === 'Cancelled') && (previousStatus === 'Out for Delivery') && previousRiderId) {
      updateRiderStatus(previousRiderId, 'Available', -1);
      if (newStatus === 'Delivered') {
        order.paymentStatus = 'Paid (Cash)';
        order.deliveredAt = new Date().toISOString();
        // Increment rider's total delivered count
        const rider = getRider(previousRiderId);
        if (rider) {
          rider.totalDelivered = (rider.totalDelivered || 0) + 1;
          saveRider(rider);
        }
      }
    }

    saveTable(STORAGE_KEYS.ORDERS, orders);
    return order;
  }

  // ==========================================
  // --- REVIEWS API ---
  // ==========================================
  function getReviews() {
    return loadTable(STORAGE_KEYS.REVIEWS, INITIAL_SEED.reviews);
  }

  function addReview(rev) {
    const reviews = getReviews();
    rev.id = 'REV-' + Math.floor(200 + Math.random() * 800);
    rev.date = new Date().toISOString();
    reviews.unshift(rev);
    saveTable(STORAGE_KEYS.REVIEWS, reviews);
    return rev;
  }

  // ==========================================
  // --- DASHBOARD KPIS & STATS ---
  // ==========================================
  function getDashboardKPIs() {
    const orders = getOrders();
    const medicines = getMedicines();
    const riders = getRiders();
    const lowStock = getLowStockMedicines(10);
    const expiring = getExpiringMedicines(30);

    const alertMedIds = new Set([...lowStock.map((m) => m.id), ...expiring.map((m) => m.id)]);

    const pendingOrders = orders.filter((o) => o.orderStatus === 'Pending Review' || o.orderStatus === 'Pending');
    const outForDelivery = orders.filter((o) => o.orderStatus === 'Out for Delivery');
    const deliveredOrders = orders.filter((o) => o.orderStatus === 'Delivered');

    const totalRevenue = orders
      .filter((o) => o.paymentStatus === 'Paid (Cash)')
      .reduce((sum, o) => sum + (Number(o.totalBill) || 0), 0);

    const totalInventoryValue = medicines.reduce((sum, m) => sum + ((Number(m.stockQuantity) || 0) * (Number(m.unitPrice) || 0)), 0);

    const availableRiders = riders.filter((r) => r.status === 'Available');
    const busyRiders = riders.filter((r) => r.status === 'Busy');
    const totalDeliveredParcels = riders.reduce((sum, r) => sum + (r.totalDelivered || 0), 0);

    return {
      pendingOrdersCount: pendingOrders.length,
      activeDispatchesCount: outForDelivery.length,
      criticalAlertsCount: alertMedIds.size,
      totalRevenue: totalRevenue,
      deliveredOrdersCount: deliveredOrders.length,
      lowStockList: lowStock,
      expiringList: expiring,
      pendingOrdersList: pendingOrders,
      totalMedicinesCount: medicines.length,
      totalInventoryValue: totalInventoryValue,
      totalRidersCount: riders.length,
      availableRidersCount: availableRiders.length,
      busyRidersCount: busyRiders.length,
      totalDeliveredParcels: totalDeliveredParcels
    };
  }

  // ==========================================
  // --- 1-CLICK DYNAMIC SQL DUMP & DOWNLOAD ---
  // ==========================================
  function generateSQLDump() {
    const pharmacists = getPharmacists();
    const riders = getRiders();
    const medicines = getMedicines();
    const orders = getOrders();
    const reviews = getReviews();

    let sql = `-- ============================================================
-- PharmaDrop Live Database Export (.sql)
-- Generated on: ${new Date().toISOString()}
-- Compatible with XAMPP MySQL / MariaDB & phpMyAdmin
-- Database: pharmadrop_db
-- ============================================================

CREATE DATABASE IF NOT EXISTS \`pharmadrop_db\` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE \`pharmadrop_db\`;

DROP TABLE IF EXISTS \`reviews\`;
DROP TABLE IF EXISTS \`order_items\`;
DROP TABLE IF EXISTS \`orders\`;
DROP TABLE IF EXISTS \`medicines\`;
DROP TABLE IF EXISTS \`riders\`;
DROP TABLE IF EXISTS \`pharmacists\`;
DROP TABLE IF EXISTS \`admins\`;

CREATE TABLE \`pharmacists\` (
  \`pharmacist_id\` INT AUTO_INCREMENT PRIMARY KEY,
  \`email\` VARCHAR(120) NOT NULL UNIQUE,
  \`password_hash\` VARCHAR(255) NOT NULL,
  \`security_q1\` VARCHAR(255) NOT NULL,
  \`security_a1_hash\` VARCHAR(255) NOT NULL,
  \`security_q2\` VARCHAR(255) NOT NULL,
  \`security_a2_hash\` VARCHAR(255) NOT NULL,
  \`role\` VARCHAR(30) NOT NULL DEFAULT 'Pharmacist',
  \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  \`last_login\` TIMESTAMP NULL DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE \`riders\` (
  \`rider_id\` INT AUTO_INCREMENT PRIMARY KEY,
  \`rider_code\` VARCHAR(20) NOT NULL UNIQUE,
  \`full_name\` VARCHAR(100) NOT NULL,
  \`phone\` VARCHAR(20) NOT NULL,
  \`vehicle_no\` VARCHAR(50) NOT NULL,
  \`area\` VARCHAR(100) NOT NULL,
  \`status\` ENUM('Available', 'Busy', 'Off-Duty') DEFAULT 'Available',
  \`active_orders\` INT DEFAULT 0,
  \`total_delivered\` INT DEFAULT 0,
  \`rating\` DECIMAL(3,2) DEFAULT 5.00,
  \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE \`medicines\` (
  \`medicine_id\` INT AUTO_INCREMENT PRIMARY KEY,
  \`med_code\` VARCHAR(20) NOT NULL UNIQUE,
  \`name\` VARCHAR(150) NOT NULL,
  \`generic_name\` VARCHAR(150) NOT NULL,
  \`category\` VARCHAR(50) NOT NULL,
  \`unit\` VARCHAR(50) NOT NULL,
  \`unit_price\` DECIMAL(10,2) NOT NULL,
  \`stock_quantity\` INT NOT NULL,
  \`reorder_level\` INT DEFAULT 15,
  \`expiry_date\` DATE NOT NULL,
  \`shelf_location\` VARCHAR(50) DEFAULT 'Rack A-1',
  \`description\` TEXT,
  \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE \`orders\` (
  \`order_id\` INT AUTO_INCREMENT PRIMARY KEY,
  \`order_code\` VARCHAR(20) NOT NULL UNIQUE,
  \`customer_id\` VARCHAR(20) NOT NULL,
  \`customer_name\` VARCHAR(100) NOT NULL,
  \`customer_phone\` VARCHAR(20) NOT NULL,
  \`customer_address\` TEXT NOT NULL,
  \`rider_id\` INT NULL,
  \`rider_name\` VARCHAR(100) DEFAULT 'Unassigned',
  \`sub_total\` DECIMAL(10,2) NOT NULL,
  \`delivery_fee\` DECIMAL(10,2) DEFAULT 250.00,
  \`total_bill\` DECIMAL(10,2) NOT NULL,
  \`order_status\` ENUM('Pending Review', 'Out for Delivery', 'Delivered', 'Cancelled') DEFAULT 'Pending Review',
  \`payment_status\` VARCHAR(50) DEFAULT 'Unpaid (COD)',
  \`notes\` TEXT,
  \`order_date\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  \`delivered_at\` TIMESTAMP NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE \`reviews\` (
  \`review_id\` INT AUTO_INCREMENT PRIMARY KEY,
  \`order_code\` VARCHAR(20) NOT NULL,
  \`customer_name\` VARCHAR(100) NOT NULL,
  \`rider_name\` VARCHAR(100) NOT NULL,
  \`pharmacy_rating\` INT NOT NULL CHECK (\`pharmacy_rating\` BETWEEN 1 AND 5),
  \`rider_rating\` INT NOT NULL CHECK (\`rider_rating\` BETWEEN 1 AND 5),
  \`comment\` TEXT,
  \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
\n`;

    // Dump Pharmacists
    if (pharmacists.length > 0) {
      sql += `-- Dumping data for table \`pharmacists\`\nINSERT INTO \`pharmacists\` (\`email\`, \`password_hash\`, \`security_q1\`, \`security_a1_hash\`, \`security_q2\`, \`security_a2_hash\`, \`role\`) VALUES\n`;
      sql += pharmacists.map((p) => `('${p.email.replace(/'/g, "''")}', '${p.password_hash.replace(/'/g, "''")}', '${p.security_q1.replace(/'/g, "''")}', '${p.security_a1_hash.replace(/'/g, "''")}', '${p.security_q2.replace(/'/g, "''")}', '${p.security_a2_hash.replace(/'/g, "''")}', '${(p.role || 'Pharmacist').replace(/'/g, "''")}')`).join(',\n') + ';\n\n';
    }

    // Dump Riders
    if (riders.length > 0) {
      sql += `-- Dumping data for table \`riders\`\nINSERT INTO \`riders\` (\`rider_code\`, \`full_name\`, \`phone\`, \`vehicle_no\`, \`area\`, \`status\`, \`active_orders\`, \`total_delivered\`, \`rating\`) VALUES\n`;
      sql += riders.map((r) => `('${r.code || r.id}', '${r.name.replace(/'/g, "''")}', '${r.phone}', '${r.vehicle}', '${r.area}', '${r.status}', ${r.activeOrders || 0}, ${r.totalDelivered || 0}, ${r.rating || 5.0})`).join(',\n') + ';\n\n';
    }

    // Dump Medicines
    if (medicines.length > 0) {
      sql += `-- Dumping data for table \`medicines\`\nINSERT INTO \`medicines\` (\`med_code\`, \`name\`, \`generic_name\`, \`category\`, \`unit\`, \`unit_price\`, \`stock_quantity\`, \`reorder_level\`, \`expiry_date\`, \`shelf_location\`, \`description\`) VALUES\n`;
      sql += medicines.map((m) => `('${m.code || m.id}', '${m.name.replace(/'/g, "''")}', '${(m.genericName || '').replace(/'/g, "''")}', '${m.category}', '${m.unit}', ${m.unitPrice}, ${m.stockQuantity}, ${m.reorderLevel || 15}, '${m.expiryDate}', '${m.shelfLocation || 'Rack A-1'}', '${(m.description || '').replace(/'/g, "''")}')`).join(',\n') + ';\n\n';
    }

    // Dump Orders
    if (orders.length > 0) {
      sql += `-- Dumping data for table \`orders\`\nINSERT INTO \`orders\` (\`order_code\`, \`customer_id\`, \`customer_name\`, \`customer_phone\`, \`customer_address\`, \`rider_name\`, \`sub_total\`, \`delivery_fee\`, \`total_bill\`, \`order_status\`, \`payment_status\`, \`notes\`) VALUES\n`;
      sql += orders.map((o) => `('${o.code || o.id}', '${o.customerId}', '${o.customerName.replace(/'/g, "''")}', '${o.customerPhone}', '${o.customerAddress.replace(/'/g, "''")}', '${(o.riderName || 'Unassigned').replace(/'/g, "''")}', ${o.subTotal}, ${o.deliveryFee}, ${o.totalBill}, '${o.orderStatus}', '${o.paymentStatus}', '${(o.notes || '').replace(/'/g, "''")}')`).join(',\n') + ';\n\n';
    }

    // Dump Reviews
    if (reviews.length > 0) {
      sql += `-- Dumping data for table \`reviews\`\nINSERT INTO \`reviews\` (\`order_code\`, \`customer_name\`, \`rider_name\`, \`pharmacy_rating\`, \`rider_rating\`, \`comment\`) VALUES\n`;
      sql += reviews.map((r) => `('${r.orderCode || r.orderId}', '${r.customerName.replace(/'/g, "''")}', '${r.riderName.replace(/'/g, "''")}', ${r.pharmacyRating}, ${r.riderRating}, '${(r.comment || '').replace(/'/g, "''")}')`).join(',\n') + ';\n';
    }

    return sql;
  }

  function downloadSQLBackup() {
    const sqlContent = generateSQLDump();
    const blob = new Blob([sqlContent], { type: 'text/sql;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pharmadrop_db_${new Date().toISOString().slice(0, 10)}.sql`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return true;
  }

  function downloadCleanSchemaSQL() {
    const cleanSchema = `-- ============================================================
-- PharmaDrop - Pharmacy to Doorstep COD Delivery System
-- Database Schema (Clean - No Dummy Data)
-- Compatible with XAMPP MySQL / MariaDB & phpMyAdmin
-- Database Name: pharmadrop_db
-- ============================================================

CREATE DATABASE IF NOT EXISTS \`pharmadrop_db\` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE \`pharmadrop_db\`;

SET FOREIGN_KEY_CHECKS = 0;

DROP TABLE IF EXISTS \`reviews\`;
DROP TABLE IF EXISTS \`order_items\`;
DROP TABLE IF EXISTS \`orders\`;
DROP TABLE IF EXISTS \`medicines\`;
DROP TABLE IF EXISTS \`riders\`;
DROP TABLE IF EXISTS \`pharmacists\`;
DROP TABLE IF EXISTS \`admins\`;

SET FOREIGN_KEY_CHECKS = 1;

CREATE TABLE \`pharmacists\` (
  \`pharmacist_id\` INT AUTO_INCREMENT PRIMARY KEY,
  \`email\` VARCHAR(120) NOT NULL UNIQUE,
  \`password_hash\` VARCHAR(255) NOT NULL,
  \`security_q1\` VARCHAR(255) NOT NULL,
  \`security_a1_hash\` VARCHAR(255) NOT NULL,
  \`security_q2\` VARCHAR(255) NOT NULL,
  \`security_a2_hash\` VARCHAR(255) NOT NULL,
  \`role\` VARCHAR(30) NOT NULL DEFAULT 'Pharmacist',
  \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  \`last_login\` TIMESTAMP NULL DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE \`riders\` (
  \`rider_id\` INT AUTO_INCREMENT PRIMARY KEY,
  \`rider_code\` VARCHAR(20) NOT NULL UNIQUE,
  \`full_name\` VARCHAR(100) NOT NULL,
  \`phone\` VARCHAR(20) NOT NULL,
  \`vehicle_no\` VARCHAR(50) NOT NULL,
  \`area\` VARCHAR(100) NOT NULL,
  \`status\` ENUM('Available', 'Busy', 'Off-Duty') DEFAULT 'Available',
  \`active_orders\` INT DEFAULT 0,
  \`total_delivered\` INT DEFAULT 0,
  \`rating\` DECIMAL(3,2) DEFAULT 5.00,
  \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE \`medicines\` (
  \`medicine_id\` INT AUTO_INCREMENT PRIMARY KEY,
  \`med_code\` VARCHAR(20) NOT NULL UNIQUE,
  \`name\` VARCHAR(150) NOT NULL,
  \`generic_name\` VARCHAR(150) NOT NULL,
  \`category\` VARCHAR(50) NOT NULL,
  \`unit\` VARCHAR(50) NOT NULL,
  \`unit_price\` DECIMAL(10,2) NOT NULL,
  \`stock_quantity\` INT NOT NULL DEFAULT 0,
  \`reorder_level\` INT DEFAULT 15,
  \`expiry_date\` DATE NOT NULL,
  \`shelf_location\` VARCHAR(50) DEFAULT 'Rack A-1',
  \`description\` TEXT,
  \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE \`orders\` (
  \`order_id\` INT AUTO_INCREMENT PRIMARY KEY,
  \`order_code\` VARCHAR(20) NOT NULL UNIQUE,
  \`customer_id\` VARCHAR(20) NOT NULL,
  \`customer_name\` VARCHAR(100) NOT NULL,
  \`customer_phone\` VARCHAR(20) NOT NULL,
  \`customer_address\` TEXT NOT NULL,
  \`rider_id\` INT NULL,
  \`rider_name\` VARCHAR(100) DEFAULT 'Unassigned',
  \`sub_total\` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  \`delivery_fee\` DECIMAL(10,2) DEFAULT 250.00,
  \`total_bill\` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  \`order_status\` ENUM('Pending Review', 'Out for Delivery', 'Delivered', 'Cancelled') DEFAULT 'Pending Review',
  \`payment_status\` VARCHAR(50) DEFAULT 'Unpaid (COD)',
  \`notes\` TEXT,
  \`order_date\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  \`delivered_at\` TIMESTAMP NULL,
  FOREIGN KEY (\`rider_id\`) REFERENCES \`riders\`(\`rider_id\`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE \`order_items\` (
  \`item_id\` INT AUTO_INCREMENT PRIMARY KEY,
  \`order_id\` INT NOT NULL,
  \`medicine_id\` INT NOT NULL,
  \`medicine_name\` VARCHAR(150) NOT NULL,
  \`qty\` INT NOT NULL,
  \`unit_price\` DECIMAL(10,2) NOT NULL,
  \`line_total\` DECIMAL(10,2) NOT NULL,
  FOREIGN KEY (\`order_id\`) REFERENCES \`orders\`(\`order_id\`) ON DELETE CASCADE,
  FOREIGN KEY (\`medicine_id\`) REFERENCES \`medicines\`(\`medicine_id\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE \`reviews\` (
  \`review_id\` INT AUTO_INCREMENT PRIMARY KEY,
  \`order_code\` VARCHAR(20) NOT NULL,
  \`customer_name\` VARCHAR(100) NOT NULL,
  \`rider_name\` VARCHAR(100) NOT NULL,
  \`pharmacy_rating\` INT NOT NULL CHECK (\`pharmacy_rating\` BETWEEN 1 AND 5),
  \`rider_rating\` INT NOT NULL CHECK (\`rider_rating\` BETWEEN 1 AND 5),
  \`comment\` TEXT,
  \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
`;
    const blob = new Blob([cleanSchema], { type: 'text/sql;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'pharmadrop_clean_schema.sql';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return true;
  }

  // Auto-init on load
  init();

  // Cross-tab sync
  window.addEventListener('storage', function (e) {
    if (Object.values(STORAGE_KEYS).includes(e.key)) {
      notify();
    }
  });

  return {
    init,
    resetDatabase,
    clearAllData,
    // Pharmacist Auth, Recovery & Sessions
    checkPharmacistStatusAsync,
    getPharmacists,
    getPharmacistByEmail,
    registerPharmacist,
    registerPharmacistAsync,
    loginPharmacist,
    loginPharmacistAsync,
    getSecurityQuestions,
    getSecurityQuestionsAsync,
    verifySecurityQuestions,
    verifySecurityQuestionsAsync,
    resetPharmacistPassword,
    resetPharmacistPasswordAsync,
    getSession,
    requireAuth,
    logoutPharmacist,
    // Medicines
    getMedicines,
    getMedicine,
    saveMedicine,
    deleteMedicine,
    updateMedicineStock,
    getLowStockMedicines,
    getExpiringMedicines,
    // Riders
    getRiders,
    getRider,
    saveRider,
    deleteRider,
    updateRiderStatus,
    // Orders
    getOrders,
    getOrder,
    saveOrder,
    updateOrderStatus,
    // Reviews
    getReviews,
    addReview,
    // Stats & KPIs
    getDashboardKPIs,
    // SQL Backup
    generateSQLDump,
    downloadSQLBackup,
    downloadCleanSchemaSQL
  };
})();

// Attach to window
window.PharmaDB = PharmaDB;
