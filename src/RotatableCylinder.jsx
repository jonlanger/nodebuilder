import { forwardRef, useRef, useEffect, useImperativeHandle } from 'react'
import * as THREE from 'three'

export const CYLINDER_RADIUS = 0.3
export const CYLINDER_HEIGHT = 4.8

/** Length of one node segment (strut); used to scale reference structures so edges match. */
export const NODE_SEGMENT_LENGTH = CYLINDER_HEIGHT

/** Default raycast so we can restore it after disabling for selection (R3F doesn't restore when passing undefined). */
const defaultMeshRaycast = THREE.Mesh.prototype.raycast

/**
 * A node (cylinder) that can be selected. Transform (translate/rotate) is done
 * exclusively via the scene's TransformControls when this object is selected.
 * Structures are made up of nodes.
 */
export const RotatableCylinder = forwardRef(function RotatableCylinder(
  { position = [0, 0, 0], rotation: rotationProp = [0, 0, 0], selected, onSelect, onSelectedRef, theme },
  ref
) {
  const groupRef = useRef(null)
  const meshRef = useRef(null)

  useImperativeHandle(ref, () => groupRef.current)

  useEffect(() => {
    if (selected && groupRef.current) onSelectedRef?.(groupRef.current)
    return () => {
      if (selected) onSelectedRef?.(null)
    }
  }, [selected, onSelectedRef])

  // Restore default raycast when deselected so the node can be clicked again (R3F may not restore it from undefined)
  useEffect(() => {
    if (!selected && meshRef.current) {
      meshRef.current.raycast = defaultMeshRaycast
    }
  }, [selected])

  // When selected, don't raycast the cylinder so arc rings can receive pointer events
  const meshRaycast = selected ? () => {} : undefined

  const isNeon = theme?.neon === true
  const color = selected
    ? (theme?.cylinderColorSelected ?? '#60a5fa')
    : (theme?.cylinderColor ?? '#3b82f6')

  return (
    <group ref={groupRef} position={position} rotation={rotationProp}>
      <mesh
        ref={meshRef}
        castShadow
        receiveShadow
        raycast={meshRaycast}
        onPointerDown={(e) => {
          e.stopPropagation()
          onSelect?.()
        }}
      >
        <cylinderGeometry args={[CYLINDER_RADIUS, CYLINDER_RADIUS, CYLINDER_HEIGHT, 32]} />
        <meshStandardMaterial
          color={color}
          metalness={isNeon ? 0.1 : 0.3}
          roughness={isNeon ? 0.2 : 0.4}
          emissive={isNeon ? color : '#000000'}
          emissiveIntensity={isNeon ? 0.5 : 0}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  )
})
