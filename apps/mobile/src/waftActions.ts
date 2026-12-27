import { api, ApiError, PublicCard } from "./api";
import { getActiveEvent, setActiveEvent } from "./eventContext";

// What a Waft code does once acted on, shared by the scanner (immediately)
// and links opened from outside the app (after a confirm).

export interface ConnectionResult {
  card: PublicCard;
  alreadyConnected: boolean;
  eventName?: string;
  icebreaker?: string;
  connectedSince?: string;
  metAt?: string;
}

export async function connectWithCard(code: string): Promise<ConnectionResult> {
  const activeEvent = getActiveEvent();
  const card = await api.card(code);
  const result = await api.connect(card.id, activeEvent?.id);
  // Re-read the card now that we're connected: connection-tier socials
  // were hidden from the pre-connect read. Fall back to what we have.
  const fullCard = await api.card(code).catch(() => card);
  return {
    card: fullCard,
    alreadyConnected: result.status === "already_connected",
    eventName: activeEvent?.name,
    icebreaker: result.icebreaker,
    connectedSince: result.connectedSince,
    metAt: result.metAt,
  };
}

export interface CheckinResult {
  event: { id: string; name: string; location?: string | null };
  icebreaker?: string;
}

export async function checkInWithCode(code: string): Promise<CheckinResult> {
  const event = await api.eventByCode(code);
  const result = await api.checkin(event.id);
  setActiveEvent({ id: event.id, name: event.name });
  return { event, icebreaker: result.icebreaker };
}

export function errorMessage(e: any): string {
  if (e?.status === 401) return "Sign in to connect.";
  if (e?.body?.error === "cannot_connect_to_self") return "That's your own card!";
  if (e?.body?.error === "event_ended") return "This event has ended.";
  if (e?.body?.error === "not_checked_in") return "Check into the event again, then scan.";
  if (e instanceof ApiError && e.status === 404) return "That code isn't active anymore.";
  if (e instanceof ApiError) return "Couldn't connect. Try again in a moment.";
  return "Couldn't reach Waft. Check your connection.";
}

/** "Connected since Dec 9 at YC Demo Day"; the year appears once it's not this one. */
function connectedSinceLine(since?: string, metAt?: string): string {
  const date = since ? new Date(since) : null;
  if (!date || Number.isNaN(date.getTime())) return "You're already connected";
  const day = date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(date.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }),
  });
  return metAt ? `Connected since ${day} at ${metAt}` : `Connected since ${day}`;
}

export function connectionSubtitle(result: ConnectionResult): string {
  if (result.alreadyConnected) return connectedSinceLine(result.connectedSince, result.metAt);
  return result.eventName ? `Connected at ${result.eventName}` : "New connection";
}
