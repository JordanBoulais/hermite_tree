<template>
  <div class="home">
    <aside class="panel">
      <header class="panel-header">
        <h1 class="app-title">Hermite Tree</h1>
      </header>
      <div class="panel-body">
      <details v-for="section in SECTIONS" :key="section.title" class="section" open>
        <summary>{{ section.title }}</summary>
        <div class="section-body">
          <template v-for="p in section.params" :key="p.key ?? p.label">
            <h3 v-if="p.type === 'heading'" class="subheading">{{ p.label }}</h3>
            <label v-else-if="p.type === 'toggle'" class="toggle">
              <span>{{ p.label }}</span>
              <input
                :checked="params[p.key]"
                type="checkbox"
                @change="setToggle(p, $event.target.checked, $event.target)"
              />
            </label>
            <div v-else-if="p.type === 'select'" class="field" :class="{ disabled: isDisabled(p) }">
              <span class="field-label">{{ p.label }}</span>
              <div class="segmented" role="radiogroup" :aria-label="p.label">
                <button
                  v-for="opt in p.options"
                  :key="opt.value"
                  type="button"
                  role="radio"
                  :aria-checked="params[p.key] === opt.value"
                  :class="{ active: params[p.key] === opt.value }"
                  :disabled="isDisabled(p)"
                  @click="selectOption(p, opt.value)"
                >
                  {{ opt.label }}
                </button>
              </div>
            </div>
            <div v-else class="field" :class="{ disabled: isDisabled(p) }">
              <label :for="p.key">
                <span>{{ p.label }}</span>
                <output>{{ params[p.key] }}</output>
              </label>
              <input
                :id="p.key"
                v-model.number="params[p.key]"
                type="range"
                :min="p.min"
                :max="p.max"
                :step="p.step"
                :disabled="isDisabled(p)"
                @input="p.live && applyDisplay()"
                @change="!p.live && regenerate()"
              />
            </div>
          </template>
        </div>
      </details>

      <details class="section" open>
        <summary>Download</summary>
        <div class="section-body download">
          <p class="download-hint">Current tree as a GLB file.</p>
          <button type="button" :disabled="exporting" @click="downloadTree(true)">
            With leaves
          </button>
          <button type="button" :disabled="exporting" @click="downloadTree(false)">
            Without leaves
          </button>
        </div>
      </details>
      </div>
    </aside>

    <main ref="container" class="viewport" @pointerdown.capture="onViewportPointerDown"></main>

    <div class="action-panel">
      <div class="actions">
        <button type="button" @click="regenerate">Regenerate</button>
        <button type="button" class="secondary" @click="resetParams">Reset</button>
      </div>
      <p class="hint">Space: new tree · Mouse: orbit / zoom<br />Right click: pan</p>
    </div>

    <button
      type="button"
      class="about-button"
      :class="{ night: params.lighting === 'night' }"
      @click="aboutOpen = true"
    >
      ABOUT
    </button>

    <div
      v-if="aboutOpen"
      class="about-backdrop"
      @click.self="aboutOpen = false"
    >
      <section
        class="about-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="about-title"
      >
        <button
          ref="aboutClose"
          type="button"
          class="about-close"
          aria-label="Close"
          @click="aboutOpen = false"
        >
          ×
        </button>
        <h2 id="about-title">About Hermite Tree</h2>
        <h3>The project</h3>
        <p>
          Modeling a tree from Hermite segments started as a school assignment for my computer
          graphics class, in the computer science program at the Université de Montréal.
          Trees are grown from an L-system grammar, their branches are modeled with Hermite
          curves, and a simple physics model makes them sway in the wind.
        </p>

        <h3>Hermite splines</h3>
        <p>
          A cubic Hermite spline is a curve defined by its two endpoints, p<sub>0</sub> and
          p<sub>1</sub>, and by the tangent (direction and speed) at each of them,
          m<sub>0</sub> and m<sub>1</sub>. Between the endpoints, each point is a weighted mix
          of these four values:
        </p>
        <p class="about-formula">
          p(t) = h<sub>00</sub>(t) p<sub>0</sub> + h<sub>10</sub>(t) m<sub>0</sub>
          + h<sub>01</sub>(t) p<sub>1</sub> + h<sub>11</sub>(t) m<sub>1</sub>, &nbsp;t ∈ [0, 1]
        </p>
        <p>
          Since each segment starts with the position and tangent where the previous one ends,
          chained segments join without any kink. That makes Hermite splines a natural fit for
          branches: each branch follows a smooth curve from its parent, and is then wrapped in
          a mesh of rings sampled along the curve.
        </p>
        <p>
          To see the Hermite segments of the current tree, choose
          <strong>Display → Render → Segments</strong> in the menu.
        </p>

        <h3>Download</h3>
        <p>You can download your tree, with or without its leaves, as a GLB file.</p>
      </section>
    </div>
  </div>
