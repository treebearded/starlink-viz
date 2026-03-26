'use client';

import { useRef, useCallback, useEffect } from 'react';
import { useThree, useFrame } from '@react-three/fiber';
import { Stars, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { useAppStore } from '@/stores/app-store';
import {
  maritimeDemoFollowRef,
  maritimeCameraSuppressUntilMs,
  suppressMaritimeCameraFollow,
} from '@/lib/demo/maritime-follow-ref';
import { getDishPosition } from './DishMarker';

const FOCUS_DISTANCE = 1.5; // Max zoom (matches OrbitControls minDistance)
const MIN_CAMERA_RADIUS = 1.02;
/** Min distance from world origin so camera–target distance stays ≥ OrbitControls minDistance (1.5) when target is on the globe (~r=1). */
const MARITIME_FOLLOW_CAM_DIST_MIN = 2.65;

const _demoFollowLerp = new THREE.Vector3();
const _originTarget = new THREE.Vector3(0, 0, 0);
const _followRadial = new THREE.Vector3();
const _idealCamPos = new THREE.Vector3();

export default function SceneSetup() {
  const { camera, gl } = useThree();
  const orbitRef = useRef<OrbitControlsImpl>(null);
  const raycaster = useRef(new THREE.Raycaster());
  const mouse = useRef(new THREE.Vector2());
  const targetLookAt = useRef<THREE.Vector3 | null>(null);
  const targetCamPos = useRef<THREE.Vector3 | null>(null);
  const currentLookAt = useRef(new THREE.Vector3(0, 0, 0));
  const animProgress = useRef(1); // 1 = done
  const prevHadMaritimeFollow = useRef(false);
  const recenterOrbitUntilMs = useRef(0);

  const autoRotate = useAppStore((s) => s.autoRotate);
  const focusDishRequested = useAppStore((s) => s.focusDishRequested);

  // Focus on Kongsberg when requested
  useEffect(() => {
    if (focusDishRequested === 0) return;
    const dishPos = getDishPosition();
    const dir = dishPos.clone().normalize();
    targetCamPos.current = dir.clone().multiplyScalar(FOCUS_DISTANCE);
    targetLookAt.current = new THREE.Vector3(0, 0, 0);
    animProgress.current = 0;
  }, [focusDishRequested]);

  const handleDoubleClick = useCallback(
    (e: MouseEvent) => {
      const rect = gl.domElement.getBoundingClientRect();
      mouse.current.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.current.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.current.setFromCamera(mouse.current, camera);

      const globeSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 1);
      const hitPoint = new THREE.Vector3();
      const ray = raycaster.current.ray;

      if (ray.intersectSphere(globeSphere, hitPoint)) {
        suppressMaritimeCameraFollow(120_000);
        const dir = hitPoint.clone().normalize();
        targetCamPos.current = dir.multiplyScalar(camera.position.length());
        targetLookAt.current = new THREE.Vector3(0, 0, 0);
        animProgress.current = 0;
      }
    },
    [camera, gl]
  );

  useEffect(() => {
    const canvas = gl.domElement;
    canvas.addEventListener('dblclick', handleDoubleClick);
    return () => {
      canvas.removeEventListener('dblclick', handleDoubleClick);
    };
  }, [gl, handleDoubleClick]);

  useFrame((_state, delta) => {
    const oc = orbitRef.current;
    if (oc) {
      const userAuto = useAppStore.getState().autoRotate;
      const follow = maritimeDemoFollowRef.current;
      const followSuppressed = Date.now() < maritimeCameraSuppressUntilMs.current;

      const hadFollow = !!follow;
      if (prevHadMaritimeFollow.current && !hadFollow && !followSuppressed) {
        recenterOrbitUntilMs.current = Date.now() + 4500;
      }
      prevHadMaritimeFollow.current = hadFollow;

      const recenterActive =
        !follow && !followSuppressed && Date.now() < recenterOrbitUntilMs.current;

      if (follow && !followSuppressed) {
        _demoFollowLerp.set(follow.x, follow.y, follow.z);
        oc.target.lerp(_demoFollowLerp, 1 - Math.exp(-delta * 2.2));
        oc.update();

        // Orbit the globe toward the vessel hemisphere: move camera onto the same
        // side of Earth as the follow point (target alone leaves the cam on the far side).
        _followRadial.copy(oc.target);
        if (_followRadial.lengthSq() < 1e-10) {
          _followRadial.set(0, 1, 0);
        } else {
          _followRadial.normalize();
        }
        const orbitRadius = THREE.MathUtils.clamp(
          Math.max(camera.position.length(), MARITIME_FOLLOW_CAM_DIST_MIN),
          MARITIME_FOLLOW_CAM_DIST_MIN,
          5
        );
        _idealCamPos.copy(_followRadial).multiplyScalar(orbitRadius);
        camera.position.lerp(_idealCamPos, 1 - Math.exp(-delta * 1.35));
        oc.update();

        // Slow orbit around the planet while following so the scene keeps rotating.
        oc.autoRotate = true;
        oc.autoRotateSpeed = 0.28;
      } else if (recenterActive) {
        oc.target.lerp(_originTarget, 1 - Math.exp(-delta * 1.6));
        oc.update();
        oc.autoRotate = userAuto;
      } else {
        oc.autoRotate = userAuto;
      }
    }

    if (targetCamPos.current && animProgress.current < 1) {
      animProgress.current = Math.min(1, animProgress.current + delta * 2);
      const t = animProgress.current;
      // Smooth ease-out
      const ease = 1 - Math.pow(1 - t, 3);

      camera.position.lerp(targetCamPos.current, ease);
      camera.lookAt(0, 0, 0);

      if (animProgress.current >= 1) {
        targetCamPos.current = null;
        targetLookAt.current = null;
      }
    }

    // Hard clamp to keep camera outside the globe, even when orbit target
    // has moved off-center due to follow behavior.
    if (camera.position.length() < MIN_CAMERA_RADIUS) {
      camera.position.setLength(MIN_CAMERA_RADIUS);
      orbitRef.current?.update();
    }
  });

  return (
    <>
      <OrbitControls
        ref={orbitRef}
        enableDamping
        dampingFactor={0.05}
        minDistance={1.5}
        maxDistance={5}
        enablePan={false}
        autoRotate={autoRotate}
        autoRotateSpeed={0.3}
      />

      <Stars
        radius={100}
        depth={50}
        count={5000}
        factor={4}
        saturation={0}
        fade
        speed={0.5}
      />
    </>
  );
}
