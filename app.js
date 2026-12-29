import { Spring, calm } from './motion.js';
import { createRide } from './ride.js';
import { createDisplay } from './bikenav.js';
import { createGame } from './game.js';
import { createShell } from './shell.js';
import { folders } from './projects.js';

const $ = (id) => document.getElementById(id);
const make = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };

/* ---- The ride, and the display that guides you down the page ---- */
const stops = [...document.querySelectorAll('[data-stop]')];
const dock = $('dock'), intro = document.querySelector('.hero .intro');
const paintDock = createDisplay($('nav-screen'));
const ride = createRide($('road'), { onSpeed(v) { speed = v; drawDock(); }, onSlide: () => place(), onFrame: (pos) => game?.step(pos) });
let speed = 38, parked = 0, game = null;

const lerp = (a, b, t) => a + (b - a) * t;
const park = new Spring(0, (v) => { parked = v; place(); }, { stiffness: 120, damping: 17 });
function place() {
  // Fixed to the bars at the top and at the end of the page, parked in the corner in between.
  const w = innerWidth, h = innerHeight, small = w < 900;
  // On a phone the display takes whatever height the words above it leave free.
  const words = scrollY < h ? intro.offsetTop + intro.offsetHeight : 0;
  const onBars = small ? Math.max(.34, Math.min(.62, h / 1250, game?.on ? 1 : (h - words - 34) / 332)) : Math.min(.86, h / 900);
  const s = lerp(onBars, .62, parked), height = 332;
  const x = lerp(ride.centre() - 120 * onBars, w - 240 * .62 - 26, parked);
  const lift = Math.sin(Math.max(0, Math.min(1, parked)) * Math.PI) * -50;            // it travels in an arc
  dock.style.transform = `translate(${x}px, ${lerp(h - height * onBars - (small ? 18 : 26), h - height * .62 - 26, parked) + lift}px) scale(${s})`;
}
function next() {
  const line = scrollY + innerHeight * .35;
  const i = stops.findIndex((s) => s.offsetTop > line);
  const atEnd = i < 0 || scrollY + innerHeight > document.documentElement.scrollHeight - 40;
  return { stop: atEnd ? stops.at(-1) : stops[i], dist: atEnd ? 0 : Math.max(10, Math.round((stops[i].offsetTop - line) / 40) * 10) };
}
function drawDock() {
  if (game?.on) return paintDock({ ...game.screen(), speed });
  const end = document.documentElement.scrollHeight - innerHeight, { stop, dist } = next();
  paintDock({ turn: stop.dataset.turn, dist, street: dist ? stop.dataset.stop : 'You have arrived', share: scrollY / end, speed: Math.min(speed, 199), left: Math.max(0, Math.round((end - scrollY) / 40) * 10) });
  dock.href = `#${stop.id}`; dock.setAttribute('aria-label', `Next: ${stop.dataset.stop}`);
}
let queued = false;
function onScroll() {
  if (queued) return; queued = true;
  requestAnimationFrame(() => {
    queued = false;
    const top = scrollY < innerHeight * .45, bottom = scrollY > $('hello').offsetTop - innerHeight * .45;
    const want = top || bottom ? 0 : 1;
    if (want !== park.target) park.to(want);
    dock.classList.toggle('parked', !!want);
    ride.run(scrollY < innerHeight || scrollY + innerHeight > $('hello').offsetTop);
    drawDock();
  });
}
addEventListener('scroll', onScroll, { passive: true });
addEventListener('resize', () => { place(); onScroll(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) ride.run(false); else onScroll(); });
game = createGame({ root: $('game'), ride, start: $('start'), onChange: onScroll });
place(); onScroll(); document.fonts.ready.then(() => { place(); drawDock(); });

