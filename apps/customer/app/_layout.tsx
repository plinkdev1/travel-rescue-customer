import { useEffect } from "react";
import { Stack } from "expo-router";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { AuthProvider } from "../lib/auth";
import { ThemeProvider } from "../theme/theme";
import { installWebHead } from "../lib/webBootstrap";

export default function RootLayout() {
  useEffect(() => {
    installWebHead();
  }, []);

  return (
    // AuthProvider is the Convex provider too: it connects to the backend and
    // carries the session on every call.
    <AuthProvider>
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
    </AuthProvider>
  );
}
