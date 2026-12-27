import { server } from './room.js'

const stage = document.querySelector('#art')
const canvas = document.querySelector('#ribbons')
const ctx = canvas.getContext('2d')
let renderer,
  scene,
  camera,
  mic,
  w,
  h,
  phase = 0,
  last = 0,
  intensity = 0,
  energy = 0
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
let animated = true
try {
  animated = localStorage.motion !== 'off'
} catch {
  /* unavailable */
}
export const motion = () => animated && !reduced.matches
export function setMotion(value) {
  animated = value
  try {
    localStorage.motion = value ? 'on' : 'off'
  } catch {
    /* session only */
  }
  document.body.classList.toggle('still', !value)
  paint()
}
export function react(value) {
  intensity = value
}

let guestMode = false
export function guestVisual(enabled) {
  if (guestMode === enabled) return
  guestMode = enabled
  const holder = document.querySelector(enabled ? '#phoneMic' : '.hero')
  holder.prepend(canvas, stage)
  resize()
}

function ribbons() {
  ctx.clearRect(0, 0, w, h)
  const mobile = guestMode || w < 760
  const p = guestMode ? 0.5 : mobile ? 0.56 : 0.764
  const s = mobile ? 0.73 : 1
  const top = guestMode ? 0.48 : mobile ? 0.275 : 0.51
  ctx.globalCompositeOperation = 'lighter'
  for (let layer = 0; layer < 2; layer++) {
    const color = ctx.createLinearGradient(0, 0, w, 0)
    color.addColorStop(0, '#46067000')
    color.addColorStop(mobile ? 0.22 : 0.46, '#7530ed44')
    color.addColorStop(p - 0.09, '#773aff')
    color.addColorStop(p + 0.07, '#9133fa')
    color.addColorStop(1, '#ff278d')
    ctx.strokeStyle = color
    const count = 34
    for (let j = 0; j < count; j++) {
      const b = j / count - 0.5
      ctx.globalAlpha = (0.22 + 0.06 * Math.cos(j * 0.8)) * (layer ? 0.48 : 0.9)
      ctx.lineWidth = j % 8 ? 0.8 : 1.65
      ctx.beginPath()
      for (let x = 0; x <= w + 6; x += 5) {
        const a = (x - w * p) / (h * s)
        const height =
          (0.145 + energy * 0.05) * Math.sin(a * 6.8 + phase * 0.5 + layer * 1.1 + b * 1.5) +
          0.079 * Math.sin(a * 10.4 - 1.6 + b * 2.7 + phase * 0.32) +
          0.1 * b * Math.cos(a * 3 + phase)
        ctx.lineTo(x, h * (top + s * (height + 0.105 - 0.14 * a)))
      }
      ctx.stroke()
    }
  }
  ctx.globalCompositeOperation = 'source-over'
  for (let i = 0; i < 128; i++) {
    const x = (Math.sin(31 * i) * 0.5 + 0.5) * w
    const y = (((i * 137.1) % 113) / 113) * h * (mobile ? 0.6 : 1)
    if (!mobile && x < 0.47 * w) continue
    const r = i % 17 ? 0.48 + (i % 3) * 0.34 : 3.8
    ctx.globalAlpha = 0.42 + 0.34 * Math.sin(i + phase * 1.8)
    ctx.fillStyle = i % 2 ? '#f699ff' : '#dac4ff'
    ctx.beginPath()
    if (r < 3) ctx.arc(x, y, r, 0, Math.PI * 2)
    else {
      ctx.moveTo(x, y - r * 1.6)
      for (const [dx, dy] of [
        [1, 0],
        [0, 1.6],
        [-1, 0],
        [0, -1.6],
      ])
        ctx.quadraticCurveTo(x, y, x + dx * r, y + dy * r)
    }
    ctx.fill()
  }
  ctx.globalAlpha = 1
}

// Procedural studio strip lights and a woven grille with anti-aliased wire ridges.
const vertexShader = `
varying vec3 N;
varying vec3 P;
varying vec2 coord;
void main(){
  coord=uv;
  N=normalize(normalMatrix*normal);
  P=position;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`
const fragmentShader = `
uniform float kind;
varying vec3 N;
varying vec3 P;
varying vec2 coord;
float beam(float v,float width){return exp(-v*v/width);}
void main(){
  vec3 n=normalize(N);
  vec3 l=normalize(vec3(-.72,.45,.6));
  vec3 pink=vec3(1.,.18,.64);
  vec3 lavender=vec3(.69,.46,1.);
  vec3 ice=vec3(.72,.79,1.);
  float fres=pow(1.-abs(n.z),2.);
  float a=n.x*.82+n.y*.57;
  float b=dot(n,l);
  vec3 c=vec3(.08,.042,.15)+lavender*(.16+.2*b);
  c+=lavender*beam(a+.55,.055)*.62+ice*beam(a+.61,.002)*.68;
  c+=pink*beam(a-.78,.034)*.9+vec3(1.,.56,.76)*beam(a-.85,.002);
  c+=lavender*.32*beam(a-.21,.06)+vec3(.3,.19,.52)*beam(a-.08,.003);
  c+=mix(lavender,pink,smoothstep(-.4,.4,n.x))*fres;
  if(kind==1.){
    vec2 grid=vec2(coord.x*40.,asin(clamp((P.y-1.04)/.79,-1.,1.))*6.1);
    vec2 t=vec2(grid.x+grid.y,grid.x-grid.y)*6.28318;
    vec2 d=sin(t);
    float wire=max(d.x,d.y);
    float glint=max(0.,max(sin(t.x+.8)*.95,sin(t.y+.65)));
    float light=pow(max(0.,b),5.);
    vec3 studio=lavender*(.42+.45*n.y)+ice*light*1.35+pink*max(0.,n.x)*1.32;
    studio+=pink*beam(n.x-.72,.025)+ice*beam(n.x+.77,.024);
    float aa=clamp(fwidth(t.x)*.14,.04,.65);
    c=vec3(.048,.014,.078)+studio*(.055+smoothstep(.19-aa,.29+aa,wire)*(.19+.7*pow(glint,4.)));
    c+=studio*.33*fres+ice*.18*pow(light,4.);
  } else if(kind==2.) c*=.26;
  else if(kind==3.) c=vec3(.64,.21,.97)+ice*.63+pink*a;
  else if(kind==4.) c=c*1.3+vec3(.12,.06,.19);
  else c*=.43+.4*smoothstep(-1.9,.45,P.y);
  c+=.038*(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5);
  gl_FragColor=vec4(c,1.);
}`

