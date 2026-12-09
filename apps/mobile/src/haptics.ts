// expo-haptics is a native module; binaries built before it was added (and
// OTA updates landing on them) don't have it, so load it defensively and make
// every call a no-op when it's missing.
let Haptics: typeof import("expo-haptics") | null = null;
try {
  Haptics = require("expo-haptics");
} catch {
  Haptics = null;
}

export function haptic(kind: "success" | "light") {
  if (!Haptics) return;
  const done =
    kind === "success"
      ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  done.catch(() => {});
}
