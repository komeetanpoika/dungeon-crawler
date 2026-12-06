// D: the shader. The finished 2D frame goes up to the graphics card as a
// picture and comes back lit, every screen pixel worked out on its own:
//   - each light's falloff, in bands or smooth, snapped to the art's pixels;
//   - shadows by walking from the pixel to the light through a small picture
//     of what stands in the way (walls red, bodies' feet green, the boxes
//     their pictures fill blue), so every wall, pillar, tree and body throws
//     a soft-edged shadow;
//   - relief: the frame's own brightness read as height, so a brick's or a
//     cobble's edge facing the light catches it and the far edge does not;
//   - a standing thing's face lit only from in front, as in the 2D lightmap;
//   - the air over a fire wavering, a row of the art at a time;
//   - the light multiplied into the frame's colour, with no ceiling at day.
// It draws onto its own WebGL canvas laid over the panel's 2D one.
import { S } from '/lab/scene.js'
import { BAND, FACE_BACK, BODY_SHADE, SHADOW_LEN } from '/lab/tech.js'

const MAX = 16
const VERT = `#version 300 es
in vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }`
const FRAG = `#version 300 es
precision highp float;
uniform sampler2D uFrame, uOcc;
uniform vec2 uView;        // the view in CSS px
uniform vec2 uCam;         // its corner in world px
uniform float uDpr;
uniform vec3 uMul;         // the dark
uniform int uCount, uStyle;
uniform vec4 uLight[${MAX}];   // x, y (world px), r, strength
uniform vec3 uColor[${MAX}];
uniform float uRelief;
uniform float uCore[${MAX}];   // 1 where the light is a thing that glows itself
uniform float uHeat[${MAX}];   // 1 where it is a fire: the air over it wavers
uniform float uTime;
out vec4 o;
const float BAND = ${BAND.toFixed(3)}, FACE_BACK = ${FACE_BACK.toFixed(3)}, BODY_SHADE = ${BODY_SHADE.toFixed(3)}, SHADOW_LEN = ${SHADOW_LEN.toFixed(1)};
const int STEPS = 32;
float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
vec3 frameAt(vec2 world) { return texture(uFrame, (world - uCam) / uView).rgb; }
vec4 occAt(vec2 world) { return texture(uOcc, (world - uCam) / uView); }
float bayer(vec2 a) {
  int x = int(mod(a.x, 4.)), y = int(mod(a.y, 4.));
  int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
  return (float(m[y * 4 + x]) + 0.5) / 16.;
}
void main() {
  vec2 css = vec2(gl_FragCoord.x, uView.y * uDpr - gl_FragCoord.y) / uDpr;
  vec2 world = css + uCam;
  vec2 art = floor(world / 2.);
  vec2 wp = art * 2. + 1.;            // the middle of this pixel of the art
  // heat: over a fire each row of the art slides a pixel left or right in a
  // slow wave, the way the old consoles bent a picture line by line
  float warp = 0.;
  for (int i = 0; i < ${MAX}; i++) {
    if (i >= uCount) break;
    vec4 L = uLight[i];
    vec2 dd = wp - L.xy;
    float wgt = (1. - smoothstep(0., L.z * 0.4, abs(dd.x))) * (1. - smoothstep(L.z * 0.2, L.z * 0.85, -dd.y)) * step(dd.y, 4.) * min(L.w, 1.) * uHeat[i];
    warp += sin(wp.y * 0.5 - uTime * 10. + float(i) * 1.7) * 1.7 * wgt;
  }
  vec3 base = texture(uFrame, (css + vec2(floor(warp / 2. + 0.5) * 2., 0.)) / uView).rgb;
  // relief: brightness as height, a slope from its neighbours two art pixels apart
  float hl = lum(frameAt(wp - vec2(2., 0.))), hr = lum(frameAt(wp + vec2(2., 0.)));
  float hu = lum(frameAt(wp - vec2(0., 2.))), hd = lum(frameAt(wp + vec2(0., 2.)));
  vec3 n = normalize(vec3(hl - hr, hu - hd, 0.22));
  vec4 here = occAt(wp);
  bool inWall = here.r > 0.5;
  bool onBody = here.b > 0.5;
  vec3 flatSum = vec3(0.), reliefSum = vec3(0.), air = vec3(0.);
  for (int i = 0; i < ${MAX}; i++) {
    if (i >= uCount) break;
    vec4 L = uLight[i];
    vec2 d = L.xy - wp;
    float dist = length(d);
    if (dist >= L.z) continue;
    float u2 = dist * dist / (L.z * L.z);
    float f = (1. - u2) * sqrt(1. - u2);
    // walk to the light, adding up how much wall and how much body is in the way
    float aw = 0., ab = 0., stepLen = dist / float(STEPS);
    float skipW = inWall ? 34. : 0.;   // a standing thing is lit a cell deep
    for (int s = 0; s < STEPS; s++) {
      float t = (float(s) + 0.5) / float(STEPS);
      vec4 oc = occAt(wp + d * t);
      float along = t * dist;
      aw += oc.r * stepLen * step(skipW, along);
      ab += oc.g * stepLen * (1. - smoothstep(SHADOW_LEN * 0.4, SHADOW_LEN, along));   // a body's shadow is short
    }
    float sh = 1. - smoothstep(1.5, 9., aw);
    if (!onBody) sh *= mix(1., BODY_SHADE, smoothstep(1., 7., ab));
    if (inWall && d.y < -floor(mod(wp.y, 32.)) - 1.) sh *= FACE_BACK;
    vec3 c = uColor[i] * L.w * f * sh;
    vec3 ld = normalize(vec3(d, 46.));
    float rel = clamp(dot(n, ld) / max(ld.z, 0.05), 0.35, 1.9);
    flatSum += c;
    reliefSum += c * mix(1., rel, uRelief);
    float core = max(0., 1. - dist / (L.z * 0.3));
    air += uColor[i] * min(L.w, 1.3) * core * core * uCore[i] * 0.42;
  }
  float m = max(flatSum.r, max(flatSum.g, flatSum.b));
  if (m > 0. && uStyle != 2) {
    float bias = uStyle == 1 ? bayer(art) : 0.5;
    reliefSum *= floor(m / BAND + bias) * BAND / m;
  }
  vec3 lit = uMul + reliefSum;
  o = vec4(base * lit + air, 1.);
}`

