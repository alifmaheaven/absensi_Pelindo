import { useToast } from "@/components/ui/toast";
import {
  IMAGE_MAX_WIDTH,
  IMAGE_QUALITY,
} from "@/constants";
import {
  persistEvidenceImage,
  persistFormEvidenceImage,
  removePersistedEvidence,
} from "@/lib/evidenceStorage";
import { useAuthStore } from "@/stores/auth";
import { THttpErrorResult } from "@/types";
import { compressImage } from "@/utils/utils";
import { applyCameraWatermark } from "@/utils/watermark";
import NetInfo from "@react-native-community/netinfo";
import * as ImagePicker from "expo-image-picker";
import { useRef, useState } from "react";
import {
  Alert,
  Linking,
} from "react-native";

export interface IImage {
  id?: string | null;
  uri: string;
  path: string;
  link: string;
  name?: string;
  type?: string;
}

export interface IImageUploadService {
  uploadTemp: (file: any) => Promise<{ data?: any } | any>;
  deleteTemp: (payload: { links: string[] }) => Promise<any>;
}

/**
 * D-03 (tiket 10) — fitur pemilik foto, untuk memilih direktori penyimpanan.
 *
 * Hook ini dipakai form tiket, cuti, izin, check-in, dan check-out. Fotonya
 * BUKAN bukti absensi sampai form di-submit — untuk tiket/cuti/izin bisa
 * berjam-jam, dan formnya bisa ditinggalkan sama sekali. Karena itu ia tidak
 * boleh mendarat di `attendance-evidence/`, yang disapu `cleanupOrphanedEvidence`
 * terhadap keep-set yang hanya bisa dibaca dari storage (antrean + keranjang
 * gagal): foto yang masih dipegang form tidak ada di storage mana pun, jadi
 * sweep PASTI menghapusnya.
 *
 * Default `"form"` aman untuk semua pemanggil yang belum menyebut fiturnya;
 * check-in/check-out memakai `"attendance"` supaya perilakunya (dan jalur
 * promosi lama di `offlineQueue.uploadLocalImage`) tidak berubah sama sekali.
 */
export type FormEvidenceFeature = "ticket" | "leave" | "izin" | "attendance" | "form";

