// Golden Boot Derby — an original seven-a-side night derby.
// Canvas 2D only, no network, no libraries. Crimson (you) vs Royal Blue (CPU).
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const W = 1180, H = 800;
let viewScale = 1, viewX = 0, viewY = 0;
function fitCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  viewScale = Math.min(canvas.width / W, canvas.height / H);
  viewX = (canvas.width - W * viewScale) / 2;
  viewY = (canvas.height - H * viewScale) / 2;
}
window.addEventListener('resize', fitCanvas); fitCanvas();

// Pitch geometry inside the stage
const PITCH = { x: 70, y: 150, w: 1040, h: 560 };
const GOAL_W = 14, GOAL_H = 132;
const CENTRE = { x: PITCH.x + PITCH.w / 2, y: PITCH.y + PITCH.h / 2 };

const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');
const seedRaw = parseInt(params.get('seed') || '7', 10);
let rngState = (Number.isFinite(seedRaw) ? seedRaw : 7) * 2654435761 >>> 0;
function rand() { rngState ^= rngState << 13; rngState ^= rngState >>> 17; rngState ^= rngState << 5; rngState >>>= 0; return rngState / 4294967296; }
function jitter(amount) { return (rand() - 0.5) * 2 * amount; }

const MATCH_SECONDS = 150; // real seconds for a full 90 minute match
const keys = {};
let mouse = { x: CENTRE.x, y: CENTRE.y, down: false };
window.addEventListener('keydown', (e) => {
  keys[e.key.toLowerCase()] = true;
  if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(e.key.toLowerCase())) e.preventDefault();
  if (e.key.toLowerCase() === 'r' && state.phase === 'fulltime') resetMatch();
  if ((e.key === ' ' || e.key === 'Enter') && state.phase === 'ready') startPlay();
});
window.addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });
canvas.addEventListener('pointermove', (e) => {
  const r = canvas.getBoundingClientRect();
  const dpr = canvas.width / Math.max(1, r.width);
  mouse.x = ((e.clientX - r.left) * dpr - viewX) / viewScale;
  mouse.y = ((e.clientY - r.top) * dpr - viewY) / viewScale;
});
canvas.addEventListener('pointerdown', (e) => { mouse.down = true; if (state.phase === 'ready') startPlay(); });
window.addEventListener('pointerup', () => { mouse.down = false; });
canvas.addEventListener('click', () => { if (state.phase === 'ready') startPlay(); });

function formation(team) {
  // Returns home spots relative to attacking direction. Team 0 defends left.
  const dir = team === 0 ? 1 : -1;
  const base = team === 0 ? PITCH.x : PITCH.x + PITCH.w;
  const spots = [
    { x: base + dir * 28, y: CENTRE.y, role: 'gk' },
    { x: base + dir * 170, y: PITCH.y + 130, role: 'df' },
    { x: base + dir * 170, y: PITCH.y + 430, role: 'df' },
    { x: base + dir * 330, y: PITCH.y + 95, role: 'mf' },
    { x: base + dir * 350, y: CENTRE.y, role: 'mf' },
    { x: base + dir * 330, y: PITCH.y + 465, role: 'mf' },
    { x: base + dir * 470, y: CENTRE.y, role: 'fw' },
  ];
  return spots;
}
function makePlayer(team, idx, spot) {
  return {
    team, idx, role: spot.role, home: { ...spot },
    x: spot.x + jitter(6), y: spot.y + jitter(6),
    vx: 0, vy: 0, speed: spot.role === 'gk' ? 210 : (spot.role === 'fw' ? 255 : 238),
    face: team === 0 ? 0 : Math.PI,
  };
}
let players = [];
let ball = { x: CENTRE.x, y: CENTRE.y, vx: 0, vy: 0, owner: null };
let state = null;
function freshState() {
  return {
    phase: shotMode ? 'shot' : 'ready',
    score: [0, 0], clock: 0, lastScorer: '', lastTeam: -1,
    banner: 0, bannerText: '', message: 'Click or press Space to kick off',
    kickoffTeam: 0, restart: null, restartTimer: 0, startedAt: performance.now(),
  };
}
function placeKickoff(teamWithBall) {
  players = [];
  for (let t = 0; t < 2; t++) formation(t).forEach((s, i) => players.push(makePlayer(t, i, s)));
  ball.x = CENTRE.x; ball.y = CENTRE.y; ball.vx = 0; ball.vy = 0;
  const fw = players.find(p => p.team === teamWithBall && p.role === 'fw');
  if (fw) { fw.x = CENTRE.x - (teamWithBall === 0 ? 16 : -16); fw.y = CENTRE.y; ball.owner = fw; }
  else ball.owner = null;
}
function resetMatch() {
  state = freshState(); state.phase = 'ready';
  placeKickoff(0);
}
function startPlay() { if (state.phase === 'ready') { state.phase = 'play'; state.message = 'Match under way'; } }