</template>

<script setup>
import { nextTick, onMounted, onBeforeUnmount, reactive, ref, watch } from 'vue'

// TP3 scripts (classic scripts exposing THREE and TP3 as globals), in load order.
const SCRIPTS = [
  'tp3/js/three.js',
  'tp3/js/OrbitControls.js',
  'tp3/js/BufferGeometryUtils.js',
  'tp3/js/GLTFExporter.js', // from three r122 (examples/js), for the GLB download
  'tp3/TP3_Data.js',
  'tp3/TP3_Geometry.js',
  'tp3/TP3_Render.js',
  'tp3/TP3_Lindenmayer.js',
  'tp3/TP3_Physics.js',
]

// Lighting presets: sun (directional, casts the shadow), ambient and hemisphere lights, sky color.
// 'day' is the original TP3 lighting.
const LIGHTING_PRESETS = {
  day: {
    sun: [0xffffff, 1], ambient: 0x404040, hemi: [0xffffbb, 0x080820, 0.5], sky: 0x87ceeb,
  },
  sunset: {
    sun: [0xffa060, 1], ambient: 0x3a2420, hemi: [0xffc090, 0x201030, 0.45], sky: 0xf2a46e,
  },
  night: {
    sun: [0x9fb4ff, 0.35], ambient: 0x101828, hemi: [0x334466, 0x000010, 0.35], sky: 0x0d1733,
  },
}

// Panel sections (slider defaults = TP3_C2_HermiteAnimate.html).
// Sliders and selects regenerate the tree (sliders when released), unless `live: true`:
// then they apply immediately like the toggles, without regenerating.
const SECTIONS = [
  {
    title: 'Trunk',
    params: [
      { key: 'lengthDivisions', label: 'Length divisions', default: 4, min: 1, max: 10, step: 1 },
      { key: 'radialDivisions', label: 'Radial divisions', default: 7, min: 3, max: 12, step: 1 },
      { key: 'mainBranches', label: 'Main branches', default: 2, min: 1, max: 6, step: 1 },
    ],
  },
  {
    title: 'Leaves',
    params: [
      { key: 'showLeaves', label: 'Show leaves', type: 'toggle', default: true },
      {
        key: 'leafShape',
        label: 'Leaves shape',
        type: 'select',
        enabledBy: 'showLeaves',
        default: 'square',
        options: [
          { value: 'square', label: 'Square' },
          { value: 'triangle', label: 'Triangle' },
        ],
      },
      { key: 'leafSize', label: 'Leaves size', enabledBy: 'showLeaves', default: 0.2, min: 0.05, max: 0.5, step: 0.01 },
      { key: 'leavesCutoff', label: 'Leaves cutoff', enabledBy: 'showLeaves', default: 0.1, min: 0, max: 0.5, step: 0.01 },
      { key: 'leavesDensity', label: 'Leaves density', enabledBy: 'showLeaves', default: 4, min: 0, max: 20, step: 1 },
      { key: 'showApples', label: 'Show apples', type: 'toggle', default: false },
      // `enabledBy`: the control is disabled while that toggle is unchecked.
      { key: 'applesProbability', label: 'Apples probability', enabledBy: 'showApples', default: 0.05, min: 0, max: 0.5, step: 0.01 },
      { key: 'appleRadius', label: 'Apples size', enabledBy: 'showApples', default: 0.05, min: 0.02, max: 0.2, step: 0.01 },
    ],
  },
  {
    title: 'Display',
    params: [
      { key: 'animate', label: 'Wind animation', type: 'toggle', default: false },
      { key: 'shadows', label: 'Shadows', type: 'toggle', default: true },
      { key: 'showGrid', label: 'Show grid', type: 'toggle', default: true },
      { type: 'heading', label: 'Render' },
      // Same `group` = radio-like: exactly one is checked; checking one unchecks the others.
      { key: 'shaded', label: 'Shader', type: 'toggle', group: 'render', default: true },
      { key: 'wireframe', label: 'Wireframe', type: 'toggle', group: 'render', default: false },
      { key: 'showSegments', label: 'Segments', type: 'toggle', group: 'render', default: false },
      { type: 'heading', label: 'Lighting' },
      {
        key: 'lighting',
        label: 'Ambiance',
        type: 'select',
        live: true,
        default: 'day',
        options: [
          { value: 'day', label: 'Day' },
          { value: 'sunset', label: 'Sunset' },
          { value: 'night', label: 'Night' },
        ],
      },
      // Light (sun / moon) direction in degrees (90° height = straight above the tree, as in TP3).
      { key: 'sunAzimuth', label: 'Light direction (°)', live: true, default: 0, min: 0, max: 360, step: 5 },
      { key: 'sunElevation', label: 'Light height (°)', live: true, default: 65, min: 10, max: 90, step: 1 },
    ],
  },
]
const PARAMS = SECTIONS.flatMap((s) => s.params).filter((p) => p.key)

