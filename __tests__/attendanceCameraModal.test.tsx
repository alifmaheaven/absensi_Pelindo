jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock")
);

import React from "react";
import { render, fireEvent, act } from "@testing-library/react-native";
import AttendanceCameraModal, {
  AUTO_CAPTURE_COUNTDOWN_SECONDS,
  AUTO_CAPTURE_STABLE_MS,
} from "@/components/attendance/AttendanceCameraModal";
import { Alert } from "react-native";

let mockIsUpright = false;
let mockIsAvailable = true;
let mockPitchAngle = 20;
let mockStatusMessage = "Posisikan ponsel tegak sejajar wajah Anda";
let mockPermissionGranted = true;
let mockCanAskAgain = true;
const mockRequestPermission = jest.fn(() => Promise.resolve({ granted: true }));
const mockTakePicture = jest.fn();

jest.mock("@expo/vector-icons", () => ({
  Ionicons: "Ionicons",
}));

jest.mock("react-native-safe-area-context", () => {
  const React2 = require("react");
  const { View } = require("react-native");
  return {
    SafeAreaView: ({ children, ...props }: any) => React2.createElement(View, props, children),
    useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  };
});

jest.mock("expo-camera", () => {
  const React2 = require("react");
  const { View } = require("react-native");
  const CameraView = React2.forwardRef((props: any, ref: any) => {
    React2.useImperativeHandle(ref, () => ({ takePictureAsync: mockTakePicture }));
    return React2.createElement(View, { testID: "camera-view", ...props });
  });
  return {
    CameraView,
    useCameraPermissions: () => [
      { granted: mockPermissionGranted, canAskAgain: mockCanAskAgain },
      mockRequestPermission,
    ],
  };
});

jest.mock("@/hooks/usePhoneTilt", () => ({
  usePhoneTilt: () => ({
    isAvailable: mockIsAvailable,
    isUpright: mockIsUpright,
    pitchAngle: mockPitchAngle,
    statusMessage: mockStatusMessage,
  }),
}));

