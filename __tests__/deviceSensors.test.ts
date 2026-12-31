import {
  analyzePhoneTilt,
  MIN_UPRIGHT_PITCH_DEG,
  type AccelerometerData,
} from "@/utils/device-sensors";

describe("Device Sensors & Tilt Analysis", () => {
  it("handles null or undefined input safely", () => {
    const resNull = analyzePhoneTilt(null);
    expect(resNull.isUpright).toBe(false);
    expect(resNull.pitchAngle).toBe(0);
    expect(resNull.statusMessage).toContain("Sensor akselerometer tidak terbaca");

    const resUndefined = analyzePhoneTilt(undefined);
    expect(resUndefined.isUpright).toBe(false);
  });

  it("handles zero or invalid magnitude safely", () => {
    const res = analyzePhoneTilt({ x: 0, y: 0, z: 0 });
    expect(res.isUpright).toBe(false);
    expect(res.statusMessage).toContain("Sensor tidak stabil");
  });

  it("classifies flat phone on table correctly (screen facing up)", () => {
    // Flat on table: x=0, y=0, z=1.0
    const data: AccelerometerData = { x: 0.02, y: 0.01, z: 0.99 };
    const res = analyzePhoneTilt(data);

    expect(res.orientation).toBe("flat");
    expect(res.pitchAngle).toBeLessThan(20);
    expect(res.isUpright).toBe(false);
    expect(res.statusMessage).toBe("Posisikan ponsel tegak sejajar wajah Anda");
  });

  it("classifies perfectly vertical portrait phone as upright", () => {
    // Vertical portrait: x=0, y=-1.0, z=0
    const data: AccelerometerData = { x: 0.01, y: -0.99, z: 0.05 };
    const res = analyzePhoneTilt(data);

    expect(res.orientation).toBe("portrait_upright");
    expect(res.pitchAngle).toBeGreaterThanOrEqual(85);
    expect(res.isUpright).toBe(true);
    expect(res.statusMessage).toContain("Posisi siap");
  });

  it("classifies standard handheld selfie tilt (approx 70°) as upright", () => {
    // Tilted back ~70°: y=-0.94, z=0.34, x=0
    const data: AccelerometerData = { x: 0.05, y: -0.94, z: 0.34 };
    const res = analyzePhoneTilt(data);

    expect(res.orientation).toBe("portrait_upright");
    expect(res.pitchAngle).toBeGreaterThanOrEqual(MIN_UPRIGHT_PITCH_DEG);
    expect(res.isUpright).toBe(true);
  });

  it("rejects phone propped at low angle (30°) aimed at a desk", () => {
    // Propped on table aiming at laptop/paper: y=-0.5, z=0.86 (approx 30°)
    const data: AccelerometerData = { x: 0.05, y: -0.5, z: 0.86 };
    const res = analyzePhoneTilt(data);

    expect(res.pitchAngle).toBeLessThan(MIN_UPRIGHT_PITCH_DEG);
    expect(res.isUpright).toBe(false);
    expect(res.statusMessage).toBe("Posisikan ponsel tegak sejajar wajah Anda");
  });

  it("rejects phone held in landscape orientation", () => {
    // Held sideways: x=-0.95, y=-0.2, z=0.1
    const data: AccelerometerData = { x: -0.95, y: -0.2, z: 0.1 };
    const res = analyzePhoneTilt(data);

    expect(res.orientation).toBe("landscape");
    expect(res.isUpright).toBe(false);
    expect(res.statusMessage).toBe("Posisikan ponsel dalam mode tegak (portrait)");
  });

  it("accepts upright portrait for both Y-axis sign conventions (Android & iOS)", () => {
    const androidUpright = analyzePhoneTilt({ x: 0.05, y: 0.9, z: 0.2 });
    const iosUpright = analyzePhoneTilt({ x: 0.05, y: -0.9, z: 0.2 });

    for (const res of [androidUpright, iosUpright]) {
      expect(res.orientation).toBe("portrait_upright");
      expect(res.isUpright).toBe(true);
      expect(res.statusMessage).toContain("Posisi siap");
    }
  });

  it("rejects excessive roll tilt (tilted too much to the side)", () => {
    // Tilted 45° to the side while holding up
    const data: AccelerometerData = { x: 0.7, y: -0.7, z: 0.1 };
    const res = analyzePhoneTilt(data);

    expect(res.isUpright).toBe(false);
  });

});
