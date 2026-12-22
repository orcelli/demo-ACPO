// ============================================================================
//  ACPO — cena 3D do Solanas (construção guiada pelo scroll)
//  Etapas: 1 Preparação do terreno · 2 Fundações · 3 Estrutura · 4 Alvenaria
//          5 Esquadrias e instalações · 6 Fachada e revestimentos · 7 Paisagismo e entrega
//  Unidade: 1 = 1 metro. Fachada principal voltada para +z.
// ============================================================================
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = t => 1 - Math.pow(1 - t, 3);
const smooth = t => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
let seed = 7;
const rnd = (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (seed / 2147483647) * (b - a); };

/* ============================== renderer =============================== */
const canvas = document.getElementById('scene');
const stage = canvas.parentElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
// qualidade adaptativa: celular/tablet começam mais leves; se o FPS cair, a resolução baixa sozinha
const MOBILE = matchMedia('(max-width: 1100px), (pointer: coarse)').matches;
let quality = MOBILE ? 1.25 : 1.5;
const applyDPR = () => renderer.setPixelRatio(Math.min(devicePixelRatio, quality));
applyDPR();
window.__t0 = performance.now();
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), .04).texture;
scene.environmentIntensity = .45;

// névoa urbana: radial (distância real até a câmera) e com transição suave
// a distância é medida por pixel: por vértice, planos grandes (campo, asfalto) ficavam cobertos de névoa
THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vFogPos;\n#endif';
THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\n vFogPos = mvPosition.xyz;\n#endif';
THREE.ShaderChunk.fog_pars_fragment = THREE.ShaderChunk.fog_pars_fragment.replace('varying float vFogDepth;', 'varying vec3 vFogPos;');
THREE.ShaderChunk.fog_fragment = THREE.ShaderChunk.fog_fragment.replace('smoothstep( fogNear, fogFar, vFogDepth )', 'pow( smoothstep( fogNear, fogFar, length( vFogPos ) ), .8 )');
const HORIZON = new THREE.Color('#d6d6d2');
scene.fog = new THREE.Fog(HORIZON.clone(), 200, 780);
const HAZE_DAY = HORIZON.clone(), HAZE_DUSK = new THREE.Color('#e2cbb3');   // fim de tarde: leve tom quente no horizonte
const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { top: { value: new THREE.Color('#6f86a0') }, mid: { value: new THREE.Color('#b3c0cc') }, bot: { value: HORIZON.clone() } },
  vertexShader: `varying vec3 vP; void main(){ vP = (modelMatrix*vec4(position,1.)).xyz; gl_Position = projectionMatrix*viewMatrix*vec4(vP,1.); }`,
  fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 bot; varying vec3 vP;
    void main(){ float h = normalize(vP).y; vec3 c = mix(bot, mid, smoothstep(-.02, .22, h)); c = mix(c, top, smoothstep(.2, .75, h)); gl_FragColor = vec4(c,1.); }`,
}));
scene.add(sky);
const SKY_T = new THREE.Color('#6f86a0'), SKY_M = new THREE.Color('#b3c0cc'), SKY_T2 = new THREE.Color('#a7b3bd'), SKY_M2 = new THREE.Color('#cdd2d3');

const camera = new THREE.PerspectiveCamera(32, 1, 8, 2000);
const hemi = new THREE.HemisphereLight(0xdfe6ef, 0x5d5446, .7);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffdcb4, 2.5);
sun.position.set(-95, 75, 115);
sun.target.position.set(0, 0, -10);
sun.castShadow = true;
sun.shadow.mapSize.set(MOBILE ? 1536 : 2048, MOBILE ? 1536 : 2048);
Object.assign(sun.shadow.camera, { left: -80, right: 80, top: 60, bottom: -50, near: 40, far: 360 });
sun.shadow.bias = -.0002;
sun.shadow.normalBias = .04;
scene.add(sun, sun.target);

/* ============================== texturas =============================== */
function tex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}
function speckle(ctx, w, h, amt, n, s0 = 1, s1 = 2) {
  const im = ctx.getImageData(0, 0, w, h), d = im.data;
  for (let i = 0; i < n; i++) {
    const v = (Math.random() - .5) * amt, c = v > 0 ? 255 : 0, a = Math.abs(v) / 255, s = Math.round(s0 + Math.random() * (s1 - s0));
    const x0 = Math.random() * w | 0, y0 = Math.random() * h | 0;
    for (let y = y0; y < y0 + s && y < h; y++) for (let x = x0; x < x0 + s && x < w; x++) {
      const k = (y * w + x) * 4; d[k] += (c - d[k]) * a; d[k + 1] += (c - d[k + 1]) * a; d[k + 2] += (c - d[k + 2]) * a;
    }
  }
  ctx.putImageData(im, 0, 0);
}
const stucco = (base, amt = 34) => tex(256, 256, (c, w, h) => { c.fillStyle = base; c.fillRect(0, 0, w, h); speckle(c, w, h, amt, 14000); });
const T = {
  // concreto aparente: manchas de cura, juntas das chapas de fôrma e furos de tirante
  concrete: tex(512, 512, (c, w, h) => {
    c.fillStyle = '#a9a59d'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) {
      const x = Math.random() * w, y = Math.random() * h, r = 20 + Math.random() * 90, d = Math.random() < .5 ? '70,68,64' : '215,212,205';
      for (const ox of [0, -w, w]) for (const oy of [0, -h, h]) {
        const g = c.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        g.addColorStop(0, `rgba(${d},.16)`); g.addColorStop(1, `rgba(${d},0)`); c.fillStyle = g; c.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
      }
    }
    speckle(c, w, h, 50, 40000, 1, 3);
    c.fillStyle = 'rgba(40,38,34,.22)'; for (let y = 0; y < h; y += 128) c.fillRect(0, y, w, 2); c.fillRect(0, 0, 2, h); c.fillRect(256, 0, 2, h);
    c.fillStyle = 'rgba(30,28,26,.4)'; for (let y = 64; y < h; y += 128) for (let x = 64; x < w; x += 128) { c.beginPath(); c.arc(x, y, 3, 0, 7); c.fill(); }
  }),
  ply: tex(256, 256, (c, w, h) => {                                             // compensado de fôrma
    c.fillStyle = '#a58a66'; c.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 2) { c.fillStyle = `rgba(${Math.random() < .5 ? '80,50,20' : '235,200,140'},${Math.random() * .16})`; c.fillRect(0, y, w, 2); }
    speckle(c, w, h, 40, 5000); c.fillStyle = 'rgba(50,30,12,.5)'; c.fillRect(0, 0, w, 2); c.fillRect(0, 0, 2, h);
  }),
  mesh: tex(128, 128, (c, w, h) => { c.clearRect(0, 0, w, h); c.fillStyle = '#5b3b2a'; for (let i = 0; i < w; i += 16) { c.fillRect(i, 0, 4, h); c.fillRect(0, i, w, 4); } }),
  net: tex(128, 128, (c, w, h) => { c.fillStyle = 'rgba(222,120,62,.16)'; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(206,104,48,.5)'; for (let i = 0; i < w; i += 16) { c.fillRect(i, 0, 3, h); c.fillRect(0, i, w, 3); } c.fillStyle = '#b39a74'; c.fillRect(0, 0, w, 12); c.fillRect(0, h / 2 - 5, w, 10); }),
  block: tex(256, 256, (c, w, h) => {
    c.fillStyle = '#a79d90'; c.fillRect(0, 0, w, h);                              // junta de argamassa
    for (let r = 0; r < 4; r++) for (let k = -1; k < 3; k++) {
      const x = k * 128 + (r % 2 ? 64 : 0);
      c.fillStyle = `hsl(${15 + Math.random() * 7},${40 + Math.random() * 12}%,${44 + Math.random() * 10}%)`; c.fillRect(x + 3, r * 64 + 3, 122, 58);
      c.fillStyle = 'rgba(70,28,12,.22)'; for (let q = 1; q < 5; q++) c.fillRect(x + 3, r * 64 + 3 + q * 11.6, 122, 2);
    }
    speckle(c, w, h, 50, 12000, 1, 2);
  }),
  stone: tex(512, 512, (c, w, h) => {                                           // pedra irregular (canjiquinha) como na foto
    c.fillStyle = '#25211c'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      const x = Math.random() * w, y = Math.random() * h, a = 7 + Math.random() * 15, b = 4 + Math.random() * 8, l = 20 + Math.random() * 34;
      for (const ox of [0, -w, w]) for (const oy of [0, -h, h]) {
        if (x + ox < -30 || x + ox > w + 30 || y + oy < -30 || y + oy > h + 30) continue;
        c.save(); c.translate(x + ox, y + oy); c.rotate(i * 1.7 % .9 - .45);
        c.fillStyle = 'rgba(18,15,12,.75)'; c.beginPath(); c.ellipse(1.5, 2, a, b, 0, 0, 7); c.fill();
        c.fillStyle = `hsl(${34 + i % 9},${12 + i % 11}%,${l}%)`; c.beginPath(); c.ellipse(0, 0, a, b, 0, 0, 7); c.fill(); c.restore();
      }
    }
    speckle(c, w, h, 60, 26000, 1, 2);
  }),
  // grama: 1 repetição = 48 m, manchas grandes (sem emenda) + textura fina de folhas
  grass: tex(1024, 1024, (c, w, h) => {
    c.fillStyle = '#687745'; c.fillRect(0, 0, w, h);
    const cols = ['88,104,52', '126,136,78', '146,140,88', '78,94,48', '104,118,62'];
    for (let i = 0; i < 320; i++) {
      const x = Math.random() * w, y = Math.random() * h, r = 18 + Math.random() * 130, col = cols[i % cols.length];
      for (const ox of [0, -w, w]) for (const oy of [0, -h, h]) {
        const g = c.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        g.addColorStop(0, `rgba(${col},.32)`); g.addColorStop(1, `rgba(${col},0)`);
        c.fillStyle = g; c.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
      }
    }
    speckle(c, w, h, 56, 110000, 1, 2);
    c.lineWidth = 1;
    for (let i = 0; i < 26000; i++) {
      const x = Math.random() * w, y = Math.random() * h;
      c.strokeStyle = Math.random() < .55 ? 'rgba(42,56,24,.28)' : 'rgba(170,178,116,.22)';
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.random() * 3 - 1.5, y - 2 - Math.random() * 3); c.stroke();
    }
  }),
  // asfalto: 1 repetição = 8 m — agregado, remendos e marcas de pneu
  asphalt: tex(512, 512, (c, w, h) => {
    c.fillStyle = '#46494c'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) {
      const x = Math.random() * w, y = Math.random() * h, r = 20 + Math.random() * 70;
      for (const ox of [0, -w, w]) for (const oy of [0, -h, h]) {
        const g = c.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        const d = Math.random() < .5 ? '20,22,24' : '110,112,114';
        g.addColorStop(0, `rgba(${d},.18)`); g.addColorStop(1, `rgba(${d},0)`);
        c.fillStyle = g; c.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
      }
    }
    speckle(c, w, h, 80, 60000, 1, 2);
    c.fillStyle = 'rgba(15,16,18,.10)'; c.fillRect(0, h * .22, w, h * .07); c.fillRect(0, h * .68, w, h * .07);
  }),
  dirt: tex(256, 256, (c, w, h) => { c.fillStyle = '#8c7b63'; c.fillRect(0, 0, w, h); speckle(c, w, h, 70, 20000, 1, 4); }),
  paving: tex(256, 256, (c, w, h) => { c.fillStyle = '#c8c1b5'; c.fillRect(0, 0, w, h); speckle(c, w, h, 30, 8000); c.fillStyle = 'rgba(0,0,0,.12)'; for (let i = 0; i < w; i += 64) { c.fillRect(i, 0, 2, h); c.fillRect(0, i, w, 2); } }),
  rail: tex(256, 64, (c, w, h) => { c.clearRect(0, 0, w, h); c.fillStyle = '#23262a'; for (let x = 2; x < w; x += 16) c.fillRect(x, 0, 4, h); c.fillRect(0, 0, w, 5); c.fillRect(0, h - 5, w, 5); }),
  fence: tex(128, 128, (c, w, h) => { c.clearRect(0, 0, w, h); c.fillStyle = '#1b1a18'; for (let i = 0; i < w; i += 16) { c.fillRect(i, 0, 7, h); c.fillRect(0, i, w, 7); } }),
};
// vidros: porta de sacada (alta) e janela; acesos (com cortina) ou escuros (reflexo do céu)
function glassCanvas(kind, tall) {
  return tex(128, tall ? 256 : 128, (c, w, h) => {
    c.fillStyle = '#1a1d20'; c.fillRect(0, 0, w, h);
    const g = c.createLinearGradient(0, 0, 0, h);
    if (kind === 'dark') { g.addColorStop(0, '#8698aa'); g.addColorStop(1, '#2f3a45'); }
    else if (kind === 'warm') { g.addColorStop(0, '#c98a4a'); g.addColorStop(1, '#f2c27f'); }
    else { g.addColorStop(0, '#b9a183'); g.addColorStop(1, '#e8d3b2'); }
    c.fillStyle = g; c.fillRect(6, 6, w - 12, h - 12);
    if (kind !== 'dark') {                    // cortinas
      for (let x = 6; x < w - 6; x += 6) { c.fillStyle = `rgba(${x % 12 ? 255 : 120},${x % 12 ? 240 : 90},${x % 12 ? 220 : 60},.16)`; c.fillRect(x, 6, 4, h - 12); }
      c.fillStyle = 'rgba(70,45,25,.28)'; c.fillRect(6, h * .78, w - 12, h * .22 - 6);
    } else {
      c.fillStyle = 'rgba(255,255,255,.12)'; c.beginPath(); c.moveTo(6, h * .7); c.lineTo(w * .55, 6); c.lineTo(w * .8, 6); c.lineTo(6, h * .95); c.fill();
    }
    if (kind === 'shut') { c.fillStyle = '#2b2b2b'; c.fillRect(6, 6, w - 12, h * .6); c.fillStyle = 'rgba(0,0,0,.35)'; for (let y = 8; y < h * .6; y += 5) c.fillRect(6, y, w - 12, 1); }
    c.fillStyle = '#1a1d20';
    if (tall) c.fillRect(w / 2 - 2, 0, 4, h); else { c.fillRect(w / 2 - 2, 0, 4, h); }
  });
}
const glassMat = (kind, tall) => {
  const map = glassCanvas(kind, tall);
  return new THREE.MeshStandardMaterial({ map, emissiveMap: kind === 'dark' ? null : map, emissive: new THREE.Color(kind === 'dark' ? '#000' : '#fff'), emissiveIntensity: 0, roughness: .12, metalness: .15 });
};
const tapumeTex = tex(1024, 256, (c, w, h) => {
  c.fillStyle = '#f2efe9'; c.fillRect(0, 0, w, h);
  c.fillStyle = '#f8b23d'; c.fillRect(0, h - 34, w, 34);
  c.fillStyle = '#11181c'; c.fillRect(0, h - 40, w, 6);
  c.font = 'italic 900 96px Archivo, Arial Black, sans-serif'; c.textBaseline = 'middle';
  c.fillStyle = '#f8b23d'; c.fillText('//', 60, 104); c.fillStyle = '#11181c'; c.fillText('ACPO', 140, 104);
  c.font = '700 30px Figtree, Arial, sans-serif'; c.fillStyle = '#11181c'; c.fillText('SOLANAS · EM CONSTRUÇÃO', 560, 104);
  for (let x = 0; x < w; x += 128) { c.fillStyle = 'rgba(0,0,0,.08)'; c.fillRect(x, 0, 2, h); }
});

/* ============================== geometria ============================== */
// UV em metros: a textura repete a cada `s` metros em qualquer face da caixa
function boxUV(geo, w, h, d, s) {
  const uv = geo.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) { const i = f * 4 + v; uv.setXY(i, uv.getX(i) * dims[f][0] / s, uv.getY(i) * dims[f][1] / s); }
  uv.needsUpdate = true; return geo;
}
// caixa por limites (x0..x1, y0..y1, z0..z1) — evita sobreposições/coincidências de faces
function B(parent, mat, x0, x1, y0, y1, z0, z1, { uv = 1, cast = true } = {}) {
  const w = x1 - x0, h = y1 - y0, d = z1 - z0;
  const g = new THREE.BoxGeometry(w, h, d);
  if (uv) boxUV(g, w, h, d, uv);
  const m = new THREE.Mesh(g, mat);
  m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  m.castShadow = cast; m.receiveShadow = true;
  parent.add(m); return m;
}
const BS = (p, m, x0, x1, ...r) => { B(p, m, x0, x1, ...r); B(p, m, -x1, -x0, ...r); };   // espelhado em x
function plane(parent, mat, w, h, x, y, z, uvx = 1, uvy = 1) {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * uvx, uv.getY(i) * uvy);
  const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); m.receiveShadow = true; parent.add(m); return m;
}
const std = (o) => new THREE.MeshStandardMaterial({ roughness: .85, ...o });
const dummy0 = new THREE.Object3D();

/* ========================= ambient occlusion =========================== */
// AO analítico, calculado no próprio material a partir da posição no prédio (sem passe de tela inteira):
// custa quase nada por pixel, funciona no celular e não quebra as folhas recortadas das árvores.
const AO = { uTop: { value: 0 } };                                              // altura já coberta por laje
const AO_FN = {
  building: `
    float aoCalc(vec3 p){
      p.y = p.y < 3.5 ? p.y / 1.1667 : 3. + (p.y - 3.5) / .932;
      if (p.y > uTop) return 1.;
      float ax = abs(p.x), zf = ax > 26.35 ? 1.1 : -.04, fy = mod(p.y - .15, 3.), dC = max(0., 2.82 - fy);
      float depth = max(0., min(min(zf - p.z, p.z + 15.98), 37.55 - ax));
      float ao = 1. - .62 * smoothstep(0., 5.5, depth);
      ao -= smoothstep(.02, .7, depth) * (.26 * exp(-dC * 1.5) + .16 * exp(-fy * 2.2));
      if (p.z > -.1 && p.y > 3. && p.y < 18.) {
        float e1 = min(ax - .78, 9.54 - ax), e2 = min(ax - 16.76, 25.54 - ax), e = max(e1, e2);
        if (e > 0.) ao -= smoothstep(2.9, 0., p.z) * (.42 * exp(-dC * 1.1) + .2 * exp(-fy * 2.5) + .3 * exp(-e * 1.4));
      }
      return clamp(ao, .2, 1.);
    }`,
  house: `float aoCalc(vec3 p){ return 1. - .38 * exp(-max(0., p.y - .14) * 1.3) - .34 * exp(-vEave * 1.8); }`,
};
function withAO(m, kind = 'building') {
  m.onBeforeCompile = sh => {
    sh.uniforms.uTop = AO.uTop;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAoP; varying float vEave;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 aoW = vec4(transformed, 1.); vEave = 9.;
        #ifdef USE_INSTANCING
          aoW = instanceMatrix * aoW; vEave = (.5 - position.y) * length(instanceMatrix[1].xyz);
        #endif
        vAoP = (modelMatrix * aoW).xyz;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vAoP; varying float vEave; uniform float uTop;' + AO_FN[kind])
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        float aoV = aoCalc(vAoP);
        reflectedLight.indirectDiffuse *= aoV; reflectedLight.indirectSpecular *= aoV * aoV; reflectedLight.directDiffuse *= mix(1., aoV, .45);`);
  };
  m.customProgramCacheKey = () => 'ao-' + kind;
  return m;
}
// cópia de um material que só aparece de um lado de um plano (alvenaria subindo, revestimento descendo)
function clipGroup(g, plane, side) {
  const map = new Map();
  g.children.forEach(ch => {
    if (!map.has(ch.material)) { const c = ch.material.clone(); c.clippingPlanes = [plane]; c.clipShadows = true; if (side) c.side = side; map.set(ch.material, withAO(c)); }
    ch.material = map.get(ch.material);
  });
}

