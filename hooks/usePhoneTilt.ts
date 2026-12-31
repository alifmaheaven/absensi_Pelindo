import { useState, useEffect, useRef } from "react";
import { Accelerometer } from "expo-sensors";
import {
  analyzePhoneTilt,
  type PhoneTiltAnalysis,
} from "@/utils/device-sensors";

export interface UsePhoneTiltOptions {
  /** Only listen to accelerometer when enabled (e.g. while camera modal is open) */
  enabled?: boolean;
  /** Update interval in milliseconds (default: 200ms for smooth UI without battery drain) */
  updateIntervalMs?: number;
}

const DEFAULT_FALLBACK_ANALYSIS: PhoneTiltAnalysis = {
  pitchAngle: 90,
  rollAngle: 0,
  orientation: "portrait_upright",
  isUpright: true,
  statusMessage: "Mode Kompatibilitas (Sensor tidak tersedia)",
};

export function usePhoneTilt({
  enabled = true,
  updateIntervalMs = 200,
}: UsePhoneTiltOptions = {}) {
  const [isAvailable, setIsAvailable] = useState<boolean | null>(null);
  const [analysis, setAnalysis] = useState<PhoneTiltAnalysis>({
    pitchAngle: 0,
    rollAngle: 0,
    orientation: "flat",
    isUpright: false,
    statusMessage: "Mengukur posisi ponsel...",
  });

  const subscriptionRef = useRef<ReturnType<typeof Accelerometer.addListener> | null>(null);

  useEffect(() => {
    let isMounted = true;

    if (!enabled) {
      if (subscriptionRef.current) {
        subscriptionRef.current.remove();
        subscriptionRef.current = null;
      }
      return;
    }

    const startListening = async () => {
      try {
        const available = await Accelerometer.isAvailableAsync();
        if (!isMounted) return;

        setIsAvailable(available);

        if (!available) {
          // Fail-soft: if sensor is not supported on this device, allow attendance to proceed
          setAnalysis(DEFAULT_FALLBACK_ANALYSIS);
          return;
        }

        Accelerometer.setUpdateInterval(updateIntervalMs);

        subscriptionRef.current = Accelerometer.addListener((measurement) => {
          if (!isMounted) return;
          const result = analyzePhoneTilt(measurement);
          setAnalysis(result);
        });
      } catch (err) {
        if (__DEV__) console.warn("[usePhoneTilt] Accelerometer failed, using fail-soft:", err);
        if (isMounted) {
          setIsAvailable(false);
          setAnalysis(DEFAULT_FALLBACK_ANALYSIS);
        }
      }
    };

    startListening();

    return () => {
      isMounted = false;
      if (subscriptionRef.current) {
        subscriptionRef.current.remove();
        subscriptionRef.current = null;
      }
    };
  }, [enabled, updateIntervalMs]);

  return {
    isAvailable,
    analysis,
    isUpright: analysis.isUpright,
    pitchAngle: analysis.pitchAngle,
    rollAngle: analysis.rollAngle,
    statusMessage: analysis.statusMessage,
  };
}
