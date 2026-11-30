/**
 * PharmaDrop Pro – Authentication UI Controller
 * Manages URL hash views (#login, #register, #recover), validation,
 * password strength, offline recovery keys, bottom status toast, and PharmaDB integration.
 */

(function () {
  'use strict';

  const VIEW_META = {
    login: {
      title: 'Sign in – PharmaDrop Pro',
      headline: 'Welcome back to the dispatch desk.',
      subcopy:
        'Verify doorstep bills, watch live OTC stock and send certified COD couriers from one local-first portal.'
    },
    register: {
      title: 'Create account – PharmaDrop Pro',
      headline: 'Join pharmacies dispatching in under 35 minutes.',
      subcopy:
        'Set up your clinical credentials once. Offline recovery keys keep you signed in, even without email.'
    },
    recover: {
      title: 'Recover access – PharmaDrop Pro',
      headline: 'Locked out? Your recovery keys still work.',
      subcopy:
        'Your answers are checked on this device, so there is no email to wait for.'
    }
  };

  document.addEventListener('DOMContentLoaded', function () {
    // Core layout elements
    const segmented = document.getElementById('segmented-control');
    const segLoginBtn = document.getElementById('seg-btn-login');
    const segRegisterBtn = document.getElementById('seg-btn-register');
    const loginRegisterPrompt = document.getElementById('login-register-prompt');
    const brandHeadline = document.getElementById('brand-headline');
    const brandSubcopy = document.getElementById('brand-subcopy');
    const toastEl = document.getElementById('auth-toast');
    const toastMsgEl = document.getElementById('auth-toast-msg');

    const views = {
      login: document.getElementById('view-login'),
      register: document.getElementById('view-register'),
      recover: document.getElementById('view-recover')
    };

    // Forms & Inputs
    const loginForm = document.getElementById('form-login');
    const loginEmail = document.getElementById('login-email');
    const loginPassword = document.getElementById('login-password');
    const loginRemember = document.getElementById('login-remember');
    const loginBtn = document.getElementById('btn-login-submit');

    const regForm = document.getElementById('form-register');
    const regEmail = document.getElementById('reg-email');
    const regPassword = document.getElementById('reg-password');
    const regRepeat = document.getElementById('reg-repeat');
    const regQ1 = document.getElementById('reg-q1');
    const regA1 = document.getElementById('reg-a1');
    const regQ2 = document.getElementById('reg-q2');
    const regA2 = document.getElementById('reg-a2');
    const regBtn = document.getElementById('btn-register-submit');

    const recoverForm = document.getElementById('form-recover');
    const recoverEmail = document.getElementById('recover-email');
    const recoverQ1Hint = document.getElementById('recover-q1-hint');
    const recoverA1 = document.getElementById('recover-a1');
    const recoverQ2Hint = document.getElementById('recover-q2-hint');
    const recoverA2 = document.getElementById('recover-a2');
    const recoverResetFields = document.getElementById('recover-reset-fields');
    const recoverNewPw = document.getElementById('recover-new-password');
    const recoverRepeatPw = document.getElementById('recover-repeat-password');
    const recoverBtn = document.getElementById('btn-recover-submit');

    let toastTimer = null;
    let recoveryVerified = false;
    let isPharmacistRegistered = false;

    // =========================================================================
    // Toast Helper (role="status")
    // =========================================================================
    function showAuthToast(message, isError = false) {
      if (!toastEl || !toastMsgEl) return;
      clearTimeout(toastTimer);
      toastMsgEl.textContent = message;
      toastEl.classList.toggle('is-error', Boolean(isError));
      toastEl.classList.add('is-visible');
      toastTimer = setTimeout(function () {
        toastEl.classList.remove('is-visible');
      }, 3200);
    }

    // =========================================================================
    // Inline Field Error & Button Feedback Helpers
    // =========================================================================
    function setFieldError(inputEl, message) {
      if (!inputEl) return;
      const group = inputEl.closest('.field-group');
      if (!group) return;
      const errEl = group.querySelector('.field-error');
      if (message) {
        group.classList.add('has-error');
        if (errEl) errEl.textContent = message;
      } else {
        group.classList.remove('has-error');
        if (errEl) errEl.textContent = '';
      }
    }

    function clearFormErrors(formEl) {
      if (!formEl) return;
      formEl.querySelectorAll('.field-group.has-error').forEach(function (g) {
        g.classList.remove('has-error');
        const err = g.querySelector('.field-error');
        if (err) err.textContent = '';
      });
    }

    function shakeButton(btn) {
      if (!btn) return;
      btn.classList.remove('is-shaking');
      void btn.offsetWidth; // Force reflow to restart animation
      btn.classList.add('is-shaking');
    }

    function setButtonLoading(btn, isLoading, defaultLabel) {
      if (!btn) return;
      if (isLoading) {
        btn.dataset.originalLabel = defaultLabel || btn.textContent.trim();
        btn.disabled = true;
        btn.setAttribute('aria-busy', 'true');
        btn.textContent = 'Working…';
      } else {
        btn.disabled = false;
        btn.removeAttribute('aria-busy');
        btn.textContent = defaultLabel || btn.dataset.originalLabel || 'Continue';
      }
    }

    function isValidEmail(email) {
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
    }

    // =========================================================================
    // Eye Toggle Setup (Show / Hide Password)
    // =========================================================================
    const EYE_OPEN_SVG =
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
    const EYE_CLOSED_SVG =
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/></svg>';

    document.querySelectorAll('[data-toggle-password]').forEach(function (btn) {
      const targetId = btn.getAttribute('data-toggle-password');
      const inputEl = document.getElementById(targetId);
      if (!inputEl) return;
      btn.addEventListener('click', function () {
        const showing = inputEl.type === 'text';
        inputEl.type = showing ? 'password' : 'text';
        btn.innerHTML = showing ? EYE_OPEN_SVG : EYE_CLOSED_SVG;
        btn.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
        btn.setAttribute('aria-pressed', String(!showing));
      });
    });

    // Clear inline field error on input
    document.querySelectorAll('.text-input, .select-input').forEach(function (el) {
      el.addEventListener('input', function () {
        setFieldError(el, '');
      });
      el.addEventListener('change', function () {
        setFieldError(el, '');
      });
    });

    // =========================================================================
    // Hash View Routing (#login, #register, #recover) + Single-Pharmacist Lock
    // =========================================================================
    function getHashView() {
      const raw = (window.location.hash || '').replace('#', '').trim().toLowerCase();
      if (raw === 'register' || raw === 'recover' || raw === 'login') {
        return raw;
      }
      return 'login';
    }

    function setRegistrationLocked(locked, registeredEmail) {
      isPharmacistRegistered = Boolean(locked);
      if (loginRegisterPrompt) {
        loginRegisterPrompt.hidden = isPharmacistRegistered;
      }
      if (isPharmacistRegistered) {
        if (segmented) segmented.hidden = true;
        if (registeredEmail) {
          if (loginEmail && !loginEmail.value) loginEmail.value = registeredEmail;
          if (recoverEmail && !recoverEmail.value) recoverEmail.value = registeredEmail;
        }
        if (views.register && views.register.classList.contains('is-active')) {
          activateView('login', true);
        }
      }
    }

    function activateView(viewName, updateHash) {
      let target = VIEW_META[viewName] ? viewName : 'login';
      if (isPharmacistRegistered && target === 'register') {
        target = 'login';
      }
      if (updateHash && window.location.hash !== '#' + target) {
        window.location.hash = '#' + target;
      }

      // Document title & left panel copy
      const meta = VIEW_META[target];
      document.title = meta.title;
      if (brandHeadline) brandHeadline.textContent = meta.headline;
      if (brandSubcopy) brandSubcopy.textContent = meta.subcopy;

      // Segmented pill control (hidden on Recover or once the single pharmacist registers)
      if (segmented) {
        if (target === 'recover' || isPharmacistRegistered) {
          segmented.hidden = true;
        } else {
          segmented.hidden = false;
          segmented.setAttribute('data-active', target);
          if (segLoginBtn) segLoginBtn.setAttribute('aria-selected', String(target === 'login'));
          if (segRegisterBtn) segRegisterBtn.setAttribute('aria-selected', String(target === 'register'));
        }
      }

      // Switch view containers with 400ms fade + 10px rise
      Object.keys(views).forEach(function (key) {
        const el = views[key];
        if (!el) return;
        if (key === target) {
          el.classList.remove('is-active');
          void el.offsetWidth;
          el.classList.add('is-active');
        } else {
          el.classList.remove('is-active');
        }
      });

      if (target === 'recover') {
        syncRecoveryQuestionHints();
      }
    }

    // Segmented control click handlers
    if (segLoginBtn) {
      segLoginBtn.addEventListener('click', function () {
        activateView('login', true);
      });
    }
    if (segRegisterBtn) {
      segRegisterBtn.addEventListener('click', function () {
        if (isPharmacistRegistered) {
          showAuthToast('Pharmacist already registered. Please sign in.');
          activateView('login', true);
          return;
        }
        activateView('register', true);
      });
    }

    // Delegate hash links (Forgot password?, Create an account, Sign in, Back to sign in)
    document.querySelectorAll('[data-nav-view]').forEach(function (link) {
      link.addEventListener('click', function (e) {
        e.preventDefault();
        const nextView = link.getAttribute('data-nav-view');
        if (isPharmacistRegistered && nextView === 'register') {
          showAuthToast('Pharmacist already registered. Please sign in.');
          activateView('login', true);
          return;
        }
        if (nextView === 'recover' && loginEmail && loginEmail.value.trim() && recoverEmail) {
          recoverEmail.value = loginEmail.value.trim();
        }
        activateView(nextView, true);
      });
    });

    window.addEventListener('hashchange', function () {
      const requested = getHashView();
      if (isPharmacistRegistered && requested === 'register') {
        showAuthToast('Pharmacist already registered. Please sign in.');
        activateView('login', true);
        return;
      }
      activateView(requested, false);
    });

    // =========================================================================
    // View 2: Live Password Strength Meter (4 segments: red, amber, light green, green)
    // =========================================================================
    const strengthSegs = [
      document.getElementById('pw-seg-1'),
      document.getElementById('pw-seg-2'),
      document.getElementById('pw-seg-3'),
      document.getElementById('pw-seg-4')
    ];
    const strengthLabel = document.getElementById('pw-strength-label');

    function evaluatePasswordStrength(pw) {
      if (!pw) return 0;
      let score = 1;
      if (pw.length >= 8) score++;
      if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
      if (/[0-9]/.test(pw) && /[^A-Za-z0-9]/.test(pw)) score++;
      return Math.min(4, score);
    }

    function updatePasswordStrengthUI() {
      if (!regPassword || !strengthLabel) return;
      const pw = regPassword.value;
      const score = evaluatePasswordStrength(pw);
      const levels = {
        0: { text: 'Enter a password', color: 'var(--muted)' },
        1: { text: 'Weak', color: 'var(--strength-weak)' },
        2: { text: 'Fair', color: 'var(--strength-fair)' },
        3: { text: 'Good', color: 'var(--strength-good)' },
        4: { text: 'Strong', color: 'var(--strength-strong)' }
      };
      const cfg = levels[score];
      strengthSegs.forEach(function (seg, idx) {
        if (!seg) return;
        seg.style.backgroundColor = idx < score ? cfg.color : 'var(--border)';
      });
      strengthLabel.textContent = cfg.text;
      strengthLabel.style.color = cfg.color;
    }

    if (regPassword) {
      regPassword.addEventListener('input', function () {
        updatePasswordStrengthUI();
        if (regRepeat && regRepeat.value) {
          if (regRepeat.value !== regPassword.value) {
            setFieldError(regRepeat, 'Passwords don’t match');
          } else {
            setFieldError(regRepeat, '');
          }
        }
      });
    }

    if (regRepeat) {
      regRepeat.addEventListener('input', function () {
        if (regRepeat.value && regRepeat.value !== regPassword.value) {
          setFieldError(regRepeat, 'Passwords don’t match');
        } else {
          setFieldError(regRepeat, '');
        }
      });
    }

    // =========================================================================
    // View 1: Sign In Submit (XAMPP MySQL + Session Guard)
    // =========================================================================
    if (loginForm) {
      loginForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        if (loginBtn && loginBtn.disabled) return;
        clearFormErrors(loginForm);

        const email = loginEmail.value.trim();
        const password = loginPassword.value;
        const remember = Boolean(loginRemember && loginRemember.checked);

        let hasErr = false;
        if (!isValidEmail(email)) {
          setFieldError(loginEmail, 'Enter a valid email address');
          hasErr = true;
        }
        if (!password) {
          setFieldError(loginPassword, 'Enter your password');
          hasErr = true;
        }
        if (hasErr) {
          shakeButton(loginBtn);
          return;
        }

        setButtonLoading(loginBtn, true, 'Sign in');

        try {
          const result = await window.PharmaDB.loginPharmacistAsync(email, password, remember);
          if (result.success) {
            showAuthToast('Signed in');
            setTimeout(function () {
              const inPharmacistDir = /\/pharmacist(\/|$)/i.test(window.location.pathname || '');
              window.location.href = inPharmacistDir ? 'dashboard.html' : 'pharmacist/dashboard.html';
            }, 350);
          } else {
            setButtonLoading(loginBtn, false, 'Sign in');
            if (result.code === 'USER_NOT_FOUND') {
              setFieldError(loginEmail, result.message || 'No pharmacist account found for this email.');
            } else {
              setFieldError(loginPassword, result.message || 'Incorrect password. Check your entry or reset via recovery.');
            }
            shakeButton(loginBtn);
          }
        } catch (err) {
          setButtonLoading(loginBtn, false, 'Sign in');
          setFieldError(loginPassword, 'Could not connect to XAMPP MySQL. Ensure Apache and MySQL are running.');
          shakeButton(loginBtn);
        }
      });
    }

    // =========================================================================
    // View 2: Create Account Submit (XAMPP MySQL)
    // =========================================================================
    if (regForm) {
      regForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        if (regBtn && regBtn.disabled) return;
        clearFormErrors(regForm);

        const email = regEmail.value.trim();
        const password = regPassword.value;
        const repeat = regRepeat.value;
        const q1 = regQ1.value;
        const a1 = regA1.value.trim();
        const q2 = regQ2.value;
        const a2 = regA2.value.trim();

        let hasErr = false;
        if (!isValidEmail(email)) {
          setFieldError(regEmail, 'Enter a valid email address');
          hasErr = true;
        }

        if (!password || password.length < 8) {
          setFieldError(regPassword, 'Use at least 8 characters');
          hasErr = true;
        }

        if (repeat !== password || !repeat) {
          setFieldError(regRepeat, 'Passwords don’t match');
          hasErr = true;
        }

        if (!a1) {
          setFieldError(regA1, 'Enter an answer for security question 1');
          hasErr = true;
        }

        if (!a2) {
          setFieldError(regA2, 'Enter an answer for security question 2');
          hasErr = true;
        }

        if (hasErr) {
          shakeButton(regBtn);
          return;
        }

        setButtonLoading(regBtn, true, 'Create account');

        try {
          const result = await window.PharmaDB.registerPharmacistAsync({
            email: email,
            password: password,
            q1: q1,
            a1: a1,
            q2: q2,
            a2: a2,
            autoSession: false
          });

          setButtonLoading(regBtn, false, 'Create account');

          if (result.success) {
            showAuthToast('Account created');
            regForm.reset();
            updatePasswordStrengthUI();
            setRegistrationLocked(true, email.toLowerCase());
            if (loginEmail) loginEmail.value = email.toLowerCase();
            if (loginPassword) loginPassword.value = '';
            activateView('login', true);
            if (loginPassword) loginPassword.focus();
          } else if (result.code === 'ALREADY_REGISTERED') {
            setRegistrationLocked(true);
            showAuthToast('Pharmacist already registered. Please sign in.');
            activateView('login', true);
          } else {
            setFieldError(regEmail, result.message || 'Check your registration details and try again.');
            shakeButton(regBtn);
          }
        } catch (err) {
          setButtonLoading(regBtn, false, 'Create account');
          setFieldError(regEmail, 'Could not connect to XAMPP MySQL. Ensure Apache and MySQL are running.');
          shakeButton(regBtn);
        }
      });
    }

    // =========================================================================
    // View 3: Recover Access (XAMPP MySQL Security Question Verification)
    // =========================================================================
    let recoveryHintTimer = null;

    function resetRecoveryStep() {
      recoveryVerified = false;
      if (recoverResetFields) recoverResetFields.classList.remove('is-open');
      if (recoverNewPw) recoverNewPw.value = '';
      if (recoverRepeatPw) recoverRepeatPw.value = '';
    }

    async function syncRecoveryQuestionHints() {
      if (!recoverEmail || !recoverQ1Hint || !recoverQ2Hint) return;
      const email = recoverEmail.value.trim();
      if (!isValidEmail(email)) {
        recoverQ1Hint.textContent = 'Question 1 appears once you enter your email';
        recoverQ2Hint.textContent = 'Question 2 appears once you enter your email';
        return;
      }
      const res = await window.PharmaDB.getSecurityQuestionsAsync(email);
      if (recoverEmail.value.trim() !== email) return;
      if (res.success) {
        recoverQ1Hint.textContent = res.q1;
        recoverQ2Hint.textContent = res.q2;
      } else {
        recoverQ1Hint.textContent = 'No registered account matches this email';
        recoverQ2Hint.textContent = isPharmacistRegistered
          ? 'Enter the registered pharmacist email address'
          : 'Check your email or create an account';
      }
    }

    if (recoverEmail) {
      recoverEmail.addEventListener('input', function () {
        resetRecoveryStep();
        clearTimeout(recoveryHintTimer);
        recoveryHintTimer = setTimeout(syncRecoveryQuestionHints, 220);
      });
    }

    if (recoverForm) {
      recoverForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        if (recoverBtn && recoverBtn.disabled) return;
        clearFormErrors(recoverForm);

        const email = recoverEmail.value.trim();
        const a1 = recoverA1.value.trim();
        const a2 = recoverA2.value.trim();

        let hasErr = false;
        if (!isValidEmail(email)) {
          setFieldError(recoverEmail, 'Enter a valid email address');
          hasErr = true;
        }
        if (!a1) {
          setFieldError(recoverA1, 'Enter your answer for question 1');
          hasErr = true;
        }
        if (!a2) {
          setFieldError(recoverA2, 'Enter your answer for question 2');
          hasErr = true;
        }

        if (hasErr) {
          shakeButton(recoverBtn);
          return;
        }

        // Stage 1: Verify security questions against XAMPP MySQL
        if (!recoveryVerified) {
          setButtonLoading(recoverBtn, true, 'Verify and reset password');
          const lookup = await window.PharmaDB.getSecurityQuestionsAsync(email);
          if (!lookup.success) {
            setButtonLoading(recoverBtn, false, 'Verify and reset password');
            setFieldError(recoverEmail, 'No account found for this email. Check the address or register.');
            shakeButton(recoverBtn);
            return;
          }
          if (recoverQ1Hint) recoverQ1Hint.textContent = lookup.q1;
          if (recoverQ2Hint) recoverQ2Hint.textContent = lookup.q2;

          const verifyRes = await window.PharmaDB.verifySecurityQuestionsAsync(email, a1, a2);
          setButtonLoading(recoverBtn, false, 'Verify and reset password');

          if (!verifyRes.success) {
            setFieldError(recoverA1, 'One or both security answers don’t match');
            setFieldError(recoverA2, 'Check spelling and try again');
            shakeButton(recoverBtn);
            return;
          }

          recoveryVerified = true;
          if (recoverResetFields) recoverResetFields.classList.add('is-open');
          showAuthToast('Recovery keys verified');
          if (recoverNewPw) recoverNewPw.focus();
          return;
        }

        // Stage 2: Validate and store new password in XAMPP MySQL
        const newPw = recoverNewPw ? recoverNewPw.value : '';
        const repeatPw = recoverRepeatPw ? recoverRepeatPw.value : '';

        if (!newPw || newPw.length < 8) {
          setFieldError(recoverNewPw, 'Use at least 8 characters');
          shakeButton(recoverBtn);
          return;
        }
        if (repeatPw !== newPw) {
          setFieldError(recoverRepeatPw, 'Passwords don’t match');
          shakeButton(recoverBtn);
          return;
        }

        setButtonLoading(recoverBtn, true, 'Verify and reset password');
        const resetRes = await window.PharmaDB.resetPharmacistPasswordAsync(email, newPw, a1, a2);
        setButtonLoading(recoverBtn, false, 'Verify and reset password');

        if (resetRes.success) {
          showAuthToast('Password updated');
          if (loginEmail) loginEmail.value = email.toLowerCase();
          if (loginPassword) loginPassword.value = '';
          recoverForm.reset();
          resetRecoveryStep();
          activateView('login', true);
          if (loginPassword) loginPassword.focus();
        } else {
          setFieldError(recoverNewPw, resetRes.message || 'Unable to reset password. Try again.');
          shakeButton(recoverBtn);
        }
      });
    }

    // =========================================================================
    // Initialize View from Authoritative Pharmacist Status + URL Hash
    // =========================================================================
    const params = new URLSearchParams(window.location.search);
    if (params.get('registered') === '1') {
      showAuthToast('Account created');
    } else if (params.get('reason') === 'session_expired') {
      showAuthToast('Session ended — please sign in again');
      if (window.history && window.history.replaceState) {
        window.history.replaceState(null, '', window.location.pathname + (window.location.hash || '#login'));
      }
    }

    const rawHash = (window.location.hash || '').replace('#', '').trim().toLowerCase();
    const hasExplicitHash = rawHash === 'login' || rawHash === 'register' || rawHash === 'recover';
    const localRegistered = window.PharmaDB.getPharmacists().length > 0;
    setRegistrationLocked(localRegistered);

    const syncInitialView = localRegistered
      ? (rawHash === 'recover' ? 'recover' : 'login')
      : (hasExplicitHash ? rawHash : 'register');
    if (!window.location.hash) {
      history.replaceState(null, '', '#' + syncInitialView);
    }
    activateView(syncInitialView, false);
    updatePasswordStrengthUI();

    window.PharmaDB.checkPharmacistStatusAsync().then(function (status) {
      const serverRegistered = Boolean(status && status.hasPharmacist);
      const regEmailAddr = status && status.pharmacist ? status.pharmacist.email : '';
      const changed = serverRegistered !== localRegistered;
      setRegistrationLocked(serverRegistered, regEmailAddr);

      if (changed) {
        const nextView = serverRegistered
          ? (rawHash === 'recover' ? 'recover' : 'login')
          : (hasExplicitHash ? rawHash : 'register');
        activateView(nextView, true);
      } else if (serverRegistered && views.recover && views.recover.classList.contains('is-active')) {
        syncRecoveryQuestionHints();
      }
    }).catch(function () {
      // Keep local fallback view if server probe fails
    });
  });
})();