/* ============================== materiais ============================== */
const M = {
  concrete: std({ map: T.concrete, roughness: .95 }),
  block: std({ map: T.block, roughness: .95 }),
  white: std({ map: stucco('#efe8dc', 24), roughness: .7 }),
  rust: std({ map: stucco('#93522f', 44), roughness: .85 }),
  rustDark: std({ map: stucco('#613824', 32), roughness: .85 }),
  charcoal: std({ map: stucco('#2d2b29', 26), roughness: .8 }),
  graphite: std({ map: stucco('#3d4146', 26), roughness: .8 }),
  stone: std({ map: T.stone, roughness: .55, metalness: .05 }),
  taupe: std({ map: stucco('#6d665c', 26), roughness: .85 }),
  umber: std({ map: stucco('#5b4433', 26), roughness: .85 }),
  umberDark: std({ map: stucco('#443f37', 24), roughness: .85 }),
  slab: std({ map: stucco('#7e7b77', 26), roughness: .85 }),
  alu: std({ color: '#1e2124', roughness: .35, metalness: .7 }),
  rail: std({ map: T.rail, alphaTest: .5, side: THREE.DoubleSide, roughness: .4, metalness: .6 }),
  glassRail: new THREE.MeshPhysicalMaterial({ color: '#8ea7b8', roughness: .04, transparent: true, opacity: .42, depthWrite: false }),
  fence: std({ map: T.fence, alphaTest: .5, side: THREE.DoubleSide, roughness: .5, metalness: .5 }),
  downlight: new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: new THREE.Color('#ffd7a0'), emissiveIntensity: 0 }),
  grass: std({ map: T.grass, roughness: 1 }),
  asphalt: std({ map: T.asphalt, roughness: .95 }),
  dirt: std({ map: T.dirt, roughness: 1, transparent: true, opacity: 0, depthWrite: false }),
  paving: std({ map: T.paving, roughness: .9 }),
  curb: std({ color: '#bdb6aa', roughness: .9 }),
  tapume: std({ map: tapumeTex, roughness: .8, transparent: true, opacity: 0 }),
  ply: std({ map: T.ply, roughness: .9 }),
  prop: std({ color: '#b5502c', roughness: .6, metalness: .3 }),
  rebar: std({ color: '#6b4431', roughness: .8, metalness: .3 }),
  mesh: std({ map: T.mesh, transparent: true, depthWrite: false, roughness: .9 }),
  net: std({ map: T.net, transparent: true, side: THREE.DoubleSide, depthWrite: false, roughness: 1 }),
  render: std({ map: stucco('#87837c', 44), roughness: 1 }),
  leaf: std({ color: '#4c5b31', roughness: 1 }),
  leafLight: std({ color: '#7f9150', roughness: 1 }),
  hedge: std({ color: '#3f4c2a', roughness: 1 }),
  plume: std({ color: '#efe7d5', roughness: 1 }),
  trunk: std({ color: '#6a5a48', roughness: 1 }),
  palmTrunk: std({ color: '#8b7b63', roughness: 1 }),
  palmLeaf: std({ alphaTest: .4, roughness: .9, side: THREE.DoubleSide }),
};
const G = {
  doorWarm: glassMat('warm', true), doorSoft: glassMat('soft', true), doorDark: glassMat('dark', true),
  winWarm: glassMat('warm', false), winSoft: glassMat('soft', false), winDark: glassMat('dark', false), winShut: glassMat('shut', false),
};
[M.concrete, M.block, M.slab, M.ply, M.taupe, M.umber, M.umberDark, M.prop, M.rebar, ...Object.values(G)].forEach(m => withAO(m));
const pickDoor = () => { const r = rnd(); return r < .45 ? G.doorWarm : r < .75 ? G.doorSoft : G.doorDark; };
const pickWin = () => { const r = rnd(); return r < .3 ? G.winWarm : r < .5 ? G.winSoft : r < .75 ? G.winShut : G.winDark; };
const litMats = [G.doorWarm, G.doorSoft, G.winWarm, G.winSoft, G.winShut];

/* ============================== terreno ================================ */
const ground = plane(scene, M.grass, 1800, 1800, 0, 0, 0, 1800 / 48, 1800 / 48);
ground.rotation.x = -Math.PI / 2;
const lotPad = plane(scene, M.dirt, 100, 56, 0, .16, -18, 100 / 6, 56 / 6);   // terraplenagem (aparece e some)
lotPad.rotation.x = -Math.PI / 2;

/* ======================== 1 · tapume do canteiro ======================= */
const tapume = new THREE.Group(); scene.add(tapume);
const tp = (x0, x1, z0, z1) => B(tapume, M.tapume, x0, x1, 0, 2.4, z0, z1, { uv: 0 });
{ // UV do tapume repetindo a cada 10 m
  const seg = (x0, x1, z0, z1, len) => { const m = tp(x0, x1, z0, z1); const uv = m.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * len / 10); };
  seg(-48, 48, 9, 9.08, 96); seg(-48, 48, -46.08, -46, 96);
  seg(-48.08, -48, -46, 9, 55); seg(48, 48.08, -46, 9, 55);
}

/* ============================ 2 · fundações ============================ */
// eixos dos pilares: caem entre as aberturas da fachada, como num projeto estrutural de verdade
const XS = [-37.3, -31.35, -26, -22.1, -16.5, -10, -4.53, 0, 4.53, 10, 16.5, 22.1, 26, 31.35, 37.3];
const XT = [-27.2, -22.1, -16.5, -10, -4.53, 0, 4.53, 10, 16.5, 22.1, 27.2];      // 6º pavimento
const ZS = [-15.73, -8, -.29];
const found = new THREE.Group(); scene.add(found);
const foundEls = [];
XS.forEach((x, i) => ZS.forEach(z => {
  const g = new THREE.Group(); g.position.set(x, 0, z); found.add(g);
  B(g, M.concrete, -.65, .65, 0, .58, -.65, .65, { uv: 2 });                   // bloco de coroamento
  const pile = new THREE.Mesh(new THREE.CylinderGeometry(.35, .35, .5, 16), M.concrete);
  pile.position.y = -.2; g.add(pile);
  g.visible = false; foundEls.push({ g, t: (i / XS.length) * .6 + (z + 16) / 16 * .1 });
}));
ZS.forEach((z, k) => {                                                          // vigas baldrame
  const g = new THREE.Group(); found.add(g);
  B(g, M.concrete, -37.3, 37.3, .05, .5, z - .2, z + .2, { uv: 2 });
  g.visible = false; foundEls.push({ g, t: .72 + k * .08, sx: true });
});

{ // contrapiso do térreo, concretado depois das vigas baldrame
  const g = new THREE.Group(); g.position.x = -37.5; found.add(g);
  B(g, M.concrete, 0, 75, .02, .64, -15.9, 2.9, { uv: 3 });
  g.visible = false; foundEls.push({ g, t: 1, sx: true });
}

/* ============================ 3 · estrutura ============================ */
// MEDIDAS TIRADAS DA FOTO do Solanas (câmera a 1,6 m de altura, plano da parede escura = z 0):
//   térreo 3,50 m, pavimentos de 2,795 m; molduras e platibandas avançam 3,2 m; sacadas 2,9 m; alas 1,2 m.
// O código trabalha em pavimentos de 3 "unidades" e FY() converte para a altura real no final.
const FY = y => y < 3 ? y * 1.1667 : 3.5 + (y - 3) * .932;
const BAYS = [[.8, 9.55], [16.75, 25.55]];                                      // vãos de sacada (+ espelhados)
const FRONTS = [[-10.33, 10.33], [15.98, 37.55], [-37.55, -15.98]];             // trechos da frente (entre eles, os recuos escuros)
const SX = 37.55, X0 = -SX;
const struct = [];
const cageGeo = H => {                                                          // gaiola de aço do pilar
  const parts = [];
  for (const [x, z] of [[-.17, -.17], [.17, -.17], [-.17, .17], [.17, .17], [0, -.17], [0, .17]]) parts.push(new THREE.CylinderGeometry(.022, .022, H, 4, 1, true).translate(x, H / 2, z));
  for (let y = .2; y < H - .1; y += .35) parts.push(new THREE.CylinderGeometry(.26, .26, .03, 4, 1, true).rotateY(Math.PI / 4).translate(0, y, 0));
  return mergeGeometries(parts);
};
const CAGE = cageGeo(3.85), CAGE_TOP = cageGeo(2.7);
const propGeo = new THREE.CylinderGeometry(.045, .045, 1, 5, 1, true).translate(0, .5, 0);
function inst(parent, geo, mat, pts, sy = 1, cast = false) {
  const im = new THREE.InstancedMesh(geo, mat, pts.length), o = new THREE.Object3D();
  pts.forEach(([x, z], i) => { o.position.set(x, 0, z); o.scale.set(1, sy, 1); o.updateMatrix(); im.setMatrixAt(i, o.matrix); });
  im.castShadow = cast; im.receiveShadow = true; im.frustumCulled = false; parent.add(im); return im;
}
const grp = (y, x = 0) => { const g = new THREE.Group(); g.position.set(x, y, 0); g.visible = false; scene.add(g); return g; };
// pilares-parede que viram as colunas de pedra e as molduras brancas
const PIERS = [[-.72, .72, 2.6], [25.62, 26.26, 2.6], [-26.26, -25.62, 2.6], [9.62, 10.28, 3.08], [-10.28, -9.62, 3.08], [16.04, 16.68, 3.08], [-16.68, -16.04, 3.08]];
for (let i = 0; i < 7; i++) {
  const y0 = i * 3, top = i === 6, xs = top ? XT : XS, base = i === 0 ? 0 : top ? .25 : .15, H = top ? 3.295 : 2.985;   // o topo do pilar entra na laje: nunca no mesmo plano da fôrma
  const W = top ? 27.45 : SX, pts = xs.flatMap(x => ZS.map(z => [x, z]));
  if (!top) for (const x of [-37.3, -31.35, 31.35, 37.3]) pts.push([x, .85]);     // frente das alas
  const cage = grp(y0 + base), form = grp(y0 + 2.97), cols = grp(y0), props = grp(y0 + base), deck = grp(y0 + 3, X0), mesh = grp(y0 + 3, X0), slab = grp(y0 + 3, X0), net = grp(y0 + 3 + (i === 5 ? .25 : top ? .6 : .15));
  inst(cage, i >= 5 ? CAGE_TOP : CAGE, M.rebar, pts, i ? .932 : 1.1);
  pts.forEach(([x, z]) => {
    B(cols, M.concrete, x - .242, x + .242, base, H, z - .242, z + .242, { uv: 3 });   // 8 mm para dentro da borda da laje
    B(form, M.ply, x - .31, x + .31, base - 2.97, 0, z - .31, z + .31, { uv: 1.2 });
    for (const y of [-2.3, -1.5, -.7]) B(form, M.prop, x - .36, x + .36, y, y + .09, z - .36, z + .36, { uv: 0, cast: false });   // gravatas
  });
  if (!top) for (const [a, b, z] of PIERS) {
    const z0 = i === 0 ? z - .7 : .02;
    B(cols, M.concrete, a, b, base, H, z0, z, { uv: 3 });
    B(form, M.ply, a - .05, b + .05, base - 2.97, 0, z0 + .4, z + .05, { uv: 1.2 });
  }
  for (const [a, b, c, d] of [[-3, -2.8, -12, -9], [2.8, 3, -12, -9], [-2.8, 2.8, -12, -11.8]]) B(cols, M.concrete, a, b, base, H, c, d, { uv: 3 });   // caixa do elevador
  // laje principal, frente (sacadas, alas ou terraço) e vigas
  const yb = top ? .28 : -.03, yt = i === 5 ? .25 : top ? .6 : .15, zF = top ? 2.8 : -.04;
  B(slab, M.concrete, -W, W, yb, yt, -15.98, zF, { uv: 3 });
  const fronts = top ? [] : i === 5 ? FRONTS.map(([a, b]) => [a, b, 3.1]) : [[26.4, SX, 1.1], [-SX, -26.4, 1.1]];
  fronts.forEach(([a, b, z]) => B(slab, M.concrete, a, b, yb, yt, -.04, z, { uv: 3 }));
  if (i <= 4) for (const [a, b] of BAYS) BS(slab, M.slab, a, b, -.27, .13, -.04, 2.9, { uv: 2 });
  B(slab, M.concrete, -W + .02, W - .02, yb - .3, yb, -.3, -.06, { uv: 3 });
  B(slab, M.concrete, -W + .02, W - .02, yb - .3, yb, -15.96, -15.72, { uv: 3 });
  B(slab, M.concrete, -W + .02, W - .02, yb - .47, yb, -8.12, -7.88, { uv: 3 });
  if (!top) for (const s of [1, -1]) B(slab, M.concrete, s > 0 ? 26.42 : -W + .02, s > 0 ? W - .02 : -26.42, yb - .3, yb, .84, 1.08, { uv: 3 });
  xs.forEach(x => { const c = clamp(x, -W + .14, W - .14); B(slab, M.concrete, c - .12, c + .12, yb - .45, yb, -15.7, -.32, { uv: 3 }); });
  // fôrma: assoalho de compensado, longarinas e fechamento lateral
  B(deck, M.ply, -W + .015, W - .015, yb - .06, yb - .01, -15.9, top ? zF : -.1, { uv: 1.22 });
  for (const z of [-14, -11.6, -9.4, -6.4, -4, -1.6]) B(deck, M.ply, -W, W, yb - .2, yb - .06, z - .05, z + .05, { uv: 1.22, cast: false });
  if (top) B(deck, M.ply, -W, W, yb - .1, yt + .03, zF + .005, zF + .05, { uv: 1.22 });
  fronts.forEach(([a, b, z]) => { B(deck, M.ply, a + .015, b - .015, yb - .06, yb - .01, -.02, z, { uv: 1.22 }); B(deck, M.ply, a, b, yb - .2, yt + .03, z + .005, z + .05, { uv: 1.22 }); });
  BS(deck, M.ply, W + .03, W + .08, yb - .34, yt + .03, -15.98, zF, { uv: 1.22 });
  if (i <= 4) for (const [a, b] of BAYS) { BS(deck, M.ply, a, b, -.34, -.28, .06, 2.9, { uv: 1.22 }); BS(deck, M.ply, a, b, -.34, .16, 2.91, 2.96, { uv: 1.22 }); }
  const pp = []; for (let x = -W + .9; x < W; x += 1.9) for (const z of [-14, -11.6, -9.4, -6.4, -4, -1.6]) pp.push([x, z]);
  for (const [a, b] of BAYS) for (let x = a + .6; x < b; x += 1.7) for (const z of [1, 2.4]) if (!top) pp.push([x, z], [-x, z]);
  inst(props, propGeo, M.prop, pp, FY(y0 + 2.97 + yb - .2) - FY(y0 + base));
  { const m = plane(mesh, M.mesh, W * 2, 15.8, 0, yb + .03, -8, W * 2 / 1.6, 10); m.rotation.x = -Math.PI / 2; }
  // guarda-corpo provisório com tela
  const np = (x0, x1, z) => plane(net, M.net, x1 - x0, 1.2, (x0 + x1) / 2, .6, z, (x1 - x0) / 1.2, 1);
  if (i <= 4) for (const s of [1, -1]) for (const [a, b, z] of [[.8, 9.55, 2.8], [10.33, 15.98, -.12], [16.75, 25.55, 2.8], [26.4, 37.45, 1]]) s > 0 ? np(a, b, z) : np(-b, -a, z);
  else if (i === 5) { FRONTS.forEach(([a, b]) => np(a + .1, b - .1, 3)); np(10.33, 15.98, -.12); np(-15.98, -10.33, -.12); } else np(-W + .1, W - .1, zF - .1);
  np(-W + .1, W - .1, -15.9);
  for (const s of [1, -1]) { const z1 = top ? zF : i === 5 ? 3 : 1, L = 15.9 + z1; plane(net, M.net, L, 1.2, s * (W - .1), .6, -15.9 + L / 2, L / 1.2, 1).rotation.y = Math.PI / 2; }
  struct.push({ cage, form, cols, props, deck, mesh, slab, net });
}
// bandeja de proteção (NR-18), na altura da primeira laje
const tray = grp(3.0);
{
  B(tray, M.ply, -40, 40, -.06, 0, 3.3, 5.3, { uv: 1.22 });
  const lip = B(tray, M.ply, -40, 40, -.03, .03, -.45, .45, { uv: 1.22 }); lip.position.set(0, .31, 5.6); lip.rotation.x = -Math.PI / 4;
  for (const s of [1, -1]) B(tray, M.ply, s > 0 ? 37.75 : -40, s > 0 ? 40 : -37.75, -.06, 0, -16, 3.3, { uv: 1.22 });
  for (let x = -39; x <= 39; x += 2.6) B(tray, M.alu, x - .04, x + .04, -.16, -.06, 1.3, 5.3, { uv: 0, cast: false });
}

