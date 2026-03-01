import { useRef, useMemo, useEffect } from 'react'
import { useThree, useFrame } from '@react-three/fiber'
import { ArcballControls } from 'three-stdlib'
import * as THREE from 'three'

const DEG2RAD = Math.PI / 180

/**
 * Project rotation onto enabled world axes so drag direction is preserved
 * but rotation is constrained to those axes (e.g. drag near X ring → rotate around X).
 */
function projectRotationOntoAxes(quat, enabledAxes) {
  if (!enabledAxes || enabledAxes.length === 3) return quat.clone()
  const axis = new THREE.Vector3()
  const angle = 2 * Math.acos(Math.min(1, Math.abs(quat.w)))
  if (angle < 1e-6) return new THREE.Quaternion().identity()
  axis.set(quat.x, quat.y, quat.z).divideScalar(Math.sin(angle / 2))
  const projected = new THREE.Vector3(0, 0, 0)
  if (enabledAxes.includes('X')) projected.x = axis.x
  if (enabledAxes.includes('Y')) projected.y = axis.y
  if (enabledAxes.includes('Z')) projected.z = axis.z
  const len = projected.length()
  if (len < 1e-6) return new THREE.Quaternion().identity()
  projected.normalize()
  return new THREE.Quaternion().setFromAxisAngle(projected, angle)
}

/**
 * Clamp euler angles (radians) per axis to [min, max] and optionally snap to step.
 */
function clampEuler(euler, minDeg, maxDeg, enabledAxes, snapDeg, initialEuler) {
  const axes = ['x', 'y', 'z']
  for (let i = 0; i < 3; i++) {
    const axis = axes[i]
    const axisKey = ['X', 'Y', 'Z'][i]
    if (enabledAxes && !enabledAxes.includes(axisKey) && initialEuler) {
      euler[axis] = initialEuler[axis]
      continue
    }
    let rad = euler[axis]
    const minR = (minDeg[i] ?? -Infinity) * DEG2RAD
    const maxR = (maxDeg[i] ?? Infinity) * DEG2RAD
    rad = Math.max(minR, Math.min(maxR, rad))
    if (snapDeg != null && snapDeg > 0) {
      const step = snapDeg * DEG2RAD
      rad = Math.round(rad / step) * step
    }
    euler[axis] = rad
  }
}

/**
 * Arcball that rotates a scene object (camera stays fixed) with optional
 * axis constraints, limits, and snap.
 *
 * Props:
 *   target, object, onObjectChange - same as before
 *   enabledAxes - ['X','Y','Z'] axes that can rotate (e.g. ['Y'] for turntable only)
 *   rotationLimits - { min: [x,y,z] deg, max: [x,y,z] deg } per-axis bounds
 *   sensitivity - 0..2, rotation multiplier (default 1)
 *   snapDeg - snap rotation to this many degrees (e.g. 15), or null for free
 */
