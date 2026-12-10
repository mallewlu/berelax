import * as THREE from 'three'

// The bubble with the lights on (Lab only; Lu, 2026-10-27: the same bubble
// in any surroundings, a light switch in the Lab, nothing on the site).
// "Eşlenik ışık": the dark look's own room, its floor lit exactly to the
// ground's level and its sky adding the light it adds on dark. A film then
// shows  ground + exposure * R * sky  (R * ground + (1 - R) * ground is the
// ground: whatever is invisible on dark stays invisible here, without grey),
// and the one stylisation prints that light as depth of the same colour
// (Oklab: lightness offset * -1.3, colour * 3.6) so it reads on a light
// ground as strongly as on dark. Tried on stills first (bubble-kimlik,
// Vault Ar-Ge 2026-10-27).
//
// The scene is drawn into a linear half-float target (three.js then skips
// tone mapping and the sRGB step), the material's environment intensity at
// 1, and this pass grades it onto the ground.
const GROUND_SRGB = [0xed, 0xe9, 0xe3]
export const LIGHT_GROUND_LOOK = { exposure: 1.8, light: -1.3, chroma: 3.6 }

const toLinear = (v) => {
  const c = v / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

// Light mode looks that repaint the dark look's own screen colour (Lu
// 2026-12-07, Vault Ar-Ge/acik-zemin-profil-2026-12-07, kaynak/aday.js
// camAile). The bubble is drawn exactly as on dark (same seed, flow, turn,
// tone mapping, over black); each pixel's Oklab colour d and its distance r
// from the disk centre (1 = silhouette) then give the light pixel:
//   glint = smooth(0.86, 0.97, d.L)            highlights stay white
//   edge  = smooth(0.86, 1, r)
//   depth = -(ink d.L^1.25 + rim edge (0.5 + d.L) + line smooth(0.972, 0.992, r)) (1 - glint)
//   colour = k (1 - glint) (1 - (1 - neon) yellowGreen) (1 + rimColour edge) d.ab
//   light = (ground.L + depth + glint (1 - ground.L), colour)
// Presentation only: it reads rendered pixels and the disk on screen, never
// the genome, seed or owner.
export const LIGHT_LOOKS = {
  // Lu 2026-12-07 "k4'ü seçiyorum": cam33 body, no dark rim, rim colour ×1.9.
  kenarRenkli: { display: true, ground: [0xf6, 0xf6, 0xf6], k: 2.1 * 1.33, ink: 0.2, rim: 0, line: 0, neon: 0.75, rimColour: 0.9 },
  // For comparison only: K3 (thin line), what Figma 61:177 shows since 2026-12-07.
  kenarCizgi: { display: true, ground: [0xf6, 0xf6, 0xf6], k: 2.1 * 1.33, ink: 0.2, rim: 0, line: 0.1, neon: 0.75, rimColour: 0 },
}

const OKLAB_GLSL = /* glsl */ `
      vec3 oklab(vec3 c) {
        vec3 lms = vec3(
          dot(c, vec3(0.4122214708, 0.5363325363, 0.0514459929)),
          dot(c, vec3(0.2119034982, 0.6806995451, 0.1073969566)),
          dot(c, vec3(0.0883024619, 0.2817188376, 0.6299787005)));
        lms = pow(max(lms, 0.0), vec3(1.0 / 3.0));
        return vec3(
          dot(lms, vec3(0.2104542553, 0.793617785, -0.0040720468)),
          dot(lms, vec3(1.9779984951, -2.428592205, 0.4505937099)),
          dot(lms, vec3(0.0259040371, 0.7827717662, -0.808675766)));
      }
      vec3 fromOklab(vec3 c) {
        vec3 lms = vec3(
          c.x + 0.3963377774 * c.y + 0.2158037573 * c.z,
          c.x - 0.1055613458 * c.y - 0.0638541728 * c.z,
          c.x - 0.0894841775 * c.y - 1.291485548 * c.z);
        lms = lms * lms * lms;
        return vec3(
          dot(lms, vec3(4.0767416621, -3.3077115913, 0.2309699292)),
          dot(lms, vec3(-1.2684380046, 2.6097574011, -0.3413193965)),
          dot(lms, vec3(-0.0041960863, -0.7034186147, 1.707614701)));
      }
      vec3 toSrgb(vec3 c) {
        return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
      }
      vec3 toLin(vec3 c) {
        return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
      }`

// The display looks' grade, a pass of its own so a still image (the Figma
// raster) can go through the very same shader as the live frame.
export function createDisplayGrade(look) {
  const toLinear3 = (g) => new THREE.Vector3(...g.map(toLinear))
  const material = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    premultipliedAlpha: true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.ZeroFactor,
    uniforms: {
      uScene: { value: null },
      uGround: { value: toLinear3(look.ground) },
      // k, ink, rim, line
      uLookA: { value: new THREE.Vector4(look.k, look.ink, look.rim, look.line) },
      // neon, rimColour
      uLookB: { value: new THREE.Vector2(look.neon, look.rimColour) },
      // disk centre and radius in target pixels (y up), target size
      uDisk: { value: new THREE.Vector3(0, 0, 1) },
      uSize: { value: new THREE.Vector2(1, 1) },
      // 1: the input is premultiplied straight from the scene (composite on
      // black); 0: an opaque image (already on black).
      uPremultiplied: { value: 1 },
    },
    vertexShader: /* glsl */ `
      in vec3 position;
      out vec2 vUv;
      void main() {
        vUv = position.xy * 0.5 + 0.5;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform sampler2D uScene;
      uniform vec3 uGround;
      uniform vec4 uLookA;
      uniform vec2 uLookB;
      uniform vec3 uDisk;
      uniform vec2 uSize;
      in vec2 vUv;
      out vec4 outColor;
      ${OKLAB_GLSL}
      void main() {
        vec2 px = vUv * uSize;
        float dist = distance(px, uDisk.xy);
        float mask = clamp(uDisk.z + 1.5 - dist, 0.0, 1.0);
        if (mask <= 0.0) { outColor = vec4(0.0); return; }
        // The dark screen colour over black (premultiplied = composited).
        vec3 dark = clamp(texture(uScene, vUv).rgb, 0.0, 1.0);
        vec3 d = oklab(toLin(dark));
        vec3 g = oklab(uGround);
        float r = dist / uDisk.z;
        float glint = smoothstep(0.86, 0.97, d.x);
        float ink = uLookA.y * pow(max(d.x, 0.0), 1.25);
        float edge = smoothstep(0.86, 1.0, r);
        float rim = uLookA.z * edge * (0.5 + d.x) + uLookA.w * smoothstep(0.972, 0.992, r);
        float depth = -(ink + rim) * (1.0 - glint);
        float hue = degrees(atan(d.z, d.y));
        float yg = smoothstep(80.0, 100.0, hue) * (1.0 - smoothstep(145.0, 165.0, hue));
        float scale = uLookA.x * (1.0 - glint) * (1.0 - (1.0 - uLookB.x) * yg) * (1.0 + uLookB.y * edge);
        vec3 lab = vec3(g.x + depth + glint * (1.0 - g.x), scale * d.yz);
        vec3 graded = clamp(fromOklab(lab), 0.0, 1.0);
        // Premultiplied into the canvas: the page's own ground shows outside.
        outColor = vec4(toSrgb(graded) * mask, mask);
      }`,
  })
  const quad = new THREE.Mesh(new THREE.BufferGeometry(), material)
  quad.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
  quad.frustumCulled = false
  const quadScene = new THREE.Scene()
  quadScene.add(quad)
  const quadCamera = new THREE.Camera()
  return {
    material,
    // texture: the dark frame; disk: { x, y, r } in its pixels, y up.
    render(renderer, texture, width, height, disk) {
      const u = material.uniforms
      u.uScene.value = texture
      u.uSize.value.set(width, height)
      u.uDisk.value.set(disk.x, disk.y, disk.r)
      renderer.render(quadScene, quadCamera)
    },
    dispose() {
      material.dispose()
      quad.geometry.dispose()
    },
  }
}

