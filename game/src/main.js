// Golden Boot Derby — a full 2D soccer match in one module.
// Crimson (you) vs Royal Blue (CPU): move with WASD / arrow keys or by holding
// the mouse, Space shoots, X passes. Ninety minutes on the clock, a final
// whistle, and a result panel. Staged scenes for screenshots are selected with
// ?shot=kickoff|play|goal|fulltime&seed=N and render through this same code.

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');

// ---- logical stage -----------------------------------------------------------
// The whole scene (surround, scoreboard plaque, pitch) is drawn in a fixed
// 1180 x 800 logical space and scaled to the window, so screenshots and play
// look identical at any size.
const W = 1180, H = 800;
const PITCH = { x: 90, y: 150, w: 1000, h: 580 }; // chalk-line bounds
const GOAL_W = 92;                                 // goal mouth height
const GOAL_DEPTH = 26;
const midX = PITCH.x + PITCH.w / 2, midY = PITCH.y + PITCH.h / 2;

const COL = {
  surround: '#0a0e0c',
  plaque: '#10150f',
  gold: '#c9a227',
  goldSoft: 'rgba(201,162,39,0.55)',
  chalk: '#f3efe2',
  grassA: '#2f7d46',
  grassB: '#29703e',
  crimson: '#b3122e',
  crimsonDark: '#7e0c20',
  royal: '#1d4fa1',
  royalDark: '#143a7a',
  keeperA: '#d9a41c',
  keeperB: '#3f7d4e',
  skin: ['#f1c27d', '#e0ac69', '#c68642', '#8d5524'],
};

const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
const SEED = Number(params.get('seed') ?? 1) || 1;

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- match state ---------------------------------------------------------------

const MATCH_SECONDS = 150; // real seconds for a 90-minute match
const state = {
  mode: SHOT ? 'shot' : 'ready', // ready | play | goal | fulltime | shot
  clock: 0,                      // match minutes elapsed, 0..90
  score: { crimson: 0, blue: 0 },
  banner: '', bannerT: 0,
  kickoffTeam: 'crimson',
  lastTouch: 'crimson',
  msg: 'Click or press Space to kick off',
};

const ball = { x: midX, y: midY, vx: 0, vy: 0, owner: null, free: 0 };

// A player: home is its formation spot, (x, y) its live position.
function makePlayer(team, role, hx, hy, skin) {
  return {
    team, role, home: { x: hx, y: hy }, x: hx, y: hy, vx: 0, vy: 0,
    skin, cool: 0, dir: team === 'crimson' ? 0 : Math.PI,
  };
}

// Formation spots in pitch-relative terms (0..1 across, 0..1 down).
// Crimson defends the left goal and attacks right; Blue mirrors.
const FORM = [
  ['gk', 0.035, 0.50],
  ['df', 0.20, 0.28], ['df', 0.20, 0.72],
  ['mf', 0.38, 0.18], ['mf', 0.42, 0.50], ['mf', 0.38, 0.82],
  ['fw', 0.56, 0.50],
];
let players = [];

function formation(team) {
  const rng = mulberry32(team === 'crimson' ? 11 : 29);
  return FORM.map(([role, fx, fy], i) => {
    const x = team === 'crimson'
      ? PITCH.x + fx * PITCH.w
      : PITCH.x + (1 - fx) * PITCH.w;
    const y = PITCH.y + fy * PITCH.h;
    return makePlayer(team, role, x, y, COL.skin[Math.floor(rng() * COL.skin.length)]);
  });
}

function resetPositions(kickoffTeam) {
  players = [...formation('crimson'), ...formation('blue')];
  ball.x = midX; ball.y = midY; ball.vx = 0; ball.vy = 0; ball.owner = null;
  // The kickoff taker stands on the centre spot with the ball.
  const taker = players.find((p) => p.team === kickoffTeam && p.role === 'fw');
  taker.x = midX + (kickoffTeam === 'crimson' ? -16 : 16);
  taker.y = midY;
  state.lastTouch = kickoffTeam;
}

resetPositions('crimson');