// Physics time step.
const dt = 0.01

// Distance (units) from the branch axis where leaves are attached (TP3 original: alpha / 2 = 0.1).
const LEAF_DISTANCE = 0.03
// How far leaves may go past the tip of terminal branches (TP3 original: alpha = 0.2).
const LEAF_OVERHANG = 0.05

const defaults = () => Object.fromEntries(PARAMS.map((p) => [p.key, p.default]))
const params = reactive(defaults())

function isDisabled(p) {
  return Boolean(p.enabledBy) && !params[p.enabledBy]
}

function setToggle(p, checked, input) {
  // In a group, the checked option can't be unchecked: pick another one instead.
  if (!checked && p.group) {
    input.checked = true
    return
  }
  params[p.key] = checked
  if (checked && p.group) {
    for (const other of PARAMS) {
      if (other.group === p.group && other.key !== p.key) params[other.key] = false
    }
  }
  applyDisplay()
}

function selectOption(p, value) {
  if (params[p.key] === value) return
  params[p.key] = value
  if (p.live) applyDisplay()
  else regenerate()
}

function resetParams() {
  Object.assign(params, defaults())
  regenerate()
}

const container = ref(null)

// About panel: modal above everything. Focus goes to its close button when it opens.
const aboutOpen = ref(false)
const aboutClose = ref(null)
watch(aboutOpen, async (open) => {
  if (open) {
    await nextTick()
    aboutClose.value?.focus()
  }
})

let renderer, scene, camera, controls, frameId, sunLight, ambientLight, hemiLight, grid
let trunkGeom, leavesGeom, applesGeom, nodeTree
let trunkMesh, leavesMesh, applesMesh
let segmentObjects = []
let disposed = false

function loadScript(src) {
  const url = import.meta.env.BASE_URL + src
  const existing = document.querySelector(`script[data-tp3="${src}"]`)
  if (existing) return existing.loaded
  const el = document.createElement('script')
  el.src = url
  el.async = false
  el.dataset.tp3 = src
  el.loaded = new Promise((resolve, reject) => {
    el.onload = resolve
    el.onerror = () => reject(new Error(`Failed to load ${url}`))
  })
  document.head.appendChild(el)
  return el.loaded
}

async function loadAllScripts() {
  for (const src of SCRIPTS) await loadScript(src)
}

function createWorld() {
  const THREE = window.THREE
  // Colors, intensities and the sun position are set by applyLighting().
  sunLight = new THREE.DirectionalLight(0xffffff, 1)
  sunLight.castShadow = true
  // Wider than the original ±5 so that long shadows from a low sun aren't cut off.
  sunLight.shadow.camera = new THREE.OrthographicCamera(-8, 8, 8, -8, 0.5, 100)
  sunLight.shadow.mapSize.width = 2048
  sunLight.shadow.mapSize.height = 2048
  scene.add(sunLight)

  ambientLight = new THREE.AmbientLight(0x404040)
  scene.add(ambientLight)
  hemiLight = new THREE.HemisphereLight(0xffffbb, 0x080820, 0.5)
  scene.add(hemiLight)

  const planeGeometry = new THREE.PlaneGeometry(GROUND_SIZE, GROUND_SIZE)
  planeGeometry.applyMatrix4(new THREE.Matrix4().makeRotationX(-Math.PI / 2))
  // polygonOffset pushes the ground back in the depth buffer so the grid on it never z-fights.
  const planeMaterial = new THREE.MeshLambertMaterial({
    color: 0x567d46,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  })
  const planeMesh = new THREE.Mesh(planeGeometry, planeMaterial)
  planeMesh.receiveShadow = true
  scene.add(planeMesh)

  grid = createGrid(GROUND_SIZE, 0x2f4a22, 0x46663a)
  grid.position.y = 0.01
  scene.add(grid)
}

