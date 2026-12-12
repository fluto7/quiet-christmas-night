'use strict';

const controls = document.querySelector('#scene-controls');
const milkyWay = document.querySelector('#milky-way');
const typeStorageKey = 'quiet-christmas-night.scene-type';
const designWidth = 1600;
const designHeight = 900;
const maxCanvasWidth = 7680;
const maxCanvasHeight = 4320;
let milkyWayDrawn = false;

function drawMilkyWay() {
  const context = milkyWay.getContext('2d');
  if (!context) return false;

  let seed = 0x6d2b79f5;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  const lattice = Float32Array.from({ length: 128 * 128 }, random);
  function noise(x, y) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const u = x - ix;
    const v = y - iy;
    const sx = u * u * (3 - 2 * u);
    const sy = v * v * (3 - 2 * v);
    const row = (iy & 127) * 128;
    const next = ((iy + 1) & 127) * 128;
    const left = ix & 127;
    const right = (ix + 1) & 127;
    const top = lattice[row + left] * (1 - sx) + lattice[row + right] * sx;
    const bottom = lattice[next + left] * (1 - sx) + lattice[next + right] * sx;
    return top * (1 - sy) + bottom * sy;
  }

  const width = designWidth;
  const height = designHeight;
  context.setTransform(milkyWay.width / width, 0, 0, milkyWay.height / height, 0, 0);

  // Diffuse light and resolved stars sample the same warped dust and density field.
  const step = 2;
  const haze = document.createElement('canvas');
  haze.width = width / step;
  haze.height = height / step;
  const hazeContext = haze.getContext('2d');
  if (!hazeContext) return false;
  const pixels = hazeContext.createImageData(haze.width, haze.height);
  // Keep the original acceptance field separate. Changing which samples consume
  // random numbers would move stars across the entire sky after a local edit.
  const density = new Float32Array(haze.width * haze.height);
  const gain = new Float32Array(density.length).fill(1);
  // Thin the swollen upper shoulder just before the first break in the dust lane.
  function shoulderWeight(x, y) {
    const along = x - .36 * width;
    const across = y - .46 * height + .28 * along;
    return Math.exp(-((along / 112) ** 2 + (across / 80) ** 2));
  }
  for (let col = 0; col < haze.width; col++) {
    const x = (col + .5) * step;
    const t = x / width;
    const axis = height * (.907 - 1.015 * t) + 21 * (noise(t * 7, 9) - .5);
    const spread = (122 - 56 * t) * (.8 + .48 * noise(t * 8, 13));
    const laneCenter = 35 * (noise(t * 9, 33) - .5) + 16 * Math.sin(t * 20);
    const laneWidth = 3 + 40 * (1 - t) ** 2 * (.55 + .9 * noise(t * 17, 19));
    // Gaps in the dust let light cross the middle of the band.
    const bridges = .94 * Math.exp(-(((t - .38) / .040) ** 2)) +
      .88 * Math.exp(-(((t - .57) / .062) ** 2));
    const dustStrength = (1 - bridges) * (1 - .89 * t ** 1.25);
    // Taper the dust detail out before the first natural crossing.
    const left = Math.max(0, Math.min(1, (.35 - t) / .11));
    const openings = .15 * Math.exp(-(((t - .098) / .018) ** 2)) +
      .17 * Math.exp(-(((t - .243) / .022) ** 2));
    const center = Math.exp(-(((t - .485) / .048) ** 2));
    const shoulderTail = Math.exp(-(((t - .274) / .065) ** 2));
    for (let row = 0; row < haze.height; row++) {
      const y = (row + .5) * step;
      const offset = y - axis;
      if (Math.abs(offset) > 3 * spread) continue;
      const broad = noise(x / 110, y / 90);
      const mid = noise(x / 34 + 2.2 * broad, y / 27 + 1.6 * broad);
      const fine = noise(x / 10 + 1.2 * mid, y / 9 + .8 * mid);
      const grain = noise(x / 3.7, y / 3.7);
      const clouds = .39 * broad + .31 * mid + .21 * fine + .09 * grain;
      const edge = offset / spread + .52 * (broad - .5);
      const envelope = Math.exp(-1.3 * edge * edge);
      const laneOffset = offset - laneCenter + 39 * (mid - .5) + 17 * (fine - .5);
      const dust = Math.exp(-((laneOffset / laneWidth) ** 2)) * dustStrength;
      const haloDistance = ((x - .5 * width) / 102) ** 2 + ((y - .30 * height) / 85) ** 2;
      const halo = Math.exp(-haloDistance);
      const cloudLight = .16 + 3.6 * clouds ** 2.35;
      const light = envelope * (1 - .96 * dust) * (1 - .67 * halo) * cloudLight;
      const index = row * haze.width + col;
      density[index] = light;
      // Let faint, irregular light through the left rift. Preserve its dark spine.
      let transmission = 1 - .96 * dust;
      if (left > 0) {
        const wisps = noise(x / 19 + mid, y / 14 + fine) - .5;
        const widthHere = laneWidth * (1 + .16 * wisps);
        const depth = Math.exp(-(((laneOffset + 8 * wisps) / widthHere) ** 2));
        const veil = depth * dustStrength;
        transmission += left * (.96 * dust - (.92 - openings) * veil);
      }

      // Fill the dim saddle below the beacon, leaving its golden core clear.
      const underStar = center * Math.exp(-(((offset + 2) / 53) ** 2));
      const adjusted = envelope * transmission * (1 - .58 * halo) * cloudLight;
      gain[index] = Math.min(1.25, Math.sqrt(adjusted / light));
      const bridge = .105 * underStar * (.5 + mid) * transmission;
      const tail = shoulderTail * Math.exp(-(((offset + 95) / 48) ** 2));
      pixels.data[index * 4] = 157;
      pixels.data[index * 4 + 1] = 179;
      pixels.data[index * 4 + 2] = 211;
      const diffuse = .51 * (1 - Math.exp(-.49 * (adjusted + bridge) ** 1.32));
      pixels.data[index * 4 + 3] = 255 * (diffuse * (1 - .33 * shoulderWeight(x, y)) +
        .020 * tail * (.45 + mid) * transmission);
    }
  }
  hazeContext.putImageData(pixels, 0, 0);
  context.drawImage(haze, 0, 0, width, height);

  const colors = ['#d4dff1', '#c0d0e6', '#e1e5ea', '#b0c6e4', '#e9ddce'];
  for (let i = 0; i < 235000; i++) {
    let x = random() * width;
    let y = random() * height;
    const light = density[Math.floor(y / step) * haze.width + Math.floor(x / step)];
    const sample = random();
    const probability = Math.min(1, .88 * light);
    if (sample >= probability) continue;
    const size = random() ** 3;
    const radius = .20 + .65 * size;
    const color = colors[Math.floor(random() * colors.length)];
    let alpha = (.34 + .42 * random() + .18 * size) * Math.min(1, .64 + .55 * light);
    // Spread the shoulder into the sparse region to its left without rerolling the sky.
    const shoulder = shoulderWeight(x, y);
    if (sample >= probability * (1 - .40 * shoulder)) {
      if (sample >= probability * (1 - .10 * shoulder)) continue;
      x -= width * (.055 + .065 * ((i * .61803399) % 1));
      y += height * (.004 + .063 * ((i * .41421356) % 1));
      // Keep the transferred stars on the shoulder-facing side of the dust lane.
      const aboveLane = height * (.907 - 1.015 * x / width) - y;
      alpha *= Math.max(0, Math.min(1, (aboveLane - 12) / 55));
    }
    const cell = Math.floor(y / step) * haze.width + Math.floor(x / step);
    // Let the finest points recede while keeping the bright stars distinct.
    alpha *= (gain[cell] ?? 1) * (1 - .12 * (1 - size) ** 2);
    context.fillStyle = color;
    context.globalAlpha = Math.min(1, alpha);
    context.beginPath();
    context.arc(x, y, radius, 0, 2 * Math.PI);
    context.fill();
  }
  context.globalAlpha = 1;
  return true;
}

