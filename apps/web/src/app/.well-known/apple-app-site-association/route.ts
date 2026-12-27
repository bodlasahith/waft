// Tells iOS which getwaft.app links open in the Waft app (Universal Links).
// Apple fetches this through its CDN, which caches it, so it must be live and
// correct before an app build with the matching associatedDomains ships.

// TODO(Sahith): the 10-character Team ID from developer.apple.com → Membership.
// It isn't a secret; it's public in this file by design.
const APPLE_TEAM_ID: string = "TEAM_ID_PLACEHOLDER";
const BUNDLE_ID = "com.getwaft.app";

export const dynamic = "force-static";

export function GET() {
  // Until the real Team ID is in, 404 rather than let Apple cache a bad file.
  if (!/^[A-Z0-9]{10}$/.test(APPLE_TEAM_ID)) {
    return new Response("Not found", { status: 404 });
  }
  return Response.json({
    applinks: {
      details: [
        {
          appIDs: [`${APPLE_TEAM_ID}.${BUNDLE_ID}`],
          components: [
            { "/": "/c/?*", comment: "A person's card" },
            { "/": "/e/?*", comment: "Event check-in by code" },
            { "/": "/event/?*", comment: "An event's live wall" },
          ],
        },
      ],
    },
  });
}
