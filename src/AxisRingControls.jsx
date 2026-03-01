import { useRef, useMemo, useState, useCallback } from 'react'
import * as THREE from 'three'
import { Html } from '@react-three/drei'

const DEG2RAD = Math.PI / 180
const STEPS_PER_ROTATION = 360
const DEG_PER_STEP = 360 / STEPS_PER_ROTATION

const AXIS_COLORS = { X: 0xff4444, Y: 0x44ff44, Z: 0x4444ff }
const AXIS_HIGHLIGHT = { X: 0xff8888, Y: 0x88ff88, Z: 0x8888ff }

/**
 * One ring mesh for rotation around a single axis.
 * Ring lies in the plane perpendicular to the axis (X ring in YZ plane, etc.)
 */
const TUBE_DEFAULT = 0.02
const TUBE_GRABBED = 0.07

function Ring({ axis, enabled, highlighted, onPointerDown }) {
  const geometry = useMemo(() => {
    const radius = 1.5
    const tube = highlighted ? TUBE_GRABBED : TUBE_DEFAULT
    const torus = new THREE.TorusGeometry(radius, tube, 12, 48)
    if (axis === 'X') torus.rotateY(Math.PI / 2)
    else if (axis === 'Y') torus.rotateX(Math.PI / 2)
    return torus
  }, [axis, highlighted])

  const color = highlighted ? AXIS_HIGHLIGHT[axis] : AXIS_COLORS[axis]
  const opacity = enabled ? (highlighted ? 1 : 0.7) : 0.25

  return (
    <mesh
      position={[0, 0, 0]}
      geometry={geometry}
      userData={{ axis }}
      onPointerDown={(e) => {
        e.stopPropagation()
        if (enabled) onPointerDown(axis)
      }}
    >
      <meshBasicMaterial
        color={color}
        transparent
        opacity={opacity}
        depthTest={true}
        depthWrite={false}
        side={THREE.DoubleSide}
      />
    </mesh>
  )
}

/**
 * Axis-segmented rotation control: three rings (X, Y, Z).
 * - Only one axis rotates at a time (the ring you grab).
 * - Ring highlights on mouse down.
 * - No rotation until pointer has moved (fixes auto-rotate on select).
 */
export function AxisRingControls({
  target = [0, 0, 0],
  rotation: rotationProp = [0, 0, 0],
  object = null,
  onObjectChange,
  onDragStart,
  onDragEnd,
  enabledAxes = ['X', 'Y', 'Z'],
  sensitivity: sensitivityProp = 1,
  snapDeg = null,
  rotationLimits = null,
}) {
  const groupRef = useRef(null)
  const [activeAxis, setActiveAxis] = useState(null)
  const hasMovedRef = useRef(false)
  const startAngleRef = useRef(0)
  const startPointerRef = useRef({ x: 0, y: 0 })
  const baseSensitivity = 0.5 * DEG2RAD
  const sensitivity = baseSensitivity * sensitivityProp
  const objectRef = useRef(object)
  const onObjectChangeRef = useRef(onObjectChange)
  objectRef.current = object
  onObjectChangeRef.current = onObjectChange

  const targetVec = useMemo(
    () => new THREE.Vector3(target[0], target[1], target[2]),
    [target[0], target[1], target[2]]
  )

  const rotation = useMemo(
    () => [rotationProp[0], rotationProp[1], rotationProp[2]],
    [rotationProp[0], rotationProp[1], rotationProp[2]]
  )

  const axisIndex = useMemo(() => ({ X: 0, Y: 1, Z: 2 }), [])

  const handleRingDown = useCallback(
    (axis) => {
      if (!object || !enabledAxes.includes(axis)) return
      onDragStart?.()
      setActiveAxis(axis)
      hasMovedRef.current = false
      startAngleRef.current = object.rotation[axis.toLowerCase()]

      const onPointerMove = (e) => {
        const obj = objectRef.current
        if (obj == null) return
        const { clientX, clientY } = e

        if (!hasMovedRef.current) {
          hasMovedRef.current = true
          startPointerRef.current = { x: clientX, y: clientY }
          startAngleRef.current = obj.rotation[axis.toLowerCase()]
          return
        }

        const dx = clientX - startPointerRef.current.x
        const dy = clientY - startPointerRef.current.y

        let angleDelta = 0
        if (axis === 'Y') angleDelta = -dx * sensitivity
        else if (axis === 'X') angleDelta = dy * sensitivity
        else angleDelta = -dx * sensitivity

        let angle = startAngleRef.current + angleDelta

        const stepDeg = snapDeg != null && snapDeg > 0 ? snapDeg : DEG_PER_STEP
        const stepRad = stepDeg * DEG2RAD
        angle = Math.round(angle / stepRad) * stepRad

        if (rotationLimits) {
          const i = axisIndex[axis]
          const minRad = (rotationLimits.min[i] ?? -180) * DEG2RAD
          const maxRad = (rotationLimits.max[i] ?? 180) * DEG2RAD
          angle = Math.max(minRad, Math.min(maxRad, angle))
        }

        obj.rotation[axis.toLowerCase()] = angle
        onObjectChangeRef.current?.()
        startPointerRef.current = { x: clientX, y: clientY }
        startAngleRef.current = angle
      }

      const onPointerUp = () => {
        onDragEnd?.()
        setActiveAxis(null)
        hasMovedRef.current = false
        window.removeEventListener('pointermove', onPointerMove)
        window.removeEventListener('pointerup', onPointerUp)
      }

      window.addEventListener('pointermove', onPointerMove)
      window.addEventListener('pointerup', onPointerUp)
    },
    [object, enabledAxes, sensitivity, snapDeg, rotationLimits, axisIndex, onDragStart, onDragEnd]
  )

  const labelOffset = useMemo(() => {
    if (!activeAxis) return null
    const d = 2.2
    if (activeAxis === 'X') return [d, 0, 0]
    if (activeAxis === 'Y') return [0, d, 0]
    return [0, 0, d]
  }, [activeAxis])

  return (
    <group ref={groupRef} position={targetVec} rotation={rotation}>
      <Ring
        axis="X"
        enabled={enabledAxes.includes('X')}
        highlighted={activeAxis === 'X'}
        onPointerDown={handleRingDown}
      />
      <Ring
        axis="Y"
        enabled={enabledAxes.includes('Y')}
        highlighted={activeAxis === 'Y'}
        onPointerDown={handleRingDown}
      />
      <Ring
        axis="Z"
        enabled={enabledAxes.includes('Z')}
        highlighted={activeAxis === 'Z'}
        onPointerDown={handleRingDown}
      />
      {activeAxis && labelOffset && (
        <Html position={labelOffset} center style={{ pointerEvents: 'none' }}>
          <span
            style={{
              fontFamily: 'system-ui, sans-serif',
              fontSize: 14,
              fontWeight: 700,
              color: '#' + (AXIS_COLORS[activeAxis] >>> 0).toString(16).padStart(6, '0'),
              textShadow: '0 0 4px rgba(0,0,0,0.8)',
              whiteSpace: 'nowrap',
            }}
          >
            {activeAxis}-axis
          </span>
        </Html>
      )}
    </group>
  )
}
