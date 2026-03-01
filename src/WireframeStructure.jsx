import { useMemo, useEffect } from 'react'
import * as THREE from 'three'
import { getGeometryForShape } from './shapeCatalog'
import { NODE_SEGMENT_LENGTH } from './RotatableCylinder'

/**
 * Renders a 3D structure as wireframe (edges only) from the given shape id.
 * Scaled so each edge matches the node segment length (same size as one node).
 * Nothing is rendered when shapeId is null or 'cylinders'.
 */
export function WireframeStructure({ shapeId, color = '#60a5fa' }) {
  const { lineGeometry, scale } = useMemo(() => {
    const base = getGeometryForShape(shapeId)
    if (!base) return { lineGeometry: null, scale: 1 }
    const edges = new THREE.EdgesGeometry(base, 1)
    base.dispose()
    const pos = edges.getAttribute('position')
    if (!pos || pos.count < 2) return { lineGeometry: edges, scale: 1 }
    const ax = pos.getX(0)
    const ay = pos.getY(0)
    const az = pos.getZ(0)
    const bx = pos.getX(1)
    const by = pos.getY(1)
    const bz = pos.getZ(1)
    const edgeLen = Math.hypot(bx - ax, by - ay, bz - az)
    const scale = edgeLen > 0 ? NODE_SEGMENT_LENGTH / edgeLen : 1
    return { lineGeometry: edges, scale }
  }, [shapeId])

  useEffect(() => {
    return () => {
      if (lineGeometry) lineGeometry.dispose()
    }
  }, [lineGeometry])

  if (!lineGeometry) return null

  return (
    <group scale={scale}>
      <lineSegments geometry={lineGeometry}>
        <lineBasicMaterial color={color} linewidth={1} />
      </lineSegments>
    </group>
  )
}