/* ---- The display on its own, with its two buttons ---- */
{
  const paint = createDisplay($('screen')), views = ['combo', 'arrow', 'map'];
  const trip = [['right', 'Church St'], ['left', 'Residency Rd'], ['slight', 'Richmond Rd'], ['right', 'Lavelle Rd'], ['arrive', 'Home']];
  let view = 0, day = false, at = .02, last = 0, seen = false;
  const step = (now) => {
    const share = at % 1, leg = Math.min(trip.length - 1, Math.floor(share * trip.length)), left = 1 - (share * trip.length - leg);
    paint({ turn: trip[leg][0], street: trip[leg][1], dist: Math.max(10, Math.round(left * 42) * 10), share, speed: 44 + Math.sin(at * 60) * 7, left: Math.round((1 - share) * 210) * 10, view: views[view], day });
    if (!seen || calm.matches || document.hidden) return;
    at += Math.min(.05, (now - (last || now)) / 1000) * .022; last = now; requestAnimationFrame(step);
  };
  new IntersectionObserver(([e]) => { const was = seen; seen = e.isIntersecting; if (seen && !was) { last = 0; requestAnimationFrame(step); } }).observe($('screen'));
  document.addEventListener('visibilitychange', () => { if (!document.hidden && seen) { last = 0; requestAnimationFrame(step); } });
  $('view').onclick = () => { view = (view + 1) % 3; if (calm.matches) step(0); };
  $('day').onclick = () => { day = !day; $('day').setAttribute('aria-pressed', day); if (calm.matches) step(0); };
}

/* ---- Projects, as files ---- */
{
  const files = folders.flatMap((f) => f.files), tabs = new Map();
  const line = (l) => l.h ? make('h3', {}, make('span', { textContent: `# ${l.h}` })) : l.li ? make('div', { className: 'li' }, make('span', {}, make('i', { textContent: '- ' }), make('span', { textContent: l.li }))) : l.url ? make('div', {}, make('span', {}, `${l.name}: `, make('a', { href: l.url, textContent: l.url.replace('https://', '') }))) : l.meta ? make('div', {}, make('em', { textContent: l.meta })) : make('div', {}, make('span', { textContent: l.p ?? '' }));
  function open(id, focus) {
    const f = files.find((x) => x.id === id);
    for (const [k, t] of tabs) { t.setAttribute('aria-selected', k === id); t.tabIndex = k === id ? 0 : -1; }
    if (focus) tabs.get(id).focus();
    $('file').replaceChildren(...f.lines.flatMap((l, i) => (i ? [line({}), line(l)] : [line(l)])).filter((n, i, all) => !(all[i - 1]?.className === 'li' && !n.textContent && all[i + 1]?.className === 'li')));
    $('file').setAttribute('aria-label', f.name);
    if (!calm.matches) [...$('file').children].forEach((n, i) => n.animate([{ opacity: 0, translate: '14px 0' }, { opacity: 1, translate: '0 0' }], { duration: 200, delay: i * 14, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'backwards' }));
  }
  for (const folder of folders) {
    $('tree').append(make('b', { textContent: `${folder.name}/` }));
    for (const f of folder.files) { const t = make('button', { type: 'button', textContent: f.name, onclick: () => open(f.id) }); t.setAttribute('role', 'tab'); t.setAttribute('aria-controls', 'file'); tabs.set(f.id, t); $('tree').append(t); }
  }
  $('tree').addEventListener('keydown', (e) => { const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!d) return; e.preventDefault(); const i = files.findIndex((f) => tabs.get(f.id) === document.activeElement); open(files[(i + d + files.length) % files.length].id, true); });
  open('homebody');
}

/* ---- Security, and the end ---- */
createShell({ out: $('out'), form: $('prompt'), input: $('cmd'), tries: $('tries'), root: $('shell'), onWin() { ride.flash(); $('mail').href = 'mailto:brijesharun@gmail.com?subject=I%20found%20the%20flag'; } });
$('copy').onclick = async () => { let t = 'Copied'; try { await navigator.clipboard.writeText('brijesharun@gmail.com'); } catch { t = 'brijesharun@gmail.com'; } $('copy').textContent = t; setTimeout(() => { $('copy').textContent = 'Copy my address'; }, 2600); };
