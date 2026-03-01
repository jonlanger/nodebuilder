import * as THREE from 'three'
import { getGeometryForShape } from './shapeCatalog'
import { NODE_SEGMENT_LENGTH } from './RotatableCylinder'

/**
 * Returns segments (edges) for the given structure shape, scaled so each edge
 * length matches NODE_SEGMENT_LENGTH (same as WireframeStructure). Returns empty
 * array when shapeId is null or 'cylinders'.
 * @param {string} shapeId
 * @returns {{ segments: Array<{ start: THREE.Vector3, end: THREE.Vector3 }> }}
 */
export function getSegmentsForShape(shapeId) {
  const base = getGeometryForShape(shapeId)
  if (!base) return { segments: [] }

  const edges = new THREE.EdgesGeometry(base, 1)
  base.dispose()
  const pos = edges.getAttribute('position')
  if (!pos || pos.count < 2) {
    edges.dispose()
    return { segments: [] }
  }

  const ax = pos.getX(0)
  const ay = pos.getY(0)
  const az = pos.getZ(0)
  const bx = pos.getX(1)
  const by = pos.getY(1)
  const bz = pos.getZ(1)
  const edgeLen = Math.hypot(bx - ax, by - ay, bz - az)
  const scale = edgeLen > 0 ? NODE_SEGMENT_LENGTH / edgeLen : 1

  const segments = []
  for (let i = 0; i < pos.count; i += 2) {
    const start = new THREE.Vector3(
      pos.getX(i) * scale,
      pos.getY(i) * scale,
      pos.getZ(i) * scale
    )
    const end = new THREE.Vector3(
      pos.getX(i + 1) * scale,
      pos.getY(i + 1) * scale,
      pos.getZ(i + 1) * scale
    )
    segments.push({ start, end })
  }
  edges.dispose()
  return { segments }
}

/** Max distance from a segment to snap (in world units). User must place node close to the segment. */
const SNAP_THRESHOLD = 0.6

/**
 * Closest point on segment A-B to point P.
 */
function closestPointOnSegment(A, B, P) {
  const ab = new THREE.Vector3().subVectors(B, A)
  const ap = new THREE.Vector3().subVectors(P, A)
  const t = Math.max(0, Math.min(1, ap.dot(ab) / ab.lengthSq()))
  return new THREE.Vector3().copy(A).addScaledVector(ab, t)
}

/**
 * Rotation (Euler [x,y,z] in radians) that aligns local +Y with the given direction.
 */
function rotationFromYToDirection(dir) {
  const up = new THREE.Vector3(0, 1, 0)
  const quat = new THREE.Quaternion().setFromUnitVectors(up, dir.clone().normalize())
  const euler = new THREE.Euler().setFromQuaternion(quat)
  return [euler.x, euler.y, euler.z]
}

/**
 * If the given position is within SNAP_THRESHOLD of any segment, returns snapped
 * position (segment center) and rotation (cylinder aligned with segment). Otherwise null.
 * @param {[number, number, number]} position
 * @param {Array<{ start: THREE.Vector3, end: THREE.Vector3 }>} segments
 * @returns {{ position: [number, number, number], rotation: [number, number, number] } | null}
 */
export function snapPositionToSegments(position, segments) {
  if (!segments.length) return null

  const P = new THREE.Vector3(position[0], position[1], position[2])
  let bestDist = SNAP_THRESHOLD
  let bestSegment = null

  for (const seg of segments) {
    const closest = closestPointOnSegment(seg.start, seg.end, P)
    const d = P.distanceTo(closest)
    if (d < bestDist) {
      bestDist = d
      bestSegment = seg
    }
  }

  if (!bestSegment) return null

  const mid = new THREE.Vector3()
    .addVectors(bestSegment.start, bestSegment.end)
    .multiplyScalar(0.5)
  const segmentDir = new THREE.Vector3()
    .subVectors(bestSegment.end, bestSegment.start)
    .normalize()

  return {
    position: [mid.x, mid.y, mid.z],
    rotation: rotationFromYToDirection(segmentDir),
  }
}

/**
 * Check if every segment has at least one cylinder whose position is within
 * SNAP_THRESHOLD of that segment (same as snap logic).
 * @param {Array<{ position: [number, number, number] }>} cylinderTransforms
 * @param {Array<{ start: THREE.Vector3, end: THREE.Vector3 }>} segments
 * @returns {boolean}
 */
export function areAllSegmentsCovered(cylinderTransforms, segments) {
  if (!segments.length || !cylinderTransforms.length) return false
  const covered = new Set()
  for (const t of cylinderTransforms) {
    const P = new THREE.Vector3(t.position[0], t.position[1], t.position[2])
    for (let i = 0; i < segments.length; i++) {
      if (covered.has(i)) continue
      const seg = segments[i]
      const closest = closestPointOnSegment(seg.start, seg.end, P)
      if (P.distanceTo(closest) < SNAP_THRESHOLD) covered.add(i)
    }
  }
  return covered.size === segments.length
}

function vertexKey(v) {
  return `${v.x.toFixed(4)},${v.y.toFixed(4)},${v.z.toFixed(4)}`
}

/**
 * Returns vertices where 2+ segments meet (set intersections of the structure).
 * @param {Array<{ start: THREE.Vector3, end: THREE.Vector3 }>} segments
 * @returns {Array<{ position: [number, number, number], segmentIndices: number[] }>}
 */
export function getIntersectionVertices(segments) {
  if (!segments.length) return []
  const keyToVertex = new Map()
  for (let si = 0; si < segments.length; si++) {
    const seg = segments[si]
    for (const p of [seg.start, seg.end]) {
      const key = vertexKey(p)
      if (!keyToVertex.has(key)) {
        keyToVertex.set(key, { position: [p.x, p.y, p.z], segmentIndices: [] })
      }
      const rec = keyToVertex.get(key)
      if (!rec.segmentIndices.includes(si)) rec.segmentIndices.push(si)
    }
  }
  return [...keyToVertex.values()].filter((v) => v.segmentIndices.length >= 2)
}

/**
 * Segment index (0-based) that the position is on, if within SNAP_THRESHOLD; else null.
 */
export function getNodeSegmentIndex(position, segments) {
  if (!segments.length) return null
  const P = new THREE.Vector3(position[0], position[1], position[2])
  let bestDist = SNAP_THRESHOLD
  let bestIndex = null
  for (let i = 0; i < segments.length; i++) {
    const closest = closestPointOnSegment(segments[i].start, segments[i].end, P)
    const d = P.distanceTo(closest)
    if (d < bestDist) {
      bestDist = d
      bestIndex = i
    }
  }
  return bestIndex
}

/**
 * Positions where two or more nodes meet (intersection vertices that have 2+ nodes on their segments).
 * Draw a blend sphere at each to visually merge the cylinders. Uses node diameter (caller uses CYLINDER_RADIUS).
 * @param {Array<{ position: [number, number, number] }>} cylinderTransforms
 * @param {Array<{ start: THREE.Vector3, end: THREE.Vector3 }>} segments
 * @returns {[number, number, number][]}
 */
export function getBlendPositions(cylinderTransforms, segments) {
  const vertices = getIntersectionVertices(segments)
  if (!vertices.length || !cylinderTransforms.length) return []
  const nodeToSegment = cylinderTransforms.map((t) => getNodeSegmentIndex(t.position, segments))
  const out = []
  for (const v of vertices) {
    const segSet = new Set(v.segmentIndices)
    const nodeCount = nodeToSegment.filter((idx) => idx != null && segSet.has(idx)).length
    if (nodeCount >= 2) out.push(v.position)
  }
  return out
}
