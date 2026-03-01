import * as THREE from 'three'
import { CYLINDER_RADIUS, CYLINDER_HEIGHT } from './RotatableCylinder'

const HALF_HEIGHT = CYLINDER_HEIGHT / 2

const _euler = new THREE.Euler()
const _up = new THREE.Vector3(0, 1, 0)
const _start = new THREE.Vector3()
const _end = new THREE.Vector3()

/**
 * Returns the world-space axis segment (start, end) for a cylinder with the given transform.
 * The cylinder is aligned with local +Y before rotation.
 */
export function getCylinderWorldSegment(position, rotation) {
  _euler.set(rotation[0], rotation[1], rotation[2])
  _start.set(0, -HALF_HEIGHT, 0).applyEuler(_euler).add(new THREE.Vector3(...position))
  _end.set(0, HALF_HEIGHT, 0).applyEuler(_euler).add(new THREE.Vector3(...position))
  return { start: _start.clone(), end: _end.clone() }
}

/**
 * Minimum distance between two line segments in 3D.
 * Closest points on seg1 (a0-a1) and seg2 (b0-b1). Parameters s,t in [0,1].
 */
function segmentSegmentDistance(a0, a1, b0, b1) {
  const d1 = new THREE.Vector3().subVectors(a1, a0)
  const d2 = new THREE.Vector3().subVectors(b1, b0)
  const r = new THREE.Vector3().subVectors(a0, b0)
  const a = d1.dot(d1)
  const e = d2.dot(d2)
  const f = d2.dot(r)
  const c = d1.dot(r)
  const b = d1.dot(d2)
  const eps = 1e-10
  let s = 0
  let t = 0
  if (a <= eps && e <= eps) {
    s = t = 0
  } else if (a <= eps) {
    s = 0
    t = Math.max(0, Math.min(1, f / e))
  } else {
    const denom = a * e - b * b
    if (Math.abs(denom) > eps) {
      s = Math.max(0, Math.min(1, (b * f - c * e) / denom))
    } else {
      s = 0
    }
    t = (b * s + f) / e
    if (t < 0) {
      t = 0
      s = Math.max(0, Math.min(1, -c / a))
    } else if (t > 1) {
      t = 1
      s = Math.max(0, Math.min(1, (b - c) / a))
    }
  }
  const pa = new THREE.Vector3().copy(a0).addScaledVector(d1, s)
  const pb = new THREE.Vector3().copy(b0).addScaledVector(d2, t)
  return { distance: pa.distanceTo(pb), pa, pb }
}

/** Touch threshold: cylinders are "touching" when surfaces are within this distance. */
const TOUCH_THRESHOLD = 2 * CYLINDER_RADIUS + 0.05

/**
 * Returns true if the two cylinders (with given position/rotation) touch or overlap.
 */
export function cylindersTouch(t1, t2) {
  const seg1 = getCylinderWorldSegment(t1.position, t1.rotation)
  const seg2 = getCylinderWorldSegment(t2.position, t2.rotation)
  const { distance } = segmentSegmentDistance(seg1.start, seg1.end, seg2.start, seg2.end)
  return distance <= TOUCH_THRESHOLD
}

/**
 * Builds an adjacency list: for each index i, list of indices j > i that touch i.
 */
function buildTouchGraph(transforms) {
  const n = transforms.length
  const graph = Array.from({ length: n }, () => [])
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (cylindersTouch(transforms[i], transforms[j])) {
        graph[i].push(j)
        graph[j].push(i)
      }
    }
  }
  return graph
}

/**
 * Returns merge groups: each group is an array of node indices that form a connected
 * component of touching cylinders. Only groups with at least 2 nodes are returned
 * (solo nodes are not in any merge group).
 * @param {Array<{ position: [number,number,number], rotation: [number,number,number] }>} cylinderTransforms
 * @returns {Array<number[]>} e.g. [[0, 1, 2], [3, 4]]
 */
export function getMergeGroups(cylinderTransforms) {
  if (cylinderTransforms.length < 2) return []
  const graph = buildTouchGraph(cylinderTransforms)
  const visited = new Set()
  const groups = []
  for (let i = 0; i < cylinderTransforms.length; i++) {
    if (visited.has(i)) continue
    const stack = [i]
    const group = []
    while (stack.length) {
      const cur = stack.pop()
      if (visited.has(cur)) continue
      visited.add(cur)
      group.push(cur)
      for (const next of graph[cur]) {
        if (!visited.has(next)) stack.push(next)
      }
    }
    if (group.length >= 2) groups.push(group)
  }
  return groups
}

/**
 * Returns a Set of all node indices that are part of any merge group.
 */
export function getMergedNodeIndices(cylinderTransforms) {
  const groups = getMergeGroups(cylinderTransforms)
  const set = new Set()
  for (const g of groups) for (const i of g) set.add(i)
  return set
}