// Size of the ground and of the grid on it (units).
const GROUND_SIZE = 30

// Grid fade: lines are fully visible (at GRID_OPACITY) up to GRID_FADE_START × half-size from the
// center, then fade out smoothly to 0 at the edge of the ground.
const GRID_OPACITY = 0.5
const GRID_FADE_START = 0.2

// Secondary (minor) grid: smaller cells, thinner and fainter lines than the main grid.
const GRID_MINOR_CELL = 0.25 // cell size in units (main grid cells are 1)
const GRID_MINOR_WIDTH = 0.6 // line width in pixels (main grid lines are ≈1 px)
const GRID_MINOR_STRENGTH = 0.4 // opacity relative to the main grid lines

// Semi-transparent square grid of `size` × `size` units, centered at the origin: a main grid with
// 1-unit cells and darker axis lines, plus a finer minor grid. Drawn in a fragment shader on a
// plane the size of the ground:
// - lines are anti-aliased with a constant width in pixels (via fwidth);
// - lines fade out radially toward the edge of the ground;
// - each grid fades out where its cells get smaller than a few pixels, to avoid moiré in the
//   distance (the minor grid first, since its cells are smaller).
function createGrid(size, centerColor, lineColor) {
  const THREE = window.THREE
  const half = size / 2
  const geometry = new THREE.PlaneGeometry(size, size)
  geometry.applyMatrix4(new THREE.Matrix4().makeRotationX(-Math.PI / 2))
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    extensions: { derivatives: true },
    uniforms: {
      uLineColor: { value: new THREE.Color(lineColor) },
      uAxisColor: { value: new THREE.Color(centerColor) },
      uOpacity: { value: GRID_OPACITY },
      uMinorCell: { value: GRID_MINOR_CELL },
      uMinorWidth: { value: GRID_MINOR_WIDTH },
      uMinorStrength: { value: GRID_MINOR_STRENGTH },
      uFadeStart: { value: half * GRID_FADE_START },
      uFadeEnd: { value: half },
    },
    vertexShader: /* glsl */ `
      varying vec2 vXZ;
      void main() {
        vXZ = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uLineColor;
      uniform vec3 uAxisColor;
      uniform float uOpacity;
      uniform float uMinorCell;
      uniform float uMinorWidth;
      uniform float uMinorStrength;
      uniform float uFadeStart;
      uniform float uFadeEnd;
      varying vec2 vXZ;

      // Anti-aliased grid lines every 1 unit of 'coord', about 'widthPx' pixels wide.
      float gridLines(vec2 coord, vec2 fw, float widthPx) {
        vec2 d = abs(fract(coord - 0.5) - 0.5) / (fw * widthPx);
        vec2 line = 1.0 - min(d, 1.0);
        return max(line.x, line.y);
      }

      // 1 while cells are large on screen, fading to 0 as they shrink toward a pixel.
      float cellFade(vec2 fw) {
        return 1.0 - smoothstep(0.15, 0.5, max(fw.x, fw.y));
      }

      void main() {
        vec2 fw = fwidth(vXZ);
        float major = gridLines(vXZ, fw, 1.0) * cellFade(fw);

        vec2 minorCoord = vXZ / uMinorCell;
        vec2 minorFw = fwidth(minorCoord);
        float minor = gridLines(minorCoord, minorFw, uMinorWidth) * cellFade(minorFw) * uMinorStrength;

        // Axis lines (x = 0, z = 0).
        vec2 axis2 = 1.0 - min(abs(vXZ) / fw, 1.0);
        float axis = max(axis2.x, axis2.y) * cellFade(fw);

        float radial = 1.0 - smoothstep(uFadeStart, uFadeEnd, length(vXZ));
        float alpha = max(max(major, axis), minor) * uOpacity * radial;
        if (alpha <= 0.001) discard;
        gl_FragColor = vec4(mix(uLineColor, uAxisColor, axis), alpha);
      }
    `,
  })
  return new THREE.Mesh(geometry, material)
}

function clearScene() {
  while (scene.children.length > 0) {
    const child = scene.children[0]
    child.geometry?.dispose()
    child.material?.dispose()
    scene.remove(child)
  }
}

// Builds the L-system string for SmallTree with `mainBranches` branches at the first fork.
// 2 = the original axiom "BBBBBA" (the A rule forks in two). Otherwise the axiom already holds
// the first fork: N copies of the A rule's tilted branch, spread around the trunk by rolls ('/',
// one roll = theta). Since that fork is pre-expanded, one fewer iteration keeps the same depth.
function buildGrammar(data, mainBranches) {
  const TP3 = window.TP3
  if (mainBranches === 2) {
    return TP3.Lindenmayer.iterateGrammarProb(data.str, data.dict, data.iters - 1)
  }
  const trunk = 'BBBBB'
  const branch = 'BB[--C][++C][__C][^^C]A'
  let axiom
  if (mainBranches === 1) {
    axiom = trunk + branch
  } else {
    const rollsPerBranch = Math.round((2 * Math.PI) / mainBranches / data.theta)
    axiom = trunk
    for (let i = 0; i < mainBranches; i++) {
      axiom += '[' + '/'.repeat(i * rollsPerBranch) + '++' + branch + ']'
    }
  }
  return TP3.Lindenmayer.iterateGrammarProb(axiom, data.dict, data.iters - 2)
}

function generateTree() {
  const TP3 = window.TP3
  const data = TP3.Data.SmallTree
  const grammar = buildGrammar(data, params.mainBranches)
  const tree = TP3.Lindenmayer.generateSkeleton(grammar, data.theta, data.alpha, data.decay)
  TP3.Geometry.simplifySkeleton(tree)
  TP3.Geometry.generateSegmentsHermite(tree, params.lengthDivisions, params.radialDivisions)

  // Segments view (as in TP3_B1_Segments.html): brown centerlines, white section rings,
  // green orientation. drawTreeSegments returns nothing, so collect the objects it adds to the scene.
  const before = new Set(scene.children)
  TP3.Render.drawTreeSegments(tree, scene, 0x6b3f1f)
  segmentObjects = scene.children.filter((c) => !before.has(c))
  // Hidden until applyDisplay() runs, so an error later in generation can't leave them showing.
  for (const obj of segmentObjects) obj.visible = false

  TP3.Physics.initTree(tree)
  ;[trunkGeom, leavesGeom, applesGeom] = TP3.Render.drawTreeHermite(
    tree, scene, data.alpha, params.leavesCutoff, params.leavesDensity, params.applesProbability,
    undefined, params.appleRadius, params.leafShape, params.leafSize, LEAF_DISTANCE, LEAF_OVERHANG,
  )
  nodeTree = tree
  // drawTreeHermite adds the meshes to the scene but only returns their geometries.
  const meshFor = (geom) => scene.children.find((c) => c.geometry === geom)
  trunkMesh = meshFor(trunkGeom)
  leavesMesh = meshFor(leavesGeom)
  applesMesh = meshFor(applesGeom)
  applyDisplay()
}

// Sun distance from the origin; it only needs to be outside the tree.
const SUN_DISTANCE = 20

// Applies the lighting preset and the sun direction (light aims at the origin, its default target).
function applyLighting() {
  const preset = LIGHTING_PRESETS[params.lighting]
  sunLight.color.setHex(preset.sun[0])
  sunLight.intensity = preset.sun[1]
  ambientLight.color.setHex(preset.ambient)
  hemiLight.color.setHex(preset.hemi[0])
  hemiLight.groundColor.setHex(preset.hemi[1])
  hemiLight.intensity = preset.hemi[2]
  renderer.setClearColor(preset.sky, 1)

  const az = (params.sunAzimuth * Math.PI) / 180
  const el = (params.sunElevation * Math.PI) / 180
  sunLight.position.set(
    SUN_DISTANCE * Math.cos(el) * Math.sin(az),
    SUN_DISTANCE * Math.sin(el),
    SUN_DISTANCE * Math.cos(el) * Math.cos(az),
  )
}

// Applies the Display options to the current scene, without regenerating.
function applyDisplay() {
  if (!scene) return
  applyLighting()
  sunLight.castShadow = params.shadows
  if (grid) grid.visible = params.showGrid
  for (const mesh of [trunkMesh, leavesMesh, applesMesh]) {
    if (mesh) mesh.material.wireframe = params.wireframe
  }
  // The segments view replaces the tree meshes.
  const meshes = !params.showSegments
  if (trunkMesh) trunkMesh.visible = meshes
  if (leavesMesh) leavesMesh.visible = meshes && params.showLeaves
  if (applesMesh) applesMesh.visible = meshes && params.showApples
  for (const obj of segmentObjects) obj.visible = params.showSegments
}

function animate() {
  frameId = requestAnimationFrame(animate)
  const TP3 = window.TP3
  if (!params.animate) {
    renderer.render(scene, camera)
    return
  }
  const timeS = Date.now() / 1000
  TP3.Physics.applyForces(nodeTree, dt, timeS)
  TP3.Render.updateTreeHermite(
    trunkGeom.attributes.position.array,
    leavesGeom.attributes.position.array,
    applesGeom.attributes.position.array,
    nodeTree,
  )
  for (const geom of [trunkGeom, leavesGeom, applesGeom]) {
    geom.attributes.position.needsUpdate = true
    geom.computeVertexNormals()
  }
  renderer.render(scene, camera)
}

function resize() {
  const width = container.value.clientWidth
  const height = container.value.clientHeight
  renderer.setSize(width, height)
  renderer.setPixelRatio(window.devicePixelRatio)
  camera.aspect = width / height
  camera.updateProjectionMatrix()
}

function regenerate() {
  if (!scene) return
  clearScene()
  createWorld()
  generateTree()
}

// Exports the current tree (in its current wind pose) as a binary glTF (.glb) and downloads it.
// With leaves: trunk + leaves, plus the apples if they are shown. Without leaves: trunk only.
const exporting = ref(false)

function downloadTree(withLeaves) {
  if (!scene || !trunkMesh || exporting.value) return
  const THREE = window.THREE
  const meshes = [trunkMesh]
  if (withLeaves) {
    meshes.push(leavesMesh)
    if (params.showApples) meshes.push(applesMesh)
  }

  // Export standalone copies: frozen geometry, plain (non-wireframe) materials.
  const group = new THREE.Group()
  group.name = 'HermiteTree'
  const names = new Map([[trunkMesh, 'Trunk'], [leavesMesh, 'Leaves'], [applesMesh, 'Apples']])
  for (const mesh of meshes) {
    if (!mesh || mesh.geometry.attributes.position.count === 0) continue
    const material = mesh.material.clone()
    material.wireframe = false
    const copy = new THREE.Mesh(mesh.geometry.clone(), material)
    copy.name = names.get(mesh)
    copy.applyMatrix4(mesh.matrixWorld)
    group.add(copy)
  }

  exporting.value = true
  new THREE.GLTFExporter().parse(
    group,
    (glb) => {
      const url = URL.createObjectURL(new Blob([glb], { type: 'model/gltf-binary' }))
      const link = document.createElement('a')
      link.href = url
      link.download = withLeaves ? 'hermite-tree.glb' : 'hermite-tree-no-leaves.glb'
      link.click()
      URL.revokeObjectURL(url)
      for (const copy of group.children) {
        copy.geometry.dispose()
        copy.material.dispose()
      }
      exporting.value = false
    },
    { binary: true },
  )
}

function onKeyDown(event) {
  if (aboutOpen.value) {
    if (event.code === 'Escape') aboutOpen.value = false
    return
  }
  if (event.code === 'Tab') focusFromKeyboard = true
  if (event.code !== 'Space' || event.repeat) return
  // Space = new tree, wherever the focus is. Exception: a button, checkbox or section title reached
  // with the keyboard (Tab) keeps its native Space action, so the panel stays keyboard-usable.
  // After a mouse click, such controls keep the focus, but Space still makes a new tree instead
  // of re-clicking the last button or re-toggling the last checkbox.
  const el = event.target
  const nativeSpace = el.closest?.('button, summary, input[type="checkbox"]')
  if (nativeSpace && focusFromKeyboard) return
  if (el.closest?.('textarea, input[type="text"], input[type="number"]')) return
  event.preventDefault()
  regenerate()
}

// Whether the current focus came from the keyboard (Tab) rather than a mouse / touch click.
let focusFromKeyboard = false
function onPointerDown() {
  focusFromKeyboard = false
}

