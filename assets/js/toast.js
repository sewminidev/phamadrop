/**
 * PharmaDrop - Sleek Animated Toast Notification System
 * Usage: showToast('Order approved successfully!', 'success', 3500);
 */

(function () {
  let toastContainer = null;

  function ensureContainer() {
    if (!toastContainer || !document.body.contains(toastContainer)) {
      toastContainer = document.createElement('div');
      toastContainer.id = 'toast-container';
      toastContainer.className = 'fixed top-5 right-5 z-[9999] flex flex-col gap-3 max-w-md w-full pointer-events-none px-4 sm:px-0';
      toastContainer.setAttribute('aria-live', 'polite');
      document.body.appendChild(toastContainer);
    }
    return toastContainer;
  }

  const ICONS = {
    success: `
      <svg class="w-5 h-5 text-emerald-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
        <polyline points="22 4 12 14.01 9 11.01"></polyline>
      </svg>
    `,
    error: `
      <svg class="w-5 h-5 text-rose-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="12" cy="12" r="10"></circle>
        <line x1="15" y1="9" x2="9" y2="15"></line>
        <line x1="9" y1="9" x2="15" y2="15"></line>
      </svg>
    `,
    warning: `
      <svg class="w-5 h-5 text-amber-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"></path>
        <line x1="12" y1="9" x2="12" y2="13"></line>
        <line x1="12" y1="17" x2="12.01" y2="17"></line>
      </svg>
    `,
    info: `
      <svg class="w-5 h-5 text-teal-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="12" cy="12" r="10"></circle>
        <line x1="12" y1="16" x2="12" y2="12"></line>
        <line x1="12" y1="8" x2="12.01" y2="8"></line>
      </svg>
    `
  };

  const STYLES = {
    success: 'bg-white border-emerald-200 text-slate-800 shadow-lg shadow-emerald-900/5',
    error: 'bg-white border-rose-200 text-slate-800 shadow-lg shadow-rose-900/5',
    warning: 'bg-white border-amber-200 text-slate-800 shadow-lg shadow-amber-900/5',
    info: 'bg-white border-teal-200 text-slate-800 shadow-lg shadow-teal-900/5'
  };

  const PROGRESS_BG = {
    success: 'bg-emerald-500',
    error: 'bg-rose-500',
    warning: 'bg-amber-500',
    info: 'bg-teal-500'
  };

  function showToast(message, type = 'info', duration = 3500) {
    const container = ensureContainer();
    const toast = document.createElement('div');
    const toastStyle = STYLES[type] || STYLES.info;
    const progressBg = PROGRESS_BG[type] || PROGRESS_BG.info;
    const icon = ICONS[type] || ICONS.info;

    toast.className = `toast-enter pointer-events-auto relative overflow-hidden flex items-start gap-3.5 p-4 rounded-xl border text-sm font-medium ${toastStyle}`;

    toast.innerHTML = `
      <div class="flex-shrink-0 mt-0.5">${icon}</div>
      <div class="flex-1 pr-2 text-slate-700 leading-snug break-words">${message}</div>
      <button type="button" aria-label="Close notification" class="text-slate-400 hover:text-slate-600 transition-colors -mr-1 -mt-1 p-1">
        <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <line x1="18" y1="6" x2="6" y2="18"></line>
          <line x1="6" y1="6" x2="18" y2="18"></line>
        </svg>
      </button>
      <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-slate-100 overflow-hidden">
        <div class="h-full ${progressBg} transition-all duration-[${duration}ms] ease-linear w-full origin-left" style="transition-duration: ${duration}ms; transform: scaleX(1);"></div>
      </div>
    `;

    container.appendChild(toast);

    const progressBar = toast.querySelector('.origin-left');
    // Trigger progress shrink in next animation frame
    requestAnimationFrame(() => {
      if (progressBar) {
        progressBar.style.transform = 'scaleX(0)';
      }
    });

    let dismissTimeout;

    function dismiss() {
      clearTimeout(dismissTimeout);
      toast.classList.remove('toast-enter');
      toast.classList.add('toast-exit');
      setTimeout(() => {
        if (toast.parentNode) {
          toast.parentNode.removeChild(toast);
        }
      }, 260);
    }

    const closeBtn = toast.querySelector('button');
    if (closeBtn) {
      closeBtn.addEventListener('click', dismiss);
    }

    dismissTimeout = setTimeout(dismiss, duration);
  }

  window.showToast = showToast;
})();

