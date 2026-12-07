/*
 * ข้อมูลจำลองและตัวช่วยสำหรับ mockup เท่านั้น
 * ราคาทั้งหมดสุ่มแบบคงที่ต่อ symbol (seeded) — ไม่ใช่ราคาจริง
 * ใช้ script ธรรมดา (ไม่ใช่ module) เพื่อให้เปิดไฟล์ด้วย file:// ได้
 */
(function () {
  const DIME = 'Dime: ETF ฮาลาล (Zoya/Musaffa)';
  const RAW = [
    ['ADVANC.BK', 'Advanced Info Service', 'TH', 'Telecommunications', 298],
    ['PTTEP.BK', 'PTT Exploration and Production', 'TH', 'Energy', 118.5],
    ['CPALL.BK', 'CP All', 'TH', 'Consumer Staples', 52.25],
    ['DELTA.BK', 'Delta Electronics (Thailand)', 'TH', 'Technology', 142],
    ['AAPL', 'Apple Inc.', 'US', 'Technology', 231.4, 'SPUS, HLAL, SPTE'],
    ['NVDA', 'NVIDIA Corporation', 'US', 'Technology', 178.4, 'SPUS, SPTE'],
    ['MSFT', 'Microsoft Corporation', 'US', 'Technology', 512.3, 'SPUS, HLAL, SPTE'],
    ['AMZN', 'Amazon.com Inc.', 'US', 'Consumer Discretionary', 228.9, 'SPUS'],
    ['META', 'Meta Platforms Inc.', 'US', 'Communication Services', 742.1, 'SPUS, HLAL'],
    ['GOOGL', 'Alphabet Inc.', 'US', 'Communication Services', 247.6, 'HLAL'],
    ['TSLA', 'Tesla Inc.', 'US', 'Consumer Discretionary', 412.8, 'HLAL'],
    ['PLD', 'Prologis Inc.', 'US', 'Real Estate', 118.2, 'SPRE'],
    ['EQIX', 'Equinix Inc.', 'US', 'Real Estate', 802.5, 'SPRE'],
    ['CPT', 'Camden Property Trust', 'US', 'Real Estate', 112.7, 'SPRE'],
    ['TSM', 'Taiwan Semiconductor Manufacturing', 'US', 'Technology', 296.3, 'SPTE, SPWO, UMMA'],
    ['SAP', 'SAP SE', 'US', 'Technology', 268.9, 'SPTE, SPWO'],
    ['ASML', 'ASML Holding N.V.', 'US', 'Technology', 1012.4, 'SPWO, UMMA'],
    ['NVO', 'Novo Nordisk A/S', 'US', 'Healthcare', 54.1, 'SPWO, UMMA'],
    ['SHOP', 'Shopify Inc.', 'US', 'Technology', 158.6, 'UMMA'],
    ['SPUS', 'SP Funds S&P 500 Sharia Industry Exclusions ETF', 'US', 'ETF', 47.2, 'index'],
    ['HLAL', 'Wahed FTSE USA Shariah ETF', 'US', 'ETF', 58.3, 'index'],
    ['SPSK', 'SP Funds Dow Jones Global Sukuk ETF', 'US', 'ETF', 18.1, 'index'],
    ['SPRE', 'SP Funds S&P Global REIT Sharia ETF', 'US', 'ETF', 20.4, 'index'],
    ['SPTE', 'SP Funds S&P Global Technology ETF', 'US', 'ETF', 38.6, 'index'],
    ['SPWO', 'SP Funds S&P World ETF', 'US', 'ETF', 30.2, 'index'],
    ['UMMA', 'Wahed Dow Jones Islamic World ETF', 'US', 'ETF', 27.5, 'index'],
    ['XLE', 'Energy Select Sector SPDR Fund', 'US', 'ETF', 89.4, 'sector'],
    ['SMH', 'VanEck Semiconductor ETF', 'US', 'ETF', 312.7, 'sector'],
    ['PAVE', 'Global X U.S. Infrastructure Development ETF', 'US', 'ETF', 46.1, 'sector'],
    ['PHO', 'Invesco Water Resources ETF', 'US', 'ETF', 72.3, 'sector'],
    ['BUG', 'Global X Cybersecurity ETF', 'US', 'ETF', 35.8, 'sector'],
    ['BBH', 'VanEck Biotech ETF', 'US', 'ETF', 172.6, 'sector'],
    ['XHE', 'SPDR S&P Health Care Equipment ETF', 'US', 'ETF', 88.2, 'sector'],
    ['SNSR', 'Global X Internet of Things ETF', 'US', 'ETF', 39.4, 'sector'],
    ['PKB', 'Invesco Building & Construction ETF', 'US', 'ETF', 87.1, 'sector'],
  ];

  const STOCKS = RAW.map(([symbol, name, market, sector, base, held]) => ({
    symbol,
    name,
    market,
    sector,
    base,
    screenedBy:
      market === 'TH'
        ? 'SAMPLE DATA - replace'
        : held === 'index'
          ? `${DIME} — ติดตามดัชนีชาริอะห์`
          : held === 'sector'
            ? `${DIME} — ETF รายอุตสาหกรรม`
            : `${DIME} — ถือโดย ${held}`,
    updatedAt: market === 'TH' ? '2026-01-01' : '2025-02-10',
  }));
  const BY = Object.fromEntries(STOCKS.map((s) => [s.symbol, s]));

  // ---------- seeded random ----------
  function hash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  function rng(seed) {
    let a = seed;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function gauss(r) {
    let u = 0;
    let v = 0;
    while (!u) u = r();
    while (!v) v = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  // ---------- quotes + history ----------
  const quoteCache = {};
  function quote(symbol) {
    if (quoteCache[symbol]) return quoteCache[symbol];
    const s = BY[symbol];
    const r = rng(hash(symbol + ':q'));
    let pct = gauss(r) * 1.7 + 0.15;
    if (s.sector === 'ETF') pct *= 0.55;
    pct = Math.max(-6.5, Math.min(6.5, pct));
    const price = s.base;
    const prev = price / (1 + pct / 100);
    const baseVol = s.market === 'TH' ? 9e6 : 3e7;
    return (quoteCache[symbol] = {
      symbol,
      price,
      previousClose: prev,
      change: price - prev,
      changePercent: pct,
      volume: Math.round(baseVol * (0.25 + r() * 1.6) * (s.sector === 'ETF' ? 0.06 : 1)),
      currency: s.market === 'TH' ? 'THB' : 'USD',
    });
  }

  const histCache = {};
  /** n candles ending "today" (4 Dec 2026). Weekly when weekly=true. */
  function history(symbol, n, weekly) {
    const key = `${symbol}:${n}:${weekly ? 'w' : 'd'}`;
    if (histCache[key]) return histCache[key];
    const q = quote(symbol);
    const r = rng(hash(symbol + (weekly ? ':w' : ':d')));
    const vol = weekly ? 0.042 : 0.017;
    const drift = weekly ? 0.0035 : 0.0007;
    const closes = new Array(n);
    closes[n - 1] = q.price;
    closes[n - 2] = q.previousClose;
    for (let i = n - 2; i > 0; i--) closes[i - 1] = closes[i] / (1 + drift + vol * gauss(r));

    // trading-day timestamps (skip weekends) going backwards
    const times = [];
    const d = new Date(Date.UTC(2026, 11, 4));
    while (times.length < n) {
      const wd = d.getUTCDay();
      if (weekly || (wd !== 0 && wd !== 6)) times.unshift(d.getTime() / 1000);
      d.setUTCDate(d.getUTCDate() - (weekly ? 7 : 1));
    }

    const baseVol = q.volume;
    const candles = closes.map((close, i) => {
      const open = i ? closes[i - 1] * (1 + gauss(r) * vol * 0.25) : close * (1 - vol * 0.3);
      const high = Math.max(open, close) * (1 + Math.abs(gauss(r)) * vol * 0.45);
      const low = Math.min(open, close) * (1 - Math.abs(gauss(r)) * vol * 0.45);
      const volume = Math.round(baseVol * (weekly ? 5 : 1) * (0.5 + r() * 1.1));
      return { time: times[i], open, high, low, close, volume };
    });
    return (histCache[key] = candles);
  }

  function sma(candles, period) {
    const out = new Array(candles.length).fill(null);
    let sum = 0;
    for (let i = 0; i < candles.length; i++) {
      sum += candles[i].close;
      if (i >= period) sum -= candles[i - period].close;
      if (i >= period - 1) out[i] = sum / period;
    }
    return out;
  }

  // ---------- alerts (mock) ----------
  const ALERTS = [
    { id: 1, symbol: 'NVDA', condition: 'price_above', threshold: 190, cooldown: 1440, active: true, last: null },
    { id: 2, symbol: 'NVDA', condition: 'change_down', threshold: 3, cooldown: 240, active: true, last: '2026-11-21T15:40:00Z' },
    { id: 3, symbol: 'AAPL', condition: 'price_below', threshold: 235, cooldown: 1440, active: true, last: '2026-12-03T19:05:00Z' },
    { id: 4, symbol: 'PTTEP.BK', condition: 'price_above', threshold: 125, cooldown: 1440, active: false, last: null },
    { id: 5, symbol: 'SPUS', condition: 'change_up', threshold: 1.5, cooldown: 60, active: true, last: null },
    { id: 6, symbol: 'MSFT', condition: 'price_below', threshold: 480, cooldown: 1440, active: true, last: null },
    { id: 7, symbol: 'TSLA', condition: 'change_down', threshold: 5, cooldown: 240, active: true, last: '2026-12-04T16:20:00Z' },
  ];

  const COOLDOWNS = [
    [60, '1 ชม.'],
    [240, '4 ชม.'],
    [1440, '1 วัน'],
  ];

  // ---------- formatting ----------
  const MINUS = '−';
  const fmtPrice = (n) =>
    n == null || Number.isNaN(n)
      ? '—'
      : n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const sign = (n) => (n > 0.004 ? '+' : n < -0.004 ? MINUS : '');
  const fmtPct = (n) => (n == null ? '—' : `${sign(n)}${Math.abs(n).toFixed(2)}%`);
  const fmtChange = (n) => `${sign(n)}${fmtPrice(Math.abs(n))}`;
  const fmtVol = (n) =>
    n >= 1e6 ? `${(n / 1e6).toFixed(1)} ล้าน` : n >= 1e3 ? `${Math.round(n / 1e3)} พัน` : String(n);
  const dirClass = (n) => (n > 0.004 ? 'up' : n < -0.004 ? 'down' : 'flat');
  const fmtDate = (iso) =>
    new Date(iso).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' });
  const fmtDateTime = (iso) =>
    new Date(iso).toLocaleString('th-TH', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }) + ' น.';

  function conditionText(cond, thr, currency) {
    const x = cond.startsWith('price') ? `${fmtPrice(thr)} ${currency}` : `${thr}%`;
    return {
      price_above: `ราคาสูงกว่า ${x}`,
      price_below: `ราคาต่ำกว่า ${x}`,
      change_up: `วันนี้ขึ้นเกิน ${x}`,
      change_down: `วันนี้ลงเกิน ${x}`,
    }[cond];
  }

  function isMet(cond, thr, q) {
    if (cond === 'price_above') return q.price > thr;
    if (cond === 'price_below') return q.price < thr;
    if (cond === 'change_up') return q.changePercent >= thr;
    return q.changePercent <= -thr;
  }

  /** How close the current quote is to firing: { progress 0..1, text } */
  function distance(cond, thr, q) {
    if (isMet(cond, thr, q)) return { progress: 1, text: 'เข้าเงื่อนไขแล้ว แจ้งในรอบตรวจถัดไป', met: true };
    if (cond.startsWith('price')) {
      const gap = (Math.abs(thr - q.price) / q.price) * 100;
      return {
        progress: Math.max(0.04, 1 - gap / 15),
        text: `ห่างอีก ${gap.toFixed(1)}% (ตอนนี้ ${fmtPrice(q.price)})`,
      };
    }
    const now = cond === 'change_up' ? q.changePercent : -q.changePercent;
    return {
      progress: Math.max(0.04, Math.min(0.96, now / thr)),
      text: `วันนี้ ${fmtPct(q.changePercent)} จากที่ต้องถึง ${cond === 'change_up' ? '+' : MINUS}${thr}%`,
    };
  }

  // ---------- icons ----------
  const ICON = {
    star: '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="currentColor"><rect x="5.2" y="5.2" width="13.6" height="13.6"/><rect x="5.2" y="5.2" width="13.6" height="13.6" transform="rotate(45 12 12)"/></g><circle cx="12" cy="12" r="3.2" fill="var(--surface)"/></svg>',
    starLine:
      '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="5.5" y="5.5" width="13" height="13"/><rect x="5.5" y="5.5" width="13" height="13" transform="rotate(45 12 12)"/></g></svg>',
    search:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
    refresh:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>',
    sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"/></svg>',
    bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>',
    trash:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
    warn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 2 21h20L12 3Z"/><path d="M12 10v5M12 18h.01"/></svg>',
    discord:
      '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-6.5L8 21.5V18H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z"/><circle cx="9" cy="11" r="1.5" fill="var(--btn-bg, #5865f2)"/><circle cx="15" cy="11" r="1.5" fill="var(--btn-bg, #5865f2)"/></svg>',
    check:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg>',
    cross:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
    send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7Z"/></svg>',
  };

  // ---------- theme + header ----------
  function currentTheme() {
    const set = document.documentElement.dataset.theme;
    if (set) return set;
    return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  try {
    const saved = localStorage.getItem('mock-theme');
    if (saved) document.documentElement.dataset.theme = saved;
  } catch {
    /* storage unavailable */
  }

  // ---------- auth (mock) ----------
  const USER = {
    displayName: 'Amin K.',
    username: 'amin.k',
    initials: 'AK',
    joined: '2026-11-02',
  };
  /** DM delivery state: ok | dm_closed | not_in_server */
  const DM_STATES = ['ok', 'dm_closed', 'not_in_server'];

  function store(key, value) {
    try {
      if (value === undefined) return localStorage.getItem(key);
      localStorage.setItem(key, value);
    } catch {
      /* storage unavailable */
    }
    return null;
  }
  const isLoggedIn = () => store('mock-auth') !== 'out';
  const setLoggedIn = (v) => store('mock-auth', v ? 'in' : 'out');
  const dmState = () => {
    const s = store('mock-dm');
    return DM_STATES.includes(s) ? s : 'ok';
  };
  const setDmState = (s) => store('mock-dm', s);

  function renderHeader(active) {
    const activeCount = ALERTS.filter((a) => a.active).length;
    const loggedIn = isLoggedIn();
    const head = document.createElement('header');
    head.className = 'site-head';
    head.innerHTML = `
      <div class="wrap">
        <a class="brand" href="index.html" aria-label="Shariah Stock Watch หน้าแรก">${ICON.star}<span>Shariah Stock Watch</span></a>
        <nav class="site-nav" aria-label="เมนูหลัก">
          <a href="index.html" ${active === 'watch' ? 'aria-current="page"' : ''}>รายการหุ้น</a>
          <a href="alerts.html" ${active === 'alerts' ? 'aria-current="page"' : ''}>แจ้งเตือน${loggedIn ? ` <span class="badge-count num">${activeCount}</span>` : ''}</a>
        </nav>
        <div class="head-tools">
          <span class="updated num">ราคาเมื่อ 14:32 น. รีเฟรชทุก 60 วินาที</span>
          <button class="icon-btn" type="button" id="refresh" aria-label="รีเฟรชราคา" title="รีเฟรชราคา">${ICON.refresh}</button>
          <button class="icon-btn" type="button" id="theme" aria-label="สลับโหมดมืด/สว่าง" title="สลับโหมดมืด/สว่าง"></button>
          ${
            loggedIn
              ? `<div class="user-menu">
                  <button type="button" class="user-btn" id="user-btn" aria-haspopup="menu" aria-expanded="false">
                    <span class="avatar">${USER.initials}</span>
                    <span class="user-name">${USER.displayName}</span>
                    ${dmState() !== 'ok' ? '<i class="user-warn" title="ส่ง DM ไม่ได้"></i>' : ''}
                  </button>
                  <div class="user-pop" role="menu" id="user-pop" hidden>
                    <div class="user-pop-head"><b>${USER.displayName}</b><span>@${USER.username}</span></div>
                    <a role="menuitem" href="settings.html" ${active === 'settings' ? 'aria-current="page"' : ''}>บัญชีและการแจ้งเตือน</a>
                    <button role="menuitem" type="button" id="logout">ออกจากระบบ</button>
                  </div>
                </div>`
              : `<a class="btn btn-discord btn-sm" href="login.html">${ICON.discord}เข้าสู่ระบบ</a>`
          }
        </div>
      </div>`;
    document.body.prepend(head);

    const userBtn = head.querySelector('#user-btn');
    if (userBtn) {
      const pop = head.querySelector('#user-pop');
      const setOpen = (open) => {
        pop.hidden = !open;
        userBtn.setAttribute('aria-expanded', String(open));
      };
      userBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        setOpen(pop.hidden);
      });
      document.addEventListener('click', (e) => {
        if (!pop.contains(e.target)) setOpen(false);
      });
      document.addEventListener('keydown', (e) => e.key === 'Escape' && setOpen(false));
      head.querySelector('#logout').addEventListener('click', () => {
        setLoggedIn(false);
        location.href = 'index.html';
      });
    }

    const themeBtn = head.querySelector('#theme');
    const paint = () => (themeBtn.innerHTML = currentTheme() === 'dark' ? ICON.sun : ICON.moon);
    paint();
    themeBtn.addEventListener('click', () => {
      const next = currentTheme() === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      try {
        localStorage.setItem('mock-theme', next);
      } catch {
        /* ignore */
      }
      paint();
      document.dispatchEvent(new CustomEvent('themechange'));
    });

    const refresh = head.querySelector('#refresh');
    refresh.addEventListener('click', () => {
      const svg = refresh.querySelector('svg');
      svg.classList.add('spin');
      setTimeout(() => svg.classList.remove('spin'), 900);
    });
  }

  function toast(msg) {
    let el = document.querySelector('.toast');
    if (!el) {
      el = document.createElement('div');
      el.className = 'toast';
      el.setAttribute('role', 'status');
      document.body.append(el);
    }
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('show'), 2200);
  }

  function sparkPath(values, w, h, pad = 2) {
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;
    return values
      .map((v, i) => {
        const x = (i / (values.length - 1)) * w;
        const y = pad + (1 - (v - min) / span) * (h - pad * 2);
        return `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join('');
  }

  /** Mockup-only control for switching demo states (not part of the real UI). */
  function renderMockBar() {
    const bar = document.createElement('div');
    bar.className = 'mockbar';
    const loggedIn = isLoggedIn();
    const dm = dmState();
    bar.innerHTML = `
      <span>สถานะจำลอง</span>
      <label><input type="checkbox" id="mb-auth" ${loggedIn ? 'checked' : ''}/> เข้าสู่ระบบแล้ว</label>
      <select id="mb-dm" ${loggedIn ? '' : 'disabled'} aria-label="สถานะการส่ง DM">
        <option value="ok" ${dm === 'ok' ? 'selected' : ''}>ส่ง DM ได้</option>
        <option value="dm_closed" ${dm === 'dm_closed' ? 'selected' : ''}>ผู้ใช้ปิดรับ DM</option>
        <option value="not_in_server" ${dm === 'not_in_server' ? 'selected' : ''}>ยังไม่ได้อยู่ในเซิร์ฟเวอร์</option>
      </select>`;
    document.body.append(bar);
    bar.querySelector('#mb-auth').addEventListener('change', (e) => {
      setLoggedIn(e.target.checked);
      location.reload();
    });
    bar.querySelector('#mb-dm').addEventListener('change', (e) => {
      setDmState(e.target.value);
      location.reload();
    });
  }

  window.Mock = {
    USER,
    isLoggedIn,
    setLoggedIn,
    dmState,
    setDmState,
    renderMockBar,
    STOCKS,
    BY,
    ALERTS,
    COOLDOWNS,
    ICON,
    quote,
    history,
    sma,
    fmtPrice,
    fmtPct,
    fmtChange,
    fmtVol,
    fmtDate,
    fmtDateTime,
    dirClass,
    conditionText,
    isMet,
    distance,
    renderHeader,
    toast,
    sparkPath,
    currentTheme,
  };
})();
