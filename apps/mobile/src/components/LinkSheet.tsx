import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import Svg from "react-native-svg";
import { api, PublicCard } from "../api";
import { IncomingLink } from "../links";
import { colors, radii } from "../theme";
import {
  checkInWithCode,
  CheckinResult,
  connectionSubtitle,
  ConnectionResult,
  connectWithCard,
  errorMessage,
} from "../waftActions";
import { AvatarNode } from "./AvatarNode";
import { ConnectionCard, EventPreview, ScanOverlay } from "./scan";
import { AppButton } from "./UI";

type State =
  | { kind: "loading" }
  | { kind: "confirmCard"; card: PublicCard; busy: boolean }
  | { kind: "confirmEvent"; name: string; location?: string | null; busy: boolean }
  | { kind: "connected"; result: ConnectionResult }
  | { kind: "checkedIn"; result: CheckinResult }
  | { kind: "error"; message: string };

interface Props {
  link: Extract<IncomingLink, { code: string }>;
  onClose: () => void;
  onConnected: () => void;
  onCheckedIn: () => void;
}

/**
 * Handles a card or event link opened from outside the app. Unlike a scan,
 * a link can come from anywhere, so nothing happens until the user confirms.
 */
export function LinkSheet({ link, onClose, onConnected, onCheckedIn }: Props) {
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    let stale = false;
    async function preview(): Promise<State> {
      if (link.type === "event") {
        const event = await api.eventByCode(link.code);
        return { kind: "confirmEvent", name: event.name, location: event.location, busy: false };
      }
      const [card, me] = await Promise.all([api.card(link.code), api.me().catch(() => null)]);
      if (card.id === me?.id) return { kind: "error", message: "That's your own card!" };
      return { kind: "confirmCard", card, busy: false };
    }
    preview()
      .catch((e): State => ({ kind: "error", message: errorMessage(e) }))
      .then((next) => {
        if (!stale) setState(next);
      });
    return () => {
      stale = true;
    };
  }, [link]);

  async function confirm() {
    if (state.kind !== "confirmCard" && state.kind !== "confirmEvent") return;
    setState({ ...state, busy: true });
    try {
      if (state.kind === "confirmCard") {
        setState({ kind: "connected", result: await connectWithCard(link.code) });
      } else {
        setState({ kind: "checkedIn", result: await checkInWithCode(link.code) });
      }
    } catch (e) {
      setState({ kind: "error", message: errorMessage(e) });
    }
  }

  return (
    <ScanOverlay visible>
      {state.kind === "connected" ? (
        <ConnectionCard
          profile={state.result.card}
          subtitle={connectionSubtitle(state.result)}
          icebreaker={state.result.icebreaker}
          onDone={onConnected}
          doneLabel="Done"
          delayMs={0}
        />
      ) : state.kind === "checkedIn" ? (
        <EventPreview
          visible
          eventName={state.result.event.name}
          location={state.result.event.location}
          icebreaker={state.result.icebreaker}
          onDone={onCheckedIn}
        />
      ) : (
        <View style={styles.sheet}>
          {state.kind === "loading" && <ActivityIndicator color={colors.accent} />}
          {state.kind === "error" && <Text style={styles.title}>{state.message}</Text>}
          {state.kind === "confirmCard" && (
            <>
              <View style={styles.avatar}>
                <Svg width={64} height={64}>
                  <AvatarNode
                    x={32}
                    y={32}
                    r={24}
                    color={state.card.avatar?.color ?? colors.accent}
                    shape={state.card.avatar?.shape}
                    initial={state.card.name.charAt(0)}
                  />
                </Svg>
              </View>
              <Text style={styles.title}>Connect with {state.card.name}?</Text>
              <AppButton title="Connect" onPress={confirm} busy={state.busy} />
            </>
          )}
          {state.kind === "confirmEvent" && (
            <>
              <Text style={styles.title}>Check in to {state.name}?</Text>
              {state.location ? <Text style={styles.detail}>{state.location}</Text> : null}
              <AppButton title="Check in" onPress={confirm} busy={state.busy} />
            </>
          )}
          <AppButton
            title={state.kind === "error" ? "Close" : "Not now"}
            variant="ghost"
            onPress={onClose}
            disabled={"busy" in state && state.busy}
          />
        </View>
      )}
    </ScanOverlay>
  );
}

const styles = StyleSheet.create({
  sheet: {
    marginHorizontal: 20,
    marginBottom: 30,
    padding: 24,
    gap: 14,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  avatar: { alignItems: "center" },
  title: { color: colors.text, fontSize: 20, fontWeight: "700", textAlign: "center" },
  detail: { color: colors.textMuted, textAlign: "center" },
});
