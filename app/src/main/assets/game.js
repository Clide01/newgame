(function () {
  'use strict';

  // ---------- Canvas setup ----------
  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');
  var DPR = Math.max(1, Math.min(window.devicePixelRatio || 1, 2.5));
  var W = 0, H = 0;

  function resize() {
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.floor(W * DPR);
    canvas.height = Math.floor(H * DPR);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  window.addEventListener('resize', resize);
  resize();

  // ---------- Persisted best score ----------
  var BEST_KEY = 'parolStackBest';
  var best = 0;
  try { best = parseInt(localStorage.getItem(BEST_KEY) || '0', 10) || 0; } catch (e) { best = 0; }

  // ---------- Palettes (festive parol colors), cycle every 6 blocks ----------
  var PALETTES = [
    { block: '#ff5a5f', edge: '#c92f36', glow: 'rgba(255,90,95,0.45)' },   // red
    { block: '#ffb23e', edge: '#d1791a', glow: 'rgba(255,178,62,0.45)' },  // gold/orange
    { block: '#3ddc97', edge: '#1f9e6b', glow: 'rgba(61,220,151,0.45)' },  // green
    { block: '#4fa6ff', edge: '#2470c9', glow: 'rgba(79,166,255,0.45)' },  // blue
    { block: '#d56bff', edge: '#9a37c9', glow: 'rgba(213,107,255,0.45)' } // violet
  ];

  // ---------- Starfield background ----------
  var stars = [];
  for (var i = 0; i < 70; i++) {
    stars.push({
      x: Math.random(),
      y: Math.random(),
      r: Math.random() * 1.6 + 0.4,
      phase: Math.random() * Math.PI * 2,
      speed: 0.5 + Math.random() * 1.2
    });
  }

  // ---------- Game constants ----------
  var BLOCK_H = 46;          // visual height of a stacked block
  var BASE_WIDTH = 0;        // set relative to screen width
  var PERFECT_TOLERANCE = 6; // px offset considered a "perfect" placement
  var MOVE_SPEED_BASE = 2.4;
  var MOVE_SPEED_GAIN = 0.045;
  var MAX_MOVE_SPEED = 7.5;

  // ---------- State ----------
  var state = 'start'; // 'start' | 'playing' | 'gameover'
  var stack = [];       // placed blocks: {x, width, paletteIdx}
  var moving = null;    // current moving block: {x, width, dir, speed, paletteIdx, y}
  var score = 0;
  var camY = 0;          // camera vertical offset (scroll up as tower grows)
  var debris = [];       // falling off-cut pieces: {x,y,w,h,vx,vy,rot,vr,color}
  var particles = [];    // perfect-placement burst particles
  var shakeT = 0;

  function paletteFor(idx) { return PALETTES[idx % PALETTES.length]; }

  function resetGame() {
    stack = [];
    debris = [];
    particles = [];
    score = 0;
    camY = 0;
    shakeT = 0;
    BASE_WIDTH = Math.min(W * 0.62, 260);
    var baseX = W / 2 - BASE_WIDTH / 2;
    stack.push({ x: baseX, width: BASE_WIDTH, paletteIdx: 0 });
    spawnMoving(stack[0]);
    document.getElementById('scoreTop').textContent = '0';
  }

  function spawnMoving(prev) {
    var speed = Math.min(MAX_MOVE_SPEED, MOVE_SPEED_BASE + score * MOVE_SPEED_GAIN);
    var fromLeft = Math.random() < 0.5;
    moving = {
      x: fromLeft ? -prev.width : W,
      width: prev.width,
      dir: fromLeft ? 1 : -1,
      speed: speed,
      paletteIdx: (stack.length) % PALETTES.length,
      y: stack.length * BLOCK_H
    };
  }

  function stackTopScreenY() {
    // y (world) of the top of the stack, before camera offset
    return (stack.length) * BLOCK_H;
  }

  function updateCamera() {
    // Keep the newest block within the upper-middle band of the screen.
    var topWorldY = stackTopScreenY();
    var targetCamY = Math.max(0, topWorldY - H * 0.42);
    camY += (targetCamY - camY) * 0.14;
  }

  // ---------- Input ----------
  function onTap() {
    if (state === 'start') {
      startGame();
      return;
    }
    if (state === 'gameover') {
      startGame();
      return;
    }
    if (state === 'playing') {
      placeBlock();
    }
  }

  function startGame() {
    document.getElementById('startScreen').classList.add('hidden');
    document.getElementById('overScreen').classList.add('hidden');
    state = 'playing';
    resetGame();
  }

  function placeBlock() {
    var prev = stack[stack.length - 1];
    var curLeft = moving.x, curRight = moving.x + moving.width;
    var prevLeft = prev.x, prevRight = prev.x + prev.width;

    var overlapLeft = Math.max(curLeft, prevLeft);
    var overlapRight = Math.min(curRight, prevRight);
    var overlapW = overlapRight - overlapLeft;

    if (overlapW <= 2) {
      // total miss -> whole block becomes debris, game over
      spawnDebris(moving.x, moving.y, moving.width, BLOCK_H, paletteFor(moving.paletteIdx), moving.dir * moving.speed);
      endGame();
      return;
    }

    var offset = Math.abs(curLeft - prevLeft) + Math.abs(curRight - prevRight);
    var isPerfect = offset <= PERFECT_TOLERANCE;

    var placed;
    if (isPerfect) {
      placed = { x: prevLeft, width: prev.width, paletteIdx: moving.paletteIdx };
      spawnPerfectBurst(prevLeft + prev.width / 2, moving.y);
      flashScreen();
      score += 2;
    } else {
      placed = { x: overlapLeft, width: overlapW, paletteIdx: moving.paletteIdx };
      // leftover chunks fall away
      var leftCutW = overlapLeft - curLeft;
      if (leftCutW > 1) {
        spawnDebris(curLeft, moving.y, leftCutW, BLOCK_H, paletteFor(moving.paletteIdx), -2.5 - Math.random() * 1.5);
      }
      var rightCutW = curRight - overlapRight;
      if (rightCutW > 1) {
        spawnDebris(overlapRight, moving.y, rightCutW, BLOCK_H, paletteFor(moving.paletteIdx), 2.5 + Math.random() * 1.5);
      }
      score += 1;
    }

    stack.push(placed);
    document.getElementById('scoreTop').textContent = String(score);
    shakeT = 6;
    spawnMoving(placed);
  }

  function spawnDebris(x, y, w, h, palette, vx) {
    debris.push({ x: x, y: y, w: w, h: h, vx: vx, vy: -3, rot: 0, vr: (Math.random() - 0.5) * 0.3, color: palette.block, edge: palette.edge, life: 90 });
  }

  function spawnPerfectBurst(cx, cy) {
    for (var i = 0; i < 18; i++) {
      var ang = Math.random() * Math.PI * 2;
      var spd = 2 + Math.random() * 3.5;
      particles.push({
        x: cx, y: cy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 1.5,
        life: 40 + Math.random() * 20,
        maxLife: 60,
        color: Math.random() < 0.5 ? '#fff2c2' : '#ffd35a'
      });
    }
  }

  function flashScreen() {
    var el = document.getElementById('perfectFlash');
    el.classList.remove('flash');
    void el.offsetWidth;
    el.classList.add('flash');
  }

  function endGame() {
    state = 'gameover';
    if (score > best) {
      best = score;
      try { localStorage.setItem(BEST_KEY, String(best)); } catch (e) {}
    }
    document.getElementById('finalScore').textContent = String(score);
    document.getElementById('bestScore').textContent = String(best);
    setTimeout(function () {
      document.getElementById('overScreen').classList.remove('hidden');
    }, 420);
  }

  canvas.addEventListener('pointerdown', function (e) {
    e.preventDefault();
    onTap();
  }, { passive: false });

  document.getElementById('startBtn').addEventListener('pointerdown', function (e) {
    e.preventDefault(); e.stopPropagation(); startGame();
  });
  document.getElementById('retryBtn').addEventListener('pointerdown', function (e) {
    e.preventDefault(); e.stopPropagation(); startGame();
  });

  document.getElementById('bestStart').textContent = String(best);

  // ---------- Drawing ----------
  function drawBackground(t) {
    var grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#0a0e2e');
    grad.addColorStop(1, '#161a4a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    for (var i = 0; i < stars.length; i++) {
      var s = stars[i];
      var tw = 0.5 + 0.5 * Math.sin(t * 0.001 * s.speed + s.phase);
      ctx.globalAlpha = 0.25 + tw * 0.6;
      ctx.fillStyle = '#ffe9b8';
      ctx.beginPath();
      ctx.arc(s.x * W, s.y * H * 0.7, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawLanternBlock(x, y, w, h, palette) {
    // y is world-space top (before camera shift); caller passes already-shifted screen y
    var r = Math.min(10, h / 4);

    // glow
    ctx.save();
    ctx.shadowColor = palette.glow;
    ctx.shadowBlur = 18;

    // body
    ctx.fillStyle = palette.block;
    roundRect(x, y, w, h, r);
    ctx.fill();
    ctx.restore();

    // edge highlight
    ctx.strokeStyle = palette.edge;
    ctx.lineWidth = 2;
    roundRect(x, y, w, h, r);
    ctx.stroke();

    // parol diamond facet lines (simple criss-cross motif)
    if (w > 18) {
      ctx.save();
      ctx.globalAlpha = 0.35;
      ctx.strokeStyle = '#fff8e0';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x + w * 0.5, y + 2);
      ctx.lineTo(x + 2, y + h - 2);
      ctx.moveTo(x + w * 0.5, y + 2);
      ctx.lineTo(x + w - 2, y + h - 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.arcTo(x + w, y, x + w, y + r, r);
    ctx.lineTo(x + w, y + h - r);
    ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    ctx.lineTo(x + r, y + h);
    ctx.arcTo(x, y + h, x, y + h - r, r);
    ctx.lineTo(x, y + r);
    ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
  }

  function drawStack() {
    for (var i = 0; i < stack.length; i++) {
      var b = stack[i];
      var worldY = i * BLOCK_H;
      var screenY = H - (worldY - camY) - BLOCK_H;
      if (screenY < -BLOCK_H || screenY > H + BLOCK_H) continue;
      drawLanternBlock(b.x, screenY, b.width, BLOCK_H, paletteFor(b.paletteIdx));
    }
  }

  function drawMoving() {
    if (!moving || state !== 'playing') return;
    var worldY = moving.y;
    var screenY = H - (worldY - camY) - BLOCK_H;
    drawLanternBlock(moving.x, screenY, moving.width, BLOCK_H, paletteFor(moving.paletteIdx));
  }

  function drawDebris() {
    for (var i = debris.length - 1; i >= 0; i--) {
      var d = debris[i];
      d.x += d.vx;
      d.vy += 0.35;
      d.fallAccum = (d.fallAccum || 0) + d.vy;
      d.rot += d.vr;
      d.life--;

      var baseScreenY = H - (d.y - camY) - BLOCK_H;
      var sy = baseScreenY + d.fallAccum;

      ctx.save();
      ctx.globalAlpha = Math.max(0, d.life / 90);
      ctx.translate(d.x + d.w / 2, sy + d.h / 2);
      ctx.rotate(d.rot);
      ctx.fillStyle = d.color;
      ctx.fillRect(-d.w / 2, -d.h / 2, d.w, d.h);
      ctx.strokeStyle = d.edge;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-d.w / 2, -d.h / 2, d.w, d.h);
      ctx.restore();

      if (d.life <= 0 || sy > H + 100) debris.splice(i, 1);
    }
  }

  function drawParticles() {
    for (var i = particles.length - 1; i >= 0; i--) {
      var p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.12;
      p.life--;
      var screenY = H - (p.y - camY) - BLOCK_H / 2;
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, screenY, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      if (p.life <= 0) particles.splice(i, 1);
    }
  }

  function updateMoving() {
    if (!moving || state !== 'playing') return;
    moving.x += moving.dir * moving.speed;
    var leftBound = -moving.width * 0.15;
    var rightBound = W - moving.width * 0.85;
    if (moving.x < leftBound) { moving.x = leftBound; moving.dir = 1; }
    if (moving.x > rightBound) { moving.x = rightBound; moving.dir = -1; }
  }

  // ---------- Main loop ----------
  var lastT = 0;
  function loop(t) {
    requestAnimationFrame(loop);
    var shakeX = 0, shakeY = 0;
    if (shakeT > 0) {
      shakeT--;
      shakeX = (Math.random() - 0.5) * shakeT * 0.7;
      shakeY = (Math.random() - 0.5) * shakeT * 0.7;
    }

    ctx.save();
    ctx.translate(shakeX, shakeY);

    drawBackground(t);

    if (state === 'playing') {
      updateCamera();
      updateMoving();
    }

    drawStack();
    drawMoving();
    drawDebris();
    drawParticles();

    ctx.restore();
  }

  resetGame();
  requestAnimationFrame(loop);
})();