function renderMilkyWay() {
  const { width, height } = milkyWay.parentElement.getBoundingClientRect();
  if (!width || !height) return;

  // Match physical display pixels through 8K UHD.
  const scale = Math.min(window.devicePixelRatio || 1, maxCanvasWidth / width, maxCanvasHeight / height);
  const pixelWidth = Math.max(1, Math.round(width * scale));
  const pixelHeight = Math.max(1, Math.round(height * scale));
  if (milkyWayDrawn && milkyWay.width === pixelWidth && milkyWay.height === pixelHeight) return;
  milkyWay.width = pixelWidth;
  milkyWay.height = pixelHeight;
  milkyWayDrawn = drawMilkyWay();
}

function selectScene(type) {
  if (type === '2') renderMilkyWay();
  const selected = type === '2' && milkyWayDrawn ? '2' : '1';
  milkyWay.hidden = selected !== '2';
  for (const button of controls.querySelectorAll('button[value]')) {
    button.setAttribute('aria-pressed', String(button.value === selected));
  }
  return selected;
}

let initialType;
try {
  initialType = localStorage.getItem(typeStorageKey);
} catch {
  // The scene can still be selected when browser storage is unavailable.
}
selectScene(initialType || '2');

let resizeTimer;
function updateVisibleMilkyWay() {
  clearTimeout(resizeTimer);
  if (milkyWay.hidden) return;
  resizeTimer = setTimeout(() => {
    if (!milkyWay.hidden) renderMilkyWay();
  }, 120);
}