/* ============================ 4 · alvenaria ============================ */
// aberturas medidas na foto: [centro x, meia largura, base, topo] — valem para os dois lados
const O_BASE = [[1.28, .25, .15, 2.26], [3.08, .8, .15, 2.26], [6, .83, .15, 2.53], [8.76, .83, .15, 2.53], [11.7, .74, 1.03, 2.32], [14.6, .72, 1.03, 2.32], [17.92, .82, .15, 2.53], [20.67, .84, .15, 2.53], [23.44, .84, .15, 2.26], [25.05, .25, .15, 2.26]];
const O_WING = [[28.2, .8, 1.22, 2.49], [30.45, .25, 1.86, 2.49], [32.77, .79, 1.22, 2.49]];
const O_TOP = [[2.28, .82, .25, 2.3], [11.7, .74, 1.25, 2.33], [14.6, .72, 1.25, 2.33], [23.46, .82, .25, 2.3]];
const O_BLOCK = [[5.93, .81, .25, 2.57], [8.84, .86, .25, 2.57], [17.53, .8, .25, 2.57], [20.42, .78, .25, 2.57]];
const BLOCKS = [[4.38, 10.3], [15.98, 22]];                                     // volumes do 6º pavimento
const T_DOOR = [-6.2, -2.8];                                                    // porta de correr do 6º pavimento para o terraço (z)
const both = l => l.flatMap(([x, ...r]) => [[x, ...r], [-x, ...r]]);
const masonry = [], masonClip = [];
// UV pela posição real: as fiadas continuam alinhadas de um pano para o outro
function BW(p, x0, x1, y0, y1, z0, z1) {
  if (x1 - x0 < .02 || y1 - y0 < .02) return;
  const m = B(p, M.block, x0, x1, y0, y1, z0, z1, { uv: 0 }), a = m.geometry.attributes, q = m.position;
  for (let v = 0; v < a.uv.count; v++) {
    const x = a.position.getX(v) + q.x, y = a.position.getY(v) + q.y, z = a.position.getZ(v) + q.z;
    if (Math.abs(a.normal.getY(v)) > .5) a.uv.setXY(v, x / .8, z / .8); else a.uv.setXY(v, (Math.abs(a.normal.getX(v)) > .5 ? z : x) / .8, (y - .15) / .8);
  }
}
function wall(g, xs, y0, y1, z0, z1, open) {
  for (let k = 0; k < xs.length - 1; k++) {
    const a = xs[k] + .24, b = xs[k + 1] - .24; let x = a;
    for (const [cx, hw, lo, hi] of open.filter(o => o[0] > a && o[0] < b).sort((p, q) => p[0] - q[0])) {
      const l = Math.max(a, cx - hw), r = Math.min(b, cx + hw);
      BW(g, x, l, y0, y1, z0, z1);
      if (lo > y0 + .1) { BW(g, l, r, y0, lo - .1, z0, z1); B(g, M.concrete, l, r, lo - .1, lo, z0, z1 + .01, { uv: 2, cast: false }); }
      if (hi < y1 - .15) { B(g, M.concrete, l, r, hi, hi + .12, z0, z1 + .01, { uv: 2, cast: false }); BW(g, l, r, hi + .12, y1, z0, z1); }
      x = r;
    }
    BW(g, x, b, y0, y1, z0, z1);
  }
}
for (let i = 0; i < 7; i++) {
  const g = new THREE.Group(); g.position.y = i * 3; scene.add(g);
  const top = i === 6, W = top ? 27.43 : 37.53, y0 = i === 0 ? .56 : top ? .25 : .15, y1 = top ? 2.95 : 2.67;
  if (i === 0) wall(g, [-37.78, 37.78], y0, 2.95, -3.2, -3.01, Array.from({ length: 6 }, (_, k) => [-30 + k * 12, 2.5, .56, 2.6]));
  else if (!top) {
    wall(g, XS.filter(x => Math.abs(x) < 27), y0, y1, -.27, -.08, both(O_BASE));
    wall(g, [26.15, 31.35, 37.3], y0, y1, .88, 1.07, O_WING); wall(g, [-37.3, -31.35, -26.15], y0, y1, .88, 1.07, O_WING.map(([x, ...r]) => [-x, ...r]));
  } else {
    wall(g, XT, y0, y1, -.27, -.08, both(O_TOP));
    for (const [a, b] of BLOCKS) for (const s of [1, -1]) {
      wall(g, s > 0 ? [a - .24, b + .24] : [-b - .24, -a + .24], y0, 3.24, .64, .83, both(O_BLOCK));
      for (const x of [a, b - .19]) BW(g, s > 0 ? x : -x - .19, s > 0 ? x + .19 : -x, y0, 3.24, -.07, .63);
    }
  }
  const zf = i === 0 ? -3.2 : -.54;
  if (top) for (const s of [1, -1]) {                                            // terraço: vão da porta lateral e mureta de bloco
    const x0 = s > 0 ? W - .19 : -W, x1 = x0 + .19, [d0, d1] = T_DOOR;
    B(g, M.concrete, x0, x1, 2.5, 2.62, d0, d1, { uv: 2, cast: false }); BW(g, x0, x1, 2.62, y1, d0, d1);
    BW(g, s > 0 ? 16.05 : -37.35, s > 0 ? 37.35 : -16.05, .25, .43, 2.9, 3.08);
    BW(g, s > 0 ? 37.36 : -37.53, s > 0 ? 37.53 : -37.36, .25, .43, -15.9, 3.08);
  }
  if (top) BW(g, -10.28, 10.28, .25, .43, 2.9, 3.08);
  BW(g, -W + .3, W - .3, y0, y1, -15.94, -15.75);
  for (const s of [1, -1]) for (const [a, b] of [[-15.48, -8.25], ...(top ? [[-7.75, T_DOOR[0]], [T_DOOR[1], zf]] : [[-7.75, zf]]), ...(i && !top ? [[-.04, .6]] : [])]) BW(g, s > 0 ? W - .19 : -W, s > 0 ? W : -W + .19, y0, y1, a, b);
  for (const x of top ? [-16.5, 0, 16.5] : [-26, -16.5, -10, 0, 10, 16.5, 26]) for (const [a, b] of [[-15.7, -9], [-7.09, zf - .3]]) BW(g, x - .07, x + .07, y0, 2.49, a, b);  // paredes internas
  BW(g, -W + .4, -3, y0, 2.5, -7.24, -7.1); BW(g, 3, W - .4, y0, 2.5, -7.24, -7.1);                                                             // corredor
  g.visible = false; masonry.push(g); masonClip.push(new THREE.Plane(new THREE.Vector3(0, -1, 0), 0));
}

/* ===================== 5 · esquadrias e instalações ==================== */
const frames = [];
for (let i = 0; i < 7; i++) {
  const g = new THREE.Group(); g.position.y = i * 3; scene.add(g);
  const put = (list, z) => both(list).forEach(([x, hw, lo, hi]) => B(g, hw < .3 ? (lo > 1 ? G.winDark : G.doorDark) : lo < .5 ? pickDoor() : pickWin(), x - hw, x + hw, lo, hi, z, z + .1, { uv: 0, cast: false }));
  if (i === 0) for (let k = 0; k < 6; k++) { const cx = -30 + k * 12; B(g, G.winDark, cx - 2.5, cx + 2.5, .4, 2.6, -2.92, -2.84, { uv: 0, cast: false }); }
  else if (i < 6) { put(O_BASE, .085); put(O_WING, 1.21); }
  else {
    put(O_TOP, .085); put(O_BLOCK, .955);
    const zm = (T_DOOR[0] + T_DOOR[1]) / 2;
    for (const [a, b] of [[T_DOOR[0], zm], [zm, T_DOOR[1]]]) for (const s of [1, -1]) B(g, G.doorWarm, s > 0 ? 27.565 : -27.665, s > 0 ? 27.665 : -27.565, .345, 2.5, a, b, { uv: 0, cast: false });
  }
  g.visible = false; frames.push(g);
}

/* ===================== 6 · fachada e revestimentos ===================== */
const facade = [], T_BACK = -8;                                                 // fundo do terraço (z)
const box2 = (g, m, a, b, ...r) => BS(g, m, a, b, ...r);
for (let i = 0; i < 7; i++) {
  const g = new THREE.Group(); g.position.y = i * 3; scene.add(g);
  const Z0 = .02, Z1 = .08;
  if (i === 0) {
    B(g, M.charcoal, -37.6, 37.6, .62, 2.99, -3, -2.94, { uv: 2 });              // térreo recuado
    B(g, M.paving, -37.6, 37.6, .02, .62, -2.95, 3.1, { uv: 2 });
    B(g, M.charcoal, -37.66, 37.66, .62, 2.99, -16.08, -16.035, { uv: 2 });
    for (const s of [1, -1]) B(g, M.charcoal, s > 0 ? 37.62 : -37.66, s > 0 ? 37.66 : -37.62, .62, 2.99, -16.03, -2.94, { uv: 2 });
    B(g, M.white, -10.37, 10.37, 2.28, 2.93, -2.9, 3.2, { uv: 2 });              // faixa branca inferior
    box2(g, M.white, 15.95, 37.69, 2.28, 2.93, -2.9, 3.2, { uv: 2 });
    box2(g, M.charcoal, 10.38, 15.94, 2.34, 2.99, -2.9, Z1, { uv: 2 });
  } else if (i <= 5) {
    box2(g, M.charcoal, .8, 4.5, 0, 3, Z0, Z1, { uv: 2 });                         // fundo das sacadas
    box2(g, M.rustDark, 4.5, 9.52, 0, 3, Z0, Z1, { uv: 2 });
    box2(g, M.rustDark, 16.78, 22.4, 0, 3, Z0, Z1, { uv: 2 });
    box2(g, M.taupe, 22.4, 25.52, 0, 3, Z0, Z1, { uv: 2 });
    box2(g, M.charcoal, 10.37, 15.95, 0, 3, Z0, Z1, { uv: 2 });                    // recuo escuro
    box2(g, M.rust, 26.34, 34.35, 0, 3, 1.14, 1.2, { uv: 2 });                     // alas
    box2(g, M.umber, 29.03, 31.98, 1.22, 2.49, 1.15, 1.225, { uv: 2, cast: false });
    box2(g, M.graphite, 34.35, 36.83, 0, 3, 1.14, 1.2, { uv: 2 });
    box2(g, M.taupe, 36.83, 37.66, 0, 3, 1.14, 1.19, { uv: 2 });
    box2(g, M.alu, 36.9, 37.56, .4, 2.85, 1.15, 1.22, { uv: 0 });
    box2(g, M.white, 9.52, 10.37, i === 1 ? -.06 : 0, 3, Z0, 3.17, { uv: 2 });      // molduras
    box2(g, M.white, 15.95, 16.78, i === 1 ? -.06 : 0, 3, Z0, 3.17, { uv: 2 });
    B(g, M.stone, -.806, .806, i === 1 ? -.06 : 0, 3, .015, 2.7, { uv: 2.4 });      // colunas de pedra
    box2(g, M.stone, 25.52, 26.34, i === 1 ? -.06 : 0, 3, .015, 2.7, { uv: 2.4 });
    for (const [a, b] of BAYS) for (const s of [1, -1]) {                          // guarda-corpos
      const x0 = s > 0 ? a + .02 : -b + .03, w = b - a - .05;
      plane(g, M.rail, w, 1.06, x0 + w / 2, .13 + .53, 2.82, w / 1, 1);
      B(g, M.alu, x0, x0 + w, 1.16, 1.2, 2.79, 2.85, { uv: 0 });
      for (const f of [.2, .4, .6, .8]) B(g, M.downlight, x0 + w * f - .1, x0 + w * f + .1, i === 5 ? 2.93 : 2.69, i === 5 ? 2.96 : 2.72, 1.5, 1.7, { uv: 0, cast: false });
    }
    B(g, M.charcoal, -37.66, 37.66, 0, 3, -16.08, -16.035, { uv: 2 });              // fundos e laterais
    for (const s of [1, -1]) B(g, M.graphite, s > 0 ? 37.62 : -37.66, s > 0 ? 37.66 : -37.62, 0, 3, -16.03, 1.14, { uv: 2 });
  } else {
    B(g, M.charcoal, -27.5, 27.5, 0, 3.3, Z0, Z1, { uv: 2 });                     // 6º pavimento
    for (const [a, b] of BLOCKS) box2(g, M.umberDark, a - .01, b + .01, .3, 3.3, .81, .95, { uv: 2 });
    for (const [a, b] of BLOCKS) for (const x of [a - .01, b - .05]) box2(g, M.umberDark, x, x + .06, .3, 3.3, .081, .809, { uv: 2 });
    B(g, M.charcoal, -27.56, 27.56, .3, 3.3, -16.08, -16.035, { uv: 2 });
    for (const s of [1, -1]) B(g, M.charcoal, s > 0 ? 27.52 : -27.56, s > 0 ? 27.56 : -27.52, .3, 3.3, -16.03, Z1 - .005, { uv: 2 });
    B(g, M.white, -10.385, 10.385, -.42, .45, 2.86, 3.2, { uv: 2 });                // platibanda do terraço
    box2(g, M.white, 15.935, 37.69, -.42, .45, 2.86, 3.2, { uv: 2 });
    for (const s of [1, -1]) B(g, M.white, s > 0 ? 37.34 : -37.69, s > 0 ? 37.69 : -37.34, -.42, .45, -16.1, 2.86, { uv: 2 });
    for (const [a, b] of [[10.3, 10.385], [15.935, 16.02]]) box2(g, M.white, a, b, -.42, .45, Z1, 2.86, { uv: 2 });
    B(g, M.paving, -10.3, 10.3, .2, .34, Z1, 2.86, { uv: 2 }); box2(g, M.paving, 16.02, 37.62, .2, .34, Z1, 2.86, { uv: 2 });
    box2(g, M.paving, 27.57, 37.62, .2, .34, T_BACK - .05, Z1, { uv: 2 });
    // terraço das alas (medido na foto): o vidro da frente dobra em x 33,8, recua até z 1 e segue pela lateral
    const gl = (x0, x1, z0, z1) => box2(g, M.glassRail, x0, x1, .36, 1.37, z0, z1, { uv: 0, cast: false });
    const foot = (x, z) => box2(g, M.alu, x - .03, x + .03, .34, .55, z - .03, z + .03, { uv: 0, cast: false });
    gl(33.77, 33.8, 1, 2.995); gl(33.8, 37.27, .97, 1); gl(37.24, 37.27, T_BACK, .965);
    for (const z of [1.6, 2.4]) foot(33.785, z);
    for (const x of [34.7, 35.8, 36.9]) foot(x, .985);
    for (let z = .3; z > T_BACK; z -= 1.08) foot(37.255, z);
    box2(g, M.umberDark, 27.57, 37.335, .3, 1.37, T_BACK - .2, T_BACK, { uv: 2 });    // mureta que separa o terraço do telhado
    box2(g, M.white, 27.57, 37.335, -.42, .45, -16.1, -15.95, { uv: 2 });
    for (const s of [1, -1]) {                                                     // telhado de baixa inclinação nos fundos
      const m = B(g, M.graphite, s > 0 ? 27.57 : -37.335, s > 0 ? 37.335 : -27.57, .28, 1.3, -15.945, T_BACK - .205, { uv: 2 }), a = m.geometry.attributes.position;
      for (let v = 0; v < a.count; v++) if (a.getY(v) > 0 && a.getZ(v) < 0) a.setY(v, a.getY(v) - .9);
      m.geometry.computeVertexNormals();
    }
    B(g, M.glassRail, -10.3, 10.3, .45, 1.37, 3.0, 3.03, { uv: 0, cast: false });   // guarda-corpo de vidro
    box2(g, M.glassRail, 16.02, 33.8, .45, 1.37, 3.0, 3.03, { uv: 0, cast: false });
    for (let x = 1.4; x < 33.8; x += 1.08) if (x < 10.2 || x > 16.2) box2(g, M.alu, x - .025, x + .025, .45, .62, 2.97, 3.06, { uv: 0, cast: false });
    B(g, M.white, -27.6, 27.6, 3.26, 4.03, -16.3, 2.9, { uv: 2 });                 // cobertura
    B(g, M.stone, -.806, .806, .3, 4.98, -.67, 2.7, { uv: 2.4 });                  // chaminés: volumes que recuam sobre a laje
    box2(g, M.stone, 25.52, 26.34, .3, 4.98, -.67, 2.7, { uv: 2.4 });
    B(g, M.alu, -.83, .83, 4.98, 5.3, -.7, 2.74, { uv: 0 }); B(g, M.alu, -.7, .7, 5.3, 5.38, -.6, 2.6, { uv: 0 });
    box2(g, M.alu, 25.49, 26.37, 4.98, 5.3, -.7, 2.74, { uv: 0 }); box2(g, M.alu, 25.62, 26.24, 5.3, 5.38, -.6, 2.6, { uv: 0 });
    box2(g, M.rust, 10, 15.87, 4.03, 6.89, -7.9, -3, { uv: 2 });                   // reservatórios
  }
  g.visible = false; facade.push(g);
}