// The player the human controls: the crimson carrier when Crimson have the
// ball, otherwise the nearest crimson outfielder to it.
function controlled() {
  if (ball.owner && ball.owner.team === 'crimson' && ball.owner.role !== 'gk') return ball.owner;
  let best = null, bd = Infinity;
  for (const p of players) {
    if (p.team !== 'crimson' || p.role === 'gk') continue;
    const d = (p.x - ball.x) ** 2 + (p.y - ball.y) ** 2;
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

function goalFor(team) { // the goal `team` attacks
  return team === 'crimson' ? { x: PITCH.x + PITCH.w, y: midY } : { x: PITCH.x, y: midY };
}
function ownGoal(team) {
  return team === 'crimson' ? { x: PITCH.x, y: midY } : { x: PITCH.x + PITCH.w, y: midY };
}

// ---- rendering -----------------------------------------------------------------

function drawSurround() {
  ctx.fillStyle = COL.surround;
  ctx.fillRect(0, 0, W, H);
  // Floodlight glow pooling on the pitch.
  const g = ctx.createRadialGradient(midX, midY, 120, midX, midY, 760);
  g.addColorStop(0, 'rgba(255,246,200,0.10)');
  g.addColorStop(1, 'rgba(0,0,0,0.28)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // Hoardings: a quiet serif wordmark repeated along the top and bottom edges.
  ctx.fillStyle = 'rgba(243,239,226,0.16)';
  ctx.font = '600 21px Georgia, "Times New Roman", serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const x of [220, 590, 960]) {
    ctx.fillText('GOLDEN BOOT DERBY', x, PITCH.y - 58);
    ctx.fillText('GOLDEN BOOT DERBY', x, PITCH.y + PITCH.h + 42);
  }
  ctx.fillStyle = 'rgba(201,162,39,0.20)';
  ctx.fillRect(PITCH.x - 34, PITCH.y - 34, PITCH.w + 68, 1.5);
  ctx.fillRect(PITCH.x - 34, PITCH.y + PITCH.h + 33, PITCH.w + 68, 1.5);
}

function drawPitch() {
  const { x, y, w, h } = PITCH;
  // Mowing bands, vertical stripes like a derby-night pitch.
  const bands = 12, bw = w / bands;
  for (let i = 0; i < bands; i++) {
    ctx.fillStyle = i % 2 ? COL.grassA : COL.grassB;
    ctx.fillRect(x + i * bw, y, bw + 1, h);
  }
  // Apron around the chalk.
  ctx.strokeStyle = 'rgba(0,0,0,0.18)';
  ctx.lineWidth = 10;
  ctx.strokeRect(x - 12, y - 12, w + 24, h + 24);

  ctx.strokeStyle = COL.chalk;
  ctx.fillStyle = COL.chalk;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(x, y, w, h);
  // Halfway line and centre circle.
  ctx.beginPath(); ctx.moveTo(midX, y); ctx.lineTo(midX, y + h); ctx.stroke();
  ctx.beginPath(); ctx.arc(midX, midY, 68, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(midX, midY, 4, 0, Math.PI * 2); ctx.fill();
  // Boxes at both ends.
  for (const s of [0, 1]) {
    const gx = s === 0 ? x : x + w;
    const dir = s === 0 ? 1 : -1;
    ctx.strokeRect(Math.min(gx, gx + dir * 132), y + h / 2 - 150, 132, 300); // penalty box
    ctx.strokeRect(Math.min(gx, gx + dir * 52), y + h / 2 - 84, 52, 168);   // six-yard box
    ctx.beginPath(); ctx.arc(gx + dir * 92, midY, 3.5, 0, Math.PI * 2); ctx.fill(); // penalty spot
    ctx.beginPath(); // penalty arc
    ctx.arc(gx + dir * 92, midY, 66, s === 0 ? -0.93 : Math.PI - 0.93 + 0, s === 0 ? 0.93 : Math.PI + 0.93);
    if (s === 1) { ctx.beginPath(); ctx.arc(gx - 92, midY, 66, Math.PI - 0.93, Math.PI + 0.93); }
    ctx.stroke();
  }
  drawGoal(0); drawGoal(1);
}

function drawGoal(side) { // 0 = left goal, 1 = right goal
  const gx = side === 0 ? PITCH.x : PITCH.x + PITCH.w;
  const dir = side === 0 ? -1 : 1;
  const top = midY - GOAL_W / 2;
  // Net box.
  ctx.fillStyle = 'rgba(240,244,238,0.20)';
  ctx.fillRect(Math.min(gx, gx + dir * GOAL_DEPTH), top, GOAL_DEPTH, GOAL_W);
  ctx.strokeStyle = 'rgba(243,239,226,0.75)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    const nx = gx + dir * (GOAL_DEPTH * i / 4);
    ctx.beginPath(); ctx.moveTo(nx, top); ctx.lineTo(nx, top + GOAL_W); ctx.stroke();
  }
  for (let i = 1; i < 3; i++) {
    const ny = top + (GOAL_W * i / 3);
    ctx.beginPath(); ctx.moveTo(gx, ny); ctx.lineTo(gx + dir * GOAL_DEPTH, ny); ctx.stroke();
  }
  // Posts.
  ctx.strokeStyle = COL.chalk;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(gx, top); ctx.lineTo(gx + dir * GOAL_DEPTH, top);
  ctx.lineTo(gx + dir * GOAL_DEPTH, top + GOAL_W); ctx.lineTo(gx, top + GOAL_W);
  ctx.stroke();
}

function drawPlayer(p, isControlled) {
  const r = 13;
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  ctx.beginPath(); ctx.ellipse(p.x + 3, p.y + 6, r + 2, r * 0.55, 0, 0, Math.PI * 2); ctx.fill();
  if (isControlled) {
    ctx.strokeStyle = COL.gold;
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(p.x, p.y + 5, r + 7, (r + 7) * 0.55, 0, 0, Math.PI * 2); ctx.stroke();
  }
  // Shorts (lower half) then shirt (upper body disc).
  const shirt = p.role === 'gk'
    ? (p.team === 'crimson' ? COL.keeperA : COL.keeperB)
    : (p.team === 'crimson' ? COL.crimson : COL.royal);
  const dark = p.team === 'crimson' ? COL.crimsonDark : COL.royalDark;
  ctx.fillStyle = p.team === 'crimson' ? '#f3efe2' : '#14181d';
  ctx.beginPath(); ctx.arc(p.x, p.y, r, 0.35, Math.PI - 0.35); ctx.fill(); // shorts arc
  ctx.fillStyle = shirt;
  ctx.beginPath(); ctx.arc(p.x, p.y, r, Math.PI + 0.35, Math.PI * 2 - 0.35); ctx.fill();
  ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.strokeStyle = dark; ctx.lineWidth = 2; ctx.stroke();
  // Head.
  ctx.fillStyle = p.skin;
  ctx.beginPath(); ctx.arc(p.x, p.y - 1, 5.6, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1; ctx.stroke();
  // Direction tick.
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(p.x + Math.cos(p.dir) * 8, p.y + Math.sin(p.dir) * 8);
  ctx.lineTo(p.x + Math.cos(p.dir) * 13, p.y + Math.sin(p.dir) * 13);
  ctx.stroke();
}

function drawBall() {
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.beginPath(); ctx.ellipse(ball.x + 2, ball.y + 5, 8, 4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f7f4ea';
  ctx.beginPath(); ctx.arc(ball.x, ball.y, 8, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(20,20,20,0.55)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.fillStyle = '#191919';
  for (const [dx, dy] of [[0, 0], [-5, -3], [5, -3], [-4, 4], [4, 4]]) {
    ctx.beginPath(); ctx.arc(ball.x + dx, ball.y + dy, 1.9, 0, Math.PI * 2); ctx.fill();
  }
}

function fmtClock(min) {
  const m = Math.min(90, Math.floor(min));
  const s = Math.floor((min - Math.floor(min)) * 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function drawScoreboard() {
  const w = 470, h = 64, x = midX - w / 2, y = 34;
  ctx.fillStyle = COL.plaque;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.fill();
  ctx.strokeStyle = COL.goldSoft; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.beginPath(); ctx.roundRect(x + 5, y + 5, w - 10, h - 10, 7);
  ctx.strokeStyle = 'rgba(201,162,39,0.28)'; ctx.lineWidth = 1; ctx.stroke();
  // Team chips.
  for (const [cx, colr] of [[x + 42, COL.crimson], [x + w - 42, COL.royal]]) {
    ctx.fillStyle = colr;
    ctx.beginPath(); ctx.roundRect(cx - 15, y + h / 2 - 11, 30, 22, 4); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1; ctx.stroke();
  }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = COL.chalk;
  ctx.font = '600 24px Georgia, "Times New Roman", serif';
  ctx.fillText('CRIMSON', x + 118, y + h / 2);
  ctx.fillText('ROYAL', x + w - 112, y + h / 2);
  ctx.font = '700 34px Georgia, "Times New Roman", serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`${state.score.crimson} — ${state.score.blue}`, midX, y + h / 2 - 8);
  ctx.font = '600 17px Georgia, "Times New Roman", serif';
  ctx.fillStyle = COL.gold;
  ctx.fillText(fmtClock(state.clock), midX, y + h / 2 + 19);
  // Wordmark under the plaque.
  ctx.font = 'italic 15px Georgia, "Times New Roman", serif';
  ctx.fillStyle = 'rgba(243,239,226,0.55)';
  ctx.fillText('Golden Boot Derby', midX, y + h + 17);
}

function drawBanner() {
  if (state.mode !== 'goal' && !(SHOT === 'goal')) return;
  const y = 196;
  ctx.fillStyle = 'rgba(10,14,12,0.82)';
  ctx.fillRect(PITCH.x + 130, y, PITCH.w - 260, 92);
  ctx.strokeStyle = COL.gold; ctx.lineWidth = 1.5;
  ctx.strokeRect(PITCH.x + 130, y, PITCH.w - 260, 92);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = COL.gold;
  ctx.font = '700 52px Georgia, "Times New Roman", serif';
  ctx.fillText('GOAL', midX, y + 38);
  ctx.fillStyle = COL.chalk;
  ctx.font = 'italic 19px Georgia, "Times New Roman", serif';
  ctx.fillText(state.banner || 'Crimson find the net', midX, y + 72);
}

function drawFullTime() {
  ctx.fillStyle = 'rgba(6,9,7,0.62)';
  ctx.fillRect(0, 0, W, H);
  const w = 640, h = 250, x = midX - w / 2, y = midY - h / 2;
  ctx.fillStyle = '#10150f';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = COL.gold; ctx.lineWidth = 2; ctx.stroke();
  ctx.beginPath(); ctx.roundRect(x + 7, y + 7, w - 14, h - 14, 10);
  ctx.strokeStyle = 'rgba(201,162,39,0.30)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = COL.gold;
  ctx.font = '600 25px Georgia, "Times New Roman", serif';
  ctx.fillText('FULL TIME', midX, y + 46);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 52px Georgia, "Times New Roman", serif';
  ctx.fillText(`Crimson ${state.score.crimson} — ${state.score.blue} Royal`, midX, y + 112);
  ctx.fillStyle = COL.chalk;
  ctx.font = 'italic 19px Georgia, "Times New Roman", serif';
  const line = state.score.crimson > state.score.blue ? 'The Golden Boot goes to Crimson.'
    : state.score.crimson < state.score.blue ? 'Royal take the Derby honours.'
    : 'Honours even at the whistle.';
  ctx.fillText(line, midX, y + 162);
  ctx.fillStyle = 'rgba(243,239,226,0.6)';
  ctx.font = '15px Georgia, "Times New Roman", serif';
  ctx.fillText('Press R to play again', midX, y + 208);
}

function drawReady() {
  ctx.fillStyle = 'rgba(6,9,7,0.45)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 44px Georgia, "Times New Roman", serif';
  ctx.fillText('Golden Boot Derby', midX, midY - 58);
  ctx.fillStyle = COL.chalk;
  ctx.font = 'italic 20px Georgia, "Times New Roman", serif';
  ctx.fillText('Ninety minutes. One golden boot.', midX, midY - 16);
  ctx.fillStyle = COL.gold;
  ctx.font = '600 21px Georgia, "Times New Roman", serif';
  ctx.fillText(state.msg, midX, midY + 30);
  ctx.fillStyle = 'rgba(243,239,226,0.65)';
  ctx.font = '15px Georgia, "Times New Roman", serif';
  ctx.fillText('Move: WASD, arrows, or hold the mouse · Space shoots · X passes', midX, midY + 66);
}

function render() {
  drawSurround();
  drawPitch();
  const ctrl = state.mode === 'play' || state.mode === 'ready' ? controlled() : null;
  const sorted = [...players].sort((a, b) => a.y - b.y);
  for (const p of sorted) drawPlayer(p, p === ctrl);
  drawBall();
  drawScoreboard();
  drawBanner();
  if (state.mode === 'fulltime') drawFullTime();
  if (state.mode === 'ready') drawReady();
}

// ---- input -----------------------------------------------------------------------

const keys = new Set();
const mouse = { x: midX, y: midY, down: false };
let started = false;

addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  if (state.mode === 'ready' && (e.code === 'Space' || e.code === 'Enter')) startMatch();
  if (state.mode === 'fulltime' && e.code === 'KeyR') restart();
  if (state.mode === 'play') {
    if (e.code === 'Space') humanShoot();
    if (e.code === 'KeyX') humanPass();
  }
});
addEventListener('keyup', (e) => keys.delete(e.code));

function toLogical(e) {
  const r = canvas.getBoundingClientRect();
  const s = Math.min(r.width / W, r.height / H);
  return {
    x: (e.clientX - r.left - (r.width - W * s) / 2) / s,
    y: (e.clientY - r.top - (r.height - H * s) / 2) / s,
  };
}
canvas.addEventListener('pointermove', (e) => Object.assign(mouse, toLogical(e)));
canvas.addEventListener('pointerdown', (e) => {
  Object.assign(mouse, toLogical(e));
  mouse.down = true;
  if (state.mode === 'ready') startMatch();
});
addEventListener('pointerup', () => { mouse.down = false; });

function startMatch() {
  if (started) { state.mode = 'play'; return; }
  started = true;
  state.mode = 'play';
  status.textContent = 'Kick off. Crimson attack the right goal.';
}
function restart() {
  state.score.crimson = 0; state.score.blue = 0;
  state.clock = 0; state.kickoffTeam = 'crimson';
  resetPositions('crimson');
  state.mode = 'ready';
  state.msg = 'Click or press Space to kick off';
}

// ---- actions -----------------------------------------------------------------------

function shoot(p, power = 560) {
  const g = goalFor(p.team);
  const spread = (Math.random() - 0.5) * GOAL_W * 0.9;
  const dx = g.x - ball.x, dy = (g.y + spread) - ball.y;
  const d = Math.hypot(dx, dy) || 1;
  ball.owner = null;
  ball.vx = (dx / d) * power; ball.vy = (dy / d) * power;
  ball.free = 0.25;
  state.lastTouch = p.team;
}
function passBall(p) {
  // Best teammate: forward-most option within a wide cone of the attack direction.
  const g = goalFor(p.team);
  let best = null, bs = -Infinity;
  for (const t of players) {
    if (t === p || t.team !== p.team || t.role === 'gk') continue;
    const prog = 1 - Math.abs(t.x - g.x) / PITCH.w;
    const dist = Math.hypot(t.x - ball.x, t.y - ball.y);
    const score = prog * 300 - dist * 0.4 + (t.role === 'fw' ? 60 : 0);
    if (score > bs) { bs = score; best = t; }
  }
  if (!best) return;
  const dx = best.x - ball.x, dy = best.y - ball.y;
  const d = Math.hypot(dx, dy) || 1;
  const sp = Math.min(430, 240 + d * 0.9);
  ball.owner = null;
  ball.vx = (dx / d) * sp; ball.vy = (dy / d) * sp;
  ball.free = 0.2;
  ball.target = best;
  state.lastTouch = p.team;
}
function humanShoot() { const c = controlled(); if (ball.owner === c) shoot(c); }
function humanPass() { const c = controlled(); if (ball.owner === c) passBall(c); }

// ---- AI and movement -----------------------------------------------------------------

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function moveToward(p, tx, ty, speed, dt) {
  const dx = tx - p.x, dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  if (d < 2) { p.vx = 0; p.vy = 0; return; }
  const v = Math.min(speed, d / Math.max(dt, 0.001));
  p.vx = (dx / d) * v; p.vy = (dy / d) * v;
  p.x += p.vx * dt; p.y += p.vy * dt;
  p.dir = Math.atan2(p.vy, p.vx);
}
function homeShift(p) {
  // Formation slides toward the ball's half, like a real block.
  const pull = (ball.x - midX) / PITCH.w;
  return {
    x: clamp(p.home.x + pull * 90 * (p.role === 'gk' ? 0.15 : 1), PITCH.x + 14, PITCH.x + PITCH.w - 14),
    y: clamp(p.home.y + (ball.y - midY) * 0.18, PITCH.y + 14, PITCH.y + PITCH.h - 14),
  };
}

function aiControl(p, dt) {
  const myGoal = ownGoal(p.team);
  const atkGoal = goalFor(p.team);
  if (p.role === 'gk') {
    // Keeper: guard the line, track the ball, rush a loose ball close by.
    const gy = clamp(ball.y, midY - GOAL_W / 2 - 16, midY + GOAL_W / 2 + 16);
    const gx = myGoal.x + (p.team === 'crimson' ? 20 : -20);
    const looseClose = !ball.owner && Math.hypot(ball.x - p.x, ball.y - p.y) < 90;
    if (looseClose) moveToward(p, ball.x, ball.y, 210, dt);
    else moveToward(p, gx, gy, 170, dt);
    if (ball.owner === p) { // keeper has it: launch upfield
      p.cool -= dt;
      if (p.cool <= 0) { passBall(p); p.cool = 1; }
    }
    return;
  }
  if (ball.owner === p) {
    // Carrier: drive at goal; shoot in range, pass under pressure.
    moveToward(p, atkGoal.x, atkGoal.y + (Math.random() - 0.5) * 30, 178, dt);
    const dGoal = Math.hypot(atkGoal.x - p.x, atkGoal.y - p.y);
    const press = players.some((q) => q.team !== p.team && Math.hypot(q.x - p.x, q.y - p.y) < 42);
    if (dGoal < 250 && Math.random() < 0.03) shoot(p);
    else if (press && Math.random() < 0.02) passBall(p);
    return;
  }
  if (ball.owner && ball.owner.team === p.team) {
    // Support: offer a lane ahead of the carrier.
    const c = ball.owner;
    const lane = {
      x: clamp(c.x + (atkGoal.x > c.x ? 120 : -120) * (p.role === 'fw' ? 1.2 : 0.7), PITCH.x + 16, PITCH.x + PITCH.w - 16),
      y: clamp(p.home.y + (c.y - midY) * 0.3, PITCH.y + 16, PITCH.y + PITCH.h - 16),
    };
    moveToward(p, lane.x, lane.y, 150, dt);
    return;
  }
  // Defensive: the two nearest press the ball; the rest hold the block.
  const mates = players.filter((q) => q.team === p.team && q.role !== 'gk')
    .sort((a, b) => ((a.x - ball.x) ** 2 + (a.y - ball.y) ** 2) - ((b.x - ball.x) ** 2 + (b.y - ball.y) ** 2));
  if (mates.indexOf(p) < 2 && (!ball.owner || ball.owner.team !== p.team)) {
    moveToward(p, ball.x, ball.y, 186, dt);
  } else {
    const h = homeShift(p);
    moveToward(p, h.x, h.y, 148, dt);
  }
}

function humanControl(p, dt) {
  let dx = 0, dy = 0;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) dx -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) dx += 1;
  if (keys.has('KeyW') || keys.has('ArrowUp')) dy -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) dy += 1;
  if (dx === 0 && dy === 0 && mouse.down) {
    moveToward(p, mouse.x, mouse.y, 198, dt);
    return;
  }
  const d = Math.hypot(dx, dy);
  if (d > 0) {
    p.vx = (dx / d) * 198; p.vy = (dy / d) * 198;
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.dir = Math.atan2(p.vy, p.vx);
  } else { p.vx = 0; p.vy = 0; }
}

// ---- ball and match flow -----------------------------------------------------------------

function updateBall(dt) {
  if (ball.owner) {
    const o = ball.owner;
    ball.x = o.x + Math.cos(o.dir) * 17;
    ball.y = o.y + Math.sin(o.dir) * 17;
    ball.vx = 0; ball.vy = 0;
    // Tackling: an opponent lingering on the carrier wins it.
    for (const q of players) {
      if (q.team === o.team || q.role === 'gk') continue;
      if (Math.hypot(q.x - ball.x, q.y - ball.y) < 15) {
        q.pressure = (q.pressure || 0) + dt;
        if (q.pressure > 0.38) {
          q.pressure = 0;
          ball.owner = q;
          state.lastTouch = q.team;
          break;
        }
      } else q.pressure = 0;
    }
    return;
  }
  ball.free = Math.max(0, ball.free - dt);
  ball.x += ball.vx * dt; ball.y += ball.vy * dt;
  const drag = Math.pow(0.42, dt);
  ball.vx *= drag; ball.vy *= drag;
  const speed = Math.hypot(ball.vx, ball.vy);

  // Goals.
  if (ball.x < PITCH.x - GOAL_DEPTH + 8 || ball.x > PITCH.x + PITCH.w + GOAL_DEPTH - 8) {
    if (Math.abs(ball.y - midY) <= GOAL_W / 2) return onGoal(ball.x < midX ? 'crimson' : 'blue');
  }
  // Posts and lines.
  if (ball.x < PITCH.x) {
    if (Math.abs(ball.y - midY) <= GOAL_W / 2 + 3) { ball.x = PITCH.x; ball.vx = Math.abs(ball.vx) * 0.5; }
    else return goalKick(ball.x < midX ? 'crimson' : 'blue');
  }
  if (ball.x > PITCH.x + PITCH.w) {
    if (Math.abs(ball.y - midY) <= GOAL_W / 2 + 3) { ball.x = PITCH.x + PITCH.w; ball.vx = -Math.abs(ball.vx) * 0.5; }
    else return goalKick(ball.x < midX ? 'crimson' : 'blue');
  }
  if (ball.y < PITCH.y) return throwIn();
  if (ball.y > PITCH.y + PITCH.h) return throwIn();

  // Pickups.
  if (ball.free <= 0) {
    for (const p of players) {
      if (Math.hypot(p.x - ball.x, p.y - ball.y) < 15) {
        if (speed > 330 && p.role !== 'gk' && ball.target !== p) {
          // Too hot to control: it deflects away.
          ball.vx = -ball.vx * 0.3 + (Math.random() - 0.5) * 90;
          ball.vy = -ball.vy * 0.3 + (Math.random() - 0.5) * 90;
          ball.free = 0.3;
        } else if (speed > 300 && p.role === 'gk') {
          // Keeper parries it wide.
          ball.vx = (p.team === 'crimson' ? 1 : -1) * 190;
          ball.vy = (ball.y < midY ? -1 : 1) * 170;
          ball.free = 0.35;
          state.lastTouch = p.team;
        } else {
          ball.owner = p;
          ball.target = null;
          state.lastTouch = p.team;
          p.cool = 0.7;
        }
        break;
      }
    }
  }
}

function nearestOf(team, x, y, notGk = true) {
  let best = null, bd = Infinity;
  for (const p of players) {
    if (p.team !== team || (notGk && p.role === 'gk')) continue;
    const d = (p.x - x) ** 2 + (p.y - y) ** 2;
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}
function throwIn() {
  ball.y = clamp(ball.y, PITCH.y + 2, PITCH.y + PITCH.h - 2);
  ball.x = clamp(ball.x, PITCH.x + 4, PITCH.x + PITCH.w - 4);
  ball.vx = 0; ball.vy = 0;
  const taker = nearestOf(state.lastTouch === 'crimson' ? 'blue' : 'crimson', ball.x, ball.y);
  taker.x = ball.x; taker.y = ball.y;
  ball.owner = taker; state.lastTouch = taker.team;
}
function goalKick(defTeam) {
  const gk = players.find((p) => p.team === defTeam && p.role === 'gk');
  ball.x = gk.x; ball.y = gk.y;
  ball.vx = 0; ball.vy = 0;
  ball.owner = gk; state.lastTouch = defTeam;
  gk.cool = 0.8;
}
function onGoal(team) {
  state.score[team]++;
  state.banner = team === 'crimson' ? 'Crimson find the net' : 'Royal strike back';
  state.mode = 'goal';
  state.bannerT = 2.4;
  ball.owner = null; ball.vx = 0; ball.vy = 0;
  status.textContent = `Goal. Crimson ${state.score.crimson}, Royal ${state.score.blue}.`;
}
function afterGoal() {
  state.kickoffTeam = state.score.crimson + state.score.blue === 0 ? 'crimson'
    : (ball.x < midX ? 'blue' : 'crimson');
  // The side that conceded kicks off.
  state.kickoffTeam = state.banner.startsWith('Crimson') ? 'blue' : 'crimson';
  resetPositions(state.kickoffTeam);
  state.mode = 'play';
}

function update(dt) {
  if (state.mode === 'goal') {
    state.bannerT -= dt;
    if (state.bannerT <= 0) afterGoal();
    return;
  }
  if (state.mode !== 'play') return;
  state.clock += dt * (90 / MATCH_SECONDS);
  if (state.clock >= 90) {
    state.clock = 90;
    state.mode = 'fulltime';
    ball.owner = null;
    status.textContent = `Full time. Crimson ${state.score.crimson}, Royal ${state.score.blue}.`;
    return;
  }
  const ctrl = controlled();
  for (const p of players) {
    p.cool = Math.max(0, p.cool - dt);
    if (p === ctrl && p.team === 'crimson') humanControl(p, dt);
    else aiControl(p, dt);
    p.x = clamp(p.x, PITCH.x - 6, PITCH.x + PITCH.w + 6);
    p.y = clamp(p.y, PITCH.y - 6, PITCH.y + PITCH.h + 6);
  }
  updateBall(dt);
}

// ---- staged scenes for screenshots -------------------------------------------------

function stageShot() {
  const rng = mulberry32(SEED * 977 + 13);
  const jit = (p, amt) => { p.x += (rng() - 0.5) * amt; p.y += (rng() - 0.5) * amt; };
  if (SHOT === 'kickoff') {
    resetPositions('crimson');
    state.clock = 0;
  } else if (SHOT === 'play') {
    resetPositions('crimson');
    state.clock = 37.4; state.score.crimson = 1;
    const fw = players.find((p) => p.team === 'crimson' && p.role === 'fw');
    fw.x = midX + 128; fw.y = midY - 52; fw.dir = 0.2;
    ball.owner = fw; ball.x = fw.x + 17; ball.y = fw.y + 3;
    const mf = players.filter((p) => p.team === 'crimson' && p.role === 'mf');
    mf[0].x = midX + 30; mf[0].y = midY + 120;
    mf[1].x = midX - 60; mf[1].y = midY - 10;
    mf[2].x = midX + 66; mf[2].y = midY - 168;
    const blues = players.filter((p) => p.team === 'blue' && p.role !== 'gk');
    blues[2].x = midX + 196; blues[2].y = midY - 26;
    blues[3].x = midX + 96; blues[3].y = midY + 66;
    blues[4].x = midX + 250; blues[4].y = midY + 90;
    for (const p of players) if (p !== fw) jit(p, 14);
  } else if (SHOT === 'goal') {
    resetPositions('blue');
    state.clock = 63.2; state.score.crimson = 2;
    state.banner = 'Crimson find the net';
    ball.x = PITCH.x + PITCH.w + 13; ball.y = midY - 10; ball.owner = null;
    const fw = players.find((p) => p.team === 'crimson' && p.role === 'fw');
    fw.x = PITCH.x + PITCH.w - 120; fw.y = midY - 34; fw.dir = 0;
    const gk = players.find((p) => p.team === 'blue' && p.role === 'gk');
    gk.x = PITCH.x + PITCH.w - 16; gk.y = midY + 34;
    const mf = players.find((p) => p.team === 'crimson' && p.role === 'mf');
    mf.x = PITCH.x + PITCH.w - 210; mf.y = midY + 60;
    for (const p of players) if (p !== fw && p !== gk) jit(p, 20);
  } else if (SHOT === 'fulltime') {
    resetPositions('crimson');
    state.clock = 90; state.score.crimson = 2; state.score.blue = 1;
    for (const p of players) jit(p, 90);
    ball.x = midX + 40; ball.y = midY + 26; ball.owner = null;
    state.mode = 'fulltime';
  }
}
if (SHOT) stageShot();

// ---- frame loop -----------------------------------------------------------------

function resize() {
  const dpr = Math.min(2, devicePixelRatio || 1);
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
}
addEventListener('resize', resize);
resize();

let last = performance.now();
let frames = 0;
function frame(now) {
  const dt = Math.min(0.033, (now - last) / 1000);
  last = now;
  update(dt);
  const cw = canvas.width, ch = canvas.height;
  const s = Math.min(cw / W, ch / H);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = COL.surround;
  ctx.fillRect(0, 0, cw, ch);
  ctx.setTransform(s, 0, 0, s, (cw - W * s) / 2, (ch - H * s) / 2);
  render();
  frames++;
  if (SHOT && frames === 3) window.__shotReady = true;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