// A display look's pass: the scene into a multisampled target as the dark
// look draws it (the bubble shader tone maps by hand there, uDisplayOut),
// then the grade onto the canvas.
function createDisplayLightGround(renderer, look, disk) {
  const antialias = renderer.getContext().getContextAttributes()?.antialias
  // 8-bit, as the dark canvas: the light picture is then exactly the chosen
  // one (measured 2026-12-10: half-float differed by ΔE 0.0025 on average,
  // up to 45/255, from grading the 8-bit dark frame; 8-bit: ≤ 1/255).
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.UnsignedByteType, depthBuffer: true, samples: antialias ? 4 : 0 })
  const grade = createDisplayGrade(look)
  const size = new THREE.Vector2()
  const clear = new THREE.Color()
  const spot = { x: 0, y: 0, r: 1 }
  return {
    display: true,
    look,
    // Last disk used (test hook): { x, y, r }, drawing-buffer pixels, y up.
    disk: spot,
    render(scene, camera) {
      renderer.getDrawingBufferSize(size)
      if (target.width !== size.x || target.height !== size.y) target.setSize(size.x, size.y)
      const previous = renderer.getRenderTarget()
      const alpha = renderer.getClearAlpha()
      renderer.getClearColor(clear)
      renderer.setClearColor(0x000000, 0)
      renderer.setRenderTarget(target)
      renderer.clear()
      renderer.render(scene, camera)
      renderer.setRenderTarget(previous)
      renderer.setClearColor(clear, alpha)
      disk(camera, size, spot)
      grade.render(renderer, target.texture, size.x, size.y, spot)
    },
    setLook() {},
    dispose() {
      target.dispose()
      grade.dispose()
    },
  }
}

