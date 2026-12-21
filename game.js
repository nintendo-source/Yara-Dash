(() => {
  const MAX_MP3_BYTES = 200 * 1024 * 1024; // 200 MB
  const STORAGE_KEYS = {
    user: 'yaradash_user',
    color: 'yaradash_color',
    keybind: 'yaradash_keybind',
    fx: 'yaradash_fx',
    leaderboard: 'yaradash_leaderboard',
  };

  // DOM Elements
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

  // Audio State
  let audioCtx = null;
  let muted = false;
  let customMusicAudio = null;
  let customJumpUrl = null;

  // Background Image
  let customBgImg = null;

  // Settings & Persistence
  let playerName = localStorage.getItem(STORAGE_KEYS.user) || 'Guest';
  let accentColor = localStorage.getItem(STORAGE_KEYS.color) || '#00f5d4';
  let jumpKey = localStorage.getItem(STORAGE_KEYS.keybind) || 'Space';
  let fxEnabled = localStorage.getItem(STORAGE_KEYS.fx) !== 'false';
  let speedMultiplier = 1;
  let listeningForKey = false;
  let lastTop10EntryIndex = -1;

  // Default Leaderboard
  const defaultLeaderboard = [
    { name: 'DashMaster', score: 1200, quote: 'Feel the beat, beat the spikes!' },
    { name: 'NeonPulse', score: 950, quote: 'One more try... always.' },
    { name: 'CubeQueen', score: 780, quote: 'Gravity is just a suggestion.' },
  ];

  let leaderboard = loadLeaderboard();

  function loadLeaderboard() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.leaderboard));
      if (Array.isArray(saved) && saved.length) return saved;
    } catch {}
    return [...defaultLeaderboard];
  }

  function saveLeaderboard() {
    leaderboard.sort((a, b) => b.score - a.score);
    leaderboard = leaderboard.slice(0, 10);
    localStorage.setItem(STORAGE_KEYS.leaderboard, JSON.stringify(leaderboard));
    renderLeaderboard();
  }

  function renderLeaderboard() {
    const container = document.getElementById('leaderboardList');
    container.innerHTML = '';
    leaderboard.forEach((entry, idx) => {
      const row = document.createElement('div');
      row.className = 'lb-item';
      row.innerHTML = `
        <div class="lb-left">
          <span class="lb-rank">#${idx + 1}</span>
          <div>
            <div class="lb-name">${escapeHtml(entry.name)}</div>
            <div class="lb-quote">${entry.quote ? `"${escapeHtml(entry.quote)}"` : 'No quote yet'}</div>
          </div>
        </div>
        <span class="lb-score">${entry.score}</span>
      `;
      container.appendChild(row);
    });
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, s => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[s]));
  }

  function applyTheme(color) {
    accentColor = color;
    themeColorInput.value = color;
    document.documentElement.style.setProperty('--accent', color);
    document.documentElement.style.setProperty('--accent-glow', hexToRgba(color, 0.45));
    localStorage.setItem(STORAGE_KEYS.color, color);
  }

  function hexToRgba(hex, alpha) {
    const c = hex.replace('#', '');
    const r = parseInt(c.substring(0, 2), 16) || 0;
    const g = parseInt(c.substring(2, 4), 16) || 245;
    const b = parseInt(c.substring(4, 6), 16) || 212;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function formatKey(code) {
    if (code === 'Space') return 'Space';
    if (code.startsWith('Key')) return code.slice(3);
    return code;
  }

  // Init UI Values
  usernameInput.value = playerName;
  hudUser.textContent = playerName;
  applyTheme(accentColor);
  btnRebind.textContent = formatKey(jumpKey);
  hintKey.textContent = formatKey(jumpKey);
  chkFx.checked = fxEnabled;
  renderLeaderboard();

  // Tabs
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
    });
  });

  // Difficulty Selection
  document.querySelectorAll('.mode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
      speedMultiplier = parseFloat(btn.dataset.diff);
    });
  });

  // Username Save
  usernameInput.addEventListener('input', () => {
    playerName = usernameInput.value.trim() || 'Guest';
    hudUser.textContent = playerName;
    localStorage.setItem(STORAGE_KEYS.user, playerName);
  });

  // Theme Color
  themeColorInput.addEventListener('input', e => applyTheme(e.target.value));
  document.querySelectorAll('.swatch').forEach(sw => {
    sw.addEventListener('click', () => applyTheme(sw.dataset.color));
  });

  // Custom Background Upload
  document.getElementById('bgUpload').addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    if (customBgImg && customBgImg._objectUrl) {
      URL.revokeObjectURL(customBgImg._objectUrl);
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img._objectUrl = url;
    img.onload = () => { customBgImg = img; };
    img.src = url;
  });

  document.getElementById('btnClearBg').addEventListener('click', () => {
    if (customBgImg && customBgImg._objectUrl) {
      URL.revokeObjectURL(customBgImg._objectUrl);
    }
    customBgImg = null;
    document.getElementById('bgUpload').value = '';
  });

  // Custom Music Upload (MP3 < 200MB)
  document.getElementById('musicUpload').addEventListener('change', e => {
    const file = e.target.files[0];
    const status = document.getElementById('musicStatus');
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.mp3') && file.type !== 'audio/mpeg') {
      status.textContent = 'Please select a valid MP3 file.';
      return;
    }
    if (file.size >= MAX_MP3_BYTES) {
      status.textContent = 'File must be under 200MB!';
      return;
    }
    if (customMusicAudio) {
      customMusicAudio.pause();
      URL.revokeObjectURL(customMusicAudio.src);
    }
    const url = URL.createObjectURL(file);
    customMusicAudio = new Audio(url);
    customMusicAudio.loop = true;
    customMusicAudio.volume = 0.55;
    status.textContent = `Loaded: ${file.name} (${(file.size / 1024 / 1024).toFixed(1)} MB)`;
  });

  // Custom Jump SFX Upload (MP3 < 200MB)
  document.getElementById('sfxUpload').addEventListener('change', e => {
    const file = e.target.files[0];
    const status = document.getElementById('sfxStatus');
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.mp3') && file.type !== 'audio/mpeg') {
      status.textContent = 'Please select a valid MP3 file.';
      return;
    }
    if (file.size >= MAX_MP3_BYTES) {
      status.textContent = 'File must be under 200MB!';
      return;
    }
    if (customJumpUrl) URL.revokeObjectURL(customJumpUrl);
    customJumpUrl = URL.createObjectURL(file);
    status.textContent = `Loaded: ${file.name}`;
  });

  // Keybind Rebind
  btnRebind.addEventListener('click', () => {
    listeningForKey = true;
    btnRebind.textContent = 'Press any key...';
  });

  // FX Toggle
  chkFx.addEventListener('change', () => {
    fxEnabled = chkFx.checked;
    localStorage.setItem(STORAGE_KEYS.fx, fxEnabled);
  });

  // Reset Leaderboard
  document.getElementById('btnResetLb').addEventListener('click', () => {
    leaderboard = [...defaultLeaderboard];
    saveLeaderboard();
  });

  // Mute Button
  document.getElementById('btnMute').addEventListener('click', e => {
    muted = !muted;
    e.target.textContent = muted ? '🔇' : '🔊';
    if (customMusicAudio) {
      if (muted) {
        customMusicAudio.pause();
      } else if (state === 'playing') {
        customMusicAudio.play().catch(() => {});
      }
    }
  });

  // Audio Helpers
  function ensureAudioCtx() {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }

  function playJumpSound() {
    if (muted) return;
    if (customJumpUrl) {
      const a = new Audio(customJumpUrl);
      a.volume = 0.7;
      a.play().catch(() => {});
      return;
    }
    ensureAudioCtx();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(240, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(520, audioCtx.currentTime + 0.1);
    gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.12);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.12);
  }

  function playCrashSound() {
    if (muted) return;
    ensureAudioCtx();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(35, audioCtx.currentTime + 0.25);
    gain.gain.setValueAtTime(0.22, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.28);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.28);
  }

  // Game Engine
  let width = 0, height = 0, groundY = 0;
  function resize() {
    width = canvas.width = window.innerWidth;
    height = canvas.height = window.innerHeight;
    groundY = Math.floor(height * 0.78);
  }
  window.addEventListener('resize', resize);
  resize();

  let state = 'menu'; // menu | playing | paused | gameover
  let score = 0;
  let distance = 0;
  let baseSpeed = 460;
  let shakeTime = 0;
  let bgOffset = 0;
  let nextSpawnX = 0;
  let obstacles = [];
  let particles = [];
  let trail = [];

  const player = {
    x: 140,
    y: 0,
    size: 40,
    vy: 0,
    rot: 0,
    onGround: false,
    gravity: 2450,
    jumpForce: -830,
  };

  function resetGame() {
    score = 0;
    distance = 0;
    obstacles = [];
    particles = [];
    trail = [];
    shakeTime = 0;
    player.x = Math.min(180, width * 0.22);
    player.y = groundY - player.size;
    player.vy = 0;
    player.rot = 0;
    player.onGround = true;
    nextSpawnX = width + 220;
    hudScore.textContent = '0';
    hudBest.textContent = leaderboard[0]?.score || 0;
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
    if (state !== 'playing') return;
    if (player.onGround) {
      player.vy = player.jumpForce;
      player.onGround = false;
      playJumpSound();
      if (fxEnabled) spawnBurst(player.x + player.size / 2, player.y + player.size, 8);
    }
  }

  function spawnBurst(x, y, count) {
    for (let i = 0; i < count; i++) {
      particles.push({
        x, y,
        vx: (Math.random() - 0.5) * 340,
        vy: -Math.random() * 320,
        size: 3 + Math.random() * 5,
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.6,
      });
    }
  }

  function spawnPattern() {
    const r = Math.random();
    const x = nextSpawnX;

    if (r < 0.30) {
      obstacles.push({ type: 'spike', x, y: groundY - 38, w: 36, h: 38 });
      nextSpawnX += 260 + Math.random() * 140;
    } else if (r < 0.55) {
      obstacles.push({ type: 'spike', x, y: groundY - 38, w: 34, h: 38 });
      obstacles.push({ type: 'spike', x: x + 34, y: groundY - 38, w: 34, h: 38 });
      nextSpawnX += 330 + Math.random() * 160;
    } else if (r < 0.78) {
      obstacles.push({ type: 'pad', x, y: groundY - 12, w: 46, h: 12 });
      obstacles.push({ type: 'block', x: x + 150, y: groundY - 110, w: 120, h: 28 });
      obstacles.push({ type: 'orb', x: x + 210, y: groundY - 155, r: 12, collected: false });
      nextSpawnX += 390 + Math.random() * 140;
    } else {
      obstacles.push({ type: 'block', x, y: groundY - 46, w: 72, h: 46 });
      obstacles.push({ type: 'orb', x: x + 36, y: groundY - 96, r: 12, collected: false });
      nextSpawnX += 300 + Math.random() * 140;
    }
  }

  function crash() {
    state = 'gameover';
    playCrashSound();
    if (customMusicAudio) customMusicAudio.pause();
    if (fxEnabled) {
      shakeTime = 0.28;
      spawnBurst(player.x + player.size / 2, player.y + player.size / 2, 26);
    }

    const finalScore = Math.floor(score);
    finalScoreEl.textContent = finalScore;
    quoteBox.classList.add('hidden');
    lastTop10EntryIndex = -1;

    const qualifies = leaderboard.length < 10 || finalScore > leaderboard[leaderboard.length - 1].score;
    if (finalScore > 0 && qualifies) {
      const entry = { name: playerName, score: finalScore, quote: '' };
      leaderboard.push(entry);
      saveLeaderboard();
      lastTop10EntryIndex = leaderboard.indexOf(entry);
      quoteInput.value = '';
      quoteBox.classList.remove('hidden');
    }

    hudBest.textContent = leaderboard[0]?.score || finalScore;
    gameOverOverlay.classList.remove('hidden');
  }

  document.getElementById('btnSaveQuote').addEventListener('click', () => {
    if (lastTop10EntryIndex >= 0 && leaderboard[lastTop10EntryIndex]) {
      leaderboard[lastTop10EntryIndex].quote = quoteInput.value.trim();
      saveLeaderboard();
      quoteBox.classList.add('hidden');
    }
  });

  // Buttons
  document.getElementById('btnStart').addEventListener('click', startGame);
  document.getElementById('btnPause').addEventListener('click', pauseGame);
  document.getElementById('btnResume').addEventListener('click', resumeGame);
  document.getElementById('btnRetry').addEventListener('click', startGame);
  document.getElementById('btnMenuFromPause').addEventListener('click', returnToMenu);
  document.getElementById('btnMenuFromOver').addEventListener('click', returnToMenu);

  // Controls (PC + Mobile/Tablet)
  window.addEventListener('keydown', e => {
    if (listeningForKey) {
      e.preventDefault();
      jumpKey = e.code;
      localStorage.setItem(STORAGE_KEYS.keybind, jumpKey);
      btnRebind.textContent = formatKey(jumpKey);
      hintKey.textContent = formatKey(jumpKey);
      listeningForKey = false;
      return;
    }
    if (e.code === jumpKey) {
      e.preventDefault();
      if (state === 'playing') jump();
    } else if (e.code === 'Escape') {
      if (state === 'playing') pauseGame();
      else if (state === 'paused') resumeGame();
    }
  });

  canvas.addEventListener('pointerdown', e => {
    e.preventDefault();
    if (state === 'playing') jump();
  });

  // Update Loop
  function update(dt) {
    if (state !== 'playing') return;

    const currentSpeed = (baseSpeed + Math.min(260, distance * 0.015)) * speedMultiplier;
    const dx = currentSpeed * dt;
    distance += dx;
    score += dt * 25 * speedMultiplier;
    bgOffset = (bgOffset + dx * 0.3) % 80;
    hudScore.textContent = Math.floor(score);

    // Player Physics
    player.vy += player.gravity * dt;
    player.y += player.vy * dt;

    if (player.y + player.size >= groundY) {
      player.y = groundY - player.size;
      player.vy = 0;
      player.onGround = true;
      player.rot = Math.round(player.rot / (Math.PI / 2)) * (Math.PI / 2);
    } else {
      player.onGround = false;
      player.rot += dt * 8.5;
    }

    // Trail
    if (fxEnabled) {
      trail.push({ x: player.x, y: player.y + player.size / 2, life: 0.22 });
    }

    // Spawn Obstacles
    while (nextSpawnX < width + 450) spawnPattern();
    nextSpawnX -= dx;

    // Move & Collide Obstacles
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
          playJumpSound();
          if (fxEnabled) spawnBurst(ob.x + ob.w / 2, ob.y, 12);
        }
      } else if (ob.type === 'block') {
        if (
          player.x + player.size > ob.x &&
          player.x < ob.x + ob.w &&
          player.y + player.size > ob.y &&
          player.y < ob.y + ob.h
        ) {
          if (player.vy >= 0 && player.y + player.size - player.vy * dt <= ob.y + 14) {
            player.y = ob.y - player.size;
            player.vy = 0;
            player.onGround = true;
          } else {
            crash();
            return;
          }
        }
      } else if (ob.type === 'orb' && !ob.collected) {
        const cx = player.x + player.size / 2;
        const cy = player.y + player.size / 2;
        const dist = Math.hypot(cx - ob.x, cy - ob.y);
        if (dist < player.size * 0.6 + ob.r) {
          ob.collected = true;
          score += 50;
          if (fxEnabled) spawnBurst(ob.x, ob.y, 10);
        }
      }

      if (ob.x < -160) obstacles.splice(i, 1);
    }

    // Update Particles & Trail
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 900 * dt;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }
    for (let i = trail.length - 1; i >= 0; i--) {
      trail[i].x -= dx;
      trail[i].life -= dt;
      if (trail[i].life <= 0) trail.splice(i, 1);
    }
    if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);
  }

  // Render Loop
  function draw() {
    ctx.save();
    if (shakeTime > 0 && fxEnabled) {
      ctx.translate((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14);
    }

    // Background
    if (customBgImg) {
      ctx.drawImage(customBgImg, 0, 0, width, height);
      ctx.fillStyle = 'rgba(8, 12, 22, 0.45)';
      ctx.fillRect(0, 0, width, height);
    } else {
      const grad = ctx.createLinearGradient(0, 0, 0, height);
      grad.addColorStop(0, '#090d18');
      grad.addColorStop(1, '#121a2e');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      ctx.strokeStyle = hexToRgba(accentColor, 0.11);
      ctx.lineWidth = 1;
      for (let x = -bgOffset; x < width; x += 80) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, groundY);
        ctx.stroke();
      }
      for (let y = 0; y < groundY; y += 80) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }
    }

    // Ground
    ctx.fillStyle = '#070a12';
    ctx.fillRect(0, groundY, width, height - groundY);
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 3;
    ctx.shadowColor = accentColor;
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.moveTo(0, groundY);
    ctx.lineTo(width, groundY);
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Trail
    trail.forEach(t => {
      const a = Math.max(0, t.life / 0.22);
      ctx.fillStyle = hexToRgba(accentColor, a * 0.4);
      ctx.fillRect(t.x, t.y - 6, 14, 12);
    });

    // Obstacles
    obstacles.forEach(ob => {
      if (ob.type === 'spike') {
        ctx.fillStyle = '#ff2e63';
        ctx.shadowColor = '#ff2e63';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.moveTo(ob.x, ob.y + ob.h);
        ctx.lineTo(ob.x + ob.w / 2, ob.y);
        ctx.lineTo(ob.x + ob.w, ob.y + ob.h);
        ctx.closePath();
        ctx.fill();
        ctx.shadowBlur = 0;
      } else if (ob.type === 'pad') {
        ctx.fillStyle = '#ffd166';
        ctx.shadowColor = '#ffd166';
        ctx.shadowBlur = 12;
        ctx.fillRect(ob.x, ob.y, ob.w, ob.h);
        ctx.shadowBlur = 0;
      } else if (ob.type === 'block') {
        ctx.fillStyle = '#18223a';
        ctx.strokeStyle = accentColor;
        ctx.lineWidth = 2;
        ctx.fillRect(ob.x, ob.y, ob.w, ob.h);
        ctx.strokeRect(ob.x, ob.y, ob.w, ob.h);
      } else if (ob.type === 'orb' && !ob.collected) {
        ctx.fillStyle = '#ffd166';
        ctx.shadowColor = '#ffd166';
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.arc(ob.x, ob.y, ob.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
      }
    });

    // Player Cube
    ctx.save();
    ctx.translate(player.x + player.size / 2, player.y + player.size / 2);
    ctx.rotate(player.rot);
    ctx.fillStyle = accentColor;
    ctx.shadowColor = accentColor;
    ctx.shadowBlur = 16;
    ctx.fillRect(-player.size / 2, -player.size / 2, player.size, player.size);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#071014';
    ctx.fillRect(-player.size / 4, -player.size / 4, player.size / 2, player.size / 2);
    ctx.restore();

    // Particles
    particles.forEach(p => {
      const a = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = hexToRgba(accentColor, a);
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