// emboço: a argamassa cinza que cobre blocos e pilares antes da pintura
const rendering = [];
for (let i = 0; i < 7; i++) {
  const g = new THREE.Group(); g.position.y = i * 3; scene.add(g);
  const top = i === 6, X = top ? 27.44 : 37.54, y0 = i === 0 ? .56 : top ? .27 : 0, y1 = i === 5 ? 2.97 : i === 0 ? 2.98 : top ? 3.25 : 3, zE = i === 0 ? -2.97 : top ? .012 : 1.13;
  const xc = i === 0 ? X : top ? X : 26.3;
  B(g, M.render, -xc, xc, y0, y1, i === 0 ? -3.0 : -.035, i === 0 ? -2.97 : .012, { uv: 2 });
  if (i && !top) BS(g, M.render, 26.36, X, y0, y1, 1.105, 1.132, { uv: 2 });
  if (top) for (const [a, b] of BLOCKS) BS(g, M.render, a, b, .28, y1, .835, .875, { uv: 2 });
  if (i && !top) for (const [a, b, z] of PIERS) B(g, M.render, a - .04, b + .04, y0, y1, .013, z + .04, { uv: 2 });
  B(g, M.render, -X, X, y0, y1, -16.03, -15.985, { uv: 2 });
  for (const s of [1, -1]) B(g, M.render, s > 0 ? X + .015 : -X - .05, s > 0 ? X + .05 : -X - .015, y0, y1, -16.03, zE, { uv: 2 });
  g.visible = false; rendering.push(g);
}
const clipRender = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), clipPaint = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

// unidades de projeto -> alturas reais (chamada depois de juntar as malhas)
function toReal(g) {
  const u0 = g.position.y, r0 = FY(u0);
  g.children.forEach(m => {
    if (m.isInstancedMesh) return;
    const a = m.geometry.attributes.position, oy = m.position.y;
    if (oy) { m.position.y = FY(u0 + oy) - r0; return; }
    for (let v = 0; v < a.count; v++) a.setY(v, FY(u0 + a.getY(v)) - r0);
    a.needsUpdate = true; m.geometry.computeBoundingSphere();
  });
  g.userData.y = r0; g.position.y = r0;
}

/* ===== horizonte urbano: prédios ao longe que se dissolvem na névoa ===== */
{
  const N = 340, g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, .5, 0);
  const m = new THREE.MeshBasicMaterial({ color: '#ffffff' });   // silhueta chapada: a névoa faz o degradê
  const im = new THREE.InstancedMesh(g, m, N), o = new THREE.Object3D(), col = new THREE.Color();
  let rnd = 7; const R = () => (rnd = (rnd * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < N; i++) {
    const a = R() * Math.PI * 2, front = Math.sin(a) > .35;          // à frente (campo) só prédios baixos e raros
    const r = 600 + R() * 150, h = front ? 5 + R() * 10 : 10 + R() * R() * 46;
    o.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    o.rotation.y = R() * Math.PI; o.scale.set(14 + R() * 26, h, 14 + R() * 22); o.updateMatrix();
    im.setMatrixAt(i, o.matrix); im.setColorAt(i, col.setHSL(.58, .06, .66 + R() * .1));
  }
  scene.add(im);
}

/* ===== otimização: junta as peças de cada pavimento por material (menos chamadas de desenho) ===== */
function bake(g) {
  const byMat = new Map();
  g.children.slice().forEach(ch => {
    if (!ch.isMesh || ch.isInstancedMesh || Array.isArray(ch.material)) return;
    ch.updateMatrix();
    const geo = ch.geometry.index ? ch.geometry.clone() : null; if (!geo) return;
    geo.applyMatrix4(ch.matrix);
    if (!byMat.has(ch.material)) byMat.set(ch.material, []);
    byMat.get(ch.material).push({ geo, cast: ch.castShadow });
    g.remove(ch);
  });
  byMat.forEach((list, mat) => {
    const m = new THREE.Mesh(mergeGeometries(list.map(l => l.geo)), mat);
    m.castShadow = list.some(l => l.cast); m.receiveShadow = true; g.add(m);
  });
}
struct.forEach(e => {
  [e.cols, e.form, e.slab, e.deck, e.net].forEach(bake);
  // laje, fôrma e malha avançam de uma ponta à outra, como na concretagem
  [e.slab, e.deck].forEach(g => g.children.forEach(m => m.geometry.translate(SX, 0, 0)));
  e.mesh.children.forEach(m => { m.position.x += SX; });
});
bake(tray);
[...masonry, ...frames, ...facade, ...rendering].forEach(bake);
masonry.forEach((g, i) => clipGroup(g, masonClip[i], THREE.DoubleSide));
rendering.forEach(g => clipGroup(g, clipRender));
[...struct.flatMap(e => Object.values(e)), ...masonry, ...frames, ...facade, ...rendering].forEach(toReal); tray.position.y = 3.25;
const facadeLights = [];
facade.forEach(g => { clipGroup(g, clipPaint); g.children.forEach(m => { if (m.material.emissive && m.material.emissive.getHex() === M.downlight.emissive.getHex()) facadeLights.push(m.material); }); });

/* ============================ vegetação ================================ */
// copas feitas de "cartões" de folhagem (textura com recorte) com normais esféricas e
// sombreamento por vértice: lê como árvore de verdade em vez de bolas lisas
// o canvas guarda preto nos pixels transparentes, e isso virava borda preta de longe: aqui o fundo é verde
function leafData(src) {
  const c = src.image, d = c.getContext('2d').getImageData(0, 0, c.width, c.height), a = d.data;
  for (let i = 0; i < a.length; i += 4) if (a[i + 3] < 128) { a[i] = 62; a[i + 1] = 76; a[i + 2] = 38; }
  const t = new THREE.DataTexture(new Uint8Array(a.buffer), c.width, c.height, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4; t.needsUpdate = true; src.dispose(); return t;
}
const leafTex = leafData(tex(256, 256, (c, w, h) => {
  c.clearRect(0, 0, w, h);
  for (let i = 0; i < 520; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.pow(Math.random(), .55) * 112;
    const x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r;
    c.fillStyle = `hsl(${76 + Math.random() * 26},${30 + Math.random() * 18}%,${22 + Math.random() * 20}%)`;
    c.save(); c.translate(x, y); c.rotate(Math.random() * Math.PI);
    c.beginPath(); c.ellipse(0, 0, 6 + Math.random() * 6, 2.6 + Math.random() * 2, 0, 0, Math.PI * 2); c.fill(); c.restore();
  }
  c.strokeStyle = 'rgba(70,52,36,.7)'; c.lineWidth = 1.4;                       // raminhos
  for (let i = 0; i < 18; i++) { const a = Math.random() * 6.28; c.beginPath(); c.moveTo(128, 128); c.lineTo(128 + Math.cos(a) * 80, 128 + Math.sin(a) * 80); c.stroke(); }
}));
const frondTex = tex(512, 96, (c, w, h) => {                                    // folha de palmeira (pinada)
  c.clearRect(0, 0, w, h);
  for (let x = 10; x < w - 6; x += 5) {
    const L = (h * .46) * Math.sin(Math.PI * Math.min(1, x / w * 1.05)) + 4;
    c.strokeStyle = `hsl(${80 + Math.random() * 14},${34 + Math.random() * 10}%,${26 + Math.random() * 12}%)`; c.lineWidth = 2.4;
    for (const s of [-1, 1]) { c.beginPath(); c.moveTo(x, h / 2); c.lineTo(x + 14, h / 2 + s * L); c.stroke(); }
  }
  c.fillStyle = '#6d6a44'; c.fillRect(0, h / 2 - 2, w, 4);
});
M.palmLeaf.map = frondTex;
const leafMat = std({ map: leafTex, alphaTest: .45, side: THREE.DoubleSide, vertexColors: true, roughness: .92 });
leafMat.onBeforeCompile = sh => {
  sh.fragmentShader = sh.fragmentShader
    // o verso da folha usava a normal invertida e ficava preto: as duas faces recebem a mesma luz
    .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = 1.0;'))
    // luz que atravessa a folhagem: a sombra vira verde-escuro, nunca preto
    .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(.10, .12, .07);');
};
const barkMat = std({ color: '#5a4a3b', roughness: 1 });
function crownGeo(cy, r, ry, n, cardK = 1) {
  const cards = [];
  for (let i = 0; i < n; i++) {
    const s = r * rnd(.7, 1.05) * cardK;
    const g = new THREE.PlaneGeometry(s, s);
    g.rotateX(rnd(0, 6.28)); g.rotateY(rnd(0, 6.28)); g.rotateZ(rnd(0, 6.28));
    const u = rnd(-1, 1), th = rnd(0, 6.283), q = Math.sqrt(1 - u * u), d = Math.pow(rnd(), .4) * .82;
    g.translate(Math.cos(th) * q * r * d, cy + u * ry * d, Math.sin(th) * q * r * d);
    const pos = g.attributes.position, nrm = g.attributes.normal, col = [];
    for (let v = 0; v < pos.count; v++) {
      const vx = pos.getX(v), vy = pos.getY(v) - cy, vz = pos.getZ(v), L = Math.hypot(vx, vy, vz) || 1;
      nrm.setXYZ(v, vx / L, vy / L + .25, vz / L);
      const sh = clamp(.5 + .36 * (vy / ry + 1) / 2 + .24 * Math.min(1, Math.hypot(vx, vz) / r), .5, 1.05);   // AO da copa: miolo e base mais fechados
      col.push(sh * lerp(.82, 1, sh), sh, sh * lerp(.7, .94, sh));
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    cards.push(g);
  }
  return mergeGeometries(cards);
}
function trunkGeo(h, cy, r) {
  const parts = [];
  const t = new THREE.CylinderGeometry(h * .016, h * .028, cy * 1.05, 7, 1, true); t.translate(0, cy * .525, 0); parts.push(t);
  for (let k = 0; k < 5; k++) {
    const L = r * rnd(.55, .9), b = new THREE.CylinderGeometry(h * .006, h * .012, L, 4, 1, true);
    b.translate(0, L / 2, 0); b.rotateZ(rnd(.45, .95)); b.rotateY(k * 1.26 + rnd(-.3, .3)); b.translate(0, cy * rnd(.62, .92), 0); parts.push(b);
  }
  return mergeGeometries(parts);
}
const makeTree = (h, r, n, shape = .85) => { const cy = h * .63; return { trunk: trunkGeo(h, cy, r), crown: crownGeo(cy, r, r * shape, n) }; };
// 3 espécies genéricas para as calçadas e quintais (instanciadas)
const TREES = [makeTree(7, 2.6, 34, .85), makeTree(9.5, 2.1, 32, 1.2), makeTree(6, 3.2, 40, .66)];
const BUSH = crownGeo(.75, 1, .8, 12, .9);

/* ===================== 7 · paisagismo e entrega ======================== */
const landscape = [];                                                           // { obj, k: atraso }
const grow = (obj, k) => { obj.visible = false; landscape.push({ obj, k, s: obj.scale.clone() }); scene.add(obj); return obj; };
{
  const plaza = new THREE.Group(); B(plaza, M.paving, -44, 44, .1, .22, 0, 6.6, { uv: 2 }); grow(plaza, 0);
  const fence = new THREE.Group();
  plane(fence, M.fence, 88, 2.5, 0, 1.25, 7, 88, 2.5);
  for (let x = -44; x <= 44; x += 2.75) B(fence, M.alu, x - .05, x + .05, 0, 2.55, 6.95, 7.05, { uv: 0 });
  grow(fence, .1);
}
function instanced(geo, mat, items, k) {
  const im = new THREE.InstancedMesh(geo, mat, items.length);
  im.castShadow = true; im.receiveShadow = true;
  im.userData.items = items; im.userData.k = k; im.visible = false;
  scene.add(im); return im;
}
const tuftGeo = (() => {                                                        // touceira de capim: lâminas finas e curvas
  const p = [], n = [], c = [], A = new THREE.Color('#69763a'), Bc = new THREE.Color('#bfc27e');
  for (let k = 0; k < 16; k++) {
    const a = k * 2.4, r = .06 + (k % 5) * .035, lean = .12 + (k % 4) * .09, h = .75 + (k % 7) * .06, w = .022, cx = Math.cos(a), sz = Math.sin(a);
    const pt = (u, sd) => [cx * (r + lean * u * u) - sz * w * (1 - u) * sd, h * u, sz * (r + lean * u * u) + cx * w * (1 - u) * sd];
    for (const [u, v] of [[0, .55], [.55, 1]]) for (const q of [[u, -1], [u, 1], [v, 1], [u, -1], [v, 1], [v, -1]]) { p.push(...pt(...q)); n.push(cx * .4, .8, sz * .4); const m = A.clone().lerp(Bc, q[0]); c.push(m.r, m.g, m.b); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return g;
})();
const tuftMat = std({ vertexColors: true, side: THREE.DoubleSide, roughness: 1 });
const hedge = instanced(tuftGeo, tuftMat,
  Array.from({ length: MOBILE ? 420 : 760 }, () => ({ x: rnd(-44, 44), y: .15, z: rnd(8.1, 9.8), s: [rnd(1, 1.5), rnd(.85, 1.15), rnd(1, 1.5)], ry: rnd(0, 6.28) })), .2);
const plumes = instanced(new THREE.SphereGeometry(1, 6, 5), M.plume,
  Array.from({ length: 420 }, () => ({ x: rnd(-44, 44), y: rnd(1.1, 1.45), z: rnd(8.3, 9.6), s: [.085, rnd(.26, .4), .085], r: rnd(-.3, .3) })), .3);
const instancedList = [hedge, plumes];
const dummy = new THREE.Object3D();
function setInstanced(im, f) {
  im.userData.items.forEach((it, i) => {
    const k = ease(clamp(f * 1.6 - Math.abs(it.x) / 44 * .6));
    dummy.position.set(it.x, it.y * Math.max(k, .01), it.z);
    dummy.rotation.set(0, it.ry || 0, it.r || 0);
    dummy.scale.set(it.s[0] * k + 1e-4, it.s[1] * k + 1e-4, it.s[2] * k + 1e-4);
    dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix);
  });
  im.instanceMatrix.needsUpdate = true;
}
function tree(x, z, h) {
  const g = new THREE.Group(); g.position.set(x, .14, z);
  const t = makeTree(h, h * .42, 64, .8);
  const tr = new THREE.Mesh(t.trunk, barkMat); tr.castShadow = true; g.add(tr);
  const cr = new THREE.Mesh(t.crown, leafMat); cr.castShadow = true; cr.receiveShadow = true; g.add(cr);
  g.rotation.y = rnd(0, 6.28);
  return g;
}
function palm(x, z) {
  const g = new THREE.Group(); g.position.set(x, 0, z);
  let px = 0, py = 0;
  for (let k = 0; k < 8; k++) {
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(.22, .26, 1.3, 8), M.palmTrunk);
    px += .08; seg.position.set(px, py + .65, 0); seg.rotation.z = -.06; seg.castShadow = true; g.add(seg); py += 1.28;
  }
  for (let k = 0; k < 12; k++) {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.5, 8, 1), M.palmLeaf);
    const pos = f.geometry.attributes.position;
    for (let v = 0; v < pos.count; v++) { const u = (pos.getX(v) + 2.1) / 4.2; pos.setY(v, pos.getY(v) * (1 - u * .7)); pos.setZ(v, -u * u * 1.6); }
    f.geometry.translate(2.1, 0, 0);
    f.geometry.computeVertexNormals();
    f.position.set(px, py, 0);
    f.rotation.set(-Math.PI / 2 + .2, (k / 12) * Math.PI * 2 + rnd(-.1, .1), 0, 'YXZ');
    f.castShadow = true; g.add(f);
  }
  return g;
}
[[-34, 10.2, 4.6], [-17.3, 10.2, 5], [1.3, 10.2, 4.4], [18.4, 10.2, 4.8], [-48.4, 1, 7], [48.4, -1, 7.5], [-48.4, -20, 7.5], [48.4, -24, 7]].forEach(([x, z, h], i) => grow(tree(x, z, h), .35 + i * .04));
grow(palm(-46, 9.9), .45);

