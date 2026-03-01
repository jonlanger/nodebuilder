import { useRef, useEffect, useMemo } from 'react'
import { useThree, useFrame } from '@react-three/fiber'
import * as THREE from 'three'

const AXIS_COLORS = { X: 0xff4444, Y: 0x44ff44, Z: 0x4444ff }
const ROTATION_SPEED = 20

function makeHandle(type, axis, color) {
  const mesh =
    type === 'translate'
      ? new THREE.Mesh(
          new THREE.CylinderGeometry(0, 0.08, 0.35, 8, 1, false),
          new THREE.MeshBasicMaterial({
            color,
            depthTest: true,
            depthWrite: false,
            transparent: true,
            opacity: 0.9,
            side: THREE.DoubleSide,
            fog: false,
          })
        )
      : new THREE.Mesh(
          new THREE.TorusGeometry(0.5, 0.06, 8, 24),
          new THREE.MeshBasicMaterial({
            color,
            depthTest: true,
            depthWrite: false,
            transparent: true,
            opacity: 0.9,
            side: THREE.DoubleSide,
            fog: false,
          })
        )
  mesh.userData = { type, axis }
  mesh.name = `${type}-${axis}`
  return mesh
}

function buildGumballGroup() {
  const group = new THREE.Group()
  const axes = ['X', 'Y', 'Z']

  axes.forEach((axis) => {
    const arrow = makeHandle('translate', axis, AXIS_COLORS[axis])
    if (axis === 'X') {
      arrow.rotation.z = -Math.PI / 2
      arrow.position.set(0.4, 0, 0)
    } else if (axis === 'Y') {
      arrow.position.set(0, 0.4, 0)
    } else {
      arrow.rotation.x = Math.PI / 2
      arrow.position.set(0, 0, 0.4)
    }
    group.add(arrow)
  })

  axes.forEach((axis) => {
    const ring = makeHandle('rotate', axis, AXIS_COLORS[axis])
    if (axis === 'X') {
      ring.rotation.y = Math.PI / 2
    } else if (axis === 'Z') {
      ring.rotation.x = Math.PI / 2
    }
    group.add(ring)
  })

  return group
}

function getPointer(event, domElement) {
  const pointer = event.changedTouches?.[0] ?? event
  const rect = domElement.getBoundingClientRect()
  return {
    x: ((pointer.clientX - rect.left) / rect.width) * 2 - 1,
    y: (-(pointer.clientY - rect.top) / rect.height) * 2 + 1,
    button: event.button,
  }
}

