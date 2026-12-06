import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Share, StyleSheet, Text, View } from "react-native";

import { api, MyProfile } from "../api";
import { CARD_ORIGIN } from "../config";
import { colors, radii } from "../theme";

import { EditSocialsScreen } from "./EditSocialsScreen";
import { AvatarPickerScreen } from "./AvatarPickerScreen";


import { QRCard } from "../components/qr/QRCard";

export function CardScreen() {
  const [profile, setProfile] = useState<MyProfile | null>(null);

  const [error, setError] = useState<string | null>(null);

  const [editing, setEditing] = useState(false);

  const [pickingAvatar, setPickingAvatar] = useState(false);

  const load = useCallback(() => {
    api
      .me()
      .then((p) => {
        setProfile(p);
        setError(null);
      })
      .catch((e) =>
        setError(
          e.status === 401
            ? "Sign in to get your Waft card."
            : "Couldn't load your Waft card."
        )
      );
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (error) {
    return (
      <View style={styles.center}>
        <Text style={styles.error}>{error}</Text>
      </View>
    );
  }

  if (!profile) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }

  if (editing) {
    return (
      <EditSocialsScreen
        socials={profile.social_links}
        onChanged={load}
        onClose={() => setEditing(false)}
      />
    );
  }

  if (pickingAvatar) {
    return (
      <AvatarPickerScreen
        current={profile.avatar}
        initial={profile.name.charAt(0).toUpperCase()}
        onDone={() => {
          setPickingAvatar(false);
          load();
        }}
      />
    );
  }

  const hasSocials = profile.social_links.length > 0;

  // The same URL the QR encodes, so a shared link opens the web card (or the
  // app, once universal links land) exactly like a scan would.
  function shareCard() {
    const url = `${CARD_ORIGIN}/c/${profile!.card_code}`;
    Share.share({ message: `Connect with ${profile!.name} on Waft: ${url}` }).catch(() => {});
  }

  return (
    // Scrollable so the card plus the action row never clips on small phones.
    <ScrollView contentContainerStyle={styles.container}>
      <QRCard
        profile={profile}
        onEditAvatar={() => setPickingAvatar(true)}
        onEditSocials={() => setEditing(true)}
      />
      {hasSocials ? (
        <Pressable
          style={({ pressed }) => [styles.share, pressed && styles.pressed]}
          onPress={shareCard}
          accessibilityRole="button"
        >
          <Text style={styles.shareText}>Share my card</Text>
        </Pressable>
      ) : (
        // First run: an empty card gives whoever scans it nothing, so make
        // adding socials the obvious next step instead of a footer link.
        <Pressable
          style={({ pressed }) => [styles.setup, pressed && styles.pressed]}
          onPress={() => setEditing(true)}
          accessibilityRole="button"
        >
          <Text style={styles.setupTitle}>Add your socials →</Text>
          <Text style={styles.setupBody}>
            Your card is empty, so people who scan it won't find a way to reach you.
          </Text>
        </Pressable>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "center",

    paddingHorizontal: 24,
    paddingVertical: 32,
  },

  center: {
    flex: 1,

    justifyContent: "center",

    alignItems: "center",

    padding: 24,
  },

  error: {
    textAlign: "center",
    color: "#9CA3AF",
  },

  share: {
    marginTop: 20,
    paddingVertical: 12,
    paddingHorizontal: 28,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },

  shareText: { color: colors.text, fontWeight: "600", fontSize: 15 },

  setup: {
    marginTop: 20,
    alignSelf: "stretch",
    padding: 16,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
    gap: 4,
  },

  setupTitle: { color: colors.text, fontWeight: "700", fontSize: 16 },

  setupBody: { color: colors.textMuted, lineHeight: 20 },

  pressed: { opacity: 0.7 },
});