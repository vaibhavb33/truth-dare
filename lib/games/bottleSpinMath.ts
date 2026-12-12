export type TruthOrDarePointerStyle = 'bottle' | 'arrow';

/**
 * Normalizes a degree angle onto the canonical [0, 360) interval.
 */
export function normalizeDegrees(angleDeg: number): number {
  return ((angleDeg % 360) + 360) % 360;
}

export interface RadialSeatPosition {
  index: number;
  angleDeg: number;
  xPercent: number;
  yPercent: number;
  radiusPercent: number;
}

export interface PointerSpinResult {
  targetIndex: number;
  startRotation: number;
  targetRotation: number;
  seatAngleDeg: number;
}

/**
 * Returns optimal radial seat radius percentage for 2-12 players so avatars
 * stay inside the responsive stage without clipping or crowding.
 */
export function getSeatRingRadiusPercent(playerCount: number): number {
  if (playerCount <= 4) return 37.5;
  if (playerCount <= 8) return 39.0;
  return 41.0;
}

/**
 * Computes clockwise top-0 angle and (x%, y%) coordinates for every player
 * seated evenly around the circular tabletop.
 *
 * Angle convention: 0 deg points straight UP (12 o'clock) to match SVG Bottle neck
 * and SVG Arrow tip orientation.
 */
export function computeRadialSeatPositions(playerCount: number): RadialSeatPosition[] {
  const safeCount = Math.max(1, Math.floor(playerCount));
  const radiusPercent = getSeatRingRadiusPercent(safeCount);

  return Array.from({ length: safeCount }, (_, index) => {
    const angleDeg = (index * 360) / safeCount;
    const radians = ((angleDeg - 90) * Math.PI) / 180;
    const xPercent = Number((50 + radiusPercent * Math.cos(radians)).toFixed(3));
    const yPercent = Number((50 + radiusPercent * Math.sin(radians)).toFixed(3));

    return {
      index,
      angleDeg,
      xPercent,
      yPercent,
      radiusPercent,
    };
  });
}

/**
 * Selects the next player index randomly while avoiding immediate consecutive
 * repeats whenever 3+ players are seated.
 */
export function selectNextPointerWinner(
  playerCount: number,
  lastWinnerIndex: number | null,
  randomFn: () => number = Math.random
): number {
  if (playerCount <= 1) return 0;

  if (playerCount === 2) {
    // Allow fair alternation or random pick when only 2 players play
    if (lastWinnerIndex === null) {
      return Math.floor(randomFn() * 2);
    }
    // 75% alternate, 25% surprise back-to-back keeps 2-player play dynamic
    return randomFn() < 0.75 ? (lastWinnerIndex === 0 ? 1 : 0) : lastWinnerIndex;
  }

  const candidates: number[] = [];
  for (let i = 0; i < playerCount; i++) {
    if (i !== lastWinnerIndex) candidates.push(i);
  }
  const pickedOffset = Math.min(candidates.length - 1, Math.floor(randomFn() * candidates.length));
  return candidates[pickedOffset] ?? 0;
}

/**
 * Computes the monotonic clockwise target rotation in degrees so the center pointer
 * (Bottle neck or Arrow tip) lands squarely on the chosen seat.
 */
export function computePointerSpinTarget(params: {
  currentRotation: number;
  targetIndex: number;
  playerCount: number;
  randomFn?: () => number;
  minFullSpins?: number;
  maxExtraSpins?: number;
}): PointerSpinResult {
  const {
    currentRotation,
    targetIndex,
    playerCount,
    randomFn = Math.random,
    minFullSpins = 5,
    maxExtraSpins = 2,
  } = params;

  const safeCount = Math.max(1, Math.floor(playerCount));
  const clampedIndex = ((targetIndex % safeCount) + safeCount) % safeCount;
  const seatAngleDeg = (clampedIndex * 360) / safeCount;
  const sectorSpan = 360 / safeCount;

  // Gentle realistic settle wobble strictly inside the middle third of the seat sector
  const maxJitter = Math.min(8, sectorSpan * 0.14);
  const jitter = (randomFn() * 2 - 1) * maxJitter;
  const desiredNormalizedAngle = normalizeDegrees(seatAngleDeg + jitter);

  const currentNormalized = normalizeDegrees(currentRotation);
  const clockwiseDelta = normalizeDegrees(desiredNormalizedAngle - currentNormalized);
  const extraFullSpins = minFullSpins + Math.floor(randomFn() * (maxExtraSpins + 1));
  const targetRotation = currentRotation + extraFullSpins * 360 + clockwiseDelta;

  return {
    targetIndex: clampedIndex,
    startRotation: currentRotation,
    targetRotation,
    seatAngleDeg,
  };
}

/**
 * Resolves which player seat angle is closest to a given clockwise pointer rotation.
 * Used for verification and visual highlighting.
 */
export function getSeatIndexForRotation(rotationDeg: number, playerCount: number): number {
  const safeCount = Math.max(1, Math.floor(playerCount));
  const norm = normalizeDegrees(rotationDeg);
  let bestIdx = 0;
  let bestDiff = 360;

  for (let i = 0; i < safeCount; i++) {
    const seatAngle = (i * 360) / safeCount;
    const rawDiff = Math.abs(norm - seatAngle);
    const angularDiff = Math.min(rawDiff, 360 - rawDiff);
    if (angularDiff < bestDiff) {
      bestDiff = angularDiff;
      bestIdx = i;
    }
  }

  return bestIdx;
}