// área de lazer do terraço: sofás, mesa, espreguiçadeiras e a palmeira que aparece na foto (lado direito)
{
  const Y = FY(18.34), cushion = std({ color: '#5f6f80', roughness: .95 }), frame = M.alu;
  for (const s of [1, -1]) {
    const g = new THREE.Group(); g.position.set(0, Y, 0);
    const b = (m, x0, x1, ...r) => B(g, m, s > 0 ? x0 : -x1, s > 0 ? x1 : -x0, ...r);
    const sofa = (x0, x1, z0, z1, back) => {                                       // back: lado do encosto (+1 em z ou -1)
      b(frame, x0, x1, .05, .26, z0, z1, { uv: 0 }); b(cushion, x0 + .06, x1 - .06, .26, .44, z0 + .06, z1 - .06, { uv: 0 });
      const zb = back > 0 ? z1 : z0; b(frame, x0, x1, .27, .66, zb - .05, zb + .05, { uv: 0 });
    };
    sofa(30.7, 32.7, 1.2, 2.05, 1); sofa(30.7, 32.7, -1.9, -1.05, -1);
    b(frame, 31.1, 32.3, .34, .4, -.3, .5, { uv: 0 }); b(frame, 31.35, 32.05, 0, .34, -.1, .3, { uv: 0 });
    for (const z of [-4.2, -5.9]) {                                                // espreguiçadeiras
      b(frame, 34.2, 36.1, .1, .26, z, z + .75, { uv: 0 }); b(cushion, 34.25, 35.5, .26, .36, z + .05, z + .7, { uv: 0 });
      const e = b(cushion, 35.5, 36.2, .3, .4, z + .05, z + .7, { uv: 0 }); e.rotation.z = s * .6; e.position.y += .14;
    }
    bake(g); grow(g, .1);
  }
  const p = new THREE.Group(), leaves = []; p.position.set(33, Y, 1.55);
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(.34, .25, .5, 16).translate(0, .25, 0), M.graphite); pot.castShadow = true; p.add(pot);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(.07, .12, .55, 8).translate(0, .72, 0), M.palmTrunk); stem.castShadow = true; p.add(stem);
  for (let k = 0; k < 22; k++) {
    const L = lerp(1.15, .95, k / 22), f = new THREE.PlaneGeometry(L, .42, 6, 2), a = f.attributes.position;
    const a0 = lerp(1.45, .15, Math.pow(k / 21, .8)), bend = lerp(.5, 1.9, k / 21);  // as do centro sobem, as de fora caem em arco
    for (let v = 0; v < a.count; v++) {
      const u = a.getX(v) / L + .5, w = a.getY(v); let x = 0, y = 0;
      for (let q = 0; q < 8; q++) { const t = a0 - bend * u * (q + .5) / 8; x += Math.cos(t) * u * L / 8; y += Math.sin(t) * u * L / 8; }
      a.setXYZ(v, x, y - Math.abs(w) * .45, w);
    }
    f.computeVertexNormals(); f.rotateY(k * 2.4); f.translate(0, .96, 0); leaves.push(f);
  }
  const crown = new THREE.Mesh(mergeGeometries(leaves), M.palmLeaf); crown.castShadow = true; p.add(crown);
  grow(p, .2);
}

/* ============================ grua (ACPO) ============================== */
const CM = {
  amber: std({ color: '#f8b23d', roughness: .5, metalness: .25 }),
  steel: std({ color: '#3a3f44', roughness: .45, metalness: .6 }),
  base: std({ map: T.concrete, roughness: .95 }),
  ink: std({ color: '#11181c', roughness: .6 }),
  line: new THREE.LineBasicMaterial({ color: '#202326' }),
};
const signTex = tex(1024, 280, () => {});
function drawSign() {
  const c = signTex.image.getContext('2d'), w = 1024, h = 280;
  c.fillStyle = '#11181c'; c.fillRect(0, 0, w, h);
  c.strokeStyle = '#f8b23d'; c.lineWidth = 12; c.strokeRect(14, 14, w - 28, h - 28);
  c.font = 'italic 900 190px Archivo, Arial Black, sans-serif'; c.textBaseline = 'middle';
  const tw = c.measureText('//ACPO').width, x0 = (w - tw) / 2;
  c.fillStyle = '#f8b23d'; c.fillText('//', x0, h / 2 + 8);
  c.fillStyle = '#ffffff'; c.fillText('ACPO', x0 + c.measureText('//').width, h / 2 + 8);
  signTex.needsUpdate = true;
}
drawSign();
CM.sign = std({ map: signTex, roughness: .5 });
const craneMats = Object.values(CM);
renderer.localClippingEnabled = true;
const craneClip = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
craneMats.forEach(m => { m.clippingPlanes = [craneClip]; });
const CRANE_TOP = 48;   // altura total da grua montada (m)

const CR = { x: -6, z: -30, s: 2.4, H: 15 };
const crane = new THREE.Group(); crane.position.set(CR.x, 0, CR.z); crane.scale.setScalar(CR.s); scene.add(crane);
const cbox = (p, m, w, h, d, x, y, z, sh = true) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = sh; o.receiveShadow = true; p.add(o); return o; };
cbox(crane, CM.base, 3.2, 1, 3.2, 0, .5, 0);
for (const [x, z] of [[-.6, -.6], [.6, -.6], [-.6, .6], [.6, .6]]) cbox(crane, CM.amber, .13, CR.H, .13, x, CR.H / 2, z);
for (let y = 1; y < CR.H; y += 1.3) for (const s of [-1, 1]) {
  cbox(crane, CM.amber, 1.2, .08, .08, 0, y, .6 * s, false);
  cbox(crane, CM.amber, .08, .08, 1.2, .6 * s, y, 0, false);
  cbox(crane, CM.amber, Math.hypot(1.2, 1.3), .07, .07, 0, y + .65, .6 * s, false).rotation.z = Math.atan2(1.3, 1.2) * s;
  const d = cbox(crane, CM.amber, .07, .07, Math.hypot(1.2, 1.3), .6 * s, y + .65, 0, false); d.rotation.x = -Math.atan2(1.3, 1.2) * s;
}
const slew = new THREE.Group(); slew.position.y = CR.H; crane.add(slew);
cbox(slew, CM.steel, 1.8, .5, 1.8, 0, .25, 0);
cbox(slew, CM.amber, 1.3, 1.3, 1.1, .3, -.3, 1.1);
cbox(slew, CM.amber, .3, 4.2, .3, 0, 2.6, 0);
const JIB = 22, CJ = 7;
for (const z of [-.45, .45]) cbox(slew, CM.amber, JIB, .12, .12, JIB / 2, .5, z);
cbox(slew, CM.amber, JIB, .12, .12, JIB / 2, 1.4, 0);
for (let x = 1; x < JIB; x += 1.5) {
  cbox(slew, CM.amber, .06, 1.05, .06, x, .95, .22, false).rotation.x = .45;
  cbox(slew, CM.amber, .06, 1.05, .06, x, .95, -.22, false).rotation.x = -.45;
}
// placa ACPO cobrindo 3 diagonais da lança (x = 4, 5.5 e 7)
{
  const g = new THREE.BoxGeometry(3.8, 1.15, 1.16);
  const sign = new THREE.Mesh(g, [CM.ink, CM.ink, CM.ink, CM.ink, CM.sign, CM.sign]);
  sign.position.set(5.5, .95, 0); sign.castShadow = true; slew.add(sign);
}
cbox(slew, CM.amber, CJ, .3, 1, -CJ / 2, .6, 0);
cbox(slew, CM.base, 2.4, 1.6, 1.2, -CJ + 1.4, .1, 0);
slew.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([
  new THREE.Vector3(0, 4.7, 0), new THREE.Vector3(JIB * .66, 1.45, 0), new THREE.Vector3(0, 4.7, 0), new THREE.Vector3(-CJ + .5, .7, 0)]), CM.line));
const trolley = new THREE.Group(); slew.add(trolley);
cbox(trolley, CM.steel, .8, .3, 1, 0, .3, 0);
const cable = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -1, 0)]), CM.line);
trolley.add(cable);
const hook = new THREE.Group(); trolley.add(hook);
cbox(hook, CM.amber, .5, .6, .4, 0, 0, 0);
const load = new THREE.Group(); load.position.y = -1.3; hook.add(load);
cbox(load, CM.base, 3.6, .45, .9, 0, 0, 0);                                       // fôrmas/vergalhões
load.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([
  new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1.5, .22, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(1.5, .22, 0)]), CM.line));
// estoque de material ao lado da grua
const stock = new THREE.Group(); scene.add(stock);
for (let k = 0; k < 4; k++) B(stock, M.concrete, -30 + k * 2.4, -28.4 + k * 2.4, 0, .5 + (k % 2) * .4, -42, -38, { uv: 2 });

/* ================= canteiro: máquinas, materiais e operários ================= */
const site = new THREE.Group(); scene.add(site);
const SM = {
  yellow: std({ color: '#e0a12a', roughness: .55, metalness: .2 }), dark: std({ color: '#25282a', roughness: .8 }),
  white: std({ color: '#e6e4de', roughness: .6 }), drum: std({ color: '#c9cbc8', roughness: .5, metalness: .2 }),
  sand: std({ color: '#b5a486', roughness: 1 }), gravel: std({ color: '#85837e', roughness: 1 }), soil: std({ color: '#66574a', roughness: 1 }),
  office: std({ color: '#d7d9d6', roughness: .7 }), glass: std({ color: '#26323b', roughness: .2, metalness: .4 }),
};
const at = (x, z, ry = 0) => { const g = new THREE.Group(); g.position.set(x, .16, z); g.rotation.y = ry; site.add(g); return g; };
const wheel = (g, x, z, r = .5) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, .35, 14).rotateX(Math.PI / 2), SM.dark); m.position.set(x, r, z); m.castShadow = true; g.add(m); };
const heap = (x, z, r, h, mat) => {                                             // monte irregular de material
  const geo = new THREE.ConeGeometry(r, h, 18, 5), a = geo.attributes.position;
  for (let i = 0; i < a.count; i++) { const n = Math.sin(a.getX(i) * 2.3) * Math.cos(a.getZ(i) * 2.9) * .14; a.setX(i, a.getX(i) * (1 + n)); a.setZ(i, a.getZ(i) * (1 + n)); a.setY(i, a.getY(i) - Math.max(0, a.getY(i) - h * .28) * .5); }
  geo.computeVertexNormals(); const m = new THREE.Mesh(geo, mat); m.position.set(x, .16 + h / 2, z); m.castShadow = m.receiveShadow = true; site.add(m);
};
heap(-44, -8, 2.6, 2.1, SM.sand); heap(-44, -14, 2.4, 1.9, SM.gravel); heap(44, -34, 4, 2.8, SM.soil); heap(38, -38, 3.2, 2.2, SM.soil);
{ // escritório de obra em contêineres
  const g = at(43.6, -8, Math.PI / 2);
  for (const y of [0, 2.6]) { B(g, SM.office, -3, 3, y, y + 2.5, -1.2, 1.2, { uv: 0 }); for (const x of [-1.8, .6]) B(g, SM.glass, x, x + 1.2, y + 1.1, y + 2, -1.24, -1.2, { uv: 0, cast: false }); B(g, SM.yellow, -3.03, 3.03, y + 2.3, y + 2.42, -1.23, 1.23, { uv: 0 }); }
}
{ // caminhão betoneira
  const g = at(-43.6, 1, Math.PI / 2);
  B(g, SM.dark, -4, 4, .7, 1, -.9, .9, { uv: 0 }); B(g, SM.white, 2.3, 4.2, 1, 3.1, -1.15, 1.15, { uv: 0 }); B(g, SM.glass, 3.6, 4.23, 2, 2.8, -1.17, 1.17, { uv: 0, cast: false });
  const d = new THREE.Mesh(new THREE.LatheGeometry([[0, -2.6], [.6, -2.6], [.75, -2.3], [1.25, -.6], [1.3, .4], [.95, 1.9], [0, 2.1]].map(q => new THREE.Vector2(...q)), 20), SM.drum);
  d.rotation.z = -Math.PI / 2 - .2; d.position.set(-.6, 2.35, 0); d.castShadow = true; g.add(d);
  for (const x of [-2.9, -1.7, 3.1]) for (const z of [-.95, .95]) wheel(g, x, z);
}
for (let k = 0; k < 10; k++) { // paletes de blocos cerâmicos
  const x = -30 + k * 6.6; const g = at(x, 6.6); B(g, M.ply, -.6, .6, 0, .14, -.5, .5, { uv: 1 }); B(g, M.block, -.55, .55, .14, 1.15 + (k % 3) * .2, -.45, .45, { uv: .8 });
}
const digger = at(24, 5.6, .5); let boom;                                        // escavadeira (terreno e fundações)
{
  for (const z of [-1, 1]) B(digger, SM.dark, -1.7, 1.7, 0, .8, z - .28, z + .28, { uv: 0 });
  B(digger, SM.yellow, -1.8, 1.3, .9, 1.9, -1.2, 1.2, { uv: 0 }); B(digger, SM.yellow, -.1, 1.3, 1.9, 2.9, -1.2, -.2, { uv: 0 }); B(digger, SM.glass, .1, 1.33, 2, 2.75, -1.22, -.18, { uv: 0, cast: false });
  boom = new THREE.Group(); boom.position.set(1.1, 1.7, .3); digger.add(boom);
  const a = B(boom, SM.yellow, 0, 3.8, -.2, .2, -.17, .17, { uv: 0 }); a.position.set(1.5, 1.05, 0); a.rotation.z = .62;
  const b = B(boom, SM.yellow, 0, 2.8, -.15, .15, -.14, .14, { uv: 0 }); b.position.set(3.5, 1.05, 0); b.rotation.z = -1.15;
  B(boom, SM.dark, 3.5, 4.4, -.95, -.15, -.45, .45, { uv: 0 });
}
[...site.children].forEach(g => { if (g !== digger && g.isGroup) bake(g); });