// OrbitControls calls preventDefault() on pointerdown, so clicking the scene doesn't move the
// focus away from the last panel control: blur it explicitly.
function onViewportPointerDown() {
  if (document.activeElement && document.activeElement !== document.body) {
    document.activeElement.blur()
  }
}

let resizeObserver

onMounted(async () => {
  await loadAllScripts()
  if (disposed) return
  const THREE = window.THREE

  scene = new THREE.Scene()
  camera = new THREE.PerspectiveCamera(75, 1, 0.1, 1000)
  renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setClearColor(0x87ceeb, 1)
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.shadowMap.enabled = true
  container.value.appendChild(renderer.domElement)

  controls = new THREE.OrbitControls(camera, renderer.domElement)
  camera.position.y = 2
  camera.position.z = 8
  controls.target.y = 2
  controls.maxPolarAngle = Math.PI / 2
  controls.update()

  resize()
  resizeObserver = new ResizeObserver(resize)
  resizeObserver.observe(container.value)
  document.addEventListener('keydown', onKeyDown)
  document.addEventListener('pointerdown', onPointerDown, true)

  createWorld()
  generateTree()
  animate()
})

onBeforeUnmount(() => {
  disposed = true
  cancelAnimationFrame(frameId)
  resizeObserver?.disconnect()
  document.removeEventListener('keydown', onKeyDown)
  document.removeEventListener('pointerdown', onPointerDown, true)
  if (scene) clearScene()
  controls?.dispose()
  renderer?.dispose()
  renderer?.domElement.remove()
})
</script>

<style scoped>
.home {
  position: relative;
  width: 100vw;
  height: 100vh;
  overflow: hidden;
}

/* Settings panel: a fixed title header on top, the sections scroll below it. */
.panel {
  position: absolute;
  top: 1rem;
  left: 1rem;
  z-index: 1;
  width: 340px;
  max-height: calc(100% - 2rem);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border-radius: 14px;
  background: rgba(31, 42, 31, 0.88);
  backdrop-filter: blur(6px);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.25);
  color: #e8efe4;
  font-size: 0.875rem;
}

.panel-header {
  flex: none;
  padding: 1rem 1.25rem 0.85rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}

.app-title {
  margin: 0;
  /* Same green as the section titles. */
  color: #b9d98a;
  font-family: 'Fraunces', Georgia, serif;
  font-size: 2.2rem;
  font-weight: 600;
  line-height: 1.1;
  letter-spacing: 0.01em;
  text-align: center;
}

.panel-body {
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 1rem 1.25rem 1.25rem;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: rgba(185, 217, 138, 0.4) transparent;
}


.section {
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.05);
}

.section summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.6rem 0.75rem;
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #b9d98a;
  cursor: pointer;
  list-style: none;
  user-select: none;
}

.section summary::-webkit-details-marker {
  display: none;
}

.section summary::after {
  content: '';
  width: 0.45rem;
  height: 0.45rem;
  border-right: 2px solid currentColor;
  border-bottom: 2px solid currentColor;
  transform: rotate(-45deg);
  transition: transform 0.15s ease;
}

.section[open] summary::after {
  transform: rotate(45deg);
}

.section-body {
  padding: 0.25rem 0.75rem 0.75rem;
}

.field {
  margin-bottom: 0.75rem;
}

.field:last-child {
  margin-bottom: 0;
}

.toggle {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.3rem 0;
  cursor: pointer;
}

.field-label {
  display: block;
  margin-bottom: 0.35rem;
}

.segmented {
  display: flex;
  padding: 3px;
  border-radius: 8px;
  background: rgba(0, 0, 0, 0.25);
}

.segmented button {
  flex: 1;
  padding: 0.35rem 0.5rem;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: #e8efe4;
  font: inherit;
  cursor: pointer;
}

.segmented button.active {
  background: #8bc34a;
  color: #1f2a1f;
  font-weight: 600;
}