describe("AttendanceCameraModal Component", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    jest.spyOn(Alert, "alert").mockImplementation(() => {});
    mockIsUpright = false;
    mockIsAvailable = true;
    mockPitchAngle = 20;
    mockStatusMessage = "Posisikan ponsel tegak sejajar wajah Anda";
    mockPermissionGranted = true;
    mockCanAskAgain = true;
    mockTakePicture.mockReset();
    mockTakePicture.mockResolvedValue({ uri: "file:///capture.jpg" });
  });

  afterEach(() => {
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
  });

  it("shows warning status and does not capture when phone is not upright", () => {
    const onCapture = jest.fn();
    const { getByText, getByTestId } = render(
      <AttendanceCameraModal visible onClose={jest.fn()} onCapture={onCapture} />
    );

    fireEvent(getByTestId("camera-view"), "cameraReady");

    expect(getByText("Ponsel Belum Tegak")).toBeTruthy();
    expect(getByText("Posisikan ponsel tegak sejajar wajah Anda")).toBeTruthy();

    act(() => {
      jest.advanceTimersByTime(AUTO_CAPTURE_STABLE_MS + AUTO_CAPTURE_COUNTDOWN_SECONDS * 1000 + 2000);
    });

    expect(mockTakePicture).not.toHaveBeenCalled();
    expect(onCapture).not.toHaveBeenCalled();
  });

  it("auto-captures once phone is upright and stable through the countdown", async () => {
    mockIsUpright = true;
    mockPitchAngle = 80;
    mockStatusMessage = "Posisi siap";
    const onCapture = jest.fn();
    const { getByText, getByTestId } = render(
      <AttendanceCameraModal visible onClose={jest.fn()} onCapture={onCapture} />
    );

    fireEvent(getByTestId("camera-view"), "cameraReady");
    expect(getByText("Posisi Ponsel Siap")).toBeTruthy();

    act(() => {
      jest.advanceTimersByTime(AUTO_CAPTURE_STABLE_MS);
    });
    expect(getByText("3")).toBeTruthy();

    act(() => {
      jest.advanceTimersByTime(1000);
    });
    expect(getByText("2")).toBeTruthy();

    act(() => {
      jest.advanceTimersByTime(1000);
    });
    expect(getByText("1")).toBeTruthy();

    act(() => {
      jest.advanceTimersByTime(1000);
    });
    await act(async () => {
      jest.advanceTimersByTime(1);
      await Promise.resolve();
    });

    expect(mockTakePicture).toHaveBeenCalledTimes(1);
    expect(onCapture).not.toHaveBeenCalled();
    expect(getByText("Pratinjau Foto")).toBeTruthy();
    expect(getByTestId("captured-photo-preview")).toBeTruthy();

    fireEvent.press(getByText("Gunakan Foto"));
    expect(onCapture).toHaveBeenCalledWith("file:///capture.jpg");
  });

  it("cancels the countdown when the phone tilts away", () => {
    mockIsUpright = true;
    mockPitchAngle = 80;
    const onCapture = jest.fn();
    const { getByTestId, getByText, queryByText, rerender } = render(
      <AttendanceCameraModal visible onClose={jest.fn()} onCapture={onCapture} />
    );

    fireEvent(getByTestId("camera-view"), "cameraReady");
    act(() => {
      jest.advanceTimersByTime(AUTO_CAPTURE_STABLE_MS);
    });
    expect(getByText("3")).toBeTruthy();

    mockIsUpright = false;
    mockStatusMessage = "Posisikan ponsel tegak sejajar wajah Anda";
    rerender(<AttendanceCameraModal visible onClose={jest.fn()} onCapture={onCapture} />);

    expect(queryByText("3")).toBeNull();
    expect(getByText("Ponsel Belum Tegak")).toBeTruthy();

    act(() => {
      jest.advanceTimersByTime(AUTO_CAPTURE_STABLE_MS + AUTO_CAPTURE_COUNTDOWN_SECONDS * 1000 + 2000);
    });
    expect(mockTakePicture).not.toHaveBeenCalled();
  });

  it("shows the permission screen and requests permission when denied", () => {
    mockPermissionGranted = false;
    mockCanAskAgain = true;
    const { getByText } = render(
      <AttendanceCameraModal visible onClose={jest.fn()} onCapture={jest.fn()} />
    );

    expect(getByText("Izin Kamera Diperlukan")).toBeTruthy();
    fireEvent.press(getByText("Izinkan Kamera"));
    expect(mockRequestPermission).toHaveBeenCalled();
  });

  it("allows manual capture when the phone is upright", async () => {
    mockIsUpright = true;
    mockPitchAngle = 80;
    const onCapture = jest.fn();
    const { getByText, getByTestId } = render(
      <AttendanceCameraModal visible onClose={jest.fn()} onCapture={onCapture} />
    );

    fireEvent(getByTestId("camera-view"), "cameraReady");

    await act(async () => {
      fireEvent.press(getByText("Ambil Manual"));
      await Promise.resolve();
    });

    expect(mockTakePicture).toHaveBeenCalledTimes(1);
    expect(onCapture).not.toHaveBeenCalled();

    expect(getByText("Pratinjau Foto")).toBeTruthy();
    fireEvent.press(getByText("Gunakan Foto"));
    expect(onCapture).toHaveBeenCalledWith("file:///capture.jpg");
  });

  it("lets the user retake the photo from the preview before submitting", async () => {
    mockIsUpright = true;
    mockPitchAngle = 80;
    const onCapture = jest.fn();
    const { getByText, getByTestId, queryByTestId } = render(
      <AttendanceCameraModal visible onClose={jest.fn()} onCapture={onCapture} />
    );

    fireEvent(getByTestId("camera-view"), "cameraReady");
    await act(async () => {
      fireEvent.press(getByText("Ambil Manual"));
      await Promise.resolve();
    });

    expect(getByTestId("captured-photo-preview")).toBeTruthy();
    expect(onCapture).not.toHaveBeenCalled();

    fireEvent.press(getByText("Ambil Ulang"));

    expect(queryByTestId("captured-photo-preview")).toBeNull();
    expect(getByTestId("camera-view")).toBeTruthy();
    expect(getByText("Selfie Kehadiran")).toBeTruthy();
    expect(onCapture).not.toHaveBeenCalled();
  });

  it("calls onClose when the close button is pressed", () => {
    const onClose = jest.fn();
    const { getByLabelText } = render(
      <AttendanceCameraModal visible onClose={onClose} onCapture={jest.fn()} />
    );

    fireEvent.press(getByLabelText("Tutup kamera"));
    expect(onClose).toHaveBeenCalled();
  });
});