function controlledPlayer() {
  if (!players.length) return null;
  const crimson = players.filter(p => p.team === 0 && p.role !== 'gk');
  if (ball.owner && ball.owner.team === 0) return ball.owner;
  let best = crimson[0], bd = Infinity;
  for (const p of crimson) { const d = (p.x - ball.x) ** 2 + (p.y - ball.y) ** 2; if (d < bd) { bd = d; best = p; } }
  return best;
}
function nearestOf(team, x, y, skipGk) {
  let best = null, bd = Infinity;
  for (const p of players) { if (p.team !== team) continue; if (skipGk && p.role === 'gk') continue; const d = (p.x - x) ** 2 + (p.y - y) ** 2; if (d < bd) { bd = d; best = p; } }
  return best;
}
function moveToward(p, tx, ty, dt, factor = 1) {
  const dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy);
  if (d < 3) return;
  const s = p.speed * factor;
  p.vx = dx / d * s; p.vy = dy / d * s;
  p.x += p.vx * dt; p.y += p.vy * dt; p.face = Math.atan2(dy, dx);
}
function clampToPitch(p) {
  p.x = Math.max(PITCH.x - 18, Math.min(PITCH.x + PITCH.w + 18, p.x));
  p.y = Math.max(PITCH.y - 12, Math.min(PITCH.y + PITCH.h + 12, p.y));
}
function shootBall(p, power) {
  const goalX = p.team === 0 ? PITCH.x + PITCH.w + GOAL_W : PITCH.x - GOAL_W;
  const goalY = CENTRE.y + jitter(38);
  const dx = goalX - ball.x, dy = goalY - ball.y, d = Math.hypot(dx, dy) || 1;
  ball.vx = dx / d * power; ball.vy = dy / d * power; ball.owner = null;
}
function passBall(p) {
  let best = null, bestScore = -Infinity;
  for (const mate of players) {
    if (mate.team !== p.team || mate === p) continue;
    const forward = p.team === 0 ? mate.x - p.x : p.x - mate.x;
    const score = forward - Math.abs(mate.y - p.y) * 0.35 - (mate.role === 'gk' ? 500 : 0);
    if (score > bestScore) { bestScore = score; best = mate; }
  }
  if (!best) return;
  const lead = 0.28;
  const tx = best.x + best.vx * lead, ty = best.y + best.vy * lead;
  const dx = tx - ball.x, dy = ty - ball.y, d = Math.hypot(dx, dy) || 1;
  const power = Math.min(560, 240 + d * 1.15);
  ball.vx = dx / d * power; ball.vy = dy / d * power; ball.owner = null; ball.intended = best;
}
let shootCooldown = 0, passCooldown = 0;

