/* ─────────────────────────────────────────────────────
   Cameron Chase — site script
   Shared by index.html, research.html and photos.html
   Each block is guarded so it only runs on the page
   that has its corresponding markup.
   ───────────────────────────────────────────────────── */

(() => {

  /* ─── ALL PAGES: light/dark theme toggle ────────────
     The initial theme is set by an inline <head> script
     (before paint) to avoid a flash. This just flips it
     and remembers the choice. */
  const themeToggle = document.getElementById('themeToggle');
  if (themeToggle) {
    themeToggle.addEventListener('click', () => {
      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      const next = isDark ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      localStorage.setItem('theme', next);
    });
  }

  /* ─── HOME: knight cursor companion ─────────────────
     Floating ♞ that follows your cursor while hovering
     anything chess-related. */
  const knight = document.getElementById('knight');
  // only on devices with a real pointer; on phones there's nothing to follow
  if (knight && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    const triggers = document.querySelectorAll('.chess, [href*="chess"], .ec h3 a[href*="deis"]');
    let mx = 0, my = 0, kx = 0, ky = 0;

    document.addEventListener('mousemove', (e) => {
      mx = e.clientX;
      my = e.clientY;
    });

    triggers.forEach(t => {
      t.addEventListener('mouseenter', () => knight.classList.add('show'));
      t.addEventListener('mouseleave', () => knight.classList.remove('show'));
    });

    (function tick() {
      kx += (mx - kx) * 0.18;
      ky += (my - ky) * 0.18;
      knight.style.left = kx + 'px';
      knight.style.top  = (ky - 28) + 'px';
      requestAnimationFrame(tick);
    })();
  }

  /* ─── HOME: Konami code → chess piece rain ──────────
     ↑ ↑ ↓ ↓ ← → ← → b a */
  const seq = ['ArrowUp','ArrowUp','ArrowDown','ArrowDown','ArrowLeft','ArrowRight','ArrowLeft','ArrowRight','b','a'];
  let idx = 0;
  window.addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() === seq[idx].toLowerCase()) {
      idx++;
      if (idx === seq.length) { idx = 0; rainPieces(); }
    } else { idx = 0; }
  });
  function rainPieces() {
    const pieces = ['♚','♛','♜','♝','♞','♟'];
    for (let n = 0; n < 40; n++) {
      const p = document.createElement('div');
      p.textContent = pieces[Math.floor(Math.random() * pieces.length)];
      p.style.cssText = `position:fixed;top:-40px;left:${Math.random()*100}vw;font-size:${24+Math.random()*24}px;z-index:100;pointer-events:none;color:var(--ink);opacity:.7;transition:transform 3.5s linear,opacity 3.5s linear`;
      document.body.appendChild(p);
      requestAnimationFrame(() => {
        p.style.transform = `translateY(${window.innerHeight + 80}px) rotate(${(Math.random()*720)-360}deg)`;
        p.style.opacity = '0';
      });
      setTimeout(() => p.remove(), 3600);
    }
  }

  /* ─── PHOTOS: filter pills ──────────────────────────
     Click a category pill to show only matching polaroids. */
  const filters = document.querySelectorAll('.filter');
  if (filters.length) {
    const items = document.querySelectorAll('.polaroid');
    const empty = document.getElementById('empty');

    filters.forEach(btn => {
      btn.addEventListener('click', () => {
        filters.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const cat = btn.dataset.cat;
        let visible = 0;
        items.forEach(it => {
          const show = (cat === 'all' || it.dataset.cat === cat);
          it.classList.toggle('hidden', !show);
          if (show) visible++;
        });
        if (empty) empty.classList.toggle('show', visible === 0);
      });
    });
  }

  /* ─── PHOTOS: lightbox ──────────────────────────────
     Click any polaroid to enlarge it; click outside or
     press Esc to close. */
  const lb = document.getElementById('lightbox');
  if (lb) {
    const lbPh  = document.getElementById('lb-ph');
    const lbCap = document.getElementById('lb-cap');
    const close = document.getElementById('close');
    const polaroids = document.querySelectorAll('.polaroid');

    polaroids.forEach(it => {
      it.addEventListener('click', () => {
        const img = it.querySelector('img');
        // caption text without the trailing place/year meta
        const cap = it.querySelector('figcaption').firstChild.textContent.trim();
        lbPh.src = img.src;
        lbPh.alt = img.alt;
        lbCap.textContent = cap;
        lb.classList.add('show');
      });
    });

    const closeLb = () => lb.classList.remove('show');
    lb.addEventListener('click', closeLb);
    close.addEventListener('click', closeLb);
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closeLb(); });
  }

  /* ─── reCAPTCHA gate (home + research) ───────────────
     Links with data-gated are intercepted and open the captcha
     modal.
     - data-reveal="email": the address is NOT in the page. Once
       the checkbox is solved, the token goes to the Cloudflare
       Worker (gate's data-endpoint), which verifies it with
       Google and only then returns the address.
     - data-href (résumé): followed once the checkbox is solved.
       This one is only a speed bump; the file itself is public. */
  const gate = document.getElementById('captchaGate');
  if (gate) {
    const box       = document.getElementById('captchaBox');
    const msg       = document.getElementById('captchaMsg');
    const result    = document.getElementById('captchaResult');
    const closeGate = document.getElementById('captchaClose');
    const endpoint  = gate.dataset.endpoint;
    const promptText = msg.textContent;
    let widgetId    = null;   // grecaptcha widget handle, rendered lazily
    let pending     = null;   // the link the visitor clicked
    let email       = null;   // remembered after one successful check

    const resetWidget = () => {
      if (window.grecaptcha && widgetId !== null) grecaptcha.reset(widgetId);
    };
    const open = () => { gate.classList.add('show'); gate.setAttribute('aria-hidden', 'false'); };
    const close = () => {
      gate.classList.remove('show');
      gate.setAttribute('aria-hidden', 'true');
      pending = null;
      resetWidget();
      msg.textContent = promptText;
      box.hidden = false;
      result.hidden = true;
      result.replaceChildren();
    };

    // Follow a data-href link. The URL lives in data-href (never in
    // href) so middle-click / "open in new tab" have nothing to open.
    const proceed = (link) => {
      const url = link.dataset.href;
      if (!url) return;
      const a = document.createElement('a');
      a.href = url;
      if (link.dataset.download != null) a.download = link.dataset.download;
      if (link.dataset.target) a.target = link.dataset.target;
      document.body.appendChild(a);
      a.click();
      a.remove();
    };

    // Show the address in the modal as a mailto: link (built with
    // DOM methods, never innerHTML).
    const showEmail = (addr) => {
      box.hidden = true;
      msg.textContent = 'Thanks! Here you go:';
      const a = document.createElement('a');
      a.href = 'mailto:' + addr;
      a.textContent = addr;
      result.replaceChildren(a);
      result.hidden = false;
      a.focus();
    };

    const fetchEmail = async (token) => {
      msg.textContent = 'Checking…';
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token }),
          credentials: 'omit',
        });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        if (typeof data.email !== 'string') throw new Error('bad response');
        email = data.email;
        showEmail(email);
      } catch (err) {
        msg.textContent = "That didn't work. Please try the checkbox again.";
        resetWidget();
      }
    };

    // Called by reCAPTCHA with a one-time token when the checkbox is solved.
    const onPass = (token) => {
      const link = pending;
      if (!link) return;
      if (link.dataset.reveal === 'email') { fetchEmail(token); return; }
      close();
      proceed(link);
    };

    // Render the widget the first time the modal opens (it needs
    // the grecaptcha script, which loads async).
    const renderWidget = () => {
      if (widgetId !== null) return;
      if (!window.grecaptcha || !grecaptcha.render) { setTimeout(renderWidget, 150); return; }
      widgetId = grecaptcha.render(box, {
        sitekey:  box.dataset.sitekey,
        callback: onPass,
        theme:    document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'
      });
    };

    // Load Google's reCAPTCHA script on first use instead of on every
    // page view; renderWidget() above polls until it's ready.
    const loadRecaptcha = () => {
      if (document.getElementById('recaptchaScript')) return;
      const s = document.createElement('script');
      s.id = 'recaptchaScript';
      s.src = 'https://www.google.com/recaptcha/api.js';
      s.async = true;
      document.head.appendChild(s);
    };

    const trigger = (link) => {
      pending = link;
      open();
      if (link.dataset.reveal === 'email' && email) { showEmail(email); return; }
      loadRecaptcha();
      renderWidget();
    };

    document.querySelectorAll('[data-gated]').forEach(link => {
      link.addEventListener('click', e => { e.preventDefault(); trigger(link); });
      // these are role="button" links with no href, so support keyboard
      link.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); trigger(link); }
      });
    });

    closeGate.addEventListener('click', close);
    gate.addEventListener('click', e => { if (e.target === gate) close(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && gate.classList.contains('show')) close(); });
  }

})();
