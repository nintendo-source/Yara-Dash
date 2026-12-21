(() => {
  const MAX_MP3_BYTES = 200 * 1024 * 1024;
  const KEYS = {
    user: 'yaradash_user',
    color: 'yaradash_color',
    keybind: 'yaradash_keybind',
    fx: 'yaradash_fx',
    leaderboard: 'yaradash_leaderboard',
    feedUrl: 'yaradash_feed_url',
  };

  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const hud = document.getElementById('hud');
  const hudUser = document.getElementById('hudUser');
  const hudScore = document.getElementById('hudScore');
  const hudBest = document.getElementById('hudBest');
  const menuOverlay = document.getElementById('menuOverlay');
  const pauseOverlay = document.getElementById('pauseOverlay');
  const gameOverOverlay = document.getElementById('gameOverOverlay');
  const finalScoreEl = document.getElementById('finalScore');
  const quoteBox = document.getElementById('quoteBox');
  const quoteInput = document.getElementById('quoteInput');
  const usernameInput = document.getElementById('usernameInput');
  const themeColorInput = document.getElementById('themeColor');
  const btnRebind = document.getElementById('btnRebind');
  const hintKey = document.getElementById('hintKey');
  const chkFx = document.getElementById('chkFx');
  const lbSyncStatus = document.getElementById('lbSyncStatus');
  const jsonFeedUrlInput = document.getElementById('jsonFeedUrl');
  const jsonSnapshot = document.getElementById('jsonSnapshot');

  let audioCtx = null;
  let muted = false;
  let customMusicAudio = null;
  let customJumpUrl = null;
  let customBgImg = null;

  let playerName = localStorage.getItem(KEYS.user) || 'GUEST';
  let accentColor = localStorage.getItem(KEYS.color) || '#00f5d4';
  let jumpKey = localStorage.getItem(KEYS.keybind) || 'Space';
  let fxEnabled = localStorage.getItem(KEYS.fx) !== 'false';
  let feedUrl = localStorage.getItem(KEYS.feedUrl) || './leaderboard.json';
  let speedMultiplier = 1;
  let listeningForKey = false;
  let lastTop10Index = -1;

  const fallbackBoard = [
    { name: 'ApexCube', score: 1450, quote: 'Precision over panic.' },
    { name: 'VectorZero', score: 1120, quote: 'Clean lines, zero hesitation.' },
    { name: 'PulseGrid', score: 890, quote: 'One frame early is still alive.' },
  ];

  let leaderboard = loadLocalBoard();

  function normalizeEntries(raw) {
    if (!Array.isArray(raw)) return [];
    return raw
      .filter(e => e && typeof e.name === 'string' && Number.isFinite(Number(e.score)))
      .map(e => ({
        name: e.name.trim().slice(0, 18) || 'GUEST',
        score: Math.max(0, Math.floor(Number(e.score))),
        quote: typeof e.quote === 'string' ? e.quote.trim().slice(0, 80) : '',
      }));
  }

  function loadLocalBoard() {
    try {
      const parsed = JSON.parse(localStorage.getItem(KEYS.leaderboard));
      const clean = normalizeEntries(parsed);
      if (clean.length) return sortTop10(clean);
    } catch {}
    return [...fallbackBoard];
  }

  function sortTop10(list) {
    return [...list].sort((a, b) => b.score - a.score).slice(0, 10);
  }

  function saveLocalBoard() {
    leaderboard = sortTop10(leaderboard);
    localStorage.setItem(KEYS.leaderboard, JSON.stringify(leaderboard));
    renderLeaderboard();
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function renderLeaderboard() {
    const list = document.getElementById('leaderboardList');
    list.innerHTML = '';
    leaderboard.forEach((entry, idx) => {
      const row = document.createElement('div');
      row.className = 'lb-row';
      row.innerHTML = `
        <span class="lb-rank">0${idx + 1}`.slice(-3) + `</span>
        <div>
          <div class="lb-name">${escapeHtml(entry.name)}</div>
          <div class="lb-quote">${entry.quote ? escapeHtml(entry.quote) : 'No quote recorded'}</div>
        </div>
        <span class="lb-score">${entry.score}</span>
      `;
      list.appendChild(row);
    });
    hudBest.textContent = leaderboard[0]?.score || 0;
  }

  async function syncGlobalJson() {
    if (!feedUrl) return;
    lbSyncStatus.textContent = 'SOURCE: SYNCING...';
    try {
      const res = await fetch(`${feedUrl}${feedUrl.includes('?') ? '&' : '?'}t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const remote = normalizeEntries(Array.isArray(data) ? data : data.entries);
      if (!remote.length) throw new Error('EMPTY');
      // Merge by highest score per player name while keeping top 10
      const mergedMap = new Map();
      [...remote, ...leaderboard].forEach(item => {
        const key = item.name.toLowerCase();
        const prev = mergedMap.get(key);
        if (!prev || item.score > prev.score) mergedMap.set(key, item);
      });
      leaderboard = sortTop10(Array.from(mergedMap.values()));
      localStorage.setItem(KEYS.leaderboard, JSON.stringify(leaderboard));
      renderLeaderboard();
      lbSyncStatus.textContent = `SOURCE: JSON SYNCED (${feedUrl})`;
    } catch {
      lbSyncStatus.textContent = 'SOURCE: LOCAL CACHE (OFFLINE/CORS)';
    }
  }

  function applyTheme(color) {
    accentColor = color;
    themeColorInput.value = color;
    document.documentElement.style.setProperty('--accent', color);
    document.documentElement.style.setProperty('--accent-soft', hexToRgba(color, 0.18));
    localStorage.setItem(KEYS.color, color);
  }

  function hexToRgba(hex, alpha) {
    const clean = hex.replace('#', '');
    const r = parseInt(clean.slice(0, 2), 16) || 0;
    const g = parseInt(clean.slice(2, 4), 16) || 245;
    const b = parseInt(clean.slice(4, 6), 16) || 212;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function formatKey(code) {
    if (code === 'Space') return 'Space';
    if (code.startsWith('Key')) return code.slice(3);
    return code;
  }

  // Init UI
  usernameInput.value = playerName;
  hudUser.textContent = playerName;
  jsonFeedUrlInput.value = feedUrl;
  applyTheme(accentColor);
  btnRebind.textContent = formatKey(jumpKey);
  hintKey.textContent = formatKey(jumpKey);
  chkFx.checked = fxEnabled;
  renderLeaderboard();
  syncGlobalJson();

  // Tabs
  document.querySelectorAll('.nav-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.nav-tab').forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
      tab.classList.add('active');
      document.getElementById(`page-${tab.dataset.page}`).classList.add('active');
    });
  });

  // Difficulty
  document.querySelectorAll('.diff-card').forEach(card => {
    card.addEventListener('click', () => {
      document.querySelectorAll('.diff-card').forEach(c => c.classList.remove('selected'));
      card.classList.add('selected');
      speedMultiplier = parseFloat(card.dataset.diff);
    });
  });

  // Username
  usernameInput.addEventListener('input', () => {
    playerName = usernameInput.value.trim().slice(0, 18) || 'GUEST';
    hudUser.textContent = playerName;
    localStorage.setItem(KEYS.user, playerName);
  });

  // JSON Feed Controls
  document.getElementById('btnSaveFeed').addEventListener('click', () => {
    feedUrl = jsonFeedUrlInput.value.trim() || './leaderboard.json';
    localStorage.setItem(KEYS.feedUrl, feedUrl);
    syncGlobalJson();
  });

  document.getElementById('btnSyncJson').addEventListener('click', syncGlobalJson);

  document.getElementById('btnExportJson').addEventListener('click', () => {
    const payload = JSON.stringify({ updatedAt: new Date().toISOString(), entries: leaderboard }, null, 2);
    jsonSnapshot.value = payload;
    jsonSnapshot.classList.toggle('hidden');
    navigator.clipboard?.writeText(payload).catch(() => {});
  });

  // Theme & Uploads
  themeColorInput.addEventListener('input', e => applyTheme(e.target.value));
  document.querySelectorAll('.swatch').forEach(s => s.addEventListener('click', () => applyTheme(s.dataset.color)));

  document.getElementById('bgUpload').addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    if (customBgImg?._url) URL.revokeObjectURL(customBgImg._url);
    const url = URL.createObjectURL(file);
    const img = new Image();
    img._url = url;
    img.onload = () => { customBgImg = img; };
    img.src = url;
  });

  document.getElementById('btnClearBg').addEventListener('click', () => {
    if (customBgImg?._url) URL.revokeObjectURL(customBgImg._url);
    customBgImg = null;
    document.getElementById('bgUpload').value = '';
  });

  document.getElementById('musicUpload').addEventListener('change', e => {
    const file = e.target.files[0];
    const status = document.getElementById('musicStatus');
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.mp3') && file.type !== 'audio/mpeg') {
      status.textContent = 'Invalid format: MP3 required';
      return;
    }
    if (file.size >= MAX_MP3_BYTES) {
      status.textContent = 'Exceeds 200MB client limit';
      return;
    }
    if (customMusicAudio) {
      customMusicAudio.pause();
      URL.revokeObjectURL(customMusicAudio.src);
    }
    customMusicAudio = new Audio(URL.createObjectURL(file));
    customMusicAudio.loop = true;
    customMusicAudio.volume = 0.55;
    status.textContent = `${file.name} (${(file.size / 1048576).toFixed(1)} MB)`;
  });

  document.getElementById('sfxUpload').addEventListener('change', e => {
    const file = e.target.files[0];
    const status = document.getElementById('sfxStatus');
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.mp3') && file.type !== 'audio/mpeg') {
      status.textContent = 'Invalid format: MP3 required';
      return;
    }
    if (file.size >= MAX_MP3_BYTES) {
      status.textContent = 'Exceeds 200MB client limit';
      return;
    }
    if (customJumpUrl) URL.revokeObjectURL(customJumpUrl);
    customJumpUrl = URL.createObjectURL(file);
    status.textContent = file.name;
  });

  btnRebind.addEventListener('click', () => {
    listeningForKey = true;
    btnRebind.textContent = 'Press key...';
  });

  chkFx.addEventListener('change', () => {
    fxEnabled = chkFx.checked;
    localStorage.setItem(KEYS.fx, fxEnabled);
  });

  document.getElementById('btnResetLb').addEventListener('click', () => {
    leaderboard = [...fallbackBoard];
    saveLocalBoard();
  });

  document.getElementById('btnMute').addEventListener('click', () => {
    muted = !muted;
    if (customMusicAudio) {
      if (muted) customMusicAudio.pause();
      else if (state === 'playing') customMusicAudio.play().catch(() => {});
    }
  });

  function ensureAudio() {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }

  function playJumpSfx() {
    if (muted) return;
    if (customJumpUrl) {
      const a = new Audio(customJumpUrl);
      a.volume = 0.7;
      a.play().catch(() => {});
      return;
    }
    ensureAudio();
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(260, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(560, audioCtx.currentTime + 0.09);
    g.gain.setValueAtTime(0.14, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.11);
    osc.connect(g).connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.11);
  }

  function playCrashSfx() {
    if (muted) return;
    ensureAudio();
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(150, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(36, audioCtx.currentTime + 0.24);
    g.gain.setValueAtTime(0.2, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.26);
    osc.connect(g).connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.26);
  }

  // Canvas & Physics-Verified Procedural Generator
  let width = 0, height = 0, groundY = 0;
  function resize() {
    width = canvas.width = window.innerWidth;
    height = canvas.height = window.innerHeight;
    groundY = Math.floor(height * 0.78);
  }
  window.addEventListener('resize', resize);
  resize();

  let state = 'menu';
  let score = 0;
  let distance = 0;
  let baseSpeed = 470;
  let shake = 0;
  let gridOffset = 0;
  let spawnCursor = 0;
  let obstacles = [];
  let particles = [];
  let trail = [];

  const player = {
    x: 150,
    y: 0,
    size: 38,
    vy: 0,
    rot: 0,
    onGround: false,
    gravity: 2500,
    jumpForce: -840,
  };

  function getReachableDistance(speed) {
    // Airtime t = 2 * |vy0| / g, multiplied by a conservative 0.78 safety factor
    const flightTime = (2 * Math.abs(player.jumpForce)) / player.gravity;
    return speed * flightTime * 0.78;
  }

  function spawnVerifiedChunk() {
    const speed = (baseSpeed + Math.min(240, distance * 0.012)) * speedMultiplier;
    const maxSpan = getReachableDistance(speed);
    const x = spawnCursor;
    const roll = Math.random();

    if (roll < 0.32) {
      obstacles.push({ type: 'spike', x, y: groundY - 36, w: 34, h: 36 });
      spawnCursor = x + Math.max(240, Math.min(maxSpan, speed * 0.62));
    } else if (roll < 0.56) {
      // Double spike only if speed allows clean clearance
      const count = maxSpan > 110 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        obstacles.push({ type: 'spike', x: x + i * 32, y: groundY - 36, w: 32, h: 36 });
      }
      spawnCursor = x + count * 32 + Math.max(250, speed * 0.68);
    } else if (roll < 0.80) {
      const stepW = 84;
      const stepH = 44;
      obstacles.push({ type: 'block', x, y: groundY - stepH, w: stepW, h: stepH });
      obstacles.push({ type: 'orb', x: x + stepW / 2, y: groundY - stepH - 46, r: 10, collected: false });
      spawnCursor = x + stepW + Math.max(220, speed * 0.55);
    } else {
      // Pad -> elevated deck -> safe landing margin
      obstacles.push({ type: 'pad', x, y: groundY - 12, w: 46, h: 12 });
      const deckX = x + Math.max(120, speed * 0.28);
      obstacles.push({ type: 'block', x: deckX, y: groundY - 108, w: 128, h: 26 });
      obstacles.push({ type: 'orb', x: deckX + 64, y: groundY - 150, r: 10, collected: false });
      spawnCursor = deckX + 128 + Math.max(230, speed * 0.58);
    }
  }

  function resetGame() {
    score = 0;
    distance = 0;
    obstacles = [];
    particles = [];
    trail = [];
    shake = 0;
    player.x = Math.min(180, width * 0.22);
    player.y = groundY - player.size;
    player.vy = 0;
    player.rot = 0;
    player.onGround = true;
    spawnCursor = width + 260;
    hudScore.textContent = '0';
  }

  function startGame() {
    resetGame();
    state = 'playing';
    menuOverlay.classList.add('hidden');
    pauseOverlay.classList.add('hidden');
    gameOverOverlay.classList.add('hidden');
    hud.classList.remove('hidden');
    if (customMusicAudio && !muted) {
      customMusicAudio.currentTime = 0;
      customMusicAudio.play().catch(() => {});
    }
  }

  function pauseGame() {
    if (state !== 'playing') return;
    state = 'paused';
    pauseOverlay.classList.remove('hidden');
    if (customMusicAudio) customMusicAudio.pause();
  }

  function resumeGame() {
    if (state !== 'paused') return;
    state = 'playing';
    pauseOverlay.classList.add('hidden');
    lastTime = performance.now();
    if (customMusicAudio && !muted) customMusicAudio.play().catch(() => {});
  }

  function returnToMenu() {
    state = 'menu';
    hud.classList.add('hidden');
    pauseOverlay.classList.add('hidden');
    gameOverOverlay.classList.add('hidden');
    menuOverlay.classList.remove('hidden');
    if (customMusicAudio) customMusicAudio.pause();
  }

  function jump() {
    if (state !== 'playing' || !player.onGround) return;
    player.vy = player.jumpForce;
    player.onGround = false;
    playJumpSfx();
    if (fxEnabled) spawnBurst(player.x + player.size / 2, player.y + player.size, 8);
  }

  function spawnBurst(x, y, count) {
    for (let i = 0; i < count; i++) {
      particles.push({
        x, y,
        vx: (Math.random() - 0.5) * 320,
        vy: -Math.random() * 300,
        size: 3 + Math.random() * 4,
        life: 0.35 + Math.random() * 0.2,
        maxLife: 0.55,
      });
    }
  }

  function crash() {
    state = 'gameover';
    playCrashSfx();
    if (customMusicAudio) customMusicAudio.pause();
    if (fxEnabled) {
      shake = 0.25;
      spawnBurst(player.x + player.size / 2, player.y + player.size / 2, 24);
    }

    const finalScore = Math.floor(score);
    finalScoreEl.textContent = finalScore;
    quoteBox.classList.add('hidden');
    lastTop10Index = -1;

    const qualifies = finalScore > 0 && (leaderboard.length < 10 || finalScore > leaderboard[leaderboard.length - 1].score);
    if (qualifies) {
      const entry = { name: playerName, score: finalScore, quote: '' };
      leaderboard.push(entry);
      saveLocalBoard();
      lastTop10Index = leaderboard.indexOf(entry);
      quoteInput.value = '';
      quoteBox.classList.remove('hidden');
    }

    gameOverOverlay.classList.remove('hidden');
  }

  document.getElementById('btnSaveQuote').addEventListener('click', () => {
    if (lastTop10Index >= 0 && leaderboard[lastTop10Index]) {
      leaderboard[lastTop10Index].quote = quoteInput.value.trim().slice(0, 80);
      saveLocalBoard();
      quoteBox.classList.add('hidden');
    }
  });

  document.getElementById('btnStart').addEventListener('click', startGame);
  document.getElementById('btnPause').addEventListener('click', pauseGame);
  document.getElementById('btnResume').addEventListener('click', resumeGame);
  document.getElementById('btnRetry').addEventListener('click', startGame);
  document.getElementById('btnMenuFromPause').addEventListener('click', returnToMenu);
  document.getElementById('btnMenuFromOver').addEventListener('click', returnToMenu);

  window.addEventListener('keydown', e => {
    if (listeningForKey) {
      e.preventDefault();
      jumpKey = e.code;
      localStorage.setItem(KEYS.keybind, jumpKey);
      btnRebind.textContent = formatKey(jumpKey);
      hintKey.textContent = formatKey(jumpKey);
      listeningForKey = false;
      return;
    }
    if (e.code === jumpKey) {
      e.preventDefault();
      jump();
    } else if (e.code === 'Escape') {
      if (state === 'playing') pauseGame();
      else if (state === 'paused') resumeGame();
    }
  });

  canvas.addEventListener('pointerdown', e => {
    e.preventDefault();
    jump();
  });

  function update(dt) {
    if (state !== 'playing') return;

    const speed = (baseSpeed + Math.min(240, distance * 0.012)) * speedMultiplier;
    const dx = speed * dt;
    distance += dx;
    score += dt * 26 * speedMultiplier;
    gridOffset = (gridOffset + dx * 0.35) % 72;
    hudScore.textContent = Math.floor(score);

    player.vy += player.gravity * dt;
    player.y += player.vy * dt;

    if (player.y + player.size >= groundY) {
      player.y = groundY - player.size;
      player.vy = 0;
      player.onGround = true;
      player.rot = Math.round(player.rot / (Math.PI / 2)) * (Math.PI / 2);
    } else {
      player.onGround = false;
      player.rot += dt * 8.4;
    }

    if (fxEnabled) trail.push({ x: player.x, y: player.y + player.size / 2, life: 0.2 });

    while (spawnCursor < width + 420) spawnVerifiedChunk();
    spawnCursor -= dx;

    for (let i = obstacles.length - 1; i >= 0; i--) {
      const ob = obstacles[i];
      ob.x -= dx;

      if (ob.type === 'spike') {
        const pad = 7;
        if (
          player.x + player.size - pad > ob.x + pad &&
          player.x + pad < ob.x + ob.w - pad &&
          player.y + player.size - pad > ob.y + pad &&
          player.y + pad < ob.y + ob.h
        ) {
          crash();
          return;
        }
      } else if (ob.type === 'pad') {
        if (
          player.x + player.size > ob.x &&
          player.x < ob.x + ob.w &&
          player.y + player.size >= ob.y &&
          player.y + player.size <= ob.y + ob.h + 18
        ) {
          player.vy = player.jumpForce * 1.28;
          player.onGround = false;
          playJumpSfx();
          if (fxEnabled) spawnBurst(ob.x + ob.w / 2, ob.y, 12);
        }
      } else if (ob.type === 'block') {
        if (
          player.x + player.size > ob.x &&
          player.x < ob.x + ob.w &&
          player.y + player.size > ob.y &&
          player.y < ob.y + ob.h
        ) {
          if (player.vy >= 0 && player.y + player.size - player.vy * dt <= ob.y + 15) {
            player.y = ob.y - player.size;
            player.vy = 0;
            player.onGround = true;
          } else {
            crash();
            return;
          }
        }
      } else if (ob.type === 'orb' && !ob.collected) {
        const d = Math.hypot(player.x + player.size / 2 - ob.x, player.y + player.size / 2 - ob.y);
        if (d < player.size * 0.62 + ob.r) {
          ob.collected = true;
          score += 50;
          if (fxEnabled) spawnBurst(ob.x, ob.y, 10);
        }
      }

      if (ob.x < -180) obstacles.splice(i, 1);
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 920 * dt;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    for (let i = trail.length - 1; i >= 0; i--) {
      trail[i].x -= dx;
      trail[i].life -= dt;
      if (trail[i].life <= 0) trail.splice(i, 1);
    }

    if (shake > 0) shake = Math.max(0, shake - dt);
  }

  function draw() {
    ctx.save();
    if (shake > 0 && fxEnabled) {
      ctx.translate((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12);
    }

    if (customBgImg) {
      ctx.drawImage(customBgImg, 0, 0, width, height);
      ctx.fillStyle = 'rgba(7, 10, 16, 0.55)';
      ctx.fillRect(0, 0, width, height);
    } else {
      ctx.fillStyle = '#070a10';
      ctx.fillRect(0, 0, width, height);
      ctx.strokeStyle = hexToRgba(accentColor, 0.09);
      ctx.lineWidth = 1;
      for (let x = -gridOffset; x < width; x += 72) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, groundY); ctx.stroke();
      }
      for (let y = 0; y < groundY; y += 72) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke();
      }
    }

    ctx.fillStyle = '#05080e';
    ctx.fillRect(0, groundY, width, height - groundY);
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(0, groundY); ctx.lineTo(width, groundY); ctx.stroke();

    trail.forEach(t => {
      ctx.fillStyle = hexToRgba(accentColor, Math.max(0, t.life / 0.2) * 0.35);
      ctx.fillRect(t.x, t.y - 5, 12, 10);
    });

    obstacles.forEach(ob => {
      if (ob.type === 'spike') {
        ctx.fillStyle = '#ff4766';
        ctx.beginPath();
        ctx.moveTo(ob.x, ob.y + ob.h);
        ctx.lineTo(ob.x + ob.w / 2, ob.y);
        ctx.lineTo(ob.x + ob.w, ob.y + ob.h);
        ctx.closePath();
        ctx.fill();
      } else if (ob.type === 'pad') {
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(ob.x, ob.y, ob.w, ob.h);
      } else if (ob.type === 'block') {
        ctx.fillStyle = '#111827';
        ctx.strokeStyle = accentColor;
        ctx.lineWidth = 1.8;
        ctx.fillRect(ob.x, ob.y, ob.w, ob.h);
        ctx.strokeRect(ob.x, ob.y, ob.w, ob.h);
      } else if (ob.type === 'orb' && !ob.collected) {
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(ob.x, ob.y, ob.r, 0, Math.PI * 2);
        ctx.fill();
      }
    });

    ctx.save();
    ctx.translate(player.x + player.size / 2, player.y + player.size / 2);
    ctx.rotate(player.rot);
    ctx.fillStyle = accentColor;
    ctx.fillRect(-player.size / 2, -player.size / 2, player.size, player.size);
    ctx.fillStyle = '#070a10';
    ctx.fillRect(-player.size / 4, -player.size / 4, player.size / 2, player.size / 2);
    ctx.restore();

    particles.forEach(p => {
      ctx.fillStyle = hexToRgba(accentColor, Math.max(0, p.life / p.maxLife));
      ctx.fillRect(p.x, p.y, p.size, p.size);
    });

    ctx.restore();
  }

  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
