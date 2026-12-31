jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock")
);

jest.mock("@/components/ui/toast", () => ({
  useToast: () => ({ showToast: jest.fn() }),
}));


import { renderHook, act } from "@testing-library/react-native";
import { useImagePicker } from "@/hooks/useImagePicker";
import * as ImagePicker from "expo-image-picker";
import { Alert } from "react-native";

jest.mock("expo-image-picker", () => ({
  CameraType: { front: "front", back: "back" },
  PermissionStatus: { GRANTED: "granted", DENIED: "denied", UNDETERMINED: "undetermined" },
  getCameraPermissionsAsync: jest.fn().mockResolvedValue({ status: "granted" }),
  getMediaLibraryPermissionsAsync: jest.fn().mockResolvedValue({ status: "granted" }),
  launchCameraAsync: jest.fn().mockResolvedValue({ canceled: true }),
  launchImageLibraryAsync: jest.fn().mockResolvedValue({ canceled: true }),
}));

jest.mock("@/utils/utils", () => ({
  compressImage: jest.fn((asset) => Promise.resolve(asset)),
}));

jest.mock("@/utils/watermark", () => ({
  applyCameraWatermark: jest.fn((uri) => Promise.resolve(uri)),
}));

jest.mock("@/lib/evidenceStorage", () => ({
  persistEvidenceImage: jest.fn((uri) => Promise.resolve(uri)),
  persistFormEvidenceImage: jest.fn((uri) => Promise.resolve(uri)),
  removePersistedEvidence: jest.fn(),
}));

jest.mock("@react-native-community/netinfo", () => ({
  fetch: jest.fn().mockResolvedValue({ isConnected: true, isInternetReachable: true }),
}));

describe("useImagePicker with attendance feature", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Alert, "alert").mockImplementation(() => {});
  });

  it("blocks gallery selection when feature is attendance", async () => {
    const { result } = renderHook(() => useImagePicker("attendance"));
    const mockUploadService = { uploadTemp: jest.fn(), deleteTemp: jest.fn() };

    await act(async () => {
      await result.current.pickImage("gallery", mockUploadService);
    });

    expect(Alert.alert).toHaveBeenCalledWith(
      "Akses Galeri Dinonaktifkan",
      expect.stringContaining("wajib diambil langsung menggunakan kamera"),
    );
    expect(ImagePicker.launchImageLibraryAsync).not.toHaveBeenCalled();
  });

  it("passes cameraType: front when feature is attendance and source is camera", async () => {
    const { result } = renderHook(() => useImagePicker("attendance"));
    const mockUploadService = { uploadTemp: jest.fn(), deleteTemp: jest.fn() };

    await act(async () => {
      await result.current.pickImage("camera", mockUploadService);
    });

    expect(ImagePicker.launchCameraAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        cameraType: "front",
      }),
    );
  });

  it("does not force front camera when feature is form (e.g. ticket/evidence)", async () => {
    const { result } = renderHook(() => useImagePicker("form"));
    const mockUploadService = { uploadTemp: jest.fn(), deleteTemp: jest.fn() };

    await act(async () => {
      await result.current.pickImage("camera", mockUploadService);
    });

    expect(ImagePicker.launchCameraAsync).toHaveBeenCalledWith(
      expect.not.objectContaining({
        cameraType: "front",
      }),
    );
  });

  it("processes an auto-captured camera photo through the attendance pipeline", async () => {
    const { result } = renderHook(() => useImagePicker("attendance"));
    const uploadService = {
      uploadTemp: jest.fn().mockResolvedValue({
        data: [{ path: "attendance/auto-capture.jpg", link: "https://cdn.example/auto-capture.jpg" }],
      }),
      deleteTemp: jest.fn(),
    };

    await act(async () => {
      await result.current.addCapturedImage(
        "file:///cache/auto-capture.jpg",
        uploadService,
      );
    });

    expect(result.current.images).toHaveLength(1);
    expect(result.current.images[0].uri).toBe("file:///cache/auto-capture.jpg");
    expect(uploadService.uploadTemp).toHaveBeenCalledWith({
      uri: "file:///cache/auto-capture.jpg",
      name: expect.any(String),
      type: "image/jpeg",
    });
  });
});