export function UnifiedGumball({ object, space = 'local', onObjectChange, enabled = true }) {
  const { camera, gl } = useThree()
  const raycaster = useMemo(() => new THREE.Raycaster(), [])
  const pointer = useMemo(() => new THREE.Vector2(), [])
  const plane = useMemo(() => new THREE.Plane(), [])
  const planeIntersect = useMemo(() => new THREE.Vector3(), [])
  const dragState = useRef({
    active: false,
    type: null,
    axis: null,
    positionStart: new THREE.Vector3(),
    quaternionStart: new THREE.Quaternion(),
    worldPositionStart: new THREE.Vector3(),
    worldQuaternionStart: new THREE.Quaternion(),
    pointStart: new THREE.Vector3(),
    parent: null,
    parentMatrixInverse: new THREE.Matrix4(),
  })
  const tempVec = useMemo(() => new THREE.Vector3(), [])
  const tempQuat = useMemo(() => new THREE.Quaternion(), [])
  const tempAxis = useMemo(() => new THREE.Vector3(), [])
  const tempNormal = useMemo(() => new THREE.Vector3(), [])

  const handles = useRef(null)
  if (!handles.current) handles.current = buildGumballGroup()

  const gumballGroup = handles.current
  useFrame(() => {
    if (!object || !gumballGroup) return
    object.getWorldPosition(tempVec)
    gumballGroup.position.copy(tempVec)
    object.getWorldQuaternion(tempQuat)
    gumballGroup.quaternion.copy(space === 'local' ? tempQuat : tempQuat.identity())
    const dist = camera.position.distanceTo(tempVec)
    const factor = dist * Math.min(1.9 * Math.tan((Math.PI * camera.fov) / 360), 7) / 7
    gumballGroup.scale.setScalar(factor)
    gumballGroup.visible = enabled
  }, -1)

  useEffect(() => {
    if (!object || !gl.domElement) return
    const dom = gl.domElement

    const onPointerDown = (event) => {
      if (!enabled || event.button !== 0) return
      const p = getPointer(event, dom)
      pointer.set(p.x, p.y)
      raycaster.setFromCamera(pointer, camera)
      const hits = raycaster.intersectObjects(handles.current.children, true)
      if (hits.length === 0) return
      const hit = hits[0]
      const { type, axis } = hit.object.userData
      if (!type || !axis) return

      const d = dragState.current
      d.active = true
      d.type = type
      d.axis = axis
      object.getWorldPosition(d.worldPositionStart)
      object.getWorldQuaternion(d.worldQuaternionStart)
      d.positionStart.copy(object.position)
      d.quaternionStart.copy(object.quaternion)
      d.parent = object.parent
      if (d.parent) d.parent.updateMatrixWorld(), d.parentMatrixInverse.copy(d.parent.matrixWorld).invert()

      tempAxis.set(axis === 'X' ? 1 : 0, axis === 'Y' ? 1 : 0, axis === 'Z' ? 1 : 0)
      if (space === 'local') tempAxis.applyQuaternion(d.worldQuaternionStart)
      const eye = tempVec.copy(camera.position).sub(d.worldPositionStart).normalize()
      plane.setFromNormalAndCoplanarPoint(tempNormal.crossVectors(tempAxis, eye).normalize(), d.worldPositionStart)
      raycaster.ray.intersectPlane(plane, d.pointStart)

      dom.style.touchAction = 'none'
      dom.ownerDocument.addEventListener('pointermove', onPointerMove)
      dom.ownerDocument.addEventListener('pointerup', onPointerUp)
    }

    const onPointerMove = (event) => {
      const d = dragState.current
      if (!d.active || !d.axis) return
      pointer.set(getPointer(event, dom).x, getPointer(event, dom).y)
      raycaster.setFromCamera(pointer, camera)
      if (!raycaster.ray.intersectPlane(plane, planeIntersect)) return

      tempAxis.set(d.axis === 'X' ? 1 : 0, d.axis === 'Y' ? 1 : 0, d.axis === 'Z' ? 1 : 0)
      if (space === 'local') tempAxis.applyQuaternion(d.worldQuaternionStart)

      if (d.type === 'translate') {
        const delta = planeIntersect.clone().sub(d.pointStart)
        const amount = delta.dot(tempAxis)
        tempVec.copy(d.worldPositionStart).addScaledVector(tempAxis, amount)
        if (d.parent) object.position.copy(tempVec.applyMatrix4(d.parentMatrixInverse))
        else object.position.copy(tempVec)
      } else {
        const eye = tempVec.copy(camera.position).sub(d.worldPositionStart).normalize()
        const ROT = ROTATION_SPEED / d.worldPositionStart.distanceTo(camera.position)
        const axisWorld = tempAxis.clone()
        const tangent = tempNormal.crossVectors(axisWorld, eye).normalize()
        const delta = planeIntersect.clone().sub(d.pointStart)
        const angle = delta.dot(tangent) * ROT
        tempQuat.setFromAxisAngle(axisWorld, angle)
        object.quaternion.copy(d.quaternionStart).multiply(tempQuat).normalize()
      }
      onObjectChange?.()
    }

    const onPointerUp = () => {
      const d = dragState.current
      d.active = false
      d.type = null
      d.axis = null
      dom.style.touchAction = ''
      dom.ownerDocument.removeEventListener('pointermove', onPointerMove)
      dom.ownerDocument.removeEventListener('pointerup', onPointerUp)
    }

    dom.addEventListener('pointerdown', onPointerDown)
    return () => {
      dom.removeEventListener('pointerdown', onPointerDown)
      dom.ownerDocument.removeEventListener('pointermove', onPointerMove)
      dom.ownerDocument.removeEventListener('pointerup', onPointerUp)
    }
  }, [object, camera, gl.domElement, space, enabled, onObjectChange])

  if (!object) return null
  return <primitive object={handles.current} />
}