// Optional (2026-12-07, light-mode ground study): another ground colour
// (sRGB 0–255) and look; the defaults are the Lab's 2026-10-27 values.
// A look with display: true (LIGHT_LOOKS) needs disk(camera, bufferSize, out),
// which writes the bubble's disk on screen ({ x, y, r }, pixels, y up).
export function createLightGround(renderer, { ground: groundSrgb = GROUND_SRGB, look = LIGHT_GROUND_LOOK, disk } = {}) {
  if (look.display) return createDisplayLightGround(renderer, look, disk)
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: true })
  const ground = new THREE.Vector3(...groundSrgb.map(toLinear))
  const material = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uScene: { value: target.texture },
      uGround: { value: ground },
      uLook: { value: new THREE.Vector3(look.exposure, look.light, look.chroma) },
    },
    vertexShader: /* glsl */ `
      in vec3 position;
      out vec2 vUv;
      void main() {
        vUv = position.xy * 0.5 + 0.5;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform sampler2D uScene;
      uniform vec3 uGround;
      uniform vec3 uLook; // exposure, lightness factor, colour factor
      in vec2 vUv;
      out vec4 outColor;
      vec3 oklab(vec3 c) {
        vec3 lms = vec3(
          dot(c, vec3(0.4122214708, 0.5363325363, 0.0514459929)),
          dot(c, vec3(0.2119034982, 0.6806995451, 0.1073969566)),
          dot(c, vec3(0.0883024619, 0.2817188376, 0.6299787005)));
        lms = pow(max(lms, 0.0), vec3(1.0 / 3.0));
        return vec3(
          dot(lms, vec3(0.2104542553, 0.793617785, -0.0040720468)),
          dot(lms, vec3(1.9779984951, -2.428592205, 0.4505937099)),
          dot(lms, vec3(0.0259040371, 0.7827717662, -0.808675766)));
      }
      vec3 fromOklab(vec3 c) {
        vec3 lms = vec3(
          c.x + 0.3963377774 * c.y + 0.2158037573 * c.z,
          c.x - 0.1055613458 * c.y - 0.0638541728 * c.z,
          c.x - 0.0894841775 * c.y - 1.291485548 * c.z);
        lms = lms * lms * lms;
        return vec3(
          dot(lms, vec3(4.0767416621, -3.3077115913, 0.2309699292)),
          dot(lms, vec3(-1.2684380046, 2.6097574011, -0.3413193965)),
          dot(lms, vec3(-0.0041960863, -0.7034186147, 1.707614701)));
      }
      vec3 toSrgb(vec3 c) {
        return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
      }
      void main() {
        // Unclipped: a bright film's whole lift becomes depth (clipping at
        // white first turned young, vivid bubbles pastel).
        vec3 lit = uGround + uLook.x * max(texture(uScene, vUv).rgb, 0.0);
        vec3 g = oklab(uGround);
        vec3 c = oklab(lit) - g;
        // Soft knees: the sun's glint would otherwise print as a black hole
        // (the brightest point becoming the darkest) or a coloured dot.
        float lift = max(c.x, 0.0);
        float depth = uLook.y * lift / (1.0 + lift / 0.12);
        float colour = uLook.z / (1.0 + lift / 0.25);
        vec3 graded = clamp(fromOklab(g + vec3(depth, colour * c.yz)), 0.0, 1.0);
        outColor = vec4(toSrgb(graded), 1.0);
      }`,
  })
  const quad = new THREE.Mesh(new THREE.BufferGeometry(), material)
  quad.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
  quad.frustumCulled = false
  const quadScene = new THREE.Scene()
  quadScene.add(quad)
  const quadCamera = new THREE.Camera()
  const size = new THREE.Vector2()
  const clear = new THREE.Color()

  return {
    render(scene, camera) {
      renderer.getDrawingBufferSize(size)
      if (target.width !== size.x || target.height !== size.y) target.setSize(size.x, size.y)
      const previous = renderer.getRenderTarget()
      const alpha = renderer.getClearAlpha()
      renderer.getClearColor(clear)
      renderer.setClearColor(0x000000, 0)
      renderer.setRenderTarget(target)
      renderer.clear()
      renderer.render(scene, camera)
      renderer.setRenderTarget(previous)
      renderer.setClearColor(clear, alpha)
      renderer.render(quadScene, quadCamera)
    },
    // Optional (2026-12-07): change the ground or look without a new pass.
    setLook({ ground: g, exposure, light, chroma } = {}) {
      if (g) material.uniforms.uGround.value.set(...g.map(toLinear))
      const u = material.uniforms.uLook.value
      if (exposure != null) u.x = exposure
      if (light != null) u.y = light
      if (chroma != null) u.z = chroma
    },
    dispose() {
      target.dispose()
      material.dispose()
      quad.geometry.dispose()
    },
  }
}