function aiFor(p, dt) {
  const isOwner = ball.owner === p;
  const attackX = p.team === 0 ? PITCH.x + PITCH.w : PITCH.x;
  if (p.role === 'gk') {
    const gx = p.team === 0 ? PITCH.x + 24 : PITCH.x + PITCH.w - 24;
    const gy = CENTRE.y + (ball.y - CENTRE.y) * 0.42;
    moveToward(p, gx, Math.max(PITCH.y + 70, Math.min(PITCH.y + PITCH.h - 70, gy)), dt, 0.9);
    if (isOwner) { passBall(p); }
    return;
  }
  if (isOwner) {
    // Carry toward goal, shoot in range, otherwise keep moving.
    moveToward(p, attackX, CENTRE.y + Math.sin(p.x * 0.02 + p.idx) * 55, dt, 0.96);
    const distGoal = Math.abs(attackX - p.x);
    if (p.team === 1) {
      if (distGoal < 230 && shootCooldown <= 0) { shootBall(p, 640); shootCooldown = 1.1; }
      else if (rand() < 0.006 && passCooldown <= 0) { passBall(p); passCooldown = 1.4; }
    }
    return;
  }
  const myBall = ball.owner && ball.owner.team === p.team;
  const loose = !ball.owner;
  if (!myBall && !loose) {
    // Defend: nearest two press the carrier, others return home shifted to ball.
    const pressers = players.filter(q => q.team === p.team && q.role !== 'gk')
      .sort((a, b) => ((a.x - ball.x) ** 2 + (a.y - ball.y) ** 2) - ((b.x - ball.x) ** 2 + (b.y - ball.y) ** 2)).slice(0, 2);
    if (pressers.includes(p)) moveToward(p, ball.x, ball.y, dt, 1.0);
    else moveToward(p, p.home.x + (ball.x - CENTRE.x) * 0.18, p.home.y + (ball.y - CENTRE.y) * 0.14, dt, 0.72);
    return;
  }
  if (loose) {
    const n = nearestOf(p.team, ball.x, ball.y, true);
    if (n === p) moveToward(p, ball.x, ball.y, dt, 1.0);
    else moveToward(p, p.home.x, p.home.y, dt, 0.6);
    return;
  }
  // Team has ball but I do not: make a supporting run.
  moveToward(p, p.home.x + (p.team === 0 ? 60 : -60), p.home.y, dt, 0.62);
}