new ResizeObserver(updateVisibleMilkyWay).observe(milkyWay.parentElement);

function watchPixelRatio() {
  const query = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
  query.addEventListener('change', () => {
    updateVisibleMilkyWay();
    watchPixelRatio();
  }, { once: true });
}
watchPixelRatio();

const corner = document.querySelector('#scene-corner');
const openButton = document.querySelector('#scene-open');
const closeButton = document.querySelector('#scene-close');
let hoverTimer;
let menuOpen = false;

function setMenuOpen(open, moveFocus = false) {
  clearTimeout(hoverTimer);
  openButton.setAttribute('aria-expanded', String(open));
  openButton.hidden = open;
  menuOpen = open;
  controls.toggleAttribute('inert', !open);
  if (moveFocus) (open ? closeButton : openButton).focus({ preventScroll: true });
}

// Track the whole corner so moving between buttons never closes the menu.
// A short delay lets a direct click land on the opener before the buttons appear.
corner.addEventListener('pointerenter', event => {
  if (event.pointerType === 'mouse' && !event.buttons && !menuOpen) {
    hoverTimer = setTimeout(() => setMenuOpen(true), 100);
  }
});
corner.addEventListener('pointerdown', () => clearTimeout(hoverTimer));
corner.addEventListener('pointerleave', event => {
  if (event.pointerType !== 'mouse') return;
  clearTimeout(hoverTimer);
  if (!controls.querySelector(':focus-visible')) setMenuOpen(false);
});

openButton.addEventListener('click', event => setMenuOpen(true, event.detail === 0));
closeButton.addEventListener('click', event => setMenuOpen(false, event.detail === 0));
corner.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menuOpen) {
    event.preventDefault();
    setMenuOpen(false, true);
  }
});

controls.addEventListener('click', event => {
  const button = event.target.closest('button[value]');
  if (!button) return;
  const selected = selectScene(button.value);
  try {
    localStorage.setItem(typeStorageKey, selected);
  } catch {
    // Keep the selection for this page even if it cannot be saved.
  }
});

document.addEventListener('click', event => {
  if (corner.contains(event.target)) return;
  if (menuOpen) setMenuOpen(false);
  else toggleFullscreen();
});