// operários: capacete, colete e escala humana (1,75 m)
const workerMat = std({ vertexColors: true, roughness: .85 });
const workerGeo = (() => {
  const part = (geo, hex) => { const c = new THREE.Color(hex), n = geo.attributes.position.count; geo.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3)); return geo; };
  return mergeGeometries([
    part(new THREE.CylinderGeometry(.085, .075, .82, 6).translate(-.1, .41, .05), '#2e3b52'), part(new THREE.CylinderGeometry(.085, .075, .82, 6).translate(.1, .41, -.06), '#2e3b52'),
    part(new THREE.CylinderGeometry(.21, .17, .6, 8).translate(0, 1.12, 0), '#e8701e'), part(new THREE.CylinderGeometry(.215, .205, .07, 8).translate(0, 1.1, 0), '#e9ecc0'),
    part(new THREE.CylinderGeometry(.05, .045, .58, 5).rotateX(.5).translate(-.25, 1.12, .12), '#33506e'), part(new THREE.CylinderGeometry(.05, .045, .58, 5).rotateX(-.25).translate(.25, 1.1, -.05), '#33506e'),
    part(new THREE.SphereGeometry(.115, 8, 6).translate(0, 1.56, 0), '#9a6b4c'), part(new THREE.SphereGeometry(.15, 10, 5, 0, 6.3, 0, 1.6).translate(0, 1.6, 0), '#f3f1ea'), part(new THREE.CylinderGeometry(.17, .17, .025, 10).translate(0, 1.6, .02), '#f3f1ea'),
  ]);
})();
const crew = [];
{
  let sd = 91; const R = (a, b) => { sd = (sd * 16807) % 2147483647; return a + sd / 2147483647 * (b - a); };
  for (let k = 0; k < 12; k++) crew.push({ L: 0, x: R(-36, 36), z: R(3.4, 7.6), ph: R(0, 6), v: R(.12, .3) });
  for (let L = 1; L <= 7; L++) for (let k = 0; k < (MOBILE ? 6 : 10); k++) crew.push({ L, x: L === 7 ? R(-25, 25) : R(-36, 36), z: R(-14, -1.2), ph: R(0, 6), v: R(.12, .3) });
}
const crewMesh = new THREE.InstancedMesh(workerGeo, workerMat, crew.length);
crewMesh.castShadow = true; crewMesh.receiveShadow = true; crewMesh.frustumCulled = false; scene.add(crewMesh);
function updateSite(p, t, s1, s7, F3) {
  const k = smooth(clamp((s1 - .3) / .7)) * (1 - smooth(clamp(s7 * 2.5)));
  site.visible = k > .01; site.scale.y = Math.max(.01, k);
  const dk = 1 - smooth(clamp((p - .11) / .02)); digger.visible = dk > .01; digger.scale.setScalar(Math.max(.01, dk));
  digger.rotation.y = .5 + Math.sin(t * .35) * .5; boom.rotation.z = Math.sin(t * .7) * .13 - .06;
  crewMesh.visible = k > .01; if (!crewMesh.visible) return;
  crew.forEach((w, i) => {
    const a = w.L === 0 ? k : smooth(clamp((F3 - (w.L - .3)) / .08)) * (1 - smooth(clamp((F3 - (w.L + .55)) / .1))) * (p < .3 ? 1 : 0);
    const walk = t * w.v + w.ph;
    dummy.position.set(w.x + Math.sin(walk) * 2, w.L === 0 ? .16 : FY(w.L * 3 + (w.L === 6 ? .25 : w.L === 7 ? .6 : .15)), w.z);
    dummy.rotation.set(0, Math.cos(walk) > 0 ? Math.PI / 2 : -Math.PI / 2, 0);
    dummy.scale.setScalar(Math.max(1e-4, a)); dummy.updateMatrix(); crewMesh.setMatrixAt(i, dummy.matrix);
  });
  crewMesh.instanceMatrix.needsUpdate = true;
}

bake(crane); bake(slew); foundEls.forEach(e => bake(e.g));   // grua e fundações em poucas malhas

/* ===== balancins: a fachada é revestida e pintada de cima para baixo ===== */
const balancins = [];
for (const x of [-21.5, 21.5, 0]) {
  const g = new THREE.Group(); scene.add(g);
  B(g, M.alu, -3.2, 3.2, 0, .12, 3.4, 4.3, { uv: 0 });
  B(g, SM.yellow, -3.2, 3.2, .12, 1.1, 4.25, 4.3, { uv: 0 });
  B(g, SM.yellow, -3.2, 3.2, 1.05, 1.1, 3.4, 4.3 - .06, { uv: 0 });
  const cab = []; for (const cx of [-2.8, 2.8]) cab.push(B(g, M.alu, cx - .02, cx + .02, 0, 1, 3.83, 3.87, { uv: 0, cast: false }));
  for (const wx of [-1.4, 1.2]) { const w = new THREE.Mesh(workerGeo, workerMat); w.position.set(wx, .12, 3.85); w.rotation.y = Math.PI; w.castShadow = true; g.add(w); }
  g.position.x = x; g.visible = false; balancins.push({ g, cab });
}

/* ========================== vizinhança (bairro) ======================== */
// Quadras reais: ruas de 12 m, calçadas de 3 m, lotes com casa, telhado cerâmico, muro e portão,
// árvores nas calçadas e nos quintais. À frente da avenida fica só o campo.
const SW = 3, BASE = .14;
const pick = a => a[Math.floor(rnd(0, a.length))];
// fachadas (brancas; a cor de cada casa vem da instância)
function houseTex(rows, cols, door) {
  return tex(256, 128 * rows, (c, w, h) => {
    c.fillStyle = '#f2f1ee'; c.fillRect(0, 0, w, h); speckle(c, w, h, 22, 9000);
    for (let r = 0; r < rows; r++) {
      const y0 = h - (r + 1) * 128;
      if (r > 0) { c.fillStyle = 'rgba(0,0,0,.10)'; c.fillRect(0, y0 + 124, w, 4); }
      for (let k = 0; k < cols; k++) {
        const cx = (k + .5) * w / cols, isDoor = door && r === 0 && k === 0;
        const ww = isDoor ? 34 : 58, wh = isDoor ? 92 : 50, wy = isDoor ? y0 + 128 - wh - 6 : y0 + 30;
        c.fillStyle = '#dcd8d0'; c.fillRect(cx - ww / 2 - 5, wy - 5, ww + 10, wh + 10);
        const g = c.createLinearGradient(0, wy, 0, wy + wh);
        g.addColorStop(0, isDoor ? '#5a4634' : '#6f7f8c'); g.addColorStop(1, isDoor ? '#3e2f23' : '#262c31');
        c.fillStyle = g; c.fillRect(cx - ww / 2, wy, ww, wh);
        if (!isDoor) { c.fillStyle = '#e9e6df'; c.fillRect(cx - 1.5, wy, 3, wh); c.fillStyle = 'rgba(255,255,255,.12)'; c.fillRect(cx - ww / 2, wy, ww / 2, wh * .4); }
      }
    }
    c.fillStyle = 'rgba(0,0,0,.16)'; c.fillRect(0, h - 10, w, 10);               // rodapé
  });
}
const roofTex = tex(128, 128, (c, w, h) => {                                    // telhas
  c.fillStyle = '#d9d6d2'; c.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 8) for (let x = (y / 8 % 2) * 6; x < w; x += 12) {
    c.fillStyle = `hsl(0,0%,${74 + Math.random() * 18}%)`; c.fillRect(x, y, 11, 7);
  }
  c.fillStyle = 'rgba(0,0,0,.25)'; for (let y = 7; y < h; y += 8) c.fillRect(0, y, w, 1);
});
const HM = {
  one: std({ map: houseTex(1, 2, true), roughness: .92 }),
  two: std({ map: houseTex(2, 2, true), roughness: .92 }),
  apt: std({ map: houseTex(4, 3, false), roughness: .9 }),
  roof: std({ map: roofTex, roughness: .85, side: THREE.DoubleSide }),
  muro: std({ map: stucco('#efece6', 18), roughness: .95 }),
  gate: std({ color: '#2b2d2f', roughness: .5, metalness: .6 }),
  yellow: std({ color: '#e7b443', roughness: .7 }),
  paint: std({ color: '#efefec', roughness: .7 }),
  lamp: new THREE.MeshStandardMaterial({ color: '#fff7e6', emissive: new THREE.Color('#ffcf8a'), emissiveIntensity: 0 }),
};
[HM.one, HM.two, HM.apt, HM.muro].forEach(m => withAO(m, 'house'));
const WALLS = ['#f3efe6', '#e9e0cf', '#dcd5c8', '#efe2c0', '#d1cac0', '#e7d6c3', '#d9cbb7', '#cbb9a3', '#f5f2ec', '#bdb7ae', '#e4cba2', '#cfd3cf', '#e8d9d0'];
const ROOFS = ['#a35c3c', '#94513a', '#b06a45', '#8a4c37', '#7c5446', '#8b8884', '#6f6d6a', '#a7663f'];
const MUROS = ['#f1eee8', '#dcd6cc', '#c9c3b9', '#e8e0d2', '#b9b4ab', '#d8c4a6'];
function gableGeo() {
  const p = [-.5, 0, .5, .5, 0, .5, .5, 1, 0, -.5, 0, .5, .5, 1, 0, -.5, 1, 0,
    .5, 0, -.5, -.5, 0, -.5, -.5, 1, 0, .5, 0, -.5, -.5, 1, 0, .5, 1, 0,
    .5, 0, .5, .5, 0, -.5, .5, 1, 0, -.5, 0, -.5, -.5, 0, .5, -.5, 1, 0];
  const uv = [0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1, 0, 0, 1, 0, .5, 1, 0, 0, 1, 0, .5, 1];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals(); return g;
}
const unitBox = new THREE.BoxGeometry(1, 1, 1);
const I = { one: [], two: [], apt: [], roof: [], muro: [], gate: [], bush: [], trees: [[], [], []] };
const addTree = (x, z, s) => I.trees[Math.floor(rnd(0, 3))].push({ x, y: BASE, z, s: s || rnd(.75, 1.25), ry: rnd(0, 6.28), c: pick(['#ffffff', '#eef3e2', '#e2e9cf', '#f4ecd2', '#d9e2c6']) });

const cityG = new THREE.Group(); scene.add(cityG);
B(cityG, M.asphalt, -560, 560, 0, .04, -420, 24, { uv: 8, cast: false });     // malha viária
const COLS = [[-50, 50]]; for (let k = 0; k < 5; k++) { const a = 62 + k * 100, b = a + 88; COLS.push([a, b], [-b, -a]); }
const ROWS = [[-50, 14]]; for (let k = 0; k < 5; k++) { const b = -62 - k * 88; ROWS.push([b - 76, b]); }
for (const [x0, x1] of COLS) for (const [z0, z1] of ROWS) {
  const site = x0 === -50 && z1 === 14;
  B(cityG, M.paving, x0, x1, .04, .18, z1 - SW, z1, { uv: 2, cast: false });
  B(cityG, M.paving, x0, x1, .04, .18, z0, z0 + SW, { uv: 2, cast: false });
  B(cityG, M.paving, x0, x0 + SW, .04, .18, z0 + SW, z1 - SW, { uv: 2, cast: false });
  B(cityG, M.paving, x1 - SW, x1, .04, .18, z0 + SW, z1 - SW, { uv: 2, cast: false });
  B(cityG, M.grass, x0 + SW, x1 - SW, .04, BASE, z0 + SW, z1 - SW, { uv: 48, cast: false });
  if (site) continue;
  for (let x = x0 + 4 + rnd(0, 6); x < x1 - 3; x += rnd(12, 18)) { if (rnd() < .78) addTree(x, z1 - .9); if (rnd() < .7) addTree(x, z0 + .9); }
  for (let z = z0 + 6 + rnd(0, 6); z < z1 - 5; z += rnd(13, 19)) { if (rnd() < .6) addTree(x0 + .9, z); if (rnd() < .6) addTree(x1 - .9, z); }
  const ix0 = x0 + SW, ix1 = x1 - SW, iz0 = z0 + SW, iz1 = z1 - SW;
  for (const side of [1, -1]) {
    const front = side > 0 ? iz1 : iz0;
    let x = ix0;
    while (ix1 - x > 9) {
      let lw = Math.min(rnd(11, 15), ix1 - x); if (ix1 - x - lw < 9) lw = ix1 - x;
      const r = rnd(), type = r < .08 && lw >= 14 ? 'apt' : r < .42 ? 'two' : 'one';
      const set = rnd(3.5, 6);
      const hw = type === 'apt' ? 12 : Math.min(lw - rnd(2.4, 3.6), 12), hd = type === 'apt' ? 13 : rnd(9, 13);
      const h = type === 'apt' ? 12.4 : type === 'two' ? 6.2 : 3.2;
      const cx = x + lw / 2 + rnd(-.4, .4), cz = front - side * (set + hd / 2);
      I[type].push({ x: cx, y: BASE + h / 2, z: cz, sx: hw, sy: h, sz: hd, ry: side > 0 ? 0 : Math.PI, c: pick(WALLS) });
      if (type !== 'apt' && rnd() < .7) {
        const along = rnd() < .6, rh = rnd(1.3, 2.1);
        I.roof.push({ x: cx, y: BASE + h, z: cz, sx: (along ? hw : hd) + .8, sy: rh, sz: (along ? hd : hw) + .8, ry: along ? 0 : Math.PI / 2, c: pick(ROOFS) });
      }
      const mz = front - side * .15, mh = rnd(1.1, 1.9), gw = 3, left = rnd() < .5;
      const gx = left ? x + .2 + gw / 2 : x + lw - .2 - gw / 2;
      const m0 = left ? x + .2 + gw + .1 : x + .2, m1 = left ? x + lw - .2 : x + lw - .2 - gw - .1;
      I.muro.push({ x: (m0 + m1) / 2, y: BASE + mh / 2, z: mz, sx: m1 - m0, sy: mh, sz: .2, c: pick(MUROS) });
      I.gate.push({ x: gx, y: BASE + mh / 2, z: mz, sx: gw, sy: mh, sz: .08 });
      if (rnd() < .6) addTree(cx + rnd(-3, 3), cz - side * (hd / 2 + rnd(4, 8)), rnd(.7, 1.1));
      if (rnd() < .6) I.bush.push({ x: x + rnd(1.5, lw - 1.5), y: BASE, z: front - side * rnd(1, 2.5), s: rnd(.7, 1.3), ry: rnd(0, 6.28), c: '#ffffff' });
      x += lw;
    }
  }
}
// campo à frente: só algumas massas de árvores bem ao fundo
for (let x = -620; x < 620; x += rnd(7, 15)) if (rnd() < .7) addTree(x, rnd(230, 290), rnd(1, 1.6));
for (let k = 0; k < 9; k++) { const cx = rnd(-500, 500), cz = rnd(150, 220); if (Math.abs(cx) < 170) continue; for (let j = 0; j < 7; j++) addTree(cx + rnd(-14, 14), cz + rnd(-10, 10), rnd(1, 1.5)); }

