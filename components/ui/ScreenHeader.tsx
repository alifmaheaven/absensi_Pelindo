import { useThemeColors } from "@/hooks/use-theme-color";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import type { ReactNode } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type HeaderProps = {
  title?: string;
  subtitle?: string;
  back?: boolean;
  onBack?: () => void;
  action?: ReactNode;
};

function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace("/(tabs)");
}

export default function ScreenHeader({ title, subtitle, back, onBack, action }: HeaderProps) {
  const c = useThemeColors();
  return (
    <SafeAreaView edges={["top", "left", "right"]} style={{ backgroundColor: c.card }}>
      <View style={[styles.row, { borderBottomColor: c.glassBorder }]}>
        {back && (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Kembali"
            onPress={onBack ?? goBack}
            style={[styles.back, { backgroundColor: c.surface }]}
          >
            <Ionicons name="arrow-back" size={22} color={c.textStrong} />
          </TouchableOpacity>
        )}
        <View style={styles.heading}>
          {title && <Text accessibilityRole="header" style={[styles.title, { color: c.textStrong }]}>{title}</Text>}
          {subtitle && <Text style={[styles.subtitle, { color: c.textSecondary }]}>{subtitle}</Text>}
        </View>
        {action}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row", alignItems: "center", gap: 12, minHeight: 64,
    paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1,
  },
  back: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  heading: { flex: 1, minWidth: 0 },
  title: { fontSize: 18, fontWeight: "700", letterSpacing: -0.3 },
  subtitle: { fontSize: 13, lineHeight: 18, marginTop: 2 },
});
