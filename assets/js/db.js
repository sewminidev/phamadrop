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
    INITIALIZED: 'pharmadrop_initialized_v3',
    AUTH_RESET_VERSION: 'pharmadrop_auth_reset_v4'
  };

  // Empty initial tables (no hardcoded seed data)
  const INITIAL_SEED = {
    pharmacists: [],
    riders: [],
    medicines: [],
    orders: [],
    reviews: []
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
    localStorage.removeItem('pharmadrop_initialized_v2');

    // Never persist active sessions in localStorage (require login per browser/server session)
    localStorage.removeItem(STORAGE_KEYS.ACTIVE_SESSION);
    localStorage.removeItem(STORAGE_KEYS.PHARMA_SESSION);

    // One-time clean wipe of legacy cached login/account records so user can create a fresh account
    if (localStorage.getItem(STORAGE_KEYS.AUTH_RESET_VERSION) !== 'done') {
      localStorage.removeItem(STORAGE_KEYS.PHARMACISTS);
      sessionStorage.removeItem(STORAGE_KEYS.ACTIVE_SESSION);
      sessionStorage.removeItem(STORAGE_KEYS.PHARMA_SESSION);
      localStorage.setItem(STORAGE_KEYS.AUTH_RESET_VERSION, 'done');
    }

    const isInitialized = localStorage.getItem(STORAGE_KEYS.INITIALIZED);
    if (!isInitialized) {
      localStorage.setItem(STORAGE_KEYS.RIDERS, JSON.stringify([]));
      localStorage.setItem(STORAGE_KEYS.MEDICINES, JSON.stringify([]));
      localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify([]));
      localStorage.setItem(STORAGE_KEYS.REVIEWS, JSON.stringify([]));
      if (!localStorage.getItem(STORAGE_KEYS.PHARMACISTS)) {
        localStorage.setItem(STORAGE_KEYS.PHARMACISTS, JSON.stringify([]));
      }
      localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
      notify();
    } else if (!localStorage.getItem(STORAGE_KEYS.PHARMACISTS)) {
      localStorage.setItem(STORAGE_KEYS.PHARMACISTS, JSON.stringify(INITIAL_SEED.pharmacists));
    }

    // Pull live tables from XAMPP MySQL (`pharmadrop_db`) on startup
    syncFromMysqlAsync();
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
    enqueueDataApi('clear_all', { keepCurrentPharmacist });
    notify();
    return true;
  }

  // ==========================================
  // --- LIVE SERVER <-> XAMPP APACHE + MYSQL BRIDGE ---
  // ==========================================
  let cachedApiBase = null;
  let syncQueue = Promise.resolve();
  let pendingMutations = 0;

  function normalizeEmail(email) {
    return String(email || '').trim().toLowerCase();
  }

  function normalizeAnswer(answer) {
    return String(answer || '').trim().toLowerCase();
  }

  function getCandidateApiBases() {
    if (cachedApiBase) {
      return [cachedApiBase];
    }

    const candidates = [];
    const port = window.location.port || '';
    const isStandardHttp =
      (window.location.protocol === 'http:' || window.location.protocol === 'https:') &&
      (port === '' || port === '80' || port === '443');

    if (isStandardHttp) {
      const path = window.location.pathname || '';
      candidates.push(path.includes('/pharmacist/') ? '../api' : 'api');
    }

    candidates.push(
      'http://localhost/phamadrop/api',
      'http://127.0.0.1/phamadrop/api',
      'http://localhost/PharmaDrop/api',
      'http://127.0.0.1/PharmaDrop/api'
    );

    return Array.from(new Set(candidates));
  }

  async function callPhpApi(scriptFile, action, payload = null, method = 'POST') {
    if (typeof fetch !== 'function') {
      return { networkError: true };
    }

    const bases = getCandidateApiBases();
    let lastErr = null;

    for (let i = 0; i < bases.length; i++) {
      const base = bases[i];
      try {
        let url = `${base}/${scriptFile}?action=${encodeURIComponent(action)}`;
        const options = { method: method };
        if (method === 'GET' && payload && typeof payload === 'object') {
          const qs = new URLSearchParams(payload).toString();
          if (qs) url += '&' + qs;
        } else if (method !== 'GET') {
          options.headers = { 'Content-Type': 'application/json' };
          options.body = JSON.stringify(payload || {});
        }

        const res = await fetch(url, options);
        const text = await res.text();
        const data = JSON.parse(text);
        cachedApiBase = base;
        return { networkError: false, status: res.status, data };
      } catch (err) {
        lastErr = err;
      }
    }

    return { networkError: true, error: lastErr };
  }

  async function callAuthApi(action, payload = null, method = 'POST') {
    return callPhpApi('auth_api.php', action, payload, method);
  }

  function syncWithAuthApi(action, payload) {
    callAuthApi(action, payload, 'POST').catch(() => {});
  }

  function applyServerSnapshot(snapshot) {
    if (!snapshot || typeof snapshot !== 'object') return;
    if (Array.isArray(snapshot.medicines)) {
      localStorage.setItem(STORAGE_KEYS.MEDICINES, JSON.stringify(snapshot.medicines));
    }
    if (Array.isArray(snapshot.riders)) {
      localStorage.setItem(STORAGE_KEYS.RIDERS, JSON.stringify(snapshot.riders));
    }
    if (Array.isArray(snapshot.orders)) {
      localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify(snapshot.orders));
    }
    if (Array.isArray(snapshot.reviews)) {
      localStorage.setItem(STORAGE_KEYS.REVIEWS, JSON.stringify(snapshot.reviews));
    }
    notify();
  }

  async function syncFromMysqlAsync() {
    const res = await callPhpApi('data_api.php', 'bootstrap', null, 'GET');
    if (!res.networkError && res.data && res.data.success && res.data.data) {
      if (pendingMutations === 0) {
        applyServerSnapshot(res.data.data);
      }
      return { success: true, data: res.data.data };
    }
    return { success: false, networkError: res.networkError };
  }

  function enqueueDataApi(action, payload) {
    pendingMutations += 1;
    syncQueue = syncQueue
      .then(() => callPhpApi('data_api.php', action, payload, 'POST'))
      .then((res) => {
        pendingMutations = Math.max(0, pendingMutations - 1);
        if (pendingMutations === 0 && !res.networkError && res.data && res.data.success && res.data.data) {
          applyServerSnapshot(res.data.data);
        }
        return res;
      })
      .catch((err) => {
        pendingMutations = Math.max(0, pendingMutations - 1);
        console.warn('MySQL sync warning:', err);
      });
    return syncQueue;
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

  function createPharmacistSession(pharmacist, rememberMe = false, serverToken = null, serverBootId = null) {
    const ttlMs = 30 * 60 * 1000; // 30-minute sliding idle timeout
    const session = {
      pharmacist_id: pharmacist.pharmacist_id,
      email: pharmacist.email,
      username: pharmacist.email.split('@')[0],
      fullName: pharmacist.email.split('@')[0],
      role: 'Pharmacist',
      loginTime: new Date().toISOString(),
      expiresAt: new Date(Date.now() + ttlMs).toISOString(),
      serverBootId: serverBootId || null,
      token: serverToken || ('pharma_' + Math.random().toString(36).slice(2) + '_' + Date.now().toString(36)),
      rememberMe: false
    };

    const serialized = JSON.stringify(session);
    sessionStorage.setItem(STORAGE_KEYS.ACTIVE_SESSION, serialized);
    sessionStorage.setItem(STORAGE_KEYS.PHARMA_SESSION, serialized);
    localStorage.removeItem(STORAGE_KEYS.ACTIVE_SESSION);
    localStorage.removeItem(STORAGE_KEYS.PHARMA_SESSION);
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
        clearStoredSessions();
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
      return {
        success: false,
        code: 'DB_OFFLINE',
        message: 'Cannot reach XAMPP Apache/MySQL. Start Apache and MySQL in XAMPP Control Panel so your admin account is saved in pharmadrop_db.'
      };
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

  async function loginPharmacistAsync(email, password, rememberMe = false) {
    const cleanEmail = normalizeEmail(email);
    const apiRes = await callAuthApi('login', { email: cleanEmail, password });

    if (apiRes.networkError) {
      return {
        success: false,
        code: 'DB_OFFLINE',
        message: 'Cannot reach XAMPP Apache/MySQL. Start Apache and MySQL in XAMPP Control Panel to sign in.'
      };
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
      last_login: new Date().toISOString()
    });

    const session = createPharmacistSession(
      p,
      false,
      payload.session ? payload.session.token : null,
      payload.session ? payload.session.serverBootId : null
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
      localStorage.removeItem(STORAGE_KEYS.ACTIVE_SESSION);
      localStorage.removeItem(STORAGE_KEYS.PHARMA_SESSION);

      const raw =
        sessionStorage.getItem(STORAGE_KEYS.ACTIVE_SESSION) ||
        sessionStorage.getItem(STORAGE_KEYS.PHARMA_SESSION);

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

      return session;
    } catch (e) {
      console.error('Error reading pharma_active_session:', e);
      clearStoredSessions();
    }
    return null;
  }

  async function verifySessionAsync() {
    const localSession = getSession();
    if (!localSession || !localSession.token) {
      clearStoredSessions();
      return { valid: false, code: 'NO_SESSION', message: 'Please sign in to continue.' };
    }

    const apiRes = await callAuthApi('verify_session', { token: localSession.token }, 'POST');
    if (apiRes.networkError) {
      clearStoredSessions();
      return {
        valid: false,
        code: 'SERVER_UNREACHABLE',
        message: 'Server restarted or offline. Please sign in again.'
      };
    }

    const payload = apiRes.data || {};
    if (!payload.success || !payload.valid) {
      clearStoredSessions();
      return {
        valid: false,
        code: payload.code || 'INVALID_SESSION',
        message: payload.message || 'Session expired. Please sign in again.'
      };
    }

    // Slide client expiry forward by 30 minutes on active heartbeat
    localSession.expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    if (payload.session && payload.session.serverBootId) {
      localSession.serverBootId = payload.session.serverBootId;
    }
    const serialized = JSON.stringify(localSession);
    sessionStorage.setItem(STORAGE_KEYS.ACTIVE_SESSION, serialized);
    sessionStorage.setItem(STORAGE_KEYS.PHARMA_SESSION, serialized);

    return { valid: true, session: localSession };
  }

  async function clearLoginDataAsync() {
    clearStoredSessions();
    localStorage.setItem(STORAGE_KEYS.PHARMACISTS, JSON.stringify([]));
    const apiRes = await callAuthApi('clear_login_data', {}, 'POST');
    notify();
    return {
      success: !apiRes.networkError && Boolean(apiRes.data && apiRes.data.success),
      message: (apiRes.data && apiRes.data.message) || 'Login data cleared.'
    };
  }

  function requireAuth(redirectUrl = 'auth.html') {
    const session = getSession();
    if (session && session.token) {
      return session;
    }
    if (redirectUrl) {
      window.location.replace(redirectUrl);
    }
    return null;
  }

  function logoutPharmacist(redirectUrl = 'auth.html') {
    const current = getSession();
    const token = current && current.token ? current.token : '';
    clearStoredSessions();
    syncWithAuthApi('logout', { token });
    notify();
    if (redirectUrl) {
      window.location.replace(redirectUrl);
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
    enqueueDataApi('save_medicine', med);
    return med;
  }

  function deleteMedicine(id) {
    const meds = getMedicines().filter((m) => m.id !== id && m.code !== id);
    saveTable(STORAGE_KEYS.MEDICINES, meds);
    enqueueDataApi('delete_medicine', { id });
    return true;
  }

  function updateMedicineStock(id, change) {
    const meds = getMedicines();
    const item = meds.find((m) => m.id === id || m.code === id);
    if (item) {
      item.stockQuantity = Math.max(0, item.stockQuantity + change);
      saveTable(STORAGE_KEYS.MEDICINES, meds);
      enqueueDataApi('update_medicine_stock', { id: item.code || item.id, change });
      return item;
    }
    return null;
  }

  function getLowStockMedicines(threshold = 10) {
    return getMedicines().filter((m) => m.stockQuantity < threshold);
  }

  function getExpiringMedicines(daysWindow = 30) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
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

  function saveRider(rider, skipRemote = false) {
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
    if (!skipRemote) {
      enqueueDataApi('save_rider', rider);
    }
    return rider;
  }

  function deleteRider(id) {
    const riders = getRiders().filter((r) => r.id !== id && r.code !== id);
    saveTable(STORAGE_KEYS.RIDERS, riders);
    enqueueDataApi('delete_rider', { id });
    return true;
  }

  function updateRiderStatus(riderId, status, activeOrdersChange = 0, skipRemote = false) {
    const riders = getRiders();
    const rider = riders.find((r) => r.id === riderId || r.code === riderId);
    if (rider) {
      rider.status = status;
      if (activeOrdersChange !== 0) {
        rider.activeOrders = Math.max(0, (rider.activeOrders || 0) + activeOrdersChange);
      }
      saveTable(STORAGE_KEYS.RIDERS, riders);
      if (!skipRemote) {
        enqueueDataApi('update_rider_status', {
          riderId: rider.code || rider.id,
          status,
          activeOrdersChange
        });
      }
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
    enqueueDataApi('save_order', order);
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
        updateRiderStatus(rider.id, 'Busy', 1, true);
      }
    }

    // Free up rider if delivered or cancelled
    if ((newStatus === 'Delivered' || newStatus === 'Cancelled') && (previousStatus === 'Out for Delivery') && previousRiderId) {
      updateRiderStatus(previousRiderId, 'Available', -1, true);
      if (newStatus === 'Delivered') {
        order.paymentStatus = 'Paid (Cash)';
        order.deliveredAt = new Date().toISOString();
        // Increment rider's total delivered count
        const rider = getRider(previousRiderId);
        if (rider) {
          rider.totalDelivered = (rider.totalDelivered || 0) + 1;
          saveRider(rider, true);
        }
      }
    }

    saveTable(STORAGE_KEYS.ORDERS, orders);
    enqueueDataApi('update_order_status', {
      orderId: order.code || order.id,
      newStatus,
      riderId,
      paymentStatus: order.paymentStatus
    });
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
    enqueueDataApi('add_review', rev);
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
    syncFromMysqlAsync,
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
    checkSession: getSession,
    verifySessionAsync,
    clearLoginDataAsync,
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
