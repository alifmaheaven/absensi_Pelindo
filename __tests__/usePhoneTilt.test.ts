import { renderHook, act } from "@testing-library/react-native";
import { usePhoneTilt } from "@/hooks/usePhoneTilt";
import { Accelerometer } from "expo-sensors";

jest.mock("expo-sensors", () => ({
  Accelerometer: {
    isAvailableAsync: jest.fn(),
    setUpdateInterval: jest.fn(),
    addListener: jest.fn(),
  },
}));

describe("usePhoneTilt Hook", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("handles unavailable sensor with fail-soft fallback (isUpright true)", async () => {
    (Accelerometer.isAvailableAsync as jest.Mock).mockResolvedValueOnce(false);

    const { result } = renderHook(() => usePhoneTilt({ enabled: true }));

    // Wait for async effect to resolve
    await act(async () => {});

    expect(result.current.isAvailable).toBe(false);
    expect(result.current.isUpright).toBe(true);
    expect(result.current.statusMessage).toContain("Mode Kompatibilitas");
  });

  it("subscribes to accelerometer updates when available and enabled", async () => {
    let capturedListener: ((data: any) => void) | null = null;
    const mockRemove = jest.fn();

    (Accelerometer.isAvailableAsync as jest.Mock).mockResolvedValueOnce(true);
    (Accelerometer.addListener as jest.Mock).mockImplementation((cb) => {
      capturedListener = cb;
      return { remove: mockRemove };
    });

    const { result, unmount } = renderHook(() => usePhoneTilt({ enabled: true }));

    await act(async () => {});

    expect(result.current.isAvailable).toBe(true);
    expect(Accelerometer.addListener).toHaveBeenCalled();

    // Emit flat measurement
    act(() => {
      capturedListener?.({ x: 0, y: 0, z: 1.0 });
    });
    expect(result.current.isUpright).toBe(false);
    expect(result.current.pitchAngle).toBeLessThan(20);

    // Emit vertical upright measurement
    act(() => {
      capturedListener?.({ x: 0, y: -1.0, z: 0.1 });
    });
    expect(result.current.isUpright).toBe(true);
    expect(result.current.pitchAngle).toBeGreaterThan(80);

    // Unmount cleans up subscription
    unmount();
    expect(mockRemove).toHaveBeenCalled();
  });

  it("does not subscribe when enabled is false", async () => {
    (Accelerometer.isAvailableAsync as jest.Mock).mockResolvedValueOnce(true);

    renderHook(() => usePhoneTilt({ enabled: false }));

    await act(async () => {});

    expect(Accelerometer.addListener).not.toHaveBeenCalled();
  });
});
