(function () {
  var BYPASS_ATTR = 'data-ge-hub-bypass';
  var MODAL_ID = 'ge-game-picker-modal';
  var PILL_ID = 'ge-linguaplay-switcher-pill';
  var TOKEN_KEY = 'gagahedu-token';
  var pendingPlayButton = null;
  var pillDismissed = false;

  function injectStyles() {
    if (document.getElementById('ge-hub-styles')) return;
    var style = document.createElement('style');
    style.id = 'ge-hub-styles';
    style.textContent = [
      '#' + MODAL_ID + '{position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(15,28,48,0.58);backdrop-filter:blur(6px);font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;animation:geFadeIn .18s ease-out}',
      '@keyframes geFadeIn{from{opacity:0}to{opacity:1}}',
      '@keyframes gePopIn{from{opacity:0;transform:scale(.94) translateY(8px)}to{opacity:1;transform:scale(1) translateY(0)}}',
      '.ge-hub-sheet{position:relative;width:100%;max-width:760px;background:#FFFBF2;border:3px solid #EADCC1;border-radius:28px;padding:24px;box-shadow:0 24px 60px rgba(15,28,48,0.32);color:#16263E;animation:gePopIn .22s ease-out;max-height:92vh;overflow-y:auto}',
      '.ge-hub-close{position:absolute;top:16px;right:16px;width:38px;height:38px;border-radius:999px;border:2px solid #E5D7BC;background:#fff;color:#16263E;font-size:20px;font-weight:800;cursor:pointer;display:grid;place-items:center;transition:transform .12s,background .12s}',
      '.ge-hub-close:hover{background:#F5EDE0;transform:scale(1.06)}',
      '.ge-hub-head{text-align:center;margin-bottom:20px;padding-right:28px;padding-left:28px}',
      '.ge-hub-title{margin:0;font-size:26px;font-weight:900;color:#16263E;line-height:1.2}',
      '.ge-hub-sub{margin:6px 0 0;font-size:14px;font-weight:600;color:#43546D}',
      '.ge-hub-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}',
      '@media (max-width:640px){.ge-hub-grid{grid-template-columns:1fr}.ge-hub-title{font-size:22px}.ge-hub-sheet{padding:18px}}',
      '.ge-hub-card{background:#fff;border:2px solid #E6D9C2;border-radius:22px;padding:20px;display:flex;flex-direction:column;justify-content:space-between;gap:14px;box-shadow:0 8px 22px rgba(22,38,62,0.08);transition:transform .16s ease,border-color .16s ease,box-shadow .16s ease;cursor:pointer;text-align:center}',
      '.ge-hub-card:hover{transform:translateY(-3px);border-color:#075E63;box-shadow:0 14px 28px rgba(22,38,62,0.14)}',
      '.ge-hub-badge{display:inline-block;padding:4px 12px;border-radius:999px;font-size:12px;font-weight:800;align-self:center}',
      '.ge-hub-badge-ge{background:#E3F5F4;color:#075E63}',
      '.ge-hub-badge-lp{background:#FEF0E6;color:#C9511B}',
      '.ge-hub-art{height:112px;display:flex;align-items:center;justify-content:center}',
      '.ge-hub-art img{max-height:108px;max-width:130px;object-fit:contain;filter:drop-shadow(0 6px 10px rgba(22,38,62,0.14))}',
      '.ge-hub-name{margin:0;font-size:22px;font-weight:900;color:#16263E}',
      '.ge-hub-desc{margin:4px 0 0;font-size:13px;font-weight:600;color:#4B5B73;line-height:1.45}',
      '.ge-hub-btn{width:100%;border:0;border-radius:14px;padding:12px 16px;font-size:15px;font-weight:800;color:#fff;cursor:pointer;transition:filter .14s,transform .12s}',
      '.ge-hub-btn:active{transform:scale(.98)}',
      '.ge-hub-btn-ge{background:linear-gradient(180deg,#FF8A1D 0%,#E36209 100%);box-shadow:0 4px 0 #B34800}',
      '.ge-hub-btn-lp{background:linear-gradient(180deg,#1A938A 0%,#0E6E68 100%);box-shadow:0 4px 0 #084D49}',
      '.ge-hub-btn:hover{filter:brightness(1.05)}',
      '.ge-hub-foot{margin-top:14px;text-align:center;font-size:12px;font-weight:600;color:#5B6B82}',
      '#' + PILL_ID + '{position:fixed;right:16px;bottom:16px;z-index:9990;display:inline-flex;align-items:center;gap:8px;background:#16263E;color:#fff;border:2px solid #F1D593;border-radius:999px;padding:7px 14px 7px 8px;box-shadow:0 10px 24px rgba(22,38,62,0.28);font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;font-size:13px;font-weight:800;text-decoration:none;cursor:pointer;transition:transform .14s,background .14s}',
      '#' + PILL_ID + ':hover{transform:translateY(-2px);background:#1F3556}',
      '#' + PILL_ID + ' img{width:28px;height:28px;border-radius:999px;background:#FEF4DC;object-fit:contain;padding:2px}',
      '#' + PILL_ID + ' .ge-pill-x{margin-left:4px;width:20px;height:20px;border-radius:999px;border:0;background:rgba(255,255,255,0.16);color:#fff;font-size:12px;font-weight:800;cursor:pointer;display:inline-grid;place-items:center}'
    ].join('');
    document.head.appendChild(style);
  }

  function findMainSekarangButton() {
    var buttons = document.querySelectorAll('button');
    for (var i = 0; i < buttons.length; i++) {
      var txt = (buttons[i].textContent || '').replace(/\s+/g, ' ').trim();
      if (txt === 'Main Sekarang') {
        return buttons[i];
      }
    }
    return null;
  }

  function closePicker() {
    var el = document.getElementById(MODAL_ID);
    if (el && el.parentNode) {
      el.parentNode.removeChild(el);
    }
  }

  function proceedToGagahEdu() {
    var btn = pendingPlayButton && document.body.contains(pendingPlayButton)
      ? pendingPlayButton
      : findMainSekarangButton();
    closePicker();
    if (btn) {
      btn.setAttribute(BYPASS_ATTR, '1');
      btn.click();
      setTimeout(function () {
        btn.removeAttribute(BYPASS_ATTR);
      }, 50);
    }
  }

  function proceedToLinguaPlay() {
    closePicker();
    window.location.href = '/linguaplay?mode=student';
  }

  function openPicker(triggerButton) {
    injectStyles();
    if (document.getElementById(MODAL_ID)) return;
    pendingPlayButton = triggerButton || findMainSekarangButton();

    var overlay = document.createElement('div');
    overlay.id = MODAL_ID;
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Pilih Game Belajar');

    overlay.innerHTML = [
      '<div class="ge-hub-sheet">',
      '  <button type="button" class="ge-hub-close" aria-label="Tutup">&times;</button>',
      '  <div class="ge-hub-head">',
      '    <h2 class="ge-hub-title">Pilih Game Belajar Hari Ini!</h2>',
      '    <p class="ge-hub-sub">Pilih permainan yang ingin kamu mainkan hari ini!</p>',
      '  </div>',
      '  <div class="ge-hub-grid">',
      '    <div class="ge-hub-card" data-choice="gagahedu">',
      '      <span class="ge-hub-badge ge-hub-badge-ge">Pelajaran Umum &amp; Matematika</span>',
      '      <div class="ge-hub-art"><img src="/icons/icon-192-v4.png" alt="GagahEdu" /></div>',
      '      <div>',
      '        <h3 class="ge-hub-name">GagahEdu</h3>',
      '        <p class="ge-hub-desc">Perjalanan Gagah, Kedai Nusantara, Duel, &amp; Kuis Bab Pelajaran.</p>',
      '      </div>',
      '      <button type="button" class="ge-hub-btn ge-hub-btn-ge">▶ Main GagahEdu</button>',
      '    </div>',
      '    <div class="ge-hub-card" data-choice="linguaplay">',
      '      <span class="ge-hub-badge ge-hub-badge-lp">Bahasa Inggris SD (Kelas 1–6)</span>',
      '      <div class="ge-hub-art"><img src="/images/penguin-mascot.png" alt="LinguaPlay" /></div>',
      '      <div>',
      '        <h3 class="ge-hub-name">LinguaPlay</h3>',
      '        <p class="ge-hub-desc">Tebak Kosakata, Susun Kalimat, Duel Kosakata, &amp; Kartu Suara Penguin.</p>',
      '      </div>',
      '      <button type="button" class="ge-hub-btn ge-hub-btn-lp">▶ Main LinguaPlay</button>',
      '    </div>',
      '  </div>',
      '  <div class="ge-hub-foot">Nilai &amp; peringkat GagahEdu dan LinguaPlay dicatat terpisah per game.</div>',
      '</div>'
    ].join('');

    overlay.addEventListener('click', function (e) {
      if (e.target === overlay || e.target.closest('.ge-hub-close')) {
        closePicker();
        return;
      }
      var card = e.target.closest('.ge-hub-card');
      if (!card) return;
      if (card.getAttribute('data-choice') === 'gagahedu') {
        proceedToGagahEdu();
      } else {
        proceedToLinguaPlay();
      }
    });

    document.body.appendChild(overlay);
  }

  // Capture clicks on GagahEdu's "Main Sekarang" button before React handles it.
  document.addEventListener('click', function (event) {
    var btn = event.target && event.target.closest ? event.target.closest('button') : null;
    if (!btn) return;
    var label = (btn.textContent || '').replace(/\s+/g, ' ').trim();
    if (label !== 'Main Sekarang') return;
    if (btn.getAttribute(BYPASS_ATTR) === '1') return;

    event.preventDefault();
    event.stopImmediatePropagation();
    openPicker(btn);
  }, true);

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && document.getElementById(MODAL_ID)) {
      closePicker();
    }
  });

  // Floating role-dashboard switcher when logged in inside GagahEdu.
  function syncDashboardPill() {
    var hasToken = false;
    try {
      hasToken = Boolean(localStorage.getItem(TOKEN_KEY));
    } catch (e) {
      hasToken = false;
    }

    var onHomeLanding = Boolean(findMainSekarangButton());
    var existing = document.getElementById(PILL_ID);

    if (!hasToken || onHomeLanding || pillDismissed) {
      if (existing && existing.parentNode) {
        existing.parentNode.removeChild(existing);
      }
      return;
    }

    if (existing) return;

    injectStyles();
    var pill = document.createElement('a');
    pill.id = PILL_ID;
    pill.href = '/linguaplay';
    pill.title = 'Buka Dashboard & Rapor LinguaPlay (Bahasa Inggris) dengan akun yang sama';
    pill.innerHTML = [
      '<img src="/images/penguin-avatar.png" alt="LinguaPlay" />',
      '<span>LinguaPlay (B. Inggris)</span>',
      '<button type="button" class="ge-pill-x" aria-label="Sembunyikan tombol">&times;</button>'
    ].join('');

    pill.addEventListener('click', function (e) {
      if (e.target && e.target.closest && e.target.closest('.ge-pill-x')) {
        e.preventDefault();
        e.stopPropagation();
        pillDismissed = true;
        if (pill.parentNode) pill.parentNode.removeChild(pill);
      }
    });

    document.body.appendChild(pill);
  }

  setInterval(syncDashboardPill, 1200);

  // If returning from LinguaPlay via "← Ganti Game" (/?pilih-game=1), open picker automatically.
  try {
    var params = new URLSearchParams(window.location.search);
    if (params.get('pilih-game') === '1') {
      var waited = 0;
      var waitTimer = setInterval(function () {
        waited += 200;
        var btn = findMainSekarangButton();
        if (btn || waited >= 6000) {
          clearInterval(waitTimer);
          openPicker(btn);
          try {
            window.history.replaceState({}, '', '/');
          } catch (e) {}
        }
      }, 200);
    }
  } catch (e) {}
})();
