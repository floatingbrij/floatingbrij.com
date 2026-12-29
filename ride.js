// The night ride. A tiny scene is painted once per frame, one pixel per character,
// and the graphics card swaps every pixel for a letter from CODE in that pixel's colour.
import { Spring, calm } from './motion.js';

// Real lines from the firmware of my handlebar display.
const CODE = `void drawTurnIcon(int cx, int cy, float s, uint8_t t, uint32_t col) { switch (t) { case 0: drawArrowPath(cx, cy, s, straight, 2, col, false); break; case 5: drawArrowPath(cx, cy, s, right, 6, col, false); break; } } float hr = cfg.headingUp ? n.heading * PI / 180.f : 0; float ch = cosf(hr), sh = sinf(hr); auto toScr = [&](float mx, float my, float& sx, float& sy) { float dx = mx - rx, dy = my - ry; float xr = dx * ch - dy * sh, yr = dx * sh + dy * ch; sx = ax + xr * ppm; sy = ay - yr * ppm; }; if (cfg.autoZoom) zoomM *= 1.f + fminf(n.speed, 100) / 50.f; bool imminent = n.turn != 255 && n.turn != 0 && n.dist <= 60; spr.drawWideLine((int)px, (int)py, (int)sx, (int)sy, 4.f, passed ? T->passed : T->route); NimBLEDevice::startAdvertising(); `.replace(/ /g, '');

const VERT = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const FRAG = `precision highp float;uniform sampler2D scene,atlas,text;uniform vec2 grid,cell,size;uniform float glyphs;
void main(){vec2 px=vec2(gl_FragCoord.x,size.y-gl_FragCoord.y);vec2 c=floor(px/cell);vec2 f=fract(px/cell);vec2 uv=(c+.5)/grid;
vec3 col=texture2D(scene,uv).rgb;float g=floor(texture2D(text,uv).r*255.+.5);float a=texture2D(atlas,vec2((g+f.x)/glyphs,f.y)).r;
float lit=smoothstep(.05,.16,max(col.r,max(col.g,col.b)));
gl_FragColor=vec4(col*.55+col*a*lit*1.15,1.);}`;

