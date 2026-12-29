// Follow the arrow. The display calls the turns; you press left or right before the road runs out.
import { calm } from './motion.js';
const STREETS = ['MG Road', 'Brigade Rd', 'Church St', 'Residency Rd', 'Richmond Rd', 'Lavelle Rd', 'Hosur Rd', 'Inner Ring Rd'];
const load = () => { try { return Number(localStorage.getItem('best')) || 0; } catch { return 0; } };
const store = (v) => { try { localStorage.setItem('best', v); } catch { /* private window: the score just isn't kept */ } };

export function createGame({ root, ride, start, onChange }) {
  const $ = (s) => root.querySelector(s);
  const score = $('.score'), over = $('.over'), result = $('.result'), again = $('.again');
  let on = false, dead = false, rules, choice, turns, from, street, best = load(), lastTurn;

  function plan() {
    const pace = Math.min(1, turns / 20), roll = Math.random();
    let turn = turns < 2 ? (turns ? 'left' : 'right') : roll < .4 ? 'left' : roll < .8 ? 'right' : 'straight';
    if (turn === 'straight' && lastTurn === 'straight') turn = 'left';
    lastTurn = turn; choice = null;
    street = STREETS[Math.floor(Math.random() * STREETS.length)];
    rules.goal = 66 + pace * 96;                       // 66 km/h to begin with, 162 at most
    rules.junction = { at: ride.pos + 85 + Math.random() * 60 + pace * 30, turn };
  }
  const metres = () => Math.round((ride.pos - from) / 10) * 10;
  const show = () => { score.textContent = `${metres().toLocaleString('en-IN')} m   ${turns} ${turns === 1 ? 'turn' : 'turns'}`; };

  function finish(why) {
    dead = true; rules.goal = 0; rules.junction = null; ride.crash();
    const m = metres(), record = m > best; if (record) { best = m; store(m); }
    result.textContent = `${why} You rode ${m.toLocaleString('en-IN')} m. ${record ? 'New best.' : `Best: ${best.toLocaleString('en-IN')} m.`}`;
    over.hidden = false; again.focus({ preventScroll: true });
  }
  function begin() {
    if (calm.matches) return;
    scrollTo({ top: 0, behavior: 'instant' });
    on = true; dead = false; turns = 0; from = ride.pos; lastTurn = null; rules = { goal: 58, junction: null };
    over.hidden = true; root.hidden = false; document.body.classList.add('playing');
    ride.play(rules); ride.run(true); plan(); show(); onChange();
    root.focus({ preventScroll: true });
  }
  function end() { if (!on) return; on = false; root.hidden = true; document.body.classList.remove('playing'); ride.play(null); onChange(); start.focus({ preventScroll: true }); }
  /** The last press before the corner wins, so a mistake can be taken back. */
  function press(way) {
    if (!on || dead) return;
    if (rules.junction.at - ride.pos > 75) return;      // too early: nothing to turn into yet
    choice = way; ride.lean(way === 'left' ? -.7 : .7);
    for (const b of root.querySelectorAll('.way')) b.classList.toggle('held', b.classList.contains(way));
  }

  $('.left').onclick = () => press('left'); $('.right').onclick = () => press('right');
  $('.quit').onclick = end; $('.back').onclick = end; again.onclick = begin; start.onclick = begin;
  addEventListener('keydown', (e) => {
    const way = { ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right' }[e.key];
    if (on && e.key === 'Escape') return end();
    if (!way || e.metaKey || e.ctrlKey || e.altKey || e.target.closest('input, [role=tab]')) return;
    if (on) { e.preventDefault(); press(way); } else if (scrollY < innerHeight * .3) begin();
  });
  let touch = null;
  root.addEventListener('pointerdown', (e) => { touch = e.clientX; });
  root.addEventListener('pointerup', (e) => { if (touch === null) return; const d = e.clientX - touch; touch = null; if (Math.abs(d) > 40) press(d < 0 ? 'left' : 'right'); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && on && !dead) finish('Paused.'); });

  return {
    get on() { return on; },
    step(pos) {
      if (!on || dead) return;
      show();
      const { at, turn } = rules.junction;
      if (pos < at) return;
      const want = turn === 'straight' ? null : turn;
      if (choice !== want) return finish(!want ? 'That one was straight on.' : choice ? 'Wrong way.' : 'You missed the turn.');
      turns++; for (const b of root.querySelectorAll('.way')) b.classList.remove('held');
      if (want) ride.corner(want === 'left' ? -1 : 1);
      plan();
    },
    screen: () => ({ turn: rules.junction?.turn ?? 'straight', dist: rules.junction ? Math.max(0, Math.round((rules.junction.at - ride.pos) / 5) * 5) : 0, street: dead ? 'Stopped' : street, view: 'arrow', share: 0, left: 0, status: `${turns} turns` }),
  };
}
