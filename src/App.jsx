import { Suspense, useState, useCallback, useRef, useEffect, useMemo } from 'react'
import { flushSync } from 'react-dom'
import { Canvas, useThree, useFrame } from '@react-three/fiber'
import { Stars, TransformControls, OrbitControls } from '@react-three/drei'
import { PanelRightOpen, ChevronRight, Undo2, Redo2, X, Menu, Share2, Palette } from 'lucide-react'
import { InstructionsPage } from './InstructionsPage'
import * as THREE from 'three'
import { RotatableCylinder } from './RotatableCylinder'
import { AxisRingControls } from './AxisRingControls'
import { WireframeStructure } from './WireframeStructure'
import { SHAPE_GROUPS, SHAPE_ID_CYLINDERS } from './shapeCatalog'
import { getSegmentsForShape, snapPositionToSegments, areAllSegmentsCovered, getBlendPositions } from './segmentSnap'
import { CYLINDER_RADIUS } from './RotatableCylinder'

const DEFAULT_ROTATION_LIMITS = {
  min: [-180, -180, -180],
  max: [180, 180, 180],
}

/** Starfield for light backgrounds: same distribution as Stars but dark/muted dots so they're visible. */
function StarsLightBackground({ radius = 80, depth = 60, count = 6000, factor = 4, saturation = 0.1 }) {
  const { positions, colors } = useMemo(() => {
    const positions = []
    const colors = []
    const color = new THREE.Color()
    let r = radius + depth
    const increment = depth / count
    for (let i = 0; i < count; i++) {
      r -= increment * Math.random()
      const phi = Math.acos(1 - Math.random() * 2)
      const theta = Math.random() * 2 * Math.PI
      const x = r * Math.sin(phi) * Math.cos(theta)
      const y = r * Math.sin(phi) * Math.sin(theta)
      const z = r * Math.cos(phi)
      positions.push(x, y, z)
      color.setHSL(i / count, saturation, 0.28)
      colors.push(color.r, color.g, color.b)
    }
    return {
      positions: new Float32Array(positions),
      colors: new Float32Array(colors),
    }
  }, [radius, depth, count, saturation])
  return (
    <points>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-color" args={[colors, 3]} />
      </bufferGeometry>
      <pointsMaterial
        size={0.5}
        vertexColors
        sizeAttenuation
        transparent
        opacity={0.9}
        depthWrite={false}
      />
    </points>
  )
}

const THEMES = [
  {
    id: 'dark',
    name: 'Dark',
    background: '#000011',
    starsSaturation: 0.1,
    cylinderColor: '#3b82f6',
    cylinderColorSelected: '#60a5fa',
    wireframeColor: '#60a5fa',
    blendColor: '#3b82f6',
  },
  {
    id: 'light',
    name: 'Light',
    background: '#e8ecf0',
    starsSaturation: 0.05,
    cylinderColor: '#2563eb',
    cylinderColorSelected: '#3b82f6',
    wireframeColor: '#1d4ed8',
    blendColor: '#2563eb',
  },
  {
    id: 'lightPastels',
    name: 'Pastels',
    background: '#f5f0f8',
    starsSaturation: 0.08,
    cylinderColor: '#a78bfa',
    cylinderColorSelected: '#c4b5fd',
    wireframeColor: '#8b5cf6',
    blendColor: '#a78bfa',
  },
  {
    id: 'neon',
    name: 'Neon',
    background: '#0a0612',
    starsSaturation: 0.35,
    cylinderColor: '#00f5ff',
    cylinderColorSelected: '#7df9ff',
    wireframeColor: '#00f5ff',
    blendColor: '#bf5fff',
    neon: true,
  },
]

/** Triangle indicator at viewport edge pointing toward an off-screen node. Syncs from ref every frame so it updates smoothly. */
function OffScreenIndicators({ dataRef }) {
  const [data, setData] = useState(null)
  useEffect(() => {
    if (!dataRef) return
    let rafId
    const tick = () => {
      rafId = requestAnimationFrame(tick)
      const next = dataRef.current
      if (next?.indicators?.length) setData(next)
      else setData(null)
    }
    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [dataRef])
  if (!data?.indicators?.length) return null
  const { width, height, indicators } = data
  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: `${width}px`,
        height: `${height}px`,
        pointerEvents: 'none',
        overflow: 'hidden',
        zIndex: 5,
      }}
    >
      {indicators.map(({ index, x, y, angle }) => (
        <div
          key={index}
          style={{
            position: 'absolute',
            left: `${x}px`,
            top: `${y}px`,
            width: 0,
            height: 0,
            transform: `translate(0, -8px) rotate(${angle}deg)`,
            transformOrigin: '0 8px',
            borderLeft: '12px solid rgba(255, 255, 255, 0.9)',
            borderTop: '8px solid transparent',
            borderBottom: '8px solid transparent',
            filter: 'drop-shadow(0 0 6px rgba(0,0,0,0.6))',
          }}
          aria-hidden
        />
      ))}
    </div>
  )
}

