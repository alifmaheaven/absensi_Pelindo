import React, { useMemo } from "react";
import {
  RefreshControl,
  ScrollView,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import ScreenHeader from "@/components/ui/ScreenHeader";
import * as Haptics from "expo-haptics";
import { useThemeColors, type ThemeColors } from "@/hooks/use-theme-color";
import { useTabBarInset } from "@/hooks/use-tab-bar-inset";

export interface ScreenContainerProps {
  title?: string;
  subtitle?: string;
  showBackButton?: boolean;
  onBackPress?: () => void;
  rightAction?: React.ReactNode;
  children: React.ReactNode;
  scrollable?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  contentPadding?: number;
  style?: StyleProp<ViewStyle>;
  contentContainerStyle?: StyleProp<ViewStyle>;
}

export default function ScreenContainer({
  title,
  subtitle,
  showBackButton = false,
  onBackPress,
  rightAction,
  children,
  scrollable = true,
  refreshing = false,
  onRefresh,
  contentPadding = 16,
  style,
  contentContainerStyle,
}: ScreenContainerProps) {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const tabInset = useTabBarInset();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const handleRefresh = () => {
    if (!onRefresh) return;
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {
      // safe fallback on unsupported hardware
    }
    onRefresh();
  };

  const hasHeader = Boolean(title || showBackButton || rightAction);

  return (
    <View style={[styles.container, style]}>
      {hasHeader && (
        <ScreenHeader title={title} subtitle={subtitle} back={showBackButton} onBack={onBackPress} action={rightAction} />
      )}

      {scrollable ? (
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingHorizontal: contentPadding,
              paddingTop: hasHeader ? 12 : Math.max(insets.top, 12),
              paddingBottom: 24 + (tabInset || Math.max(insets.bottom, 16)),
            },
            contentContainerStyle,
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            onRefresh ? (
              <RefreshControl
                refreshing={refreshing}
                onRefresh={handleRefresh}
                colors={[colors.primary]}
                tintColor={colors.refreshTint}
              />
            ) : undefined
          }
        >
          {children}
        </ScrollView>
      ) : (
        <View
          style={[
            styles.nonScrollContent,
            {
              paddingHorizontal: contentPadding,
              paddingTop: hasHeader ? 12 : Math.max(insets.top, 12),
              paddingBottom: 24 + (tabInset || Math.max(insets.bottom, 16)),
            },
            contentContainerStyle,
          ]}
        >
          {children}
        </View>
      )}
    </View>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: c.background,
    },
    scrollView: {
      flex: 1,
    },
    scrollContent: {
      flexGrow: 1,
    },
    nonScrollContent: {
      flex: 1,
    },
  });
