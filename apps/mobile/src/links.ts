import { useCallback, useEffect, useState } from "react";
import * as Linking from "expo-linking";
import { CARD_ORIGIN } from "./config";

/**
 * Waft QR payloads are web URLs so native cameras work without the app:
 *   <CARD_ORIGIN>/c/<cardCode>   — a person's card
 *   <CARD_ORIGIN>/e/<eventCode>  — an event room
 */
export function parseWaftUrl(data: string): { type: "card" | "event"; code: string } | null {
  if (!data.startsWith(`${CARD_ORIGIN}/`)) return null;
  const [kind, code] = data.slice(CARD_ORIGIN.length + 1).split("/");
  if (kind === "c" && code) return { type: "card", code };
  if (kind === "e" && code) return { type: "event", code };
  return null;
}

/** A link that opened the app from outside (Universal Link), as opposed to an in-app scan. */
export type IncomingLink =
  | { type: "card"; code: string }
  | { type: "event"; code: string }
  /** An event's live wall page, <CARD_ORIGIN>/event/<eventId>. */
  | { type: "wall"; eventId: string };

// Dev builds also accept waft://c/<code> etc., since the simulator can't open
// the app through a Universal Link until the domain association is live.
const LINK_PREFIXES = __DEV__ ? [`${CARD_ORIGIN}/`, "waft://"] : [`${CARD_ORIGIN}/`];

/**
 * Stricter than parseWaftUrl because anyone can craft one of these: the code
 * goes into API paths, so only the characters real codes and ids use get
 * through. Query strings and fragments (share trackers add them) are dropped.
 */
export function parseIncomingLink(url: string): IncomingLink | null {
  const prefix = LINK_PREFIXES.find((p) => url.startsWith(p));
  if (!prefix) return null;
  const path = url.slice(prefix.length).split(/[?#]/)[0];
  const match = path.match(/^(c|e|event)\/([A-Za-z0-9_-]+)\/?$/);
  if (!match) return null;
  const [, kind, id] = match;
  if (kind === "c") return { type: "card", code: id };
  if (kind === "e") return { type: "event", code: id };
  return { type: "wall", eventId: id };
}

/**
 * The most recent link that opened the app, held until `clear` is called so
 * it survives sign-in and onboarding. Each arrival is a new object, so opening
 * the same link twice is seen twice. waft:// OAuth redirects don't parse as
 * links and stay with SignInScreen.
 */
export function useIncomingLink() {
  const [link, setLink] = useState<IncomingLink | null>(null);

  useEffect(() => {
    let receivedLive = false;
    const sub = Linking.addEventListener("url", ({ url }) => {
      const parsed = parseIncomingLink(url);
      if (!parsed) return;
      receivedLive = true;
      setLink(parsed);
    });
    Linking.getInitialURL().then((url) => {
      // A link that arrived while this resolved is newer than the launch one.
      const parsed = url && !receivedLive ? parseIncomingLink(url) : null;
      if (parsed) setLink(parsed);
    });
    return () => sub.remove();
  }, []);

  const clear = useCallback(() => setLink(null), []);
  return { link, clear };
}