function isHitTransformOrArc(obj) {
  while (obj) {
    // Block only on the gizmo (arrows), not the huge transform plane (1e5), so orbit works on empty space
    if (obj.isTransformControlsGizmo) return true
    const axis = obj.userData?.axis
    if (axis === 'X' || axis === 'Y' || axis === 'Z') return true
    obj = obj.parent
  }
  return false
}

function Scene({
  cylinderTransforms,
  setCylinderTransforms,
  selectedIndex,
  setSelectedIndex,
  selectedObject,
  setSelectedObject,
  arcRotationConfig,
  selectedShapeId,
  onTransformEditStart,
  onTransformEditEnd,
  offScreenIndicatorsRef,
  theme,
}) {
  const { camera, gl, raycaster, scene, get, size } = useThree()
  const pointer = useRef(new THREE.Vector2())
  const [orbitEnabled, setOrbitEnabled] = useState(true)
  const [draggingGizmoOrArc, setDraggingGizmoOrArc] = useState(false)
  const worldPos = useRef(new THREE.Vector3())
  const ndc = useRef(new THREE.Vector3())
  const viewPos = useRef(new THREE.Vector3())

  // When a node is selected: (1) disable orbit while pointer is over translate/arc; (2) on pointerdown on gizmo/arc, disable orbit controls immediately (so they don't start a drag) and keep disabled until pointerup.
  useEffect(() => {
    if (selectedIndex == null) return
    const dom = gl.domElement
    const updatePointerFromEvent = (e) => {
      const rect = dom.getBoundingClientRect()
      pointer.current.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
      pointer.current.y = (-(e.clientY - rect.top) / rect.height) * 2 + 1
    }
    const raycastGizmoOrArc = () => {
      raycaster.setFromCamera(pointer.current, camera)
      const hits = raycaster.intersectObjects(scene.children, true)
      return hits.some((hit) => isHitTransformOrArc(hit.object))
    }
    const onPointerDown = (e) => {
      if (e.button !== 0) return
      updatePointerFromEvent(e)
      const onGizmoOrArc = raycastGizmoOrArc()
      if (onGizmoOrArc) {
        const controls = get().controls
        if (controls && typeof controls.enabled !== 'undefined') controls.enabled = false
        flushSync(() => setDraggingGizmoOrArc(true))
        flushSync(() => setOrbitEnabled(false))
      }
    }
    const onPointerUp = () => {
      flushSync(() => setDraggingGizmoOrArc(false))
      flushSync(() => setOrbitEnabled(true))
    }
    const onPointerMove = (e) => {
      if (draggingGizmoOrArc) return
      updatePointerFromEvent(e)
      const onGizmoOrArc = raycastGizmoOrArc()
      setOrbitEnabled(!onGizmoOrArc)
    }
    const onPointerLeave = () => {
      setOrbitEnabled(true)
      setDraggingGizmoOrArc(false)
    }
    dom.addEventListener('pointerdown', onPointerDown, true)
    dom.addEventListener('pointerup', onPointerUp, true)
    dom.addEventListener('pointermove', onPointerMove, { passive: true })
    dom.addEventListener('pointerleave', onPointerLeave)
    return () => {
      dom.removeEventListener('pointerdown', onPointerDown, true)
      dom.removeEventListener('pointerup', onPointerUp, true)
      dom.removeEventListener('pointermove', onPointerMove)
      dom.removeEventListener('pointerleave', onPointerLeave)
    }
  }, [selectedIndex, camera, gl.domElement, get, raycaster, scene, draggingGizmoOrArc])

  // Project node positions to screen; when off-viewport (or behind camera when zoomed in), show triangle indicator
  useFrame(() => {
    if (!offScreenIndicatorsRef || !size.width || !size.height) return
    const indicators = []
    const w = worldPos.current
    const n = ndc.current
    const view = viewPos.current
    const margin = 0.95
    for (let i = 0; i < cylinderTransforms.length; i++) {
      const [px, py, pz] = cylinderTransforms[i].position
      w.set(px, py, pz)
      view.copy(w).applyMatrix4(camera.matrixWorldInverse)
      const behindCamera = view.z > 0
      n.copy(w).project(camera)
      const outX = n.x < -margin || n.x > margin
      const outY = n.y < -margin || n.y > margin
      if (!behindCamera && !outX && !outY) continue
      let xClamp, yClamp, dx, dy
      if (behindCamera) {
        const vx = view.x
        const vy = view.y
        const len = Math.max(Math.abs(vx), Math.abs(vy), 1e-6)
        xClamp = (vx / len)
        yClamp = (vy / len)
        dx = vx
        dy = vy
      } else {
        xClamp = Math.max(-1, Math.min(1, n.x))
        yClamp = Math.max(-1, Math.min(1, n.y))
        dx = n.x - xClamp
        dy = n.y - yClamp
      }
      let screenX = ((xClamp + 1) / 2) * size.width
      let screenY = ((1 - yClamp) / 2) * size.height
      // Inset from viewport edge so the indicator (triangle ~12px) stays fully visible
      const edgeInset = 24
      const minX = edgeInset
      const maxX = size.width - edgeInset
      const minY = edgeInset
      const maxY = size.height - edgeInset
      screenX = Math.max(minX, Math.min(maxX, screenX))
      screenY = Math.max(minY, Math.min(maxY, screenY))
      const angle = Math.atan2(-dy, dx) * (180 / Math.PI)
      indicators.push({ index: i, x: screenX, y: screenY, angle })
    }
    offScreenIndicatorsRef.current =
      indicators.length > 0 ? { width: size.width, height: size.height, indicators } : null
  })

  const syncTransform = useCallback(() => {
    if (selectedIndex == null || !selectedObject) return
    const obj = selectedObject
    let position = [obj.position.x, obj.position.y, obj.position.z]
    let rotation = [obj.rotation.x, obj.rotation.y, obj.rotation.z]

    if (selectedShapeId && selectedShapeId !== SHAPE_ID_CYLINDERS) {
      const { segments } = getSegmentsForShape(selectedShapeId)
      const snapped = snapPositionToSegments(position, segments)
      if (snapped) {
        position = snapped.position
        rotation = snapped.rotation
        obj.position.set(position[0], position[1], position[2])
        obj.rotation.set(rotation[0], rotation[1], rotation[2])
      }
    }

    setCylinderTransforms((prev) => {
      const next = [...prev]
      next[selectedIndex] = { position, rotation }
      return next
    })
  }, [selectedIndex, selectedObject, selectedShapeId, setCylinderTransforms])

  const isNeon = theme?.neon === true
  const isLightTheme = theme?.id === 'light' || theme?.id === 'lightPastels'
  const bg = theme?.background ?? '#000011'
  const starSat = theme?.starsSaturation ?? 0.1
  const wireColor = theme?.wireframeColor ?? '#60a5fa'
  const blendColor = theme?.blendColor ?? '#3b82f6'

  return (
    <>
      <color attach="background" args={[bg]} />
      {isLightTheme ? (
        <StarsLightBackground
          radius={80}
          depth={60}
          count={6000}
          factor={4}
          saturation={starSat}
        />
      ) : (
        <Stars
          radius={80}
          depth={60}
          count={6000}
          factor={4}
          saturation={starSat}
          fade
          speed={0.4}
        />
      )}
      {isNeon ? (
        <>
          <ambientLight intensity={0.25} color="#0d0a18" />
          <directionalLight position={[5, 8, 5]} intensity={0.5} color="#4060ff" castShadow />
          <pointLight position={[4, 4, 4]} intensity={1.2} color="#00f5ff" distance={20} decay={2} />
          <pointLight position={[-4, 2, -2]} intensity={0.8} color="#bf5fff" distance={18} decay={2} />
          <pointLight position={[0, 6, 0]} intensity={0.4} color="#7df9ff" distance={15} decay={2} />
        </>
      ) : isLightTheme ? (
        <>
          <ambientLight intensity={0.65} />
          <directionalLight position={[5, 10, 5]} intensity={1.8} castShadow />
          <directionalLight position={[-4, 6, -2]} intensity={0.6} />
          <pointLight position={[0, 4, 4]} intensity={0.25} color="#4488ff" />
        </>
      ) : (
        <>
          <ambientLight intensity={0.4} />
          <directionalLight position={[5, 8, 5]} intensity={1.2} castShadow />
          <directionalLight position={[-3, 4, -3]} intensity={0.5} />
          <pointLight position={[0, 2, 2]} intensity={0.3} color="#4488ff" />
        </>
      )}
      {selectedShapeId && selectedShapeId !== SHAPE_ID_CYLINDERS && (
        <WireframeStructure shapeId={selectedShapeId} color={wireColor} />
      )}
      {selectedShapeId &&
        selectedShapeId !== SHAPE_ID_CYLINDERS &&
        (() => {
          const { segments } = getSegmentsForShape(selectedShapeId)
          const blendPositions = getBlendPositions(cylinderTransforms, segments)
          return blendPositions.map((pos, i) => (
            <mesh key={`blend-${i}`} position={pos} castShadow receiveShadow>
              <sphereGeometry args={[CYLINDER_RADIUS, 24, 24]} />
              <meshStandardMaterial
                color={blendColor}
                metalness={isNeon ? 0.1 : 0.3}
                roughness={isNeon ? 0.2 : 0.4}
                emissive={isNeon ? blendColor : '#000000'}
                emissiveIntensity={isNeon ? 0.6 : 0}
                side={THREE.DoubleSide}
              />
            </mesh>
          ))
        })()}
      {cylinderTransforms.map((t, i) => (
        <RotatableCylinder
          key={i}
          position={t.position}
          rotation={t.rotation}
          selected={i === selectedIndex}
          onSelect={() => setSelectedIndex(i)}
          onSelectedRef={i === selectedIndex ? setSelectedObject : undefined}
          theme={theme}
        />
      ))}
      <OrbitControls
        makeDefault
        target={[0, 0, 0]}
        enableDamping
        dampingFactor={0.05}
        enabled={selectedIndex == null ? true : !draggingGizmoOrArc && orbitEnabled}
      />
      {/* Hit area as soon as we have a selection; keep radius < ring radius (1.5) so rings get pointer events */}
      {selectedIndex != null && (
        <mesh position={cylinderTransforms[selectedIndex].position}>
          <sphereGeometry args={[1, 16, 16]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      )}
      {selectedIndex != null && selectedObject && (
        <>
          <TransformControls
            object={selectedObject}
            mode="translate"
            space="local"
            onObjectChange={syncTransform}
            onMouseDown={onTransformEditStart}
            onMouseUp={onTransformEditEnd}
          />
          <AxisRingControls
            target={cylinderTransforms[selectedIndex].position}
            rotation={cylinderTransforms[selectedIndex].rotation}
            object={selectedObject}
            onObjectChange={syncTransform}
            onDragStart={onTransformEditStart}
            onDragEnd={onTransformEditEnd}
            enabledAxes={arcRotationConfig.enabledAxes}
            sensitivity={arcRotationConfig.sensitivity}
            snapDeg={arcRotationConfig.snapDeg}
            rotationLimits={arcRotationConfig.rotationLimits}
          />
        </>
      )}
    </>
  )
}

const CYLINDER_SPACING = 6
const COMPLETIONS_STORAGE_KEY = 'nodebuilder-structure-completions'

function loadStructureCompletions() {
  try {
    const raw = localStorage.getItem(COMPLETIONS_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return typeof parsed === 'object' && parsed !== null ? parsed : {}
  } catch {
    return {}
  }
}

function formatCompletionTime(ms) {
  const totalSec = Math.round(ms / 1000)
  const m = Math.floor(totalSec / 60)
  const s = totalSec % 60
  if (m >= 60) {
    const h = Math.floor(m / 60)
    return `${h}:${String(m % 60).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  }
  return `${m}:${String(s).padStart(2, '0')}`
}

function formatCompletionDate(ts) {
  return new Date(ts).toLocaleString(undefined, {
    dateStyle: 'short',
    timeStyle: 'short',
  })
}

export default function App() {
  const [cylinderTransforms, setCylinderTransforms] = useState([
    { position: [0, 0, 0], rotation: [0, 0, 0] },
  ])
  const [selectedIndex, setSelectedIndexState] = useState(null)
  const lastSelectTimeRef = useRef(0)
  const setSelectedIndex = useCallback((value) => {
    if (typeof value === 'number') {
      lastSelectTimeRef.current = Date.now()
    } else {
      setSelectedObject(null)
    }
    setSelectedIndexState(value)
  }, [])
  const [selectedObject, setSelectedObject] = useState(null)
  const [arcRotationConfig, setArcRotationConfig] = useState({
    enabledAxes: ['X', 'Y', 'Z'],
    rotationLimits: DEFAULT_ROTATION_LIMITS,
    sensitivity: 1,
    snapDeg: null,
  })
  const [selectedShapeId, setSelectedShapeId] = useState(SHAPE_ID_CYLINDERS)
  const [structureMenuOpen, setStructureMenuOpen] = useState(false)
  const structureMenuRef = useRef(null)
  const [leftMenuOpen, setLeftMenuOpen] = useState(false)
  const leftMenuRef = useRef(null)
  const [activePage, setActivePage] = useState('builder') // 'builder' | 'instructions'
  const [structureCompletions, setStructureCompletions] = useState(loadStructureCompletions)
  const sessionStartRef = useRef(null)
  const lastCompletionRecordedRef = useRef(false)
  const completionMenuRef = useRef(null)
  const [openCompletionMenuId, setOpenCompletionMenuId] = useState(null)
  const offScreenIndicatorsRef = useRef(null)
  const undoPastRef = useRef([])
  const redoFutureRef = useRef([])
  const preEditTransformsRef = useRef(null)
  const [themeIndex, setThemeIndex] = useState(0)
  const currentTheme = THEMES[themeIndex]

  const onTransformEditStart = useCallback(() => {
    preEditTransformsRef.current = JSON.parse(JSON.stringify(cylinderTransforms))
  }, [cylinderTransforms])

  const onTransformEditEnd = useCallback(() => {
    if (preEditTransformsRef.current == null) return
    undoPastRef.current.push(preEditTransformsRef.current)
    redoFutureRef.current = []
    preEditTransformsRef.current = null
  }, [])

  const getStructureLabel = (id) => {
    for (const group of SHAPE_GROUPS) {
      const opt = group.options.find((o) => o.id === id)
      if (opt) return opt.label
    }
    return id
  }

  useEffect(() => {
    if (!structureMenuOpen) return
    const onPointerDown = (e) => {
      if (structureMenuRef.current?.contains(e.target)) return
      setStructureMenuOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [structureMenuOpen])

  useEffect(() => {
    if (!leftMenuOpen) return
    const onPointerDown = (e) => {
      if (leftMenuRef.current?.contains(e.target)) return
      setLeftMenuOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [leftMenuOpen])

  useEffect(() => {
    if (openCompletionMenuId == null) return
    const onPointerDown = (e) => {
      if (completionMenuRef.current?.contains(e.target)) return
      setOpenCompletionMenuId(null)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [openCompletionMenuId])

  // Start session when user selects a structure (so we can measure completion time).
  useEffect(() => {
    if (selectedShapeId && selectedShapeId !== SHAPE_ID_CYLINDERS) {
      sessionStartRef.current = Date.now()
      lastCompletionRecordedRef.current = false
    }
  }, [selectedShapeId])

  // Detect structure completion and record time.
  useEffect(() => {
    if (!selectedShapeId || selectedShapeId === SHAPE_ID_CYLINDERS) return
    const { segments } = getSegmentsForShape(selectedShapeId)
    if (!segments.length) return
    const complete = areAllSegmentsCovered(cylinderTransforms, segments)
    if (!complete) {
      lastCompletionRecordedRef.current = false
      return
    }
    if (lastCompletionRecordedRef.current) return
    lastCompletionRecordedRef.current = true
    const now = Date.now()
    const timeMs = sessionStartRef.current != null ? now - sessionStartRef.current : 0
    setStructureCompletions((prev) => {
      const list = prev[selectedShapeId] ? [...prev[selectedShapeId], { timeMs, date: now }] : [{ timeMs, date: now }]
      return { ...prev, [selectedShapeId]: list }
    })
  }, [selectedShapeId, cylinderTransforms])

  useEffect(() => {
    try {
      localStorage.setItem(COMPLETIONS_STORAGE_KEY, JSON.stringify(structureCompletions))
    } catch (_) {}
  }, [structureCompletions])

  const addCylinder = () => {
    undoPastRef.current.push(JSON.parse(JSON.stringify(cylinderTransforms)))
    redoFutureRef.current = []
    setCylinderTransforms((prev) => {
      const n = prev.length
      const x = (n - 0.5 * (n + 1)) * CYLINDER_SPACING
      return [...prev, { position: [x, 0, 0], rotation: [0, 0, 0] }]
    })
  }

  const removeSelectedCylinder = () => {
    if (selectedIndex == null) return
    undoPastRef.current.push(JSON.parse(JSON.stringify(cylinderTransforms)))
    redoFutureRef.current = []
    setCylinderTransforms((prev) => {
      const next = prev.filter((_, i) => i !== selectedIndex)
      return next
    })
    setSelectedIndex(null)
    setSelectedObject(null)
  }

  const undo = () => {
    if (undoPastRef.current.length === 0) return
    redoFutureRef.current.push(JSON.parse(JSON.stringify(cylinderTransforms)))
    const prev = undoPastRef.current.pop()
    setCylinderTransforms(prev)
    setSelectedIndex((current) =>
      current != null && current < prev.length ? current : null
    )
    setSelectedObject(null)
  }

  const redo = () => {
    if (redoFutureRef.current.length === 0) return
    undoPastRef.current.push(JSON.parse(JSON.stringify(cylinderTransforms)))
    const next = redoFutureRef.current.pop()
    setCylinderTransforms(next)
    setSelectedIndex((current) =>
      current != null && current < next.length ? current : null
    )
    setSelectedObject(null)
  }

  const deleteAllNodes = () => {
    if (cylinderTransforms.length <= 1) return
    undoPastRef.current.push(JSON.parse(JSON.stringify(cylinderTransforms)))
    redoFutureRef.current = []
    setCylinderTransforms([{ position: [0, 0, 0], rotation: [0, 0, 0] }])
    setSelectedIndex(null)
    setSelectedObject(null)
  }

  const handleShare = async () => {
    const url = window.location.href
    const title = 'NodeBuilder'
    const copyUrlToClipboard = () => {
      navigator.clipboard?.writeText(url).catch(() => {})
    }
    if (navigator.share) {
      try {
        await navigator.share({ title, url })
      } catch (err) {
        if (err.name !== 'AbortError') copyUrlToClipboard()
      }
    } else {
      copyUrlToClipboard()
    }
  }

  const cycleTheme = () => {
    setThemeIndex((i) => (i + 1) % THEMES.length)
  }

  return (
    <div style={{ position: 'fixed', inset: 0, width: '100%', height: '100%' }}>
      {/* Top-left ghost button: Menu + nodebuilder — opens left sidebar */}
      <div ref={leftMenuRef} style={{ position: 'relative', zIndex: 15 }}>
        <button
          type="button"
          className="menu-ghost-btn"
          onClick={() => setLeftMenuOpen((o) => !o)}
          aria-label="Open menu"
          style={{
            position: 'absolute',
            left: 16,
            top: 16,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '10px 14px',
            background: '#000',
            border: 'none',
            borderRadius: 10,
            color: 'rgba(255,255,255,0.9)',
            fontSize: 14,
            fontWeight: 500,
            cursor: 'pointer',
            boxShadow: '0 4px 20px rgba(0,0,0,0.4)',
          }}
        >
          <Menu size={20} strokeWidth={2} aria-hidden />
          <span>nodebuilder</span>
        </button>

        {leftMenuOpen && (
          <aside
            style={{
              position: 'fixed',
              left: 0,
              top: 0,
              bottom: 0,
              width: 240,
              zIndex: 20,
              pointerEvents: 'auto',
              background: 'rgba(0,0,0,0.95)',
              boxShadow: '8px 0 32px rgba(0,0,0,0.4)',
              display: 'flex',
              flexDirection: 'column',
              animation: 'left-sidebar-in 0.2s ease',
            }}
          >
            <div
              style={{
                padding: '20px 16px 16px',
                borderBottom: '1px solid rgba(255,255,255,0.1)',
                color: 'rgba(255,255,255,0.9)',
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              Menu
            </div>
            <nav style={{ padding: '12px 0', flex: 1 }}>
              <button
                type="button"
                className="left-nav-item"
                data-active={activePage === 'builder'}
                onClick={() => { setActivePage('builder'); setLeftMenuOpen(false) }}
                style={{
                  width: '100%',
                  padding: '10px 16px',
                  fontSize: 13,
                  background: activePage === 'builder' ? 'rgba(255,255,255,0.12)' : 'transparent',
                  border: 'none',
                  borderRight: activePage === 'builder' ? '3px solid rgba(255,255,255,0.8)' : '3px solid transparent',
                  borderRadius: 0,
                  color: '#fff',
                  cursor: 'pointer',
                  outline: 'none',
                  textAlign: 'left',
                  display: 'flex',
                  alignItems: 'center',
                }}
              >
                Builder
              </button>
              <button
                type="button"
                className="left-nav-item"
                data-active={activePage === 'instructions'}
                onClick={() => { setActivePage('instructions'); setLeftMenuOpen(false) }}
                style={{
                  width: '100%',
                  padding: '10px 16px',
                  fontSize: 13,
                  background: activePage === 'instructions' ? 'rgba(255,255,255,0.12)' : 'transparent',
                  border: 'none',
                  borderRight: activePage === 'instructions' ? '3px solid rgba(255,255,255,0.8)' : '3px solid transparent',
                  borderRadius: 0,
                  color: '#fff',
                  cursor: 'pointer',
                  outline: 'none',
                  textAlign: 'left',
                  display: 'flex',
                  alignItems: 'center',
                }}
              >
                Instructions
              </button>
            </nav>
            <div
              style={{
                padding: '12px 16px 20px',
                borderTop: '1px solid rgba(255,255,255,0.1)',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <button
                type="button"
                onClick={handleShare}
                aria-label="Share"
                className="left-nav-item"
                style={{
                  flex: 1,
                  padding: '10px 12px',
                  fontSize: 12,
                  background: 'rgba(255,255,255,0.08)',
                  border: 'none',
                  borderRadius: 8,
                  color: 'rgba(255,255,255,0.9)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                }}
              >
                <Share2 size={16} aria-hidden />
                Share
              </button>
              <button
                type="button"
                onClick={cycleTheme}
                aria-label={`Theme: ${currentTheme.name}. Cycle theme`}
                title={currentTheme.name}
                className="left-nav-item"
                style={{
                  flex: 1,
                  padding: '10px 12px',
                  fontSize: 12,
                  background: 'rgba(255,255,255,0.08)',
                  border: 'none',
                  borderRadius: 8,
                  color: 'rgba(255,255,255,0.9)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                }}
              >
                <Palette size={16} aria-hidden />
                {currentTheme.name}
              </button>
            </div>
          </aside>
        )}
      </div>

      {activePage === 'builder' && (
      <aside
        style={{
          position: 'absolute',
          right: 16,
          top: 16,
          bottom: 80,
          width: 220,
          zIndex: 10,
          pointerEvents: 'none',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <div ref={structureMenuRef} style={{ position: 'relative', pointerEvents: 'auto' }}>
          <div
            className="structure-dropdown-area"
            style={{
              background: 'rgba(0,0,0,0.85)',
              borderRadius: 12,
              padding: 12,
              boxShadow: '0 8px 32px rgba(0,0,0,0.4)',
            }}
          >
            <label style={{ display: 'block', color: 'rgba(255,255,255,0.7)', fontSize: 11, marginBottom: 6 }}>
              Structure
            </label>
            <button
              type="button"
              className="structure-menu-button"
              onClick={() => setStructureMenuOpen((o) => !o)}
              style={{
                width: '100%',
                padding: '8px 10px',
                fontSize: 12,
                background: 'rgba(0,0,0,0.5)',
                border: 'none',
                borderRadius: 6,
                color: '#fff',
                cursor: 'pointer',
                outline: 'none',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                textAlign: 'left',
              }}
            >
              <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {getStructureLabel(selectedShapeId)}
              </span>
              <PanelRightOpen size={16} style={{ flexShrink: 0 }} aria-hidden />
            </button>
          </div>
          {structureMenuOpen && (
            <div
              className="structure-sidebar"
              style={{
                position: 'fixed',
                right: 0,
                top: 0,
                bottom: 0,
                width: 260,
                zIndex: 20,
                pointerEvents: 'auto',
                background: 'rgba(0,0,0,0.95)',
                boxShadow: '-8px 0 32px rgba(0,0,0,0.4)',
                display: 'flex',
                flexDirection: 'column',
                animation: 'structure-sidebar-in 0.2s ease',
              }}
            >
              <div
                style={{
                  padding: '16px 16px 12px',
                  borderBottom: '1px solid rgba(255,255,255,0.1)',
                  color: 'rgba(255,255,255,0.9)',
                  fontSize: 13,
                  fontWeight: 600,
                }}
              >
                Structure
              </div>
              <ul
                style={{
                  listStyle: 'none',
                  margin: 0,
                  padding: '8px 0',
                  overflowY: 'auto',
                  flex: 1,
                }}
              >
                {SHAPE_GROUPS.map((group) => (
                  <li key={group.label} style={{ marginBottom: 12 }}>
                    <div
                      style={{
                        padding: '4px 16px 6px',
                        fontSize: 10,
                        color: 'rgba(255,255,255,0.5)',
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em',
                      }}
                    >
                      {group.label}
                    </div>
                    <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
                      {group.options.map((opt) => {
                        const completions = opt.id !== SHAPE_ID_CYLINDERS ? (structureCompletions[opt.id] || []) : []
                        const latest = completions.length > 0 ? completions[completions.length - 1] : null
                        const hasMultiple = completions.length > 1
                        const isCompletionMenuOpen = openCompletionMenuId === opt.id
                        return (
                          <li key={opt.id} style={{ position: 'relative' }}>
                            <div
                              ref={isCompletionMenuOpen ? completionMenuRef : undefined}
                              style={{ position: 'relative' }}
                            >
                              <button
                                type="button"
                                className="structure-menu-option"
                                data-selected={selectedShapeId === opt.id}
                                onClick={() => setSelectedShapeId(opt.id)}
                                style={{
                                  width: '100%',
                                  padding: '8px 16px',
                                  fontSize: 12,
                                  background: selectedShapeId === opt.id ? 'rgba(255,255,255,0.12)' : 'transparent',
                                  border: 'none',
                                  borderRight: selectedShapeId === opt.id ? '3px solid rgba(255,255,255,0.8)' : '3px solid transparent',
                                  borderRadius: 0,
                                  color: '#fff',
                                  cursor: 'pointer',
                                  outline: 'none',
                                  textAlign: 'left',
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 6,
                                }}
                              >
                                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {opt.label}
                                </span>
                                {latest != null && (
                                  <>
                                    <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)', flexShrink: 0 }}>
                                      {formatCompletionTime(latest.timeMs)}
                                    </span>
                                    {hasMultiple && (
                                      <button
                                        type="button"
                                        aria-label="Show completion history"
                                        onClick={(e) => {
                                          e.stopPropagation()
                                          setOpenCompletionMenuId((id) => (id === opt.id ? null : opt.id))
                                        }}
                                        className="structure-completion-chevron"
                                        style={{
                                          padding: 2,
                                          margin: -2,
                                          background: 'none',
                                          border: 'none',
                                          borderRadius: 4,
                                          color: 'rgba(255,255,255,0.7)',
                                          cursor: 'pointer',
                                          display: 'flex',
                                          alignItems: 'center',
                                          flexShrink: 0,
                                        }}
                                      >
                                        <ChevronRight
                                          size={14}
                                          style={{ transform: isCompletionMenuOpen ? 'rotate(90deg)' : 'none', transition: 'transform 0.15s' }}
                                          aria-hidden
                                        />
                                      </button>
                                    )}
                                  </>
                                )}
                              </button>
                              {hasMultiple && isCompletionMenuOpen && (
                                <div
                                  style={{
                                    position: 'absolute',
                                    left: 0,
                                    right: 0,
                                    top: '100%',
                                    marginTop: 2,
                                    background: 'rgba(0,0,0,0.9)',
                                    border: '1px solid rgba(255,255,255,0.15)',
                                    borderRadius: 8,
                                    padding: '6px 0',
                                    boxShadow: '0 4px 20px rgba(0,0,0,0.5)',
                                    zIndex: 30,
                                    maxHeight: 200,
                                    overflowY: 'auto',
                                  }}
                                >
                                  {[...completions].reverse().map((c, i) => (
                                    <div
                                      key={c.date}
                                      style={{
                                        padding: '6px 16px',
                                        fontSize: 11,
                                        color: 'rgba(255,255,255,0.9)',
                                        borderBottom: i < completions.length - 1 ? '1px solid rgba(255,255,255,0.08)' : 'none',
                                      }}
                                    >
                                      <span style={{ color: 'rgba(255,255,255,0.7)' }}>{formatCompletionTime(c.timeMs)}</span>
                                      <span style={{ marginLeft: 8, color: 'rgba(255,255,255,0.5)' }}>{formatCompletionDate(c.date)}</span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </aside>
      )}

      {activePage === 'instructions' && <InstructionsPage />}

      {activePage === 'builder' && (
      <div style={{ position: 'absolute', inset: 0 }}>
        <Canvas
          camera={{ position: [6, 3, 6], fov: 50 }}
          gl={{ antialias: true }}
          onCreated={({ scene }) => {
            scene.background = new THREE.Color('#000011')
          }}
          onPointerMissed={() => {
            if (Date.now() - lastSelectTimeRef.current > 120) setSelectedIndex(null)
          }}
        >
          <Suspense fallback={null}>
            <Scene
              cylinderTransforms={cylinderTransforms}
              setCylinderTransforms={setCylinderTransforms}
              selectedIndex={selectedIndex}
              setSelectedIndex={setSelectedIndex}
              selectedObject={selectedObject}
              setSelectedObject={setSelectedObject}
              arcRotationConfig={arcRotationConfig}
              selectedShapeId={selectedShapeId}
              onTransformEditStart={onTransformEditStart}
              onTransformEditEnd={onTransformEditEnd}
              offScreenIndicatorsRef={offScreenIndicatorsRef}
              theme={currentTheme}
            />
          </Suspense>
        </Canvas>
        <OffScreenIndicators dataRef={offScreenIndicatorsRef} />
      </div>
      )}

      {activePage === 'builder' && (
      <menu
        style={{
          position: 'absolute',
          bottom: 24,
          left: '50%',
          transform: 'translateX(-50%)',
          margin: 0,
          padding: '8px 12px',
          display: 'flex',
          alignItems: 'center',
          gap: 4,
          background: '#000',
          border: 'none',
          borderRadius: 10,
          listStyle: 'none',
          zIndex: 15,
          pointerEvents: 'auto',
          boxShadow: '0 4px 20px rgba(0,0,0,0.4)',
        }}
      >
        <li>
          <button
            type="button"
            onClick={addCylinder}
            aria-label="Add node"
            className="menu-ghost-btn"
            style={{
              width: 36,
              height: 36,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'transparent',
              border: 'none',
              borderRadius: 8,
              color: 'rgba(255,255,255,0.85)',
              fontSize: 20,
              lineHeight: 1,
              cursor: 'pointer',
            }}
          >
            +
          </button>
        </li>
        <li>
          <button
            type="button"
            onClick={removeSelectedCylinder}
            disabled={selectedIndex == null}
            aria-label="Remove selected node"
            className="menu-ghost-btn"
            style={{
              width: 36,
              height: 36,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'transparent',
              border: 'none',
              borderRadius: 8,
              color: selectedIndex != null ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.35)',
              fontSize: 20,
              lineHeight: 1,
              cursor: selectedIndex != null ? 'pointer' : 'not-allowed',
            }}
          >
            −
          </button>
        </li>
        <li>
          <button
            type="button"
            onClick={undo}
            disabled={undoPastRef.current.length === 0}
            aria-label="Undo"
            className="menu-ghost-btn"
            style={{
              width: 36,
              height: 36,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'transparent',
              border: 'none',
              borderRadius: 8,
              color: undoPastRef.current.length > 0 ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.35)',
              cursor: undoPastRef.current.length > 0 ? 'pointer' : 'not-allowed',
            }}
          >
            <Undo2 size={18} aria-hidden />
          </button>
        </li>
        <li>
          <button
            type="button"
            onClick={redo}
            disabled={redoFutureRef.current.length === 0}
            aria-label="Redo"
            className="menu-ghost-btn"
            style={{
              width: 36,
              height: 36,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'transparent',
              border: 'none',
              borderRadius: 8,
              color: redoFutureRef.current.length > 0 ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.35)',
              cursor: redoFutureRef.current.length > 0 ? 'pointer' : 'not-allowed',
            }}
          >
            <Redo2 size={18} aria-hidden />
          </button>
        </li>
        <li>
          <button
            type="button"
            onClick={deleteAllNodes}
            disabled={cylinderTransforms.length <= 1}
            aria-label="Delete all nodes"
            className="menu-ghost-btn"
            style={{
              width: 36,
              height: 36,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'transparent',
              border: 'none',
              borderRadius: 8,
              color: cylinderTransforms.length > 1 ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.35)',
              cursor: cylinderTransforms.length > 1 ? 'pointer' : 'not-allowed',
            }}
          >
            <X size={18} aria-hidden />
          </button>
        </li>
        <li style={{ marginLeft: 8, paddingLeft: 8, borderLeft: '1px solid rgba(255,255,255,0.2)' }}>
          <button
            type="button"
            onClick={handleShare}
            aria-label="Share"
            className="menu-ghost-btn"
            style={{
              width: 36,
              height: 36,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'transparent',
              border: 'none',
              borderRadius: 8,
              color: 'rgba(255,255,255,0.85)',
              cursor: 'pointer',
            }}
          >
            <Share2 size={18} aria-hidden />
          </button>
        </li>
        <li>
          <button
            type="button"
            onClick={cycleTheme}
            aria-label={`Theme: ${currentTheme.name}. Cycle theme`}
            className="menu-ghost-btn"
            title={currentTheme.name}
            style={{
              width: 36,
              height: 36,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'transparent',
              border: 'none',
              borderRadius: 8,
              color: 'rgba(255,255,255,0.85)',
              cursor: 'pointer',
            }}
          >
            <Palette size={18} aria-hidden />
          </button>
        </li>
      </menu>
      )}
    </div>
  )
}