export function useImagePicker(feature: FormEvidenceFeature = "form") {
  const { showToast } = useToast();
  // Nama pengguna untuk baris keterangan watermark (permintaan user
  // 2026-09-29). Dibaca DI SINI — bukan di utils/watermark — supaya modul
  // watermark tidak perlu mengimpor store auth (menarik AsyncStorage dan
  // memerahkan suite Jest yang tidak menyentuh auth).
  const userName = useAuthStore((s) => s.user?.name ?? null);
  const [images, setImages] = useState<IImage[]>([]);
  const fallbackImageTimestamp = useRef<number | null>(null);
  const [loadingImage, setLoadingImage] = useState(false);
  const [isModalVisible, setIsModalVisible] = useState(false);

  const processImageAsset = async (
    asset: { uri?: string } | undefined,
    isCamera: boolean,
    uploadService: IImageUploadService,
  ) => {
    const compressed = await compressImage(asset as Parameters<typeof compressImage>[0], {
      maxWidth: IMAGE_MAX_WIDTH,
      quality: IMAGE_QUALITY,
    });
    console.debug("[PickImage] Compressed result:", compressed);

    let fileUri = compressed?.uri || asset?.uri;
    if (!fileUri) return;

    // WATERMARK foto KAMERA — fail-soft, sebelum persist agar foto antrean offline ikut ter-watermark.
    if (isCamera) {
      try {
        fileUri = await applyCameraWatermark(fileUri, userName);
      } catch (wmError) {
        console.warn(
          "[PickImage] Watermark gagal, memakai foto asli:",
          wmError,
        );
      }
    }

    // Pindahkan foto ke penyimpanan persisten SEBELUM masuk state/antrean.
    let durableUri: string;
    try {
      durableUri =
        feature === "attendance"
          ? await persistEvidenceImage(fileUri)
          : await persistFormEvidenceImage(fileUri, feature);
    } catch (persistError) {
      console.error("[PickImage] Gagal menyimpan bukti ke penyimpanan perangkat:", persistError);
      Alert.alert(
        "Bukti Gagal Disimpan",
        "Foto tidak dapat disimpan ke penyimpanan aplikasi. Ruang penyimpanan perangkat mungkin penuh. Kosongkan ruang, lalu ambil ulang foto bukti ini.",
      );
      return;
    }

    const fileName = `image-${Date.now()}.jpg`;
    const localImage: IImage = {
      uri: durableUri,
      path: "",
      link: durableUri,
      name: fileName,
      type: "image/jpeg",
    };

    // Store local URI in state immediately so captured photo is preserved for offline queue
    setImages((prev) => [...prev, localImage]);

    let isOffline = false;
    try {
      const netState = await NetInfo.fetch();
      isOffline = !netState.isConnected || !netState.isInternetReachable;
    } catch {
      // Assume online if NetInfo fails
    }

    if (isOffline) {
      console.debug("[PickImage] Offline detected, preserved local photo:", fileUri);
      return;
    }

    try {
      const res = await uploadService.uploadTemp({
        uri: fileUri,
        name: fileName,
        type: "image/jpeg",
      } as any);
      console.debug("[PickImage] Upload result:", res);

      const serverPath = res?.data?.[0]?.path ?? res?.[0]?.path ?? "";
      const serverLink = res?.data?.[0]?.link ?? res?.[0]?.link ?? "";

      if (serverPath || serverLink) {
        setImages((prev) =>
          prev.map((img) =>
            img.uri === durableUri
              ? {
                  ...img,
                  path: serverPath || img.path,
                  link: serverLink || img.link,
                }
              : img,
          ),
        );
      }
    } catch (uploadError) {
      console.warn("[PickImage] Remote upload failed, keeping local image:", uploadError);
    }
  };

  const pickImage = async (
    source: "camera" | "gallery",
    uploadService: IImageUploadService,
  ) => {
    setLoadingImage(true);
    try {
      const isCamera = source === "camera";
      if (__DEV__) console.debug(`[PickImage] Starting... Source: ${source}`);

      // SEC: Absensi kehadiran wajib menggunakan kamera langsung (anti-spoofing galeri)
      if (feature === "attendance" && !isCamera) {
        Alert.alert(
          "Akses Galeri Dinonaktifkan",
          "Foto absensi kehadiran wajib diambil langsung menggunakan kamera depan.",
        );
        return;
      }

      const getPermission = isCamera
        ? ImagePicker.getCameraPermissionsAsync
        : ImagePicker.getMediaLibraryPermissionsAsync;

      const requestPermission = isCamera
        ? ImagePicker.requestCameraPermissionsAsync
        : ImagePicker.requestMediaLibraryPermissionsAsync;

      const launchPicker = isCamera
        ? ImagePicker.launchCameraAsync
        : ImagePicker.launchImageLibraryAsync;

      // 1. Cek Status Izin Saat Ini
      let { status } = await getPermission();
      console.debug(`[PickImage] Initial Status: ${status}`);

      // 2. Jika belum ditentukan (Undetermined), minta izin
      if (status === ImagePicker.PermissionStatus.UNDETERMINED) {
        console.debug("[PickImage] Requesting Permission...");
        const newPermission = await requestPermission();
        status = newPermission.status;
      }

      // 3. Jika Ditolak (Denied), arahkan ke Settings
      if (status !== ImagePicker.PermissionStatus.GRANTED) {
        Alert.alert(
          "Izin Diperlukan",
          `Aplikasi membutuhkan akses ${
            isCamera ? "Kamera" : "Galeri"
          } untuk fitur ini. Mohon aktifkan di pengaturan.`,
          [
            { text: "Batal", style: "cancel" },
            { text: "Buka Pengaturan", onPress: () => Linking.openSettings() },
          ],
        );
        return;
      }

      // 4. Jika Diizinkan (Granted), Buka Picker
      console.debug("[PickImage] Launching picker...");
      const result = await launchPicker({
        mediaTypes: ["images"],
        allowsEditing: false,
        aspect: [4, 3],
        quality: 1,
        ...(isCamera && feature === "attendance"
          ? { cameraType: ImagePicker.CameraType?.front ?? ("front" as any) }
          : {}),
      });

      setIsModalVisible(false);

      if (result.canceled) return;
      await processImageAsset(result.assets?.[0], isCamera, uploadService);
    } catch (error) {
      const err = error as THttpErrorResult;
      console.error("[PickImage Error]", err);
      Alert.alert("Error", "Gagal: " + (err?.message || "Unknown error"));
    } finally {
      setLoadingImage(false);
    }
  };

  const addCapturedImage = async (
    uri: string,
    uploadService: IImageUploadService,
  ) => {
    setLoadingImage(true);
    try {
      await processImageAsset({ uri }, true, uploadService);
    } catch (error) {
      const err = error as THttpErrorResult;
      console.error("[PickImage Error]", err);
      Alert.alert("Error", "Gagal: " + (err?.message || "Unknown error"));
    } finally {
      setLoadingImage(false);
    }
  };

  const removeImage = async (index: number, uploadService: IImageUploadService) => {
    try {
      setLoadingImage(true);
      const newImages = [...images];
      const target = images[index];
      if (target?.path) {
        try {
          await uploadService.deleteTemp({ links: [target.path] });
          console.debug("Image deleted from server");
        } catch (delErr) {
          console.warn("Failed to delete temp image on server:", delErr);
        }
      }
      newImages.splice(index, 1);
      setImages(newImages);
      // WAVE-0 P0-0.6 / CHECK-2a — konteks sah (b): user MEMBUANG fotonya
      // sendiri sebelum submit, jadi uri ini tidak akan pernah terkirim.
      // Kontrak lihat lib/evidenceStorage.ts. Best-effort.
      if (target?.uri) {
        void removePersistedEvidence([target.uri]);
      }
    } catch (error) {
      const err = error as THttpErrorResult;
      console.error("Remove Image Error:", err);
      showToast("Gagal menghapus gambar", "error");
    } finally {
      setLoadingImage(false);
    }
  };

  const clearImages = () => {
    setImages([]);
  };

  const openModal = () => setIsModalVisible(true);
  const closeModal = () => setIsModalVisible(false);

  const localImages = images.map((img) => ({
    uri: img.uri,
    name:
      img.path ||
      img.name ||
      `image-${(fallbackImageTimestamp.current ??= Date.now())}.jpg`,
    type: img.type || "image/jpeg",
  }));

  return {
    images,
    localImages,
    loadingImage,
    isModalVisible,
    pickImage,
    addCapturedImage,
    removeImage,
    clearImages,
    openModal,
    closeModal,
    setImages,
  };
}