export function ArcballWithGizmo({
  target = [0, 0, 0],
  object = null,
  onObjectChange,
  enabledAxes = ['X', 'Y', 'Z'],
  rotationLimits = null,
  sensitivity = 1,
  snapDeg = null,
  ...restProps
}) {
  const { camera, scene, gl } = useThree()
  const cameraClone = useRef(null)
  const initialObjectQuat = useRef(new THREE.Quaternion())
  const initialObjectEuler = useRef(new THREE.Euler(0, 0, 0, 'XYZ'))
  const initialCloneQuat = useRef(new THREE.Quaternion())
  const isInitialized = useRef(false)
  const isDragging = useRef(false)

  const minDeg = useMemo(
    () =>
      rotationLimits?.min ?? [
        -Infinity,
        -Infinity,
        -Infinity,
      ],
    [rotationLimits]
  )
  const maxDeg = useMemo(
    () =>
      rotationLimits?.max ?? [Infinity, Infinity, Infinity],
    [rotationLimits]
  )

  const controls = useMemo(() => {
    if (object) {
      const clone = new THREE.PerspectiveCamera(
        camera.fov,
        camera.aspect,
        camera.near,
        camera.far
      )
      clone.position.copy(camera.position)
      clone.quaternion.copy(camera.quaternion)
      clone.zoom = camera.zoom
      cameraClone.current = clone
      return new ArcballControls(clone, gl.domElement, scene)
    }
    return new ArcballControls(camera, gl.domElement, scene)
  }, [object, camera, scene, gl.domElement])

  useEffect(() => {
    controls.target.set(target[0], target[1], target[2])
    if (object && cameraClone.current) {
      cameraClone.current.position.copy(camera.position)
      cameraClone.current.quaternion.copy(camera.quaternion)
      cameraClone.current.zoom = camera.zoom
      cameraClone.current.updateProjectionMatrix()
      initialCloneQuat.current.copy(cameraClone.current.quaternion)
      initialObjectQuat.current.copy(object.quaternion)
      initialObjectEuler.current.setFromQuaternion(object.quaternion)
      isInitialized.current = true
    }
  }, [controls, target, object, camera])

  useEffect(() => {
    controls.setGizmosVisible(true)
    controls.connect(gl.domElement)
    return () => {
      controls.dispose()
    }
  }, [controls, gl.domElement])

  useEffect(() => {
    if (!object || !cameraClone.current) return
    const onStart = () => {
      isDragging.current = true
      initialCloneQuat.current.copy(cameraClone.current.quaternion)
      initialObjectQuat.current.copy(object.quaternion)
      initialObjectEuler.current.setFromQuaternion(object.quaternion)
    }
    const onEnd = () => {
      isDragging.current = false
      initialCloneQuat.current.copy(cameraClone.current.quaternion)
      initialObjectQuat.current.copy(object.quaternion)
      initialObjectEuler.current.setFromQuaternion(object.quaternion)
    }
    controls.addEventListener('start', onStart)
    controls.addEventListener('end', onEnd)
    return () => {
      controls.removeEventListener('start', onStart)
      controls.removeEventListener('end', onEnd)
    }
  }, [controls, object])

  const tempQuat = useRef(new THREE.Quaternion())
  const tempEuler = useRef(new THREE.Euler(0, 0, 0, 'XYZ'))
  const tempAxis = useRef(new THREE.Vector3())

  useFrame(() => {
    if (!controls.enabled) return
    controls.update()
    if (object && cameraClone.current && isInitialized.current && isDragging.current) {
      // ArcballControls applies -angle to the camera, so clone rotation is opposite to drag.
      // Invert so the object rotates in the same direction as the drag.
      let delta = new THREE.Quaternion()
        .copy(initialCloneQuat.current)
        .invert()
        .multiply(cameraClone.current.quaternion)
        .invert()

      // Project onto enabled axes so dragging an axis ring rotates around that axis
      delta = projectRotationOntoAxes(delta, enabledAxes)

      if (sensitivity !== 1 && sensitivity > 0) {
        const angle = 2 * Math.acos(Math.min(1, Math.abs(delta.w)))
        if (angle > 1e-6) {
          const axis = tempAxis.current.set(delta.x, delta.y, delta.z).divideScalar(Math.sin(angle / 2))
          delta = new THREE.Quaternion().setFromAxisAngle(axis, angle * sensitivity)
        }
      }

      let q = tempQuat.current.copy(initialObjectQuat.current).premultiply(delta)

      const hasLimitsOrSnap = rotationLimits != null || (snapDeg != null && snapDeg > 0)
      if (hasLimitsOrSnap) {
        const euler = tempEuler.current.setFromQuaternion(q)
        clampEuler(
          euler,
          minDeg,
          maxDeg,
          enabledAxes,
          snapDeg,
          initialObjectEuler.current
        )
        q.setFromEuler(euler)
      }
      object.quaternion.copy(q)
      onObjectChange?.()
    }
  }, -1)

  return <primitive object={controls} {...restProps} />
}