export function makeGl(glCanvas) {
  const gl = glCanvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true })
  if (!gl) return null
  const sh = (type, src) => {
    const s = gl.createShader(type)
    gl.shaderSource(s, src); gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s))
    return s
  }
  const prog = gl.createProgram()
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG))
  gl.linkProgram(prog)
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog))
  gl.useProgram(prog)
  const buf = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buf)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const loc = gl.getAttribLocation(prog, 'p')
  gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
  const U = name => gl.getUniformLocation(prog, name)
  const tex = unit => {
    const t = gl.createTexture()
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, unit ? gl.LINEAR : gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, unit ? gl.LINEAR : gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    return t
  }
  const frameTex = tex(0), occTex = tex(1)
  gl.uniform1i(U('uFrame'), 0); gl.uniform1i(U('uOcc'), 1)
  const occ = document.createElement('canvas'), og = occ.getContext('2d')
  const lightArr = new Float32Array(MAX * 4), colorArr = new Float32Array(MAX * 3), coreArr = new Float32Array(MAX), heatArr = new Float32Array(MAX)

  return {
    gl,
    apply({ ctx, W, H, camX, camY, lights, blockers, scene, style, mul, t = 0, relief = 0.55 }) {
      const src = ctx.canvas, dpr = src.width / W
      if (glCanvas.width !== src.width || glCanvas.height !== src.height) { glCanvas.width = src.width; glCanvas.height = src.height }
      // what stands in the way, at half the view's size: walls red, feet green, picture boxes blue
      const ow = Math.ceil(W / 2), oh = Math.ceil(H / 2)
      if (occ.width !== ow || occ.height !== oh) { occ.width = ow; occ.height = oh }
      og.globalCompositeOperation = 'source-over'
      og.fillStyle = '#000'; og.fillRect(0, 0, ow, oh)
      og.globalCompositeOperation = 'lighter'
      og.fillStyle = '#f00'
      const { w, h, g } = scene.solid
      const c0 = Math.max(0, Math.floor(camX / S)), c1 = Math.min(w, Math.ceil((camX + W) / S))
      const r0 = Math.max(0, Math.floor(camY / S)), r1 = Math.min(h, Math.ceil((camY + H) / S))
      for (let y = r0; y < r1; y++) for (let x = c0; x < c1; x++) {
        if (g[y * w + x] !== 1) continue
        let x1 = x
        while (x1 + 1 < c1 && g[y * w + x1 + 1] === 1) x1++
        og.fillRect((x * S - camX) / 2, (y * S - camY) / 2, (x1 - x + 1) * S / 2, S / 2)
        x = x1
      }
      for (const b of blockers) {
        if (b.box[2] < camX || b.box[0] > camX + W || b.box[3] < camY || b.box[1] > camY + H) continue
        og.fillStyle = '#0f0'
        og.beginPath(); og.ellipse((b.x - camX) / 2, (b.y - camY) / 2, b.rad / 2, b.rad / 2 * 0.7, 0, 0, Math.PI * 2); og.fill()
        og.fillStyle = '#00f'
        og.fillRect((b.box[0] - camX) / 2, (b.box[1] - camY) / 2, (b.box[2] - b.box[0]) / 2, (b.box[3] - b.box[1]) / 2)
      }
      gl.viewport(0, 0, glCanvas.width, glCanvas.height)
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, frameTex)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src)
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, occTex)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, occ)
      const n = Math.min(MAX, lights.length)
      for (let i = 0; i < n; i++) {
        const l = lights[i]
        lightArr.set([l.x, l.y, l.r, l.a], i * 4)
        colorArr.set([l.rgb[0] / 255, l.rgb[1] / 255, l.rgb[2] / 255], i * 3)
        coreArr[i] = l.kind === 'lantern' || l.kind === 'cursor' ? 0 : 1
        heatArr[i] = l.kind === 'zone' || l.kind === 'campfire' || l.kind === 'fire' ? 1 : 0
      }
      gl.uniform2f(U('uView'), W, H); gl.uniform2f(U('uCam'), camX, camY); gl.uniform1f(U('uDpr'), dpr)
      gl.uniform3f(U('uMul'), mul[0], mul[1], mul[2])
      gl.uniform1i(U('uCount'), n); gl.uniform1i(U('uStyle'), style === 'dither' ? 1 : style === 'smooth' ? 2 : 0)
      gl.uniform4fv(U('uLight'), lightArr); gl.uniform3fv(U('uColor'), colorArr)
      gl.uniform1f(U('uRelief'), relief); gl.uniform1fv(U('uCore'), coreArr); gl.uniform1fv(U('uHeat'), heatArr); gl.uniform1f(U('uTime'), t)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    flush() { const px = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px) },
  }
}
