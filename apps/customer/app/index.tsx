import { Redirect } from "expo-router";
import { useAppStore } from "../store/appStore";

/** Boot gate: first-run → onboarding, otherwise straight to the map home. */
export default function Index() {
  const done = useAppStore((s) => s.onboardingComplete);
  return <Redirect href={done ? "/home" : "/onboarding"} />;
}
