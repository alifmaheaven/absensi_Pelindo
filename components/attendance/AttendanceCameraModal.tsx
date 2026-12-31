import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  Image,
  ActivityIndicator,
  Alert,
  Linking,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { CameraView, useCameraPermissions } from "expo-camera";
import { useThemeColors, type ThemeColors } from "@/hooks/use-theme-color";
import { usePhoneTilt } from "@/hooks/usePhoneTilt";

export const AUTO_CAPTURE_STABLE_MS = 1500;
export const AUTO_CAPTURE_COUNTDOWN_SECONDS = 3;

export interface AttendanceCameraModalProps {
  visible: boolean;
  onClose: () => void;
  onCapture: (uri: string) => void;
  loading?: boolean;
}

export default function AttendanceCameraModal({
  visible,
  onClose,
  onCapture,
  loading = false,
}: AttendanceCameraModalProps) {
  const colors = useThemeColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const cameraRef = useRef<CameraView>(null);
  const onCaptureRef = useRef(onCapture);
  useEffect(() => {
    onCaptureRef.current = onCapture;
  }, [onCapture]);

  const [permission, requestPermission] = useCameraPermissions();
  const [cameraReady, setCameraReady] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const capturingRef = useRef(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [capturedPhotoUri, setCapturedPhotoUri] = useState<string | null>(null);
  const confirmingRef = useRef(false);
  const permissionRequestedRef = useRef(false);

  // Accelerometer subscription active only while modal is visible
  const { isAvailable, isUpright, pitchAngle, statusMessage } = usePhoneTilt({
    enabled: visible,
    updateIntervalMs: 150,
  });

  // Reset camera state ketika modal ditutup
  useEffect(() => {
    if (visible) return;
    permissionRequestedRef.current = false;
    capturingRef.current = false;
    confirmingRef.current = false;
    const resetTimer = setTimeout(() => {
      setCameraReady(false);
      setCapturing(false);
      setCountdown(null);
      setCapturedPhotoUri(null);
    }, 0);
    return () => clearTimeout(resetTimer);
  }, [visible]);

  useEffect(() => {
    if (permission?.granted) return;
    const resetTimer = setTimeout(() => {
      setCameraReady(false);
    }, 0);
    return () => clearTimeout(resetTimer);
  }, [permission?.granted]);

  // Minta izin kamera sekali saat modal dibuka
  useEffect(() => {
    if (!visible || !permission) return;
    if (permission.granted || !permission.canAskAgain || permissionRequestedRef.current) return;
    permissionRequestedRef.current = true;
    void requestPermission();
  }, [visible, permission, requestPermission]);

  const takePicture = useCallback(async () => {
    if (capturingRef.current || !cameraRef.current) return;
    capturingRef.current = true;
    setCapturing(true);
    setCountdown(null);

    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 1,
        exif: false,
      });
      if (!photo?.uri) {
        throw new Error("Foto tidak menghasilkan URI");
      }
      try {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch {
        // Haptics fail-safe
      }
      capturingRef.current = false;
      setCapturing(false);
      setCapturedPhotoUri(photo.uri);
    } catch (error) {
      if (__DEV__) console.warn("[AttendanceCameraModal] Gagal takePicture:", error);
      capturingRef.current = false;
      setCapturing(false);
      setCountdown(null);
      Alert.alert(
        "Gagal Mengambil Foto",
        "Terjadi kendala saat mengambil foto. Silakan coba lagi.",
      );
    }
  }, []);

  const canAutoCapture =
    visible &&
    Boolean(permission?.granted) &&
    cameraReady &&
    isUpright &&
    !capturing &&
    capturedPhotoUri === null &&
    !loading;
  const displayCountdown = canAutoCapture ? countdown : null;

  // Tahan posisi tegak selama AUTO_CAPTURE_STABLE_MS, lalu hitung mundur
  // AUTO_CAPTURE_COUNTDOWN_SECONDS dan ambil foto otomatis.
  useEffect(() => {
    if (!canAutoCapture) {
      if (countdown === null) return;
      const resetTimer = setTimeout(() => setCountdown(null), 0);
      return () => clearTimeout(resetTimer);
    }
    if (countdown === null) {
      const stableTimer = setTimeout(
        () => setCountdown(AUTO_CAPTURE_COUNTDOWN_SECONDS),
        AUTO_CAPTURE_STABLE_MS,
      );
      return () => clearTimeout(stableTimer);
    }
    if (countdown > 0) {
      const tick = setTimeout(
        () => setCountdown((current) => (current === null ? null : current - 1)),
        1000,
      );
      return () => clearTimeout(tick);
    }
    const captureTimer = setTimeout(() => {
      void takePicture();
    }, 0);
    return () => clearTimeout(captureTimer);
  }, [canAutoCapture, countdown, takePicture]);

  const handleManualCapture = () => {
    if (!isUpright) {
      try {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      } catch {
        // Haptics fail-safe
      }
      Alert.alert(
        "Posisi Ponsel Belum Tegak",
        `${statusMessage}. Untuk mencegah kecurangan, posisikan ponsel tegak sejajar dengan wajah Anda.`,
      );
      return;
    }
    if (!cameraReady || loading || capturingRef.current) return;
    void takePicture();
  };

  const handleRetake = () => {
    confirmingRef.current = false;
    capturingRef.current = false;
    setCapturedPhotoUri(null);
    setCameraReady(false);
    setCapturing(false);
    setCountdown(null);
  };

  const handleConfirmPhoto = () => {
    if (!capturedPhotoUri || confirmingRef.current) return;
    confirmingRef.current = true;
    onCaptureRef.current(capturedPhotoUri);
  };

  const renderPermissionContent = () => {
    if (permission === null) {
      return (
        <View style={styles.centerContent}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.permissionText}>Menyiapkan izin kamera...</Text>
        </View>
      );
    }

    if (!permission.granted) {
      return (
        <SafeAreaView style={styles.permissionScreen}>
          <View style={styles.centerContent}>
            <View style={styles.permissionIconWrap}>
              <Ionicons name="camera-outline" size={34} color={colors.primary} />
            </View>
            <Text style={styles.permissionTitle}>Izin Kamera Diperlukan</Text>
            <Text style={styles.permissionText}>
              Aplikasi memerlukan akses kamera depan untuk mengambil foto selfie kehadiran.
            </Text>
            {permission.canAskAgain ? (
              <TouchableOpacity
                style={styles.permissionPrimaryButton}
                onPress={() => void requestPermission()}
              >
                <Text style={styles.permissionPrimaryText}>Izinkan Kamera</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={styles.permissionPrimaryButton}
                onPress={() => void Linking.openSettings()}
              >
                <Text style={styles.permissionPrimaryText}>Buka Pengaturan</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity style={styles.permissionCancelButton} onPress={onClose}>
              <Text style={styles.permissionCancelText}>Batal</Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      );
    }
    return null;
  };

  const permissionContent = renderPermissionContent();

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.root}>
        {!visible ? null : permissionContent ? (
          permissionContent
        ) : capturedPhotoUri ? (
          <>
            <Image
              testID="captured-photo-preview"
              source={{ uri: capturedPhotoUri }}
              style={StyleSheet.absoluteFill}
              resizeMode="contain"
            />
            <SafeAreaView style={styles.overlay} pointerEvents="box-none">
              <View style={styles.topBar}>
                <TouchableOpacity
                  onPress={onClose}
                  style={styles.iconButton}
                  accessibilityRole="button"
                  accessibilityLabel="Tutup kamera"
                >
                  <Ionicons name="close" size={24} color="#ffffff" />
                </TouchableOpacity>
                <View style={styles.topTitleWrap}>
                  <Text style={styles.topTitle}>Pratinjau Foto</Text>
                  <Text style={styles.topSubtitle}>Periksa hasil sebelum digunakan</Text>
                </View>
                <View style={styles.topSpacer} />
              </View>

              <View style={styles.guideArea} pointerEvents="none" />

              <View style={styles.bottomPanel}>
                <Text style={styles.previewNotice}>
                  Pastikan wajah terlihat jelas dan foto tidak buram.
                </Text>
                <View style={styles.previewActions}>
                  <TouchableOpacity
                    style={styles.retakeButton}
                    onPress={handleRetake}
                    disabled={loading}
                    accessibilityRole="button"
                    accessibilityLabel="Ambil ulang foto"
                  >
                    <Ionicons name="refresh-outline" size={18} color="#ffffff" />
                    <Text style={styles.retakeButtonText}>Ambil Ulang</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.usePhotoButton, loading && { opacity: 0.7 }]}
                    onPress={handleConfirmPhoto}
                    disabled={loading}
                    accessibilityRole="button"
                    accessibilityLabel="Gunakan foto"
                  >
                    <Ionicons name="checkmark" size={18} color="#ffffff" />
                    <Text style={styles.usePhotoButtonText}>
                      {loading ? "Memproses..." : "Gunakan Foto"}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            </SafeAreaView>
          </>
        ) : (
          <>
            <CameraView
              ref={cameraRef}
              style={StyleSheet.absoluteFill}
              facing="front"
              mirror
              onCameraReady={() => setCameraReady(true)}
              onMountError={() => {
                setCameraReady(false);
                Alert.alert(
                  "Kamera Tidak Dapat Dibuka",
                  "Periksa izin kamera atau coba lagi.",
                );
              }}
            />

            {!cameraReady && (
              <View style={styles.loadingOverlay}>
                <ActivityIndicator size="large" color="#ffffff" />
                <Text style={styles.loadingText}>Menyiapkan kamera...</Text>
              </View>
            )}

            <SafeAreaView style={styles.overlay} pointerEvents="box-none">
              <View style={styles.topBar}>
                <TouchableOpacity
                  onPress={onClose}
                  style={styles.iconButton}
                  accessibilityRole="button"
                  accessibilityLabel="Tutup kamera"
                >
                  <Ionicons name="close" size={24} color="#ffffff" />
                </TouchableOpacity>
                <View style={styles.topTitleWrap}>
                  <Text style={styles.topTitle}>Selfie Kehadiran</Text>
                  <Text style={styles.topSubtitle}>Kamera depan • otomatis</Text>
                </View>
                <View style={styles.topSpacer} />
              </View>

              <View style={styles.guideArea} pointerEvents="none">
                <View style={styles.faceFrame} />
              </View>

              <View style={styles.bottomPanel}>
                {displayCountdown !== null ? (
                  <View style={styles.countdownWrap}>
                    <Text style={styles.countdownLabel}>Tahan posisi ponsel...</Text>
                    <Text style={styles.countdownNumber}>
                      {displayCountdown > 0 ? displayCountdown : "Ambil!"}
                    </Text>
                  </View>
                ) : (
                  <>
                    <View style={styles.statusRow}>
                      <Ionicons
                        name={
                          isUpright
                            ? "checkmark-circle"
                            : isAvailable === false
                            ? "information-circle"
                            : "phone-portrait-outline"
                        }
                        size={22}
                        color={
                          isUpright
                            ? colors.success
                            : isAvailable === false
                            ? colors.primary
                            : colors.warning
                        }
                      />
                      <View style={styles.statusTextWrap}>
                        <Text style={styles.statusTitle}>
                          {isUpright
                            ? isAvailable === false
                              ? "Mode Kompatibilitas"
                              : "Posisi Ponsel Siap"
                            : "Ponsel Belum Tegak"}
                        </Text>
                        <Text style={styles.statusDesc}>
                          {isUpright
                            ? "Foto akan diambil otomatis setelah hitung mundur."
                            : statusMessage}
                        </Text>
                      </View>
                      {isAvailable !== false && (
                        <Text style={styles.angleText}>{pitchAngle}°</Text>
                      )}
                    </View>

                    <TouchableOpacity
                      style={[
                        styles.manualButton,
                        (!isUpright || capturing || loading || !cameraReady) &&
                          styles.manualButtonDisabled,
                      ]}
                      onPress={handleManualCapture}
                      disabled={!isUpright || capturing || loading || !cameraReady}
                      accessibilityRole="button"
                      accessibilityLabel="Ambil foto secara manual"
                    >
                      <Ionicons
                        name="camera-outline"
                        size={18}
                        color={!isUpright ? "rgba(255,255,255,0.45)" : "#ffffff"}
                      />
                      <Text
                        style={[
                          styles.manualButtonText,
                          !isUpright && { color: "rgba(255,255,255,0.45)" },
                        ]}
                      >
                        {capturing ? "Mengambil foto..." : "Ambil Manual"}
                      </Text>
                    </TouchableOpacity>
                  </>
                )}
              </View>
            </SafeAreaView>
          </>
        )}
      </View>
    </Modal>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: "#050A14",
    },
    centerContent: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 28,
    },
    permissionScreen: {
      flex: 1,
      backgroundColor: colors.background,
    },
    permissionIconWrap: {
      width: 76,
      height: 76,
      borderRadius: 24,
      backgroundColor: colors.primarySoft,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: 18,
      borderWidth: 1,
      borderColor: colors.border,
    },
    permissionTitle: {
      fontSize: 19,
      fontWeight: "700",
      color: colors.textStrong,
      textAlign: "center",
      marginBottom: 10,
    },
    permissionText: {
      fontSize: 13,
      color: colors.textSecondary,
      textAlign: "center",
      lineHeight: 19,
      marginTop: 8,
      marginBottom: 22,
    },
    permissionPrimaryButton: {
      width: "100%",
      minHeight: 48,
      borderRadius: 14,
      backgroundColor: colors.primaryAction,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: 10,
    },
    permissionPrimaryText: {
      color: colors.onGradient,
      fontSize: 15,
      fontWeight: "700",
    },
    permissionCancelButton: {
      minHeight: 44,
      paddingHorizontal: 24,
      alignItems: "center",
      justifyContent: "center",
    },
    permissionCancelText: {
      color: colors.textMuted,
      fontSize: 14,
      fontWeight: "600",
    },
    loadingOverlay: {
      position: "absolute",
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: "rgba(5, 10, 20, 0.55)",
    },
    loadingText: {
      marginTop: 10,
      color: "#ffffff",
      fontSize: 13,
      fontWeight: "600",
    },
    overlay: {
      flex: 1,
      justifyContent: "space-between",
    },
    topBar: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 16,
      paddingTop: 8,
    },
    iconButton: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: "rgba(5, 10, 20, 0.52)",
      borderWidth: 1,
      borderColor: "rgba(255,255,255,0.25)",
    },
    topTitleWrap: {
      flex: 1,
      alignItems: "center",
    },
    topTitle: {
      color: "#ffffff",
      fontSize: 16,
      fontWeight: "700",
    },
    topSubtitle: {
      color: "rgba(255,255,255,0.78)",
      fontSize: 11,
      marginTop: 2,
    },
    topSpacer: {
      width: 44,
    },
    guideArea: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
    },
    faceFrame: {
      width: 220,
      height: 290,
      borderRadius: 150,
      borderWidth: 2,
      borderColor: "rgba(255,255,255,0.55)",
    },
    bottomPanel: {
      backgroundColor: "rgba(5, 10, 20, 0.78)",
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      paddingHorizontal: 20,
      paddingTop: 16,
      paddingBottom: 18,
      borderTopWidth: 1,
      borderColor: "rgba(255,255,255,0.14)",
    },
    statusRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 10,
      marginBottom: 14,
    },
    statusTextWrap: {
      flex: 1,
    },
    statusTitle: {
      color: "#ffffff",
      fontSize: 14,
      fontWeight: "700",
      marginBottom: 2,
    },
    statusDesc: {
      color: "rgba(255,255,255,0.76)",
      fontSize: 12,
      lineHeight: 17,
    },
    angleText: {
      color: "#ffffff",
      fontSize: 14,
      fontWeight: "700",
      minWidth: 34,
      textAlign: "right",
    },
    countdownWrap: {
      alignItems: "center",
      paddingVertical: 4,
    },
    countdownLabel: {
      color: "rgba(255,255,255,0.8)",
      fontSize: 13,
      fontWeight: "600",
    },
    countdownNumber: {
      color: "#ffffff",
      fontSize: 42,
      fontWeight: "800",
      letterSpacing: 1,
      marginTop: 2,
    },
    manualButton: {
      minHeight: 46,
      borderRadius: 14,
      backgroundColor: "rgba(37, 99, 235, 0.92)",
      alignItems: "center",
      justifyContent: "center",
      flexDirection: "row",
      gap: 8,
    },
    manualButtonDisabled: {
      backgroundColor: "rgba(255,255,255,0.12)",
    },
    manualButtonText: {
      color: "#ffffff",
      fontSize: 14,
      fontWeight: "700",
    },
    previewNotice: {
      color: "rgba(255,255,255,0.82)",
      fontSize: 12,
      textAlign: "center",
      marginBottom: 12,
    },
    previewActions: {
      flexDirection: "row",
      gap: 10,
    },
    retakeButton: {
      flex: 1,
      minHeight: 46,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
      flexDirection: "row",
      gap: 6,
      backgroundColor: "rgba(255,255,255,0.14)",
      borderWidth: 1,
      borderColor: "rgba(255,255,255,0.28)",
    },
    retakeButtonText: {
      color: "#ffffff",
      fontSize: 13.5,
      fontWeight: "700",
    },
    usePhotoButton: {
      flex: 1,
      minHeight: 46,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
      flexDirection: "row",
      gap: 6,
      backgroundColor: "rgba(37, 99, 235, 0.94)",
    },
    usePhotoButtonText: {
      color: "#ffffff",
      fontSize: 13.5,
      fontWeight: "700",
    },
  });