function update(dt) {
  if (!state || state.phase !== 'play') return;
  state.clock += dt * (90 * 60 / MATCH_SECONDS) / 60; // clock stored in match minutes
  if (state.clock >= 90) { state.clock = 90; state.phase = 'fulltime'; state.message = 'Full time'; return; }
  shootCooldown -= dt; passCooldown -= dt;
  if (state.banner > 0) state.banner -= dt;
  if (state.restart) {
    state.restartTimer -= dt;
    if (state.restartTimer <= 0) { const r = state.restart; state.restart = null; executeRestart(r); }
  }
  const human = controlledPlayer();
  // Human movement
  let hx = 0, hy = 0;
  if (keys['w'] || keys['arrowup']) hy -= 1;
  if (keys['s'] || keys['arrowdown']) hy += 1;
  if (keys['a'] || keys['arrowleft']) hx -= 1;
  if (keys['d'] || keys['arrowright']) hx += 1;
  if (mouse.down && human) { const dx = mouse.x - human.x, dy = mouse.y - human.y; if (Math.hypot(dx, dy) > 12) { hx = dx; hy = dy; } }
  for (const p of players) {
    p.vx = 0; p.vy = 0;
    if (p === human) {
      const d = Math.hypot(hx, hy);
      if (d > 0.01) { p.x += hx / d * p.speed * dt; p.y += hy / d * p.speed * dt; p.face = Math.atan2(hy, hx); }
      if (ball.owner === p) {
        if ((keys[' ']) && shootCooldown <= 0) { shootBall(p, 680); shootCooldown = 1.0; }
        else if ((keys['x']) && passCooldown <= 0) { passBall(p); passCooldown = 0.9; }
      }
    } else {
      aiFor(p, dt);
    }
    clampToPitch(p);
  }
  // Ball physics
  if (ball.owner) {
    const o = ball.owner;
    ball.x = o.x + Math.cos(o.face) * 17; ball.y = o.y + Math.sin(o.face) * 17;
    ball.vx = 0; ball.vy = 0;
    // Tackling by pressure: an opponent staying very close can nick it.
    for (const foe of players) {
      if (foe.team === o.team || foe.role === 'gk') continue;
      if (Math.hypot(foe.x - o.x, foe.y - o.y) < 19 && rand() < 0.012) { ball.owner = foe; break; }
    }
  } else {
    ball.x += ball.vx * dt; ball.y += ball.vy * dt;
    ball.vx *= Math.pow(0.32, dt); ball.vy *= Math.pow(0.32, dt);
    if (Math.hypot(ball.vx, ball.vy) < 9) { ball.vx = 0; ball.vy = 0; }
    // Pick up
    for (const p of players) {
      if (Math.hypot(p.x - ball.x, p.y - ball.y) < 19) {
        const isGkSave = p.role === 'gk' && ((p.team === 0 && ball.vx < -160) || (p.team === 1 && ball.vx > 160));
        if (isGkSave && rand() < 0.82) {
          // Parry away from goal
          ball.vx = (p.team === 0 ? 1 : -1) * (180 + rand() * 160);
          ball.vy = (rand() - 0.5) * 360; ball.intended = null;
        } else { ball.owner = p; ball.intended = null; }
        break;
      }
    }
  }
  checkBoundaries();
  const mins = Math.floor(state.clock), secs = Math.floor((state.clock - mins) * 60);
  statusEl.textContent = `Crimson ${state.score[0]} Royal Blue ${state.score[1]}, ${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
function executeRestart(r) {
  if (r.type === 'kickoff') { placeKickoff(r.team); state.message = 'Kick off'; return; }
  if (r.type === 'goalkick') {
    const gk = players.find(p => p.team === r.team && p.role === 'gk');
    ball.x = r.team === 0 ? PITCH.x + 58 : PITCH.x + PITCH.w - 58; ball.y = CENTRE.y; ball.vx = 0; ball.vy = 0;
    if (gk) { gk.x = ball.x; gk.y = ball.y + 10; ball.owner = gk; }
    return;
  }
  if (r.type === 'throwin') {
    const taker = nearestOf(r.team, r.x, r.y, true);
    ball.x = r.x; ball.y = r.y; ball.vx = 0; ball.vy = 0;
    if (taker) { taker.x = r.x; taker.y = r.y; ball.owner = taker; }
  }
}
function checkBoundaries() {
  const inGoalY = Math.abs(ball.y - CENTRE.y) < GOAL_H / 2;
  if (ball.x < PITCH.x - GOAL_W && inGoalY) return goalScored(1);
  if (ball.x > PITCH.x + PITCH.w + GOAL_W && inGoalY) return goalScored(0);
  if (ball.y < PITCH.y || ball.y > PITCH.y + PITCH.h) {
    const sideY = ball.y < PITCH.y ? PITCH.y : PITCH.y + PITCH.h;
    const team = ball.owner ? 1 - ball.owner.team : (ball.vy > 0 ? 0 : 1);
    ball.y = sideY; ball.vx = 0; ball.vy = 0; ball.owner = null;
    state.restart = { type: 'throwin', team, x: Math.max(PITCH.x + 10, Math.min(PITCH.x + PITCH.w - 10, ball.x)), y: sideY };
    state.restartTimer = 0.45; state.message = 'Throw-in';
    return;
  }
  if ((ball.x < PITCH.x || ball.x > PITCH.x + PITCH.w) && !inGoalY) {
    const attacking = ball.x > PITCH.x + PITCH.w ? 0 : 1;
    const defending = 1 - attacking;
    ball.owner = null; ball.vx = 0; ball.vy = 0;
    state.restart = { type: 'goalkick', team: defending };
    state.restartTimer = 0.5; state.message = 'Goal kick';
  }
}
function goalScored(team) {
  state.score[team]++;
  state.lastTeam = team; state.lastScorer = team === 0 ? 'Crimson No. 9' : 'Royal Blue No. 9';
  state.banner = 2.6; state.bannerText = 'GOAL!';
  state.message = `Goal for ${team === 0 ? 'Crimson' : 'Royal Blue'}`;
  state.restart = { type: 'kickoff', team: 1 - team }; state.restartTimer = 2.2;
  ball.vx = 0; ball.vy = 0; ball.owner = null;
}

// ---------- Drawing ----------
function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function drawPitch() {
  // Surround
  ctx.fillStyle = '#131a15'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#18211a'; ctx.fillRect(0, 118, W, 620);
  // Hoardings text
  ctx.fillStyle = 'rgba(214,192,138,0.55)'; ctx.font = 'italic 17px Georgia, serif'; ctx.textAlign = 'center';
  ctx.fillText('EST. MMXXVI  ·  PLAYED IN THE RIGHT SPIRIT', CENTRE.x, 142);
  ctx.fillText('CRIMSON ATHLETIC  ·  ROYAL BLUE  ·  ONE BALL, TWO GOALS, NINETY MINUTES', CENTRE.x, 736);
  ctx.save(); ctx.translate(28, CENTRE.y); ctx.rotate(-Math.PI / 2); ctx.fillText('DERBY NIGHT', 0, 0); ctx.restore();
  ctx.save(); ctx.translate(W - 28, CENTRE.y); ctx.rotate(Math.PI / 2); ctx.fillText('DERBY NIGHT', 0, 0); ctx.restore();
  // Stripes
  const stripes = 12;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 ? '#1d6b38' : '#227a40';
    ctx.fillRect(PITCH.x + (PITCH.w / stripes) * i, PITCH.y, PITCH.w / stripes + 1, PITCH.h);
  }
  ctx.strokeStyle = '#e9e2cf'; ctx.lineWidth = 3; ctx.strokeRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);
  // Lines
  ctx.beginPath(); ctx.moveTo(CENTRE.x, PITCH.y); ctx.lineTo(CENTRE.x, PITCH.y + PITCH.h); ctx.stroke();
  ctx.beginPath(); ctx.arc(CENTRE.x, CENTRE.y, 68, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#e9e2cf'; ctx.beginPath(); ctx.arc(CENTRE.x, CENTRE.y, 4, 0, Math.PI * 2); ctx.fill();
  for (const side of [0, 1]) {
    const gx = side === 0 ? PITCH.x : PITCH.x + PITCH.w;
    const dir = side === 0 ? 1 : -1;
    ctx.strokeRect(Math.min(gx, gx + dir * 150), PITCH.y + 150, 150, 260);
    ctx.strokeRect(Math.min(gx, gx + dir * 62), PITCH.y + 205, 62, 150);
    ctx.beginPath(); ctx.arc(gx + dir * 108, CENTRE.y, 3, 0, Math.PI * 2); ctx.fill();
    // Goal frame + net
    const nx = side === 0 ? gx - GOAL_W : gx;
    ctx.fillStyle = 'rgba(240,240,235,0.28)'; ctx.fillRect(nx, CENTRE.y - GOAL_H / 2, GOAL_W, GOAL_H);
    ctx.strokeStyle = '#f4f1e6'; ctx.lineWidth = 4; ctx.strokeRect(nx, CENTRE.y - GOAL_H / 2, GOAL_W, GOAL_H);
    ctx.strokeStyle = '#e9e2cf'; ctx.lineWidth = 3;
  }
}
function drawScoreboard() {
  const bw = 520, bh = 86, bx = CENTRE.x - bw / 2, by = 16;
  ctx.fillStyle = '#0d120e'; roundRect(bx, by, bw, bh, 10); ctx.fill();
  ctx.strokeStyle = '#c9a227'; ctx.lineWidth = 2; roundRect(bx, by, bw, bh, 10); ctx.stroke();
  ctx.fillStyle = '#f2ead2'; ctx.font = '600 24px Georgia, serif'; ctx.textAlign = 'center';
  const mins = Math.floor(state.clock), secs = Math.floor((state.clock - mins) * 60);
  const clock = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  ctx.fillText('CRIMSON', bx + 105, by + 38);
  ctx.fillText('ROYAL BLUE', bx + 415, by + 38);
  ctx.font = '700 40px Georgia, serif'; ctx.fillStyle = '#ffffff';
  ctx.fillText(`${state.score[0]}  -  ${state.score[1]}`, CENTRE.x, by + 46);
  ctx.font = '700 22px Georgia, serif'; ctx.fillStyle = '#e8c84a';
  ctx.fillText(clock, CENTRE.x, by + 74);
  ctx.font = 'italic 15px Georgia, serif'; ctx.fillStyle = 'rgba(232,200,74,0.85)';
  ctx.fillText('Golden Boot Derby', CENTRE.x, 122);
  // Team colour chips
  ctx.fillStyle = '#b3122e'; ctx.fillRect(bx + 28, by + 48, 26, 12);
  ctx.fillStyle = '#2456c8'; ctx.fillRect(bx + bw - 54, by + 48, 26, 12);
}
function drawPlayer(p) {
  const human = state.phase === 'play' && controlledPlayer() === p;
  if (human) { ctx.strokeStyle = '#e8c84a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(p.x, p.y, 19, 0, Math.PI * 2); ctx.stroke(); }
  ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.beginPath(); ctx.ellipse(p.x, p.y + 13, 13, 5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = p.role === 'gk' ? (p.team === 0 ? '#d4a017' : '#2e8b57') : (p.team === 0 ? '#b3122e' : '#2456c8');
  ctx.beginPath(); ctx.arc(p.x, p.y, 13, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = p.team === 0 ? '#7d0c20' : '#173a85'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#f7e9c8'; ctx.beginPath(); ctx.arc(p.x, p.y - 4, 5.2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = '700 10px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(p.role === 'gk' ? '1' : String(p.idx + 2), p.x, p.y + 11);
}
function drawBall() {
  ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(ball.x, ball.y + 7, 9, 4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f8f6ef'; ctx.beginPath(); ctx.arc(ball.x, ball.y, 9, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#222'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(ball.x, ball.y, 3.2, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(ball.x - 6, ball.y - 3, 1.8, 0, Math.PI * 2); ctx.arc(ball.x + 6, ball.y + 3, 1.8, 0, Math.PI * 2); ctx.fill();
}
function overlayPanel(title, lines) {
  ctx.fillStyle = 'rgba(5,8,6,0.62)'; ctx.fillRect(0, 0, W, H);
  const bw = 560, bh = 250, bx = CENTRE.x - bw / 2, by = CENTRE.y - bh / 2;
  ctx.fillStyle = '#0d120e'; roundRect(bx, by, bw, bh, 12); ctx.fill();
  ctx.strokeStyle = '#c9a227'; ctx.lineWidth = 2.5; roundRect(bx, by, bw, bh, 12); ctx.stroke();
  ctx.fillStyle = '#e8c84a'; ctx.font = '700 40px Georgia, serif'; ctx.textAlign = 'center';
  ctx.fillText(title, CENTRE.x, by + 66);
  ctx.fillStyle = '#f2ead2'; ctx.font = '24px Georgia, serif';
  lines.forEach((line, i) => ctx.fillText(line, CENTRE.x, by + 118 + i * 36));
}
function draw() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#101613'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(viewScale, 0, 0, viewScale, viewX, viewY);
  drawPitch();
  // Draw keepers last-ish but simple order by y
  [...players].sort((a, b) => a.y - b.y).forEach(drawPlayer);
  drawBall();
  drawScoreboard();
  ctx.fillStyle = 'rgba(242,234,210,0.9)'; ctx.font = '15px system-ui, sans-serif'; ctx.textAlign = 'center';
  if (state.phase === 'play') ctx.fillText('WASD / arrows / hold mouse to move · X pass · Space shoot', CENTRE.x, 762);
  if (state.banner > 0) {
    ctx.fillStyle = 'rgba(13,18,14,0.88)'; roundRect(CENTRE.x - 230, CENTRE.y - 74, 460, 120, 12); ctx.fill();
    ctx.strokeStyle = '#c9a227'; ctx.lineWidth = 3; roundRect(CENTRE.x - 230, CENTRE.y - 74, 460, 120, 12); ctx.stroke();
    ctx.fillStyle = '#e8c84a'; ctx.font = '700 58px Georgia, serif'; ctx.textAlign = 'center'; ctx.fillText('GOAL!', CENTRE.x, CENTRE.y - 8);
    ctx.fillStyle = '#f2ead2'; ctx.font = 'italic 21px Georgia, serif';
    ctx.fillText(`${state.lastScorer} scores — Crimson ${state.score[0]} · Royal Blue ${state.score[1]}`, CENTRE.x, CENTRE.y + 28);
  }
  if (state.phase === 'ready') overlayPanel('GOLDEN BOOT DERBY', ['Crimson  vs  Royal Blue', 'Click or press Space to kick off', 'First to bragging rights over 90 minutes']);
  if (state.phase === 'fulltime') {
    const result = state.score[0] > state.score[1] ? 'Crimson win the Golden Boot Derby' : state.score[0] < state.score[1] ? 'Royal Blue win the Golden Boot Derby' : 'Honours even in the derby';
    overlayPanel('FULL TIME', [`Crimson  ${state.score[0]}  —  ${state.score[1]}  Royal Blue`, result, 'Press R to play again']);
  }
}

// ---------- Staged scenes for screenshots ----------
function stageScene() {
  resetMatch(); state.phase = 'shot';
  if (shotMode === 'kickoff') { state.score = [0, 0]; state.clock = 0; placeKickoff(0); }
  else if (shotMode === 'play') {
    state.score = [1, 0]; state.clock = 37; placeKickoff(0);
    const carrier = players.find(p => p.team === 0 && p.role === 'fw');
    carrier.x = CENTRE.x + 155; carrier.y = CENTRE.y - 42; carrier.face = 0; ball.owner = carrier;
    ball.x = carrier.x + 17; ball.y = carrier.y;
    const blue1 = players.find(p => p.team === 1 && p.role === 'mf'); blue1.x = CENTRE.x + 235; blue1.y = CENTRE.y - 8;
    const blue2 = players.find(p => p.team === 1 && p.role === 'df'); blue2.x = CENTRE.x + 330; blue2.y = CENTRE.y - 95;
    const mate = players.find(p => p.team === 0 && p.role === 'mf'); mate.x = CENTRE.x + 95; mate.y = CENTRE.y + 105;
  } else if (shotMode === 'goal') {
    state.score = [2, 0]; state.clock = 63; placeKickoff(1);
    ball.owner = null; ball.x = PITCH.x + PITCH.w + 7; ball.y = CENTRE.y - 12; ball.vx = 0; ball.vy = 0;
    state.lastScorer = 'Crimson No. 9'; state.lastTeam = 0; state.banner = 99; state.bannerText = 'GOAL!';
    const scorer = players.find(p => p.team === 0 && p.role === 'fw'); scorer.x = PITCH.x + PITCH.w - 105; scorer.y = CENTRE.y + 24;
    const gk = players.find(p => p.team === 1 && p.role === 'gk'); gk.x = PITCH.x + PITCH.w - 28; gk.y = CENTRE.y + 52;
  } else if (shotMode === 'fulltime') {
    state.score = [2, 1]; state.clock = 90; placeKickoff(0); state.phase = 'fulltime';
  } else { placeKickoff(0); }
  statusEl.textContent = `Golden Boot Derby staged scene ${shotMode || 'kickoff'}, Crimson ${state.score[0]} Royal Blue ${state.score[1]}`;
}
if (shotMode) stageScene(); else resetMatch();

let last = performance.now(), frames = 0;
function loop(now) {
  const dt = Math.min(0.033, (now - last) / 1000); last = now;
  if (!shotMode) update(dt);
  draw();
  frames++;
  if (shotMode && frames > 6) window.__shotReady = true;
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
