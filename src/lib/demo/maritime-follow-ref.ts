/** Updated every frame by maritime layer; read in SceneSetup useFrame (no React re-renders). */
export const maritimeDemoFollowRef: { current: { x: number; y: number; z: number } | null } = {
  current: null,
};

/** After user double-clicks the globe, orbit target is not pulled toward detections until this time (real ms). */
export const maritimeCameraSuppressUntilMs = { current: 0 };

export function suppressMaritimeCameraFollow(durationMs = 90_000): void {
  maritimeCameraSuppressUntilMs.current = Date.now() + durationMs;
}
