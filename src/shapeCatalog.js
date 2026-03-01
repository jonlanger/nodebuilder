import * as THREE from 'three'
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js'

/** Shape id used when building freeform (no reference structure). */
export const SHAPE_ID_CYLINDERS = 'cylinders'

/**
 * Grouped list of structure options for the dropdown.
 * Each group has a label and an array of { id, label }.
 * A structure is made up of nodes; this selects which structure to show as reference.
 */
export const SHAPE_GROUPS = [
  {
    label: 'Build mode',
    options: [
      { id: SHAPE_ID_CYLINDERS, label: 'Nodes (freeform)' },
    ],
  },
  {
    label: 'Platonic solids',
    options: [
      { id: 'tetrahedron', label: 'Tetrahedron' },
      { id: 'cube', label: 'Cube (Hexahedron)' },
      { id: 'octahedron', label: 'Octahedron' },
      { id: 'dodecahedron', label: 'Dodecahedron' },
      { id: 'icosahedron', label: 'Icosahedron' },
    ],
  },
  {
    label: 'Archimedean solids',
    options: [
      { id: 'truncated-tetrahedron', label: 'Truncated Tetrahedron' },
      { id: 'cuboctahedron', label: 'Cuboctahedron' },
      { id: 'truncated-cube', label: 'Truncated Cube' },
      { id: 'truncated-octahedron', label: 'Truncated Octahedron' },
      { id: 'rhombicuboctahedron', label: 'Rhombicuboctahedron' },
      { id: 'truncated-cuboctahedron', label: 'Truncated Cuboctahedron' },
      { id: 'snub-cube', label: 'Snub Cube' },
      { id: 'icosidodecahedron', label: 'Icosidodecahedron (Kal-toh)' },
      { id: 'truncated-dodecahedron', label: 'Truncated Dodecahedron' },
      { id: 'truncated-icosahedron', label: 'Truncated Icosahedron (soccer ball)' },
      { id: 'rhombicosidodecahedron', label: 'Rhombicosidodecahedron' },
      { id: 'truncated-icosidodecahedron', label: 'Truncated Icosidodecahedron' },
      { id: 'snub-dodecahedron', label: 'Snub Dodecahedron' },
    ],
  },
  {
    label: 'Johnson solids',
    options: [
      { id: 'square-pyramid', label: 'Square Pyramid' },
      { id: 'pentagonal-cupola', label: 'Pentagonal Cupola' },
      { id: 'gyrobifastigium', label: 'Gyrobifastigium' },
      { id: 'elongated-square-dipyramid', label: 'Elongated Square Dipyramid' },
    ],
  },
  {
    label: 'Lattices & tilings',
    options: [
      { id: 'triangular-prism-lattice', label: 'Triangular prism lattice' },
      { id: 'octet-truss', label: 'Octet truss' },
      { id: 'diamond-cubic', label: 'Diamond cubic' },
      { id: 'kagome-lattice', label: 'Kagome lattice' },
    ],
  },
  {
    label: 'Geodesic',
    options: [
      { id: 'geodesic-sphere', label: 'Geodesic sphere' },
      { id: 'fullerene-c60', label: 'Fullerene C60 (Buckminsterfullerene)' },
    ],
  },
]

const DEFAULT_RADIUS = 1.5

/**
 * Returns a THREE.BufferGeometry for the given shape id, or null for freeform nodes mode.
 * Used to build wireframe (edge) representation.
 */
export function getGeometryForShape(shapeId) {
  if (!shapeId || shapeId === SHAPE_ID_CYLINDERS) return null

  const r = DEFAULT_RADIUS

  switch (shapeId) {
    case 'tetrahedron':
      return new THREE.TetrahedronGeometry(r)
    case 'cube':
      return new THREE.BoxGeometry(r * 1.15, r * 1.15, r * 1.15)
    case 'octahedron':
      return new THREE.OctahedronGeometry(r)
    case 'dodecahedron':
      return new THREE.DodecahedronGeometry(r)
    case 'icosahedron':
      return new THREE.IcosahedronGeometry(r)

    case 'cuboctahedron': {
      const s = r / Math.sqrt(2)
      const pts = [
        new THREE.Vector3(0, s, s), new THREE.Vector3(0, s, -s), new THREE.Vector3(0, -s, s), new THREE.Vector3(0, -s, -s),
        new THREE.Vector3(s, 0, s), new THREE.Vector3(s, 0, -s), new THREE.Vector3(-s, 0, s), new THREE.Vector3(-s, 0, -s),
        new THREE.Vector3(s, s, 0), new THREE.Vector3(s, -s, 0), new THREE.Vector3(-s, s, 0), new THREE.Vector3(-s, -s, 0),
      ]
      return new ConvexGeometry(pts)
    }

    case 'truncated-icosahedron':
      return new THREE.IcosahedronGeometry(r, 1) // geodesic 1 is close to truncated look; proper C60 would need exact vertices

    case 'geodesic-sphere':
      return new THREE.IcosahedronGeometry(r, 2)
    case 'fullerene-c60':
      return new THREE.IcosahedronGeometry(r, 1)

    case 'truncated-tetrahedron':
    case 'truncated-cube':
    case 'truncated-octahedron':
    case 'rhombicuboctahedron':
    case 'truncated-cuboctahedron':
    case 'snub-cube':
    case 'icosidodecahedron':
    case 'truncated-dodecahedron':
    case 'rhombicosidodecahedron':
    case 'truncated-icosidodecahedron':
    case 'snub-dodecahedron':
      return new THREE.IcosahedronGeometry(r) // placeholder

    case 'square-pyramid':
      return createSquarePyramidGeometry(r)
    case 'pentagonal-cupola':
    case 'gyrobifastigium':
    case 'elongated-square-dipyramid':
      return new THREE.OctahedronGeometry(r) // placeholder

    case 'triangular-prism-lattice':
    case 'octet-truss':
    case 'diamond-cubic':
    case 'kagome-lattice':
      return new THREE.IcosahedronGeometry(r) // placeholder for lattice

    default:
      return new THREE.IcosahedronGeometry(r)
  }
}

function createSquarePyramidGeometry(size) {
  const h = size
  const s = size
  const geometry = new THREE.BufferGeometry()
  const vertices = new Float32Array([
    0, h, 0,
    -s, -h, -s, s, -h, -s, s, -h, s, -s, -h, s,
  ])
  const indices = [
    0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 1,
    1, 2, 3, 1, 3, 4,
  ]
  geometry.setAttribute('position', new THREE.BufferAttribute(vertices, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}
