/**
 * Pure helper functions for device accelerometer and orientation classification.
 * Used for attendance anti-spoofing (ensuring phone is held upright in portrait mode
 * during selfie capture, preventing photography of screens or photos on a table/desk).
 */

export interface AccelerometerData {
  x: number;
  y: number;
  z: number;
}

export type PhoneOrientation =
  | "portrait_upright"
  | "landscape"
  | "flat";

export interface PhoneTiltAnalysis {
  /** Pitch/elevation angle in degrees relative to the ground (0° = flat, 90° = vertical upright) */
  pitchAngle: number;
  /** Roll angle in degrees side-to-side (-90° to 90°) */
  rollAngle: number;
  /** Estimated physical orientation */
  orientation: PhoneOrientation;
  /** Whether the phone is held in an acceptable upright portrait position for a selfie */
  isUpright: boolean;
  /** Human-readable diagnosis message in Indonesian */
  statusMessage: string;
}

/** Minimum elevation angle (in degrees) to consider the phone upright (not lying flat on desk) */
export const MIN_UPRIGHT_PITCH_DEG = 45;

/**
 * Calculates elevation (pitch) and roll angles from accelerometer measurements.
 * Acceleration is in Gs (earth gravity ~ 1.0G).
 */
export function analyzePhoneTilt(data: AccelerometerData | null | undefined): PhoneTiltAnalysis {
  if (!data || typeof data.x !== "number" || typeof data.y !== "number" || typeof data.z !== "number") {
    return {
      pitchAngle: 0,
      rollAngle: 0,
      orientation: "flat",
      isUpright: false,
      statusMessage: "Sensor akselerometer tidak terbaca",
    };
  }

  const { x, y, z } = data;
  const magnitude = Math.sqrt(x * x + y * y + z * z);

  // If phone is in free fall or sensor error
  if (magnitude < 0.1) {
    return {
      pitchAngle: 0,
      rollAngle: 0,
      orientation: "flat",
      isUpright: false,
      statusMessage: "Sensor tidak stabil",
    };
  }

  // Pitch: angle between Y axis and horizontal plane (0° = horizontal/flat, 90° = vertical).
  // Memakai |y| agar konvensi tanda sumbu Y Android (+1g saat tegak) maupun
  // iOS (-1g saat tegak) sama-sama menghasilkan sudut tegak yang benar.
  const absY = Math.abs(y);
  const planarXZ = Math.sqrt(x * x + z * z);
  const pitchRad = Math.atan2(absY, planarXZ);
  const pitchAngle = Math.round((pitchRad * 180) / Math.PI);

  // Roll: tilt side to side
  const rollRad = Math.atan2(x, Math.sqrt(y * y + z * z));
  const rollAngle = Math.round((rollRad * 180) / Math.PI);

  // Screen elevation from horizontal (0° when flat on table, 90° when standing upright)
  const clampedNormalizedZ = Math.min(1, Math.max(-1, Math.abs(z) / magnitude));
  const screenElevationAngle = Math.round(Math.acos(clampedNormalizedZ) * (180 / Math.PI));

  // Orientation classification
  let orientation: PhoneOrientation;
  if (screenElevationAngle < 25) {
    orientation = "flat";
  } else if (Math.abs(x) > Math.abs(y) * 1.3) {
    orientation = "landscape";
  } else {
    // Tanda sumbu Y berbeda antara Android dan iOS; keduanya adalah portrait
    // vertikal yang valid. Yang ditolak hanya flat/horizontal dan landscape.
    orientation = "portrait_upright";
  }

  // To be valid for attendance:
  // 1. Must be in portrait upright orientation
  // 2. Pitch angle must be >= MIN_UPRIGHT_PITCH_DEG (45°)
  // 3. Roll angle should not be excessively tilted sideways (< 35°)
  const isPortraitNormal = orientation === "portrait_upright";
  const hasSufficientElevation = pitchAngle >= MIN_UPRIGHT_PITCH_DEG;
  const isMinimalRoll = Math.abs(rollAngle) <= 35;

  const isUpright = isPortraitNormal && hasSufficientElevation && isMinimalRoll;

  let statusMessage: string;
  if (isUpright) {
    statusMessage = `Posisi siap (${pitchAngle}° tegak)`;
  } else if (orientation === "landscape") {
    statusMessage = "Posisikan ponsel dalam mode tegak (portrait)";
  } else if (orientation === "flat" || pitchAngle < MIN_UPRIGHT_PITCH_DEG) {
    statusMessage = "Posisikan ponsel tegak sejajar wajah Anda";
  } else {
    statusMessage = "Luruskan posisi ponsel menghadap wajah";
  }

  return {
    pitchAngle,
    rollAngle,
    orientation,
    isUpright,
    statusMessage,
  };
}
