import { useEffect } from "react";
import { Stack } from "expo-router";
import { ConvexProvider } from "convex/react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { convex } from "../lib/convex";
import { ThemeProvider } from "../theme/theme";
import { installWebHead } from "../lib/webBootstrap";

export default function RootLayout() {
  useEffect(() => {
    installWebHead();
  }, []);

  return (
    <ConvexProvider client={convex}>
      <ThemeProvider>
        <SafeAreaProvider>
          <StatusBar style="light" />
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: "#FFFFFF" },
              animation: "fade",
            }}
          />
        </SafeAreaProvider>
      </ThemeProvider>
    </ConvexProvider>
  );
}