function mkInst(geo, mat, items, cast = true) {
  if (!items.length) return null;
  const im = new THREE.InstancedMesh(geo, mat, items.length);
  const col = new THREE.Color();
  items.forEach((it, i) => {
    dummy0.position.set(it.x, it.y, it.z); dummy0.rotation.set(0, it.ry || 0, 0);
    dummy0.scale.set(it.sx ?? it.s, it.sy ?? it.s, it.sz ?? it.s); dummy0.updateMatrix(); im.setMatrixAt(i, dummy0.matrix);
    if (it.c) im.setColorAt(i, col.set(it.c));
  });
  im.castShadow = cast; im.receiveShadow = true; scene.add(im); return im;
}
mkInst(unitBox, HM.one, I.one); mkInst(unitBox, HM.two, I.two); mkInst(unitBox, HM.apt, I.apt);
mkInst(gableGeo(), HM.roof, I.roof);
mkInst(unitBox, HM.muro, I.muro); mkInst(unitBox, HM.gate, I.gate, false);
mkInst(BUSH, leafMat, I.bush);
{ // sombra de contato: um degradê suave no chão, em volta de cada casa, muro e árvore
  const soft = round => tex(128, 128, (c, w, h) => {
    const d = c.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const u = Math.abs(x / w * 2 - 1), v = Math.abs(y / h * 2 - 1);
      const k = round ? 1 - Math.hypot(u, v) : Math.min(1, (1 - u) / .3) * Math.min(1, (1 - v) / .3);
      d.data[(y * w + x) * 4 + 3] = 255 * smooth(clamp(k));
    }
    c.putImageData(d, 0, 0);
  });
  const q = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const mk = (round, o) => new THREE.MeshBasicMaterial({ map: soft(round), color: '#15170f', transparent: true, opacity: o, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const hs = [...I.one, ...I.two, ...I.apt].map(o => ({ x: o.x, y: BASE + .03, z: o.z, sx: o.sx + 4, sy: 1, sz: o.sz + 4 }));
  const ms = I.muro.map(o => ({ x: o.x, y: BASE + .05, z: o.z, sx: o.sx + 1, sy: 1, sz: 1.8 }));
  const ts = I.trees.flat().map(o => ({ x: o.x, y: .2, z: o.z, sx: 5 * o.s, sy: 1, sz: 5 * o.s }));
  for (const im of [mkInst(q, mk(false, .55), [...hs, ...ms], false), mkInst(q, mk(true, .5), ts, false)]) im.receiveShadow = false;
  AO.contact = mk(false, .6);
  AO.ground = new THREE.Mesh(q, mk(false, 0)); AO.ground.scale.set(92, 1, 30); AO.ground.position.set(0, .25, -7.5); scene.add(AO.ground);
}
I.trees.forEach((list, k) => { mkInst(TREES[k].trunk, barkMat, list.map(t => ({ ...t, c: undefined }))); mkInst(TREES[k].crown, leafMat, list); });

/* -------- avenida em frente ao terreno: faixas, travessias, postes e carros -------- */
B(cityG, M.paving, -560, 560, .04, .18, 24, 27, { uv: 2, cast: false });        // calçada do outro lado
for (const m of [HM.yellow, HM.paint]) { m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -4; }
const mark = (m, x0, x1, z0, z1, y = .06) => B(cityG, m, x0, x1, .03, y, z0, z1, { uv: 0, cast: false });
mark(HM.yellow, -560, 560, 18.8, 18.92); mark(HM.yellow, -560, 560, 19.08, 19.2);  // faixa dupla amarela
mark(HM.paint, -560, 560, 23.35, 23.47);                                          // bordo
{ // bordo do lado do terreno, interrompido nas ruas laterais
  const gaps = COLS.map(([a, b]) => [a, b]).sort((p, q) => p[0] - q[0]);
  for (let k = 0; k < gaps.length; k++) mark(HM.paint, gaps[k][0], gaps[k][1], 14.53, 14.65);
}
for (const s of [1, -1]) for (const base of [50, 150]) {                          // faixas de pedestres
  const x0 = s > 0 ? base : -base - 12;
  for (let z = 14.9; z < 23.2; z += 1) mark(HM.paint, s > 0 ? base + 14 : -base - 17, s > 0 ? base + 17 : -base - 14, z, z + .5, .075);
  for (let x = x0 + .6; x < x0 + 11.5; x += 1) mark(HM.paint, x, x + .5, 10.8, 13.8);
}
bake(cityG);
const lampHeads = [];
{
  const poleG = mergeGeometries([
    new THREE.CylinderGeometry(.07, .11, 8, 8).translate(0, 4, 0),
    new THREE.BoxGeometry(.08, .08, 2.4).translate(0, 7.9, -1.15),
  ]);
  const poles = [];
  for (let x = -540; x <= 540; x += 32) { if (Math.abs(x) < 46) continue; poles.push({ x, y: 0, z: 25.4, s: 1 }); lampHeads.push({ x, y: 7.82, z: 23.3, sx: .32, sy: .12, sz: .7 }); }
  mkInst(poleG, M.alu, poles);
  mkInst(unitBox, HM.lamp, lampHeads, false);
}
// Carros modelados por perfil lateral (caixas de roda, vidros inclinados, teto, rodas e faróis).
// Frente voltada para +x; 1 unidade = 1 m.
const CAR_MODELS = (() => {
  const paint = (g, hex) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  const extr = (shape, w, bev) => new THREE.ExtrudeGeometry(shape, { depth: w - bev * 2, bevelEnabled: bev > 0, bevelSize: bev, bevelThickness: bev, bevelSegments: 2, curveSegments: 8 }).translate(0, 0, -(w - bev * 2) / 2);
  const poly = pts => new THREE.Shape(pts.map(q => new THREE.Vector2(...q)));
  const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  function make({ top, cabin, roof, wx, r, w, front, rear, y0 = .3, pillars = [], lightY = .68, win }) {
    // contorno: teto do capô/porta-malas e, por baixo, os arcos das rodas
    const s = new THREE.Shape(); s.moveTo(...top[0]); top.slice(1).forEach(q => s.lineTo(...q));
    s.lineTo(wx[1] + r + .06, y0); s.absarc(wx[1], y0, r + .06, 0, Math.PI, false);
    s.lineTo(wx[0] + r + .06, y0); s.absarc(wx[0], y0, r + .06, 0, Math.PI, false); s.closePath();
    const body = [extr(s, w, .05)], parts = [], lights = [];
    if (cabin) { parts.push(paint(extr(poly(cabin), w - .26, .06), '#182026')); body.push(extr(poly(roof), w - .3, .05)); pillars.forEach(x => body.push(box(.08, .5, w - .22, x, roof[0][1] - .27, 0))); }
    if (win) for (const z of [-1, 1]) parts.push(paint(box(win[1] - win[0], win[3] - win[2], .03, (win[0] + win[1]) / 2, (win[2] + win[3]) / 2, z * (w / 2 + .005)), '#182026'));
    parts.push(paint(box(front - rear - .5, .16, w - .3, (front + rear) / 2, y0 + .02, 0), '#15171a'));          // assoalho
    for (const x of wx) for (const z of [-1, 1]) {
      parts.push(paint(new THREE.CylinderGeometry(r, r, .22, 16).rotateX(Math.PI / 2).translate(x, r, z * (w / 2 - .12)), '#141517'));
      parts.push(paint(new THREE.CylinderGeometry(r * .62, r * .62, .03, 10).rotateX(Math.PI / 2).translate(x, r, z * (w / 2 + .005)), '#a9adb0'));
    }
    parts.push(paint(box(.05, .16, w * .5, front + .035, y0 + .2, 0), '#1b1d20'));                                   // grade
    for (const z of [-1, 1]) {
      lights.push(paint(box(.06, .13, .34, front + .02, lightY, z * (w / 2 - .27)), '#fff3d8'));
      lights.push(paint(box(.06, .15, .26, rear - .02, lightY + .08, z * (w / 2 - .22)), '#a3130f'));
      if (cabin) body.push(box(.14, .11, .16, wx[1] - .5, cabin[0][1] + .08, z * (w / 2 + .02)));                    // retrovisor
    }
    const strip = g => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); return g; };
    return { body: mergeGeometries(body.map(strip)), parts: mergeGeometries(parts), lights: mergeGeometries(lights), len: front - rear, w };
  }
  const hatch = make({ w: 1.74, r: .31, wx: [-1.22, 1.24], front: 1.98, rear: -1.92, pillars: [-.28],
    top: [[-1.86, .34], [-1.92, .62], [-1.84, .98], [-1.1, 1.02], [.82, .97], [1.6, .84], [1.94, .68], [1.98, .42], [1.88, .32]],
    cabin: [[-1.74, .96], [-1.42, 1.38], [-.3, 1.44], [.22, 1.4], [.98, .94]], roof: [[-1.38, 1.42], [-.3, 1.49], [.2, 1.45], [.18, 1.42]] });
  const sedan = make({ w: 1.78, r: .32, wx: [-1.32, 1.36], front: 2.2, rear: -2.22, pillars: [-.25],
    top: [[-2.16, .34], [-2.22, .66], [-2.14, .96], [-1.3, 1.0], [.9, .95], [1.8, .82], [2.15, .66], [2.2, .42], [2.1, .32]],
    cabin: [[-1.62, .96], [-1.0, 1.36], [-.3, 1.41], [.2, 1.37], [1.02, .92]], roof: [[-.98, 1.39], [-.3, 1.46], [.18, 1.42], [.16, 1.39]] });
  const suv = make({ w: 1.84, r: .37, wx: [-1.3, 1.34], front: 2.12, rear: -2.12, y0: .38, lightY: .86, pillars: [-.3],
    top: [[-2.06, .44], [-2.12, .8], [-2.06, 1.14], [-1.2, 1.17], [.85, 1.13], [1.78, 1.02], [2.08, .86], [2.12, .52], [2.02, .4]],
    cabin: [[-1.98, 1.12], [-1.76, 1.6], [-.3, 1.66], [.3, 1.62], [1.02, 1.1]], roof: [[-1.74, 1.63], [-.3, 1.71], [.28, 1.67], [.26, 1.63]] });
  const bus = make({ w: 2.5, r: .48, wx: [-3.1, 3.3], front: 5.6, rear: -5.6, y0: .45, lightY: .8, win: [-5.2, 5.2, 1.55, 2.5],
    top: [[-5.5, .5], [-5.6, 1], [-5.55, 2.95], [-5.4, 3.1], [5.2, 3.1], [5.5, 2.85], [5.6, 1.1], [5.5, .48]] });
  bus.parts = mergeGeometries([bus.parts, paint(box(.05, 1.25, 2.2, 5.62, 2.05, 0), '#182026')]);
  return [hatch, sedan, suv, bus];
})();
const CAR_C = ['#f0f0ee', '#e4e4e2', '#b4b9bd', '#8d9398', '#4a4e52', '#24272a', '#8f2323', '#2f4f73', '#c9c4b8'];
const vehicles = [];                                                             // { m: modelo, x, z, ry, c, lane? }
for (const [a, b] of COLS) for (const [z0, z1] of ROWS) {                       // estacionados junto ao meio-fio
  if (rnd() < .5) vehicles.push({ m: Math.floor(rnd(0, 3)), x: b + 1.25, z: rnd(z0 + 8, z1 - 12), ry: Math.PI / 2, c: pick(CAR_C) });
  if (rnd() < .3) vehicles.push({ m: Math.floor(rnd(0, 3)), x: a - 1.25, z: rnd(z0 + 8, z1 - 12), ry: -Math.PI / 2, c: pick(CAR_C) });
}
// trânsito: mão direita, uma velocidade por faixa e distância segura, então nunca se atravessam
const LANES = [{ z: 21.35, dir: 1, v: 11.5 }, { z: 16.7, dir: -1, v: 10 }];
LANES.forEach((l, li) => { for (let k = 0; k < 10; k++) vehicles.push({ m: k === 4 + li ? 3 : Math.floor(rnd(0, 3)), lane: l, x: -560 + k * 112 + rnd(-34, 34), z: l.z, ry: l.dir > 0 ? 0 : Math.PI, c: k === 4 + li ? '#e9e7e1' : pick(CAR_C) }); });
const carPaint = std({ roughness: .32, metalness: .12 }), carParts = std({ vertexColors: true, roughness: .4, metalness: .2 }), carLights = new THREE.MeshBasicMaterial({ vertexColors: true });
const fleet = CAR_MODELS.map((md, k) => {
  const list = vehicles.filter(c => c.m === k).map(c => ({ ...c, y: .045, s: 1 }));
  if (!list.length) return null;
  const plain = list.map(c => ({ ...c, c: undefined }));
  const meshes = [mkInst(md.body, carPaint, list), mkInst(md.parts, carParts, plain), mkInst(md.lights, carLights, plain, false)];
  const q = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const sh = mkInst(q, AO.contact, list.map(c => ({ ...c, c: undefined, y: .085, sx: md.len + 1.1, sy: 1, sz: md.w + 1 })), false); sh.receiveShadow = false;
  meshes.forEach(m => { m.frustumCulled = false; m.castShadow = false; }); sh.frustumCulled = false;
  return { list, meshes, sh, md };
}).filter(Boolean);
function updateCars(dt) {
  fleet.forEach(f => {
    f.list.forEach((c, i) => {
      if (!c.lane) return;
      c.x += c.lane.dir * c.lane.v * dt; if (c.x > 560) c.x -= 1120; if (c.x < -560) c.x += 1120;
      dummy0.position.set(c.x, .045, c.z); dummy0.rotation.set(0, c.ry, 0); dummy0.scale.setScalar(1); dummy0.updateMatrix();
      f.meshes.forEach(m => m.setMatrixAt(i, dummy0.matrix));
      dummy0.position.y = .085; dummy0.scale.set(f.md.len + 1.1, 1, f.md.w + 1); dummy0.updateMatrix(); f.sh.setMatrixAt(i, dummy0.matrix);
    });
    f.meshes.forEach(m => { m.instanceMatrix.needsUpdate = true; }); f.sh.instanceMatrix.needsUpdate = true;
  });
}


/* ============================ câmera ==================================== */
const P = (x, y, z) => new THREE.Vector3(x, y, z);
const camPath = new THREE.CatmullRomCurve3([P(100, 20, 120), P(80, 46, 92), P(-20, 58, 108), P(-112, 38, 72), P(-64, 24, 108), P(-16, 20.5, 92), P(0, 19.6, 78)]);
const lookPath = new THREE.CatmullRomCurve3([P(-4, 4, -10), P(0, 8, -10), P(0, 12, -10), P(0, 12, -8), P(0, 14, -6), P(0, 18, -3), P(0, 19.6, 0)]);