.download {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.download-hint {
  margin: 0 0 0.15rem;
  color: #9fb59a;
  font-size: 0.8rem;
}

.download button {
  padding: 0.5rem;
  border: 1px solid #8bc34a;
  border-radius: 6px;
  background: transparent;
  color: #b9d98a;
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

.download button:hover:not(:disabled) {
  background: rgba(139, 195, 74, 0.15);
}

.download button:disabled {
  opacity: 0.5;
  cursor: wait;
}

.subheading {
  margin: 0.6rem 0 0.2rem;
  padding-top: 0.6rem;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  font-size: 0.7rem;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #9fb59a;
}

/* A toggle after a slider starts a new group (e.g. apples after leaves). */
.field + .toggle {
  margin-top: 0.25rem;
  padding-top: 0.6rem;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
}

.field.disabled {
  opacity: 0.4;
}

.field.disabled input[type='range'],
.field.disabled .segmented button {
  cursor: not-allowed;
}

.toggle + .field {
  margin-top: 0.6rem;
}

.toggle input {
  width: 1rem;
  height: 1rem;
  margin: 0;
  accent-color: #8bc34a;
  cursor: pointer;
}

.field label {
  display: flex;
  justify-content: space-between;
  margin-bottom: 0.3rem;
}

.field output {
  font-variant-numeric: tabular-nums;
  color: #b9d98a;
}

.field input[type='range'] {
  width: 100%;
  accent-color: #8bc34a;
}

/* Floating panel at the bottom right of the canvas, styled like the main panel. */
.action-panel {
  position: absolute;
  right: 1rem;
  bottom: 1rem;
  z-index: 1;
  width: 280px;
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  padding: 1rem;
  border-radius: 14px;
  background: rgba(31, 42, 31, 0.88);
  backdrop-filter: blur(6px);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.25);
  color: #e8efe4;
  font-size: 0.875rem;
}

.action-panel .hint {
  text-align: center;
}

.actions {
  display: flex;
  gap: 0.5rem;
}

.actions button {
  flex: 1;
  padding: 0.5rem;
  border: 1px solid #8bc34a;
  border-radius: 6px;
  background: #8bc34a;
  color: #1f2a1f;
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

.actions button.secondary {
  background: transparent;
  color: #b9d98a;
}

.hint {
  margin: 0;
  font-size: 0.75rem;
  color: #9fb59a;
}

.viewport {
  position: absolute;
  inset: 0;
}

.about-button {
  position: absolute;
  top: 1rem;
  right: 1rem;
  z-index: 1;
  padding: 0.6rem 1.1rem;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: #5d3a1a;
  font: inherit;
  font-size: 1.15rem;
  font-weight: 700;
  letter-spacing: 0.14em;
  cursor: pointer;
}

.about-button:hover {
  background: rgba(93, 58, 26, 0.1);
}

/* White on the dark night sky. */
.about-button.night {
  color: #ffffff;
}

.about-button.night:hover {
  background: rgba(255, 255, 255, 0.12);
}

.about-button.night:focus-visible {
  outline-color: #ffffff;
}

.about-button:focus-visible,
.about-close:focus-visible {
  outline: 2px solid #5d3a1a;
  outline-offset: 2px;
}

.about-backdrop {
  position: fixed;
  inset: 0;
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
  background: rgba(15, 22, 15, 0.55);
  backdrop-filter: blur(3px);
}

.about-panel {
  position: relative;
  width: min(560px, 100%);
  max-height: calc(100% - 2rem);
  overflow-y: auto;
  padding: 2rem 2rem 1.5rem;
  border-radius: 14px;
  background: #f6f3ec;
  color: #3b2a1a;
  box-shadow: 0 16px 48px rgba(0, 0, 0, 0.35);
  line-height: 1.55;
}

.about-panel h2 {
  margin: 0 0 1rem;
  font-size: 1.4rem;
  color: #5d3a1a;
}

.about-panel h3 {
  margin: 1.4rem 0 0.5rem;
  font-size: 0.8rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #8a5a2b;
}

.about-panel h3:first-of-type {
  margin-top: 0;
}

.about-panel p {
  margin: 0 0 0.9rem;
}

.about-formula {
  padding: 0.6rem 0.8rem;
  border-radius: 8px;
  background: rgba(93, 58, 26, 0.07);
  font-family: 'Cambria Math', 'Times New Roman', serif;
  font-size: 1.05rem;
  text-align: center;
}

.about-close {
  position: absolute;
  top: 0.75rem;
  right: 0.75rem;
  width: 2rem;
  height: 2rem;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: #5d3a1a;
  font-size: 1.5rem;
  line-height: 1;
  cursor: pointer;
}

.about-close:hover {
  background: rgba(93, 58, 26, 0.1);
}

.viewport :deep(canvas) {
  display: block;
  position: absolute;
  inset: 0;
}
</style>