async function model() {
  const T = await import(
    server
      ? '/three/three.module.min.js'
      : 'https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.min.js'
  )
  renderer = new T.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' })
  stage.append(renderer.domElement)
  scene = new T.Scene()
  camera = new T.OrthographicCamera(-2.25, 2.25, 2.25, -2.25, 0.1, 30)
  camera.position.z = 8
  mic = new T.Group()
  scene.add(mic)
  const materials = [0, 1, 2, 3, 4].map(
    (kind) => new T.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { kind: { value: kind } } }),
  )
  function lathe(profile, kind = 0) {
    const geo = new T.LatheGeometry(
      profile.map(([r, y]) => new T.Vector2(r, y)),
      96,
    )
    mic.add(new T.Mesh(geo, materials[kind]))
  }
  function ring(y, r, d, k) {
    const bevel = Math.min(d / 3, 0.022)
    lathe(
      [
        [r - 0.045, y],
        [r - bevel, y],
        [r, y + bevel],
        [r, y + d - bevel],
        [r - bevel, y + d],
        [r - 0.045, y + d],
      ],
      k,
    )
  }
  lathe([
    [0, -2.23],
    [0.226, -2.23],
    [0.267, -2.19],
    [0.275, -2.05],
    [0.39, -0.05],
    [0.418, 0.06],
    [0.42, 0.22],
    [0.36, 0.3],
    [0, 0.32],
  ])
  for (let i = 0; i < 5; i++) ring(-2.17 + i * 0.026, 0.278, 0.018, 2)
  ring(-2.035, 0.282, 0.028, 4)
  ring(-1.985, 0.282, 0.014, 3)
  ring(-0.32, 0.391, 0.014, 2)
  ring(-0.27, 0.396, 0.028, 4)
  ring(-0.22, 0.397, 0.036, 3)
  ring(-0.165, 0.397, 0.017, 4)
  ring(0.045, 0.427, 0.19, 2)
  for (let i = 0; i < 6; i++) ring(0.06 + i * 0.029, 0.432, 0.014, 0)
  ring(0.235, 0.455, 0.071, 4)
  ring(0.307, 0.46, 0.033, 3)
  ring(0.34, 0.489, 0.097, 2)
  lathe(
    Array.from({ length: 65 }, (_, i) => [
      0.79 * Math.sin((Math.PI * i) / 64),
      1.04 - 0.79 * Math.cos((Math.PI * i) / 64),
    ]),
    1,
  )
  ring(0.945, 0.799, 0.182, 2)
  ring(0.958, 0.812, 0.15, 4)
  ring(0.984, 0.816, 0.09, 0)
  ring(0.985, 0.819, 0.013, 3)
  const badge = new T.Group()
  for (let j = -2; j <= 2; j++) {
    const bar = new T.Mesh(new T.BoxGeometry(0.012, 0.175 - 0.056 * Math.abs(j), 0.014), materials[3])
    bar.position.set(j * 0.033, -0.68, 0.353 - Math.abs(j) * 0.005)
    badge.add(bar)
  }
  mic.add(badge)
  stage.classList.add('loaded')
  resize()
}
function resize() {
  const ratio = Math.min(1.7, devicePixelRatio)
  w = canvas.clientWidth
  h = canvas.clientHeight
  canvas.width = w * ratio
  canvas.height = h * ratio
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  if (renderer) {
    renderer.setPixelRatio(ratio)
    renderer.setSize(stage.clientWidth, stage.clientWidth, false)
  }
  paint()
}
function paint() {
  if (!w || !h) return
  ribbons()
  if (mic) {
    mic.rotation.set(
      0.21 + 0.06 * Math.sin(phase * 0.6),
      -0.13 + 0.12 * Math.sin(phase * 0.9),
      -0.71 + 0.035 * Math.cos(phase * 0.8),
      'ZXY',
    )
    mic.scale.setScalar(guestMode ? 1 + energy * 0.06 : 1)
    mic.position.y = 0.12 + 0.08 * Math.sin(phase * 1.3)
    renderer.render(scene, camera)
  }
}
function frame(now) {
  requestAnimationFrame(frame)
  if (!motion() || document.hidden || !canvas.clientWidth || now - last < 1000 / (w < 760 ? 24 : 30)) return
  phase += Math.min(60, now - last) * 0.00072
  last = now
  energy += (intensity - energy) * 0.2
  paint()
}
document.body.classList.toggle('still', !animated)
const observer = new ResizeObserver(resize)
observer.observe(canvas)
observer.observe(stage)
model().catch(() => stage.classList.add('fallback'))
requestAnimationFrame(frame)