export function createRide(canvas, { onSpeed, onSlide, onFrame }) {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false });
  const scene = document.createElement('canvas');
  const g = gl ? scene.getContext('2d', { willReadFrequently: false }) : canvas.getContext('2d');
  const target = gl ? scene : canvas;
  let W = 0, H = 0, cw = 8, ch = 14, cols = 0, rows = 0, dpr = 1;
  let pos = 0, speed = 38, boost = 0, running = false, last = 0, bright = 1, uniforms, text, chars;

  // Leaning in is a spring, so it overshoots a little and can change direction at any moment.
  let leanNow = 0, dip = 0, turnedAway = 0;
  let game = null;      // { goal: speed, junction: { at, turn } } while someone is playing
  const lean = new Spring(0, (v) => { leanNow = v; }, { stiffness: 38, damping: 8 });
  const swing = new Spring(0, (v) => { turnedAway = v; }, { stiffness: 70, damping: 15 });
  const nose = new Spring(0, (v) => { dip = v; }, { stiffness: 90, damping: 9 });

  if (gl) {
    const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const program = gl.createProgram();
    gl.attachShader(program, shader(gl.VERTEX_SHADER, VERT)); gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(program); gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.bindAttribLocation(program, 0, 'p'); gl.vertexAttribPointer(gl.getAttribLocation(program, 'p'), 2, gl.FLOAT, false, 0, 0);
    uniforms = Object.fromEntries(['scene', 'atlas', 'text', 'grid', 'cell', 'size', 'glyphs'].map((n) => [n, gl.getUniformLocation(program, n)]));
    for (const unit of [0, 1, 2]) {
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, unit === 1 ? gl.LINEAR : gl.NEAREST], [gl.TEXTURE_MAG_FILTER, unit === 1 ? gl.LINEAR : gl.NEAREST]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    }
    gl.uniform1i(uniforms.scene, 0); gl.uniform1i(uniforms.atlas, 1); gl.uniform1i(uniforms.text, 2);
    chars = [...new Set(CODE)];
  }

  function atlas() {
    const a = document.createElement('canvas');
    a.width = Math.round(cw * dpr) * chars.length; a.height = Math.round(ch * dpr);
    const c = a.getContext('2d');
    c.fillStyle = '#000'; c.fillRect(0, 0, a.width, a.height);
    c.fillStyle = '#fff'; c.font = `700 ${ch * dpr * .86}px "Brij Mono", monospace`; c.textAlign = 'center'; c.textBaseline = 'middle';
    chars.forEach((s, i) => c.fillText(s, (i + .5) * a.width / chars.length, a.height * .54));
    gl.activeTexture(gl.TEXTURE1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, a);
    gl.uniform1f(uniforms.glyphs, chars.length);
  }

  function resize() {
    W = canvas.clientWidth; H = canvas.clientHeight; dpr = Math.min(devicePixelRatio || 1, 2);
    cw = W < 700 ? 4.5 : 6; ch = W < 700 ? 7.5 : 10;
    cols = Math.ceil(W / cw); rows = Math.ceil(H / ch);
    if (gl) {
      canvas.width = W * dpr; canvas.height = H * dpr; scene.width = cols; scene.height = rows;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uniforms.grid, cols, rows); gl.uniform2f(uniforms.cell, cw * dpr, ch * dpr); gl.uniform2f(uniforms.size, canvas.width, canvas.height);
      text = new Uint8Array(cols * rows); atlas();
    } else { canvas.width = W; canvas.height = H; }
    if (!running) draw(0);
  }

  const seeded = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };
  const centre = () => W * (W < 900 ? .5 : middle);
  let middle = .69, facing = 0;
  const slide = new Spring(.69, (v) => { middle = v; onSlide?.(); }, { stiffness: 60, damping: 14 });

  function paint(t) {
    const horizon = H * (W < 900 ? .5 : .44) + dip * 10;
    const cx = centre();
    const bend = game ? 0 : Math.sin(pos * .006) * .9 + Math.sin(pos * .0023) * .7;
    g.setTransform(target.width / W, 0, 0, target.height / H, 0, 0);
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    const sky = g.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, '#04060c'); sky.addColorStop(.55, '#0a1226'); sky.addColorStop(1, '#27325c');
    g.fillStyle = sky; g.fillRect(0, 0, W, H);

    g.save();
    g.translate(cx, horizon); g.rotate(-leanNow * .13); g.translate(-cx, -horizon);
    const heading = bend * 90 + leanNow * 50 + turnedAway * W + facing * 620;
    // Stars, then two rows of city that slide past at their own pace.
    for (let i = 0; i < 70; i++) { g.fillStyle = seeded(i) > .7 ? '#c9d6ff' : '#6d7fb8'; const x = ((seeded(i + 9) * W * 1.6 - heading * .2) % (W * 1.6) + W * 1.6) % (W * 1.6) - W * .3; g.fillRect(x, seeded(i + 40) * horizon * .72, 5, 7); }
    const glow = g.createRadialGradient(cx, horizon, 0, cx, horizon, W * .24);
    glow.addColorStop(0, '#ff9a4a99'); glow.addColorStop(1, '#ff9a4a00'); g.fillStyle = glow; g.fillRect(-W * .3, horizon - W * .24, W * 1.6, W * .24);
    for (const [layer, tint, tall, pace, wide] of [[0, '#2b3868', 130, .5, 74], [1, '#0b1022', 84, .9, 96]]) {
      const from = Math.floor((heading * pace - W * .3) / wide), to = from + Math.ceil(W * 1.7 / wide) + 1;
      for (let i = from; i < to; i++) {
        const x = i * wide - heading * pace, tower = 26 + seeded(i + layer * 77) * tall, b = wide * (.6 + seeded(i * 3 + layer) * .5);
        g.fillStyle = tint; g.fillRect(x, horizon - tower, b, tower + 4);
        for (let wy = horizon - tower + 12; wy < horizon - 14; wy += 26) for (let wx = x + 9; wx < x + b - 8; wx += 16) { const r = seeded(wx * 0 + i * 31 + Math.round((wx - x)) * 7 + Math.round(horizon - wy) * 13); if (r > .62) { g.fillStyle = r > .93 ? '#7fd8ff' : '#ffb84d'; g.globalAlpha = layer ? .95 : .5; g.fillRect(wx, wy, 8, 13); } }
        g.globalAlpha = 1;
      }
    }

    g.fillStyle = '#070b10'; g.fillRect(-W, horizon, W * 3, H * 2);
    // Everything on the ground is placed by its distance ahead: nearer is lower, wider and faster.
    const scale = H * (W < 900 ? .62 : .8) * (1 + boost * .12);
    const at = (z, side) => { const k = scale / z; return [cx - turnedAway * W * 1.1 + side * k + bend * z * z * .11 * (W < 900 ? .5 : 1), horizon + k * 1.1, k]; };
    const strip = (z0, z1, a, b, colour) => { const [x0, y0] = at(z0, a), [x1] = at(z0, b), [x2, y2] = at(z1, b), [x3] = at(z1, a); g.fillStyle = colour; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y0); g.lineTo(x2, y2); g.lineTo(x3, y2); g.fill(); };
    // At a turn the road ends in a crossing, with a barrier where it used to go on.
    const j = game?.junction, away = j ? (j.at - pos) * .5 + 1.6 : 99, ends = j && j.turn !== 'straight' ? away : 99;
    const steps = []; for (let z = 46; z > .8; z *= .93) steps.push(z);
    for (let i = 0; i < steps.length - 1; i++) {
      const z0 = steps[i + 1], z1 = steps[i], fade = Math.min(1, 7 / z0);
      if (z0 > ends + 2.4) continue;
      strip(z0, z1, -2.5, 2.5, `rgb(${18 + 24 * fade},${22 + 27 * fade},${36 + 34 * fade})`);
      strip(z0, z1, -2.38, -2.18, '#ffc531'); strip(z0, z1, 2.18, 2.38, '#ffc531');
    }
    if (j && away > .9 && away < 44) {
      const far = away + 2.6, tone = Math.min(1, 7 / away), grey = `rgb(${24 + 24 * tone},${29 + 27 * tone},${46 + 34 * tone})`;
      strip(Math.max(away, .8), far, -40, 40, grey);
      for (const m of [-1, 1]) { strip(Math.max(away, .8), away + .16, m * 2.3, m * 40, '#ffc531'); strip(far - .2, far, m * (j.turn === 'straight' ? 2.3 : 0), m * 40, '#ffc531'); }
      if (j.turn !== 'straight') { const [bx, by2, bk] = at(far + .2, 0); for (let i = -6; i < 6; i++) { g.fillStyle = i % 2 ? '#ff5a43' : '#f5f3e8'; g.fillRect(bx + i * bk * .5, by2 - bk * .95, bk * .5, bk * .5); } g.fillStyle = '#7584ad'; for (const m of [-2.4, 2.4]) g.fillRect(bx + m * bk, by2 - bk * .5, Math.max(6, bk * .12), bk * .5); }
    }
    const gap = 6;
    for (let z = gap - (pos * .5 % gap) + 40; z > .9; z -= gap) if (z + 2.6 < away || z > away + 2.6 && ends === 99) strip(Math.max(z, .8), z + 2.6, -.1, .1, '#ffffff');
    // Street lamps and palms.
    const every = 9, first = Math.floor(pos * .5 / every);
    for (let n = 5; n >= 0; n--) {
      const z = (first + n) * every - pos * .5; if (z < 2.6 || z > ends - 1 || Math.abs(z - away - 1.3) < 2.4) continue;
      const side = (first + n) % 2 ? 1 : -1;
      const [lx, ly, k] = at(z, side * 3.1);
      g.strokeStyle = '#7584ad'; g.lineWidth = Math.max(5, k * .08); g.beginPath(); g.moveTo(lx, ly); g.lineTo(lx, ly - k * 3.6); g.lineTo(lx - side * k * .8, ly - k * 3.75); g.stroke();
      const hx = lx - side * k * .8, hy = ly - k * 3.7, halo = g.createRadialGradient(hx, hy, 0, hx, hy, k * .9 + 10);
      halo.addColorStop(0, '#fff0c9'); halo.addColorStop(.12, '#ffb347'); halo.addColorStop(1, '#ff8a2a00'); g.fillStyle = halo; g.fillRect(hx - k * 2 - 12, hy - k * 2 - 12, k * 4 + 24, k * 4 + 24);
      const z2 = z + 4.5; if (z2 > ends - 1 || Math.abs(z2 - away - 1.3) < 2.4) continue; const [px, py, q] = at(z2, -side * 3.9);
      g.strokeStyle = '#3f6b5f'; g.lineWidth = Math.max(5, q * .15); g.beginPath(); g.moveTo(px, py); g.quadraticCurveTo(px + q * .2, py - q * 1.4, px + side * q * .25, py - q * 2.7); g.stroke();
      g.strokeStyle = '#3aa57c'; g.lineWidth = Math.max(4, q * .16);
      for (let f = 0; f < 7; f++) { const an = Math.PI + f * Math.PI / 6 + Math.sin(t * .0012 + f) * .05, ox = px + side * q * .25, oy = py - q * 2.7; g.beginPath(); g.moveTo(ox, oy); g.quadraticCurveTo(ox + Math.cos(an) * q * .6, oy + Math.sin(an) * q * .7 - q * .15, ox + Math.cos(an) * q * 1.15, oy + Math.sin(an) * q * .5 + q * .25); g.stroke(); }
    }
    g.restore();

    // The headlight falls where the bike points.
    g.globalCompositeOperation = 'lighter';
    const aim = cx + leanNow * 90 + bend * 30;
    const beam = g.createRadialGradient(aim, horizon + (H - horizon) * .45, 10, aim, horizon + (H - horizon) * .5, (H - horizon) * .95);
    beam.addColorStop(0, `rgba(255,236,196,${.34 * bright})`); beam.addColorStop(.45, `rgba(255,214,150,${.13 * bright})`); beam.addColorStop(1, 'rgba(255,200,120,0)');
    g.fillStyle = beam; g.fillRect(0, horizon, W, H - horizon);
    if (boost > .05) for (let i = 0; i < 26; i++) { const an = seeded(i) * Math.PI * 2, r = ((seeded(i + 5) + t * .0011 * (1 + boost)) % 1), d = 120 + r * r * W * .8; g.strokeStyle = `rgba(170,205,255,${boost * r * .5})`; g.lineWidth = 6; g.beginPath(); g.moveTo(cx + Math.cos(an) * d, horizon + Math.sin(an) * d * .6); g.lineTo(cx + Math.cos(an) * (d + 90 * boost), horizon + Math.sin(an) * (d + 90 * boost) * .6); g.stroke(); }
    g.globalCompositeOperation = 'source-over';

    // The bars. The real display sits on top of them.
    if (game) return bars(1);
    bars(0);
  }
  function bars(clear) {
    const cx = centre(), s = W < 900 ? Math.min(W / 560, .8) : 1, by = H - 118 * s + dip * 16;
    g.save(); g.translate(cx, by); g.rotate(leanNow * .05); g.scale(s, s);
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.fillStyle = '#04060c'; g.beginPath(); g.moveTo(-250, 160); g.quadraticCurveTo(-200, 20, 0, 6); g.quadraticCurveTo(200, 20, 250, 160); g.fill();
    const tank = g.createLinearGradient(0, 40, 0, 150); tank.addColorStop(0, '#ff7a55'); tank.addColorStop(1, '#8c2a1c'); g.fillStyle = tank; g.beginPath(); g.moveTo(-190, 170); g.quadraticCurveTo(-160, 62, 0, 50); g.quadraticCurveTo(160, 62, 190, 170); g.fill();
    const line = (w, c, ...p) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 4) g.quadraticCurveTo(p[i], p[i + 1], p[i + 2], p[i + 3]); g.stroke(); };
    for (const m of [-1, 1]) {
      line(24, '#8d9abf', 0, 34, m * 90, 30, m * 170, 4); line(8, '#eef2ff', 0, 29, m * 90, 25, m * 168, 0);
      line(42, '#03050a', m * 176, 2, m * 230, -8, m * 290, 12); line(32, '#36405c', m * 178, 2, m * 230, -8, m * 285, 12); line(9, '#7787b5', m * 180, -8, m * 230, -18, m * 283, 1);
      line(11, '#d5ddf5', m * 172, -14, m * 215, -44, m * 282, -26);
      line(9, '#8d9abf', m * 150, 4, m * 168, -50, m * 196, -84);
      g.fillStyle = '#04060c'; g.beginPath(); g.ellipse(m * 226, -106, 66, 40, m * -.12, 0, 7); g.fill();
      g.fillStyle = '#7d95d6'; g.beginPath(); g.ellipse(m * 226, -106, 49, 24, m * -.12, 0, 7); g.fill();
      g.fillStyle = '#ff5a43'; g.fillRect(m * 226 - 14, -112, 9, 13); g.fillRect(m * 226 + 8, -112, 9, 13);
    }
    g.restore();

    // Calm ground behind the words.
    if (clear) return;
    const shade = W < 900 ? g.createLinearGradient(0, 0, 0, H * .62) : g.createLinearGradient(0, 0, W * .62, 0);
    shade.addColorStop(0, '#05070ff2'); shade.addColorStop(.62, '#05070fc4'); shade.addColorStop(1, '#05070f00');
    g.fillStyle = shade; g.fillRect(0, 0, W, H);
  }

  function draw(t) {
    paint(t);
    if (!gl) return;
    const shift = Math.floor(pos * .7), n = CODE.length;
    for (let y = 0, i = 0; y < rows; y++) { const line = (((y - (y > rows * .44 ? shift : 0)) * 61) % n + n) % n; for (let x = 0; x < cols; x++, i++) text[i] = index[(line + x) % n]; }
    gl.activeTexture(gl.TEXTURE2); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, cols, rows, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, text);
    gl.activeTexture(gl.TEXTURE0); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, scene);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  const index = gl ? [...CODE].map((c) => chars.indexOf(c)) : [];

  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);
    if (now - last < 30) return;           // about 30 pictures a second is plenty for letters
    const dt = Math.min((now - (last || now)) / 1000, .1); last = now;
    // Pulling away starts slowly and rolling off takes a while, like a real engine.
    const goal = game ? game.goal : 38;
    speed += (goal - speed) * (1 - Math.exp(-dt * (game ? 1.6 : .7)));
    boost = Math.max(0, (speed - 42) / 90);
    pos += speed * dt * .36;
    onFrame?.(pos);
    onSpeed?.(speed);
    draw(now);
  }

  addEventListener('resize', resize);
  addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch' && running && !calm.matches) lean.to(Math.max(-1, Math.min(1, (e.clientX - centre()) / (W * .5)))); }, { passive: true });
  document.fonts.load('700 14px "Brij Mono"').then(resize, resize);
  return {
    centre, resize,
    get speed() { return speed; },
    run(on) { if (calm.matches) { draw(0); return; } if (on === running) return; running = on; last = 0; if (on) requestAnimationFrame(frame); },
    get pos() { return pos; },
    /** Hands the road to a game, or takes it back with null. */
    play(rules) { game = rules; slide.to(rules ? .5 : .69); if (rules) speed = Math.max(speed, 45); else lean.to(0); },
    /** Swings round a corner: the view sweeps past and the new road slides in from that side. */
    corner(side) { facing += side; swing.jump(-side * .9); swing.to(0, side * 1.5); lean.jump(side); lean.to(0); },
    crash() { speed = 0; nose.to(0, 16); },
    lean: (v) => lean.to(v),
    flash() { bright = 2.6; const fade = () => { bright += (1 - bright) * .05; if (bright > 1.02) requestAnimationFrame(fade); else bright = 1; }; fade(); },
  };
}