/* ============================ scroll ==================================== */
const story = document.getElementById('story');
let target = 0, prog = 0;
let storyTop = 0, storyH = 1;                                                    // medidos só quando a janela muda
const measure = () => { const r = story.getBoundingClientRect(); storyTop = r.top + scrollY; storyH = r.height; };
const readScroll = () => { target = clamp((scrollY - storyTop) / (storyH - innerHeight)); };
measure(); addEventListener('load', () => { measure(); readScroll(); });
addEventListener('scroll', readScroll, { passive: true });
readScroll();
window.__jump = v => { scrollTo({ top: story.offsetTop + (story.offsetHeight - innerHeight) * v, behavior: 'instant' }); readScroll(); prog = target; };
const mouse = new THREE.Vector2(), smMouse = new THREE.Vector2();
addEventListener('pointermove', e => mouse.set(e.clientX / innerWidth - .5, e.clientY / innerHeight - .5));
let sizeKey = '', lastDom = -1;
function resize() {
  const w = stage.clientWidth, h = stage.clientHeight, key = w + 'x' + h + '@' + Math.min(devicePixelRatio, quality);
  measure(); readScroll(); lastDom = -1;
  if (key === sizeKey) return; sizeKey = key;                                    // barra de endereço do celular não recria a tela
  applyDPR(); renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.fov = 32; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

/* ============================ etapas ==================================== */
const STAGES = [
  ['PREPARAÇÃO DO TERRENO', 0, .05], ['FUNDAÇÕES', .05, .11], ['ESTRUTURA', .11, .27], ['ALVENARIA', .27, .33],
  ['ESQUADRIAS E INSTALAÇÕES', .33, .38], ['FACHADA E REVESTIMENTOS', .38, .45], ['PAISAGISMO E ENTREGA', .45, .53],
];
const st = (n, p) => clamp((p - STAGES[n][1]) / (STAGES[n][2] - STAGES[n][1]));
// revela grupos de baixo para cima, crescendo a partir da base (sem achatamento: some quando k = 0)
function reveal(list, f, overlap = 1.6) {
  const n = list.length;
  list.forEach((g, i) => {
    const k = ease(clamp(f * (n + overlap) - i * (1 + overlap / n) * 1 + 0));
    g.visible = k > .002;
    if (g.visible) g.scale.y = Math.max(.002, k);
  });
}
function fade(mats, o) { mats.forEach(m => { m.opacity = o; m.transparent = o < .999 || m === M.glassRail || m === M.dirt; m.depthWrite = o > .999 && m !== M.glassRail && m !== M.dirt; }); }

/* ============================ DOM ======================================= */
const photos = [...document.querySelectorAll('.photo')].map(el => ({ el, a: +el.dataset.in, b: +el.dataset.out }));
const caps = [...document.querySelectorAll('.cap')].map(el => ({ el, a: +el.dataset.a, b: +el.dataset.b }));
const nav = document.getElementById('nav'), cue = document.getElementById('cue'), ill = document.getElementById('ill');
const hNum = document.getElementById('hnum'), hTot = document.getElementById('htot'), hLabel = document.getElementById('hlabel');
const hTrack = document.getElementById('htrack'), hStage = document.getElementById('hstage');

/* ============================ loop ====================================== */
const clock = new THREE.Clock();
const perf = { avg: 16, n: 0, r: 0 }; let frameN = 0;
window.__q = v => { quality = v; resize(); };
window.__perf = () => ({ avgMs: +perf.avg.toFixed(1), quality, dpr: renderer.getPixelRatio(), sceneMs: window.__sceneMs, calls: renderer.info.render.calls, renderMs: +perf.r.toFixed(1), tris: renderer.info.render.triangles });
const camPos = new THREE.Vector3(), look = new THREE.Vector3();
const crState = { ang: -1.2, rad: 12, hy: 30, init: false };
const PICK = new THREE.Vector3(-26, 1.2, -40);
const DROPX = [-24, 18, -8, 26, -30, 10, 2];
const tmp = new THREE.Vector3();
let lastLand = -1;

const tgtV = new THREE.Vector3(); let shadowP = -1;
function scene3d(p, dt, t) {
  // 1 · terreno
  const s1 = smooth(st(0, p)), s7 = smooth(st(6, p));
  M.dirt.opacity = s1 * (1 - s7);
  fade([M.tapume], s1 * (1 - smooth(clamp(s7 * 2.5))));
  tapume.visible = M.tapume.opacity > .002;

  // 2 · fundações
  const s2 = st(1, p);
  foundEls.forEach(e => {
    const k = ease(clamp((s2 - e.t * .85) / .15));
    e.g.visible = k > .002 && (e.t === 1 || st(2, p) < .5);   // blocos e baldrames ficam sob o contrapiso
    if (e.g.visible) { if (e.sx) e.g.scale.set(k, 1, 1); else e.g.scale.set(1, k, 1); }
  });

  // 3 · estrutura: ciclo completo por pavimento
  const s3 = st(2, p), s4 = st(3, p), s6 = st(5, p), F3 = s3 * 7;
  const seg = (v, a, b) => smooth(clamp((v - a) / (b - a)));
  const show = (g, axis, k) => { g.visible = k > .002; if (g.visible) g.scale[axis] = k; };
  let topY = 0;
  struct.forEach((e, i) => {
    const k = F3 - i, m = s4 * 8.2 - (i + 1) * 1.17;
    // desfôrma: escoras saem 2 pavimentos depois; as últimas, no começo da alvenaria
    const strip = i < 5 ? seg(k, 2.5, 3) : seg(s4, .02 + (i - 5) * .08, .16 + (i - 5) * .08);
    show(e.cage, 'y', k < 1.5 ? seg(k, 0, .16) : 0);
    show(e.form, 'y', k < .3 ? seg(k, .12, .26) : 1 - seg(k, .36, .46));
    e.cols.visible = k > .27;
    show(e.props, 'y', seg(k, .36, .5) * (1 - strip));
    show(e.deck, 'x', seg(k, .42, .62) * (1 - strip));
    show(e.mesh, 'x', k < 1 ? seg(k, .56, .72) : 0);
    show(e.slab, 'x', seg(k, .7, .98));
    show(e.net, 'y', seg(k, .98, 1.1) * (i < 5 ? 1 - seg(m, .5, .9) : i === 5 ? 1 - seg(s6, .46, .54) : 1 - seg(s4, .85, 1)));
    if (k >= .85) topY = (i + 1) * 3;
  });
  if (s3 >= 1) { struct[6].net.visible = s4 < 1; }
  AO.uTop.value += (topY - AO.uTop.value) * (1 - Math.exp(-dt * 6));
  AO.ground.material.opacity = .6 * seg(s3, 0, .3);
  show(tray, 'z', seg(F3, 1.2, 1.7) * (1 - seg(p, .355, .378)));
  updateSite(p, t, s1, s7, F3);

  // 4 · alvenaria: sobe fiada por fiada (20 cm)
  masonry.forEach((g, i) => {
    const k = clamp(s4 * 8.2 - i * 1.17);
    g.visible = k > 0; masonClip[i].constant = k >= 1 ? 999 : FY(i * 3 + .15 + Math.round(k * 14) * .2);
  });
  reveal(frames, st(4, p), 1.2);

  // 6 · revestimento: os balancins descem com o emboço, sobem e descem de novo com a pintura
  const yR = lerp(25, -.5, clamp(s6 / .42)), yP = lerp(25, -.5, clamp((s6 - .54) / .46));
  clipRender.constant = -yR; clipPaint.constant = -yP;
  rendering.forEach(g => { g.visible = s6 > 0 && s6 < 1; });
  facade.forEach(g => { g.visible = s6 > .54; });
  balancins.forEach((b, n) => {
    const on = s6 > 0 && s6 < 1;
    b.g.visible = on;
    if (on) {
      const y = clamp(s6 < .42 ? yR - .9 : s6 < .54 ? lerp(.4, 19, smooth((s6 - .42) / .12)) : yP - .9, .4, 19);
      b.g.position.y = y;
      b.cab.forEach(c => { c.scale.y = 21.3 - y; c.position.y = (21.3 - y) / 2; });
    }
  });

  // 7 · paisagismo e entrega
  if (Math.abs(s7 - lastLand) > 1e-4) {
    lastLand = s7;
    landscape.forEach(l => {
      const k = ease(clamp((s7 - l.k) / .5));
      l.obj.visible = k > .01;
      if (l.obj.visible) l.obj.scale.copy(l.s).multiplyScalar(Math.max(.01, k));
    });
    instancedList.forEach(im => { im.visible = s7 > im.userData.k * .6; if (im.visible) setInstanced(im, clamp((s7 - im.userData.k * .6) / .7)); });
  }
  const glow = smooth(clamp((p - .4) / .12));
  litMats.forEach(m => m.emissiveIntensity = glow * .55);
  facadeLights.forEach(m => { m.emissiveIntensity = glow * 2.2; });
  HM.lamp.emissiveIntensity = glow * 3;
  updateCars(dt); carLights.color.setScalar(.75 + glow * .6);
  sun.intensity = 2.5 - glow * .5;
  scene.fog.color.copy(HAZE_DAY).lerp(HAZE_DUSK, glow); sky.material.uniforms.bot.value.copy(scene.fog.color);
  const dawn = smooth(clamp((p - .45) / .08)); sky.material.uniforms.top.value.lerpColors(SKY_T, SKY_T2, dawn); sky.material.uniforms.mid.value.lerpColors(SKY_M, SKY_M2, dawn);
  renderer.toneMappingExposure = 1 - glow * .06;

  // grua: aparece com a obra, trabalha na estrutura e desaparece (fade) na entrega
  const craneIn = smooth(clamp((p - .04) / .04)), craneOut = smooth(clamp((p - .335) / .04));
  const co = p > .04 && craneOut < 1 ? 1 : 0;
  craneClip.constant = (.2 + craneIn * CRANE_TOP) * (1 - craneOut);   // montagem de baixo para cima
  fade(craneMats, co);
  const ck = Math.min(1, craneIn * 4) * (1 - craneOut); stock.visible = ck > .01; stock.scale.y = Math.max(.01, ck);
  crane.visible = co > .002;
  const s3b = s3;
  let tgt, hgt, carry = false;
  if (s3b > 0 && s3b < 1) {
    const f = s3b * 7, idx = Math.min(6, Math.floor(f)), ph = f - idx;
    const drop = tmp.set(DROPX[idx], FY((idx + 1) * 3) + 1.4, -8);
    const ymax = FY((idx + 1) * 3) + 9;
    const tr = smooth(clamp((ph - .35) / .3));
    tgt = tgtV.lerpVectors(PICK, drop, tr);
    hgt = ph < .2 ? PICK.y : ph < .35 ? lerp(PICK.y, ymax, smooth((ph - .2) / .15)) : ph < .65 ? ymax : ph < .85 ? lerp(ymax, drop.y, smooth((ph - .65) / .2)) : drop.y;
    carry = ph < .9;
  } else {
    tgt = tgtV.set(s3b >= 1 ? 6 : -20, 0, -8);
    hgt = s3b >= 1 ? 26 : 14;
  }
  const dx = tgt.x - CR.x, dz = tgt.z - CR.z;
  const angT = Math.atan2(-dz, dx), radT = clamp(Math.hypot(dx, dz) / CR.s, 3, 20.5);
  const kd = crState.init ? 1 - Math.exp(-dt * 2.6) : 1; crState.init = true;
  let da = angT - crState.ang; da = Math.atan2(Math.sin(da), Math.cos(da));
  crState.ang += da * kd; crState.rad += (radT - crState.rad) * kd; crState.hy += (hgt - crState.hy) * kd;
  slew.rotation.y = crState.ang;
  trolley.position.set(crState.rad, .3, 0);
  const hookY = (crState.hy + 3.1) / CR.s - CR.H - .3;
  hook.position.y = hookY;
  cable.scale.y = -hookY + .0001;
  load.visible = carry;
  load.rotation.y = Math.sin(t * .5) * .15;

  // câmera
  const cp = clamp(p / .53);
  camPath.getPointAt(cp, camPos); lookPath.getPointAt(cp, look);
  // em telas verticais: câmera mais aberta durante o voo, voltando ao enquadramento do render no fim
  const endBlend = smooth(clamp((p - .44) / .09));
  if (camera.aspect < 1.2) {
    camPos.sub(look).multiplyScalar(lerp(1.35, 1, endBlend)).add(look);
    const fov = lerp(48, 32, endBlend);
    if (Math.abs(camera.fov - fov) > .01) { camera.fov = fov; camera.updateProjectionMatrix(); }
  }
  smMouse.lerp(mouse, 1 - Math.exp(-dt * 3));
  const par = 1 - smooth(clamp((p - .45) / .08));
  camPos.x += smMouse.x * 7 * par; camPos.y -= smMouse.y * 3.5 * par;
  const drop = 18 * smooth(clamp((p - .415) / .1));
  const dist = camPos.distanceTo(look);
  camera.position.copy(camPos); camera.position.y -= drop; look.y -= drop; camera.lookAt(look);
  camera.updateProjectionMatrix();
  camera.projectionMatrix.elements[9] = camera.projectionMatrix.elements[5] * drop / dist;
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();

  // sombras: a cada quadro enquanto a obra avança; parado, 10 vezes por segundo (operários e grua são lentos)
  frameN++;
  const moving = Math.abs(p - shadowP) > 5e-5;
  if (moving ? !MOBILE || frameN & 1 : frameN % 6 === 0) { renderer.shadowMap.needsUpdate = true; shadowP = p; }
  const tr0 = performance.now(); renderer.render(scene, camera); perf.r += (performance.now() - tr0 - perf.r) * .1;
}
renderer.shadowMap.autoUpdate = false;

const domCache = new Map();                                                      // só escreve no DOM quando o valor muda
function put(el, prop, v) {
  let c = domCache.get(el); if (!c) domCache.set(el, c = {});
  if (c[prop] === v) return; c[prop] = v;
  if (prop === 'text') el.textContent = v; else el.style[prop] = v;
}
function frame() {
  const raw = clock.getDelta(), dt = Math.min(raw, .1), t = clock.elapsedTime;
  prog += (target - prog) * (1 - Math.exp(-dt * 5));
  if (Math.abs(target - prog) < 1e-6) prog = target;
  const p = prog;
  if (p < .6) {
    scene3d(p, dt, t);
    // monitor de desempenho: ignora engasgos isolados e só troca a resolução com a rolagem parada
    if (raw < .08) { perf.avg += (raw * 1000 - perf.avg) * .05; perf.n++; }
    if (perf.n > 90 && perf.avg > 21 && quality > 1 && (Math.abs(target - p) < 5e-4 || perf.avg > 34)) { quality = Math.max(1, quality - .25); resize(); perf.n = 0; perf.avg = 16; }
  }
  if (Math.abs(p - lastDom) > 1e-6) { lastDom = p; updateDom(p); }
  requestAnimationFrame(frame);
}
function updateDom(p) {
  // fotos
  photos.forEach((ph, i) => {
    const o = smooth(clamp((p - ph.a) / .03)), z = clamp((p - ph.a) / (ph.b - ph.a));
    put(ph.el, 'opacity', o);
    if (i === 0) {
      // foto do Solanas encaixada no último quadro do 3D (medido por sobreposição em modo diferença);
      // deslocamento em fração da altura da tela, que vale para qualquer proporção (fov vertical + object-fit: cover)
      const H = innerHeight, k = z * .16, img = ph.el.firstElementChild;
      // em telas estreitas a foto sobra dos lados: desliza dentro da moldura, sem descobrir a borda esquerda
      const spare = img.naturalWidth ? (H * img.naturalWidth / img.naturalHeight - innerWidth) / 2 : 0;
      const dx = .0137 * H, inside = spare > dx / 1.013;
      put(img, 'objectPosition', inside ? `calc(50% + ${(dx / 1.013).toFixed(1)}px) 50%` : '');
      put(ph.el, 'transform', `translate(${(inside ? 0 : dx).toFixed(1)}px, ${(-.0125 * H).toFixed(1)}px) scale(${(1.013 + k).toFixed(4)}, ${(.995 + k).toFixed(4)})`);
    } else put(ph.el, 'transform', `scale(${1.03 + z * .16})`);
    put(ph.el, 'visibility', o > 0 ? 'visible' : 'hidden');
  });
  put(ill, 'opacity', Math.max(...photos.map(ph => smooth(clamp((p - ph.a) / .03)))));
  // legendas
  caps.forEach(c => {
    const o = Math.min(c.a < 0 ? 1 : smooth(clamp((p - c.a) / .025)), smooth(clamp((c.b - p) / .025)));
    put(c.el, 'opacity', o);
    const base = c.el.classList.contains('center') && innerWidth > 900 ? 'translateX(-50%) ' : '';
    put(c.el, 'transform', base + `translateY(${(1 - o) * 30}px)`);
    c.el.classList.toggle('on', o > .5);
  });
  // HUD
  if (p < .53) {
    let n = 0; STAGES.forEach((s, i) => { if (p >= s[1]) n = i; });
    put(hLabel, 'text', 'ETAPA'); put(hNum, 'text', '0' + (n + 1)); put(hTot, 'text', '/07');
    put(hStage, 'text', STAGES[n][0]);
  } else {
    put(hLabel, 'text', 'SOLANAS');
    const idx = photos.reduce((n, ph) => p >= ph.a ? n + 1 : n, 0);
    put(hNum, 'text', String(idx).padStart(2, '0')); put(hTot, 'text', '/0' + photos.length);
    put(hStage, 'text', 'AMBIENTES');
  }
  put(hTrack, 'height', (p * 100) + '%');
  put(cue, 'opacity', p < .03 ? .85 : 0);
}
const navBg = () => nav.classList.toggle('bg', storyTop + storyH - scrollY < 80);
addEventListener('scroll', navBg, { passive: true }); navBg();

// Aquecimento, ainda atrás da tela de carregamento: desenha uma vez cada etapa da obra, para que materiais,
// texturas e malhas já estejam na placa de vídeo e nada precise ser compilado durante a rolagem.
async function warmUp() {
  const steps = [0, .03, .06, .1, .16, .23, .265, .3, .345, .375, .395, .425, .465, .5, .529], culled = [];
  const pause = () => new Promise(r => setTimeout(r));
  scene.traverse(o => { if (o.frustumCulled) { o.frustumCulled = false; culled.push(o); } });
  for (let i = 0; i < steps.length; i++) { shadowP = -1; frameN = 0; scene3d(steps[i], 0, 0); window.__warm = (i + 1) / steps.length; await pause(); }
  culled.forEach(o => { o.frustumCulled = true; });
  // mede a placa de vídeo e escolhe a resolução antes de abrir, em vez de trocar no meio do passeio
  const gl = renderer.getContext(), px = new Uint8Array(4), sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  for (let q = 0; q < 3; q++) {
    const ms = []; for (let i = 0; i < 6; i++) { sync(); const a = performance.now(); scene3d(.2, 0, 0); sync(); ms.push(performance.now() - a); await pause(); }
    window.__gpuMs = ms.sort((a, b) => a - b)[2];
    if (window.__gpuMs < 13 || quality <= 1) break;
    quality = Math.max(1, quality - .25); resize();
  }
  photos.forEach(ph => ph.el.firstElementChild.decode?.().catch(() => {}));
  if (!location.hash && !document.getElementById('loader').classList.contains('done')) scrollTo({ top: 0, behavior: 'instant' });   // sempre abre no começo da obra
  readScroll(); crState.init = false; AO.uTop.value = 0; perf.r = 0; shadowP = -1; clock.getDelta(); prog = target;
  window.__sceneReady = true; window.__sceneMs = Math.round(performance.now() - window.__t0);
  frame();
}
warmUp();

// a placa da grua e o tapume usam a fonte da marca: redesenha quando ela carregar
document.fonts.load('italic 900 190px Archivo').then(() => {
  drawSign();
  const c = tapumeTex.image.getContext('2d'); const w = 1024, h = 256;
  c.fillStyle = '#f2efe9'; c.fillRect(0, 0, w, h - 40);
  c.font = 'italic 900 96px Archivo, Arial Black, sans-serif'; c.textBaseline = 'middle';
  c.fillStyle = '#f8b23d'; c.fillText('//', 60, 104); c.fillStyle = '#11181c'; c.fillText('ACPO', 140, 104);
  c.font = '700 30px Figtree, Arial, sans-serif'; c.fillText('SOLANAS · EM CONSTRUÇÃO', 560, 104);
  tapumeTex.needsUpdate = true;
}).catch(() => {});
