/**
 * Deterministic stepped voxel terrain height (blocks in world space).
 * Keeps center (0, 0) flat at y = 0 so the observer spawns on solid ground.
 */
export function getGroundHeightAt(wx: number, wz: number): number {
  const r = Math.hypot(wx, wz);
  if (r < 7.5) return 0;

  const wave =
    Math.sin(wx * 0.14) * Math.cos(wz * 0.14) * 1.4 +
    Math.sin((wx + wz) * 0.08) * 1.1;

  // Outer perimeter cliffs rise naturally past 46 blocks
  const rim = r > 46 ? Math.min(7, (r - 46) * 0.42) : 0;
  return Math.max(-1, Math.round(wave + rim));
}
