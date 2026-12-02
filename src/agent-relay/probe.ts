// Asking a port whether a browse relay answers there. The relay's open /version identifies it (cli/src/relay.ts); the
// status page uses this to tell "no relay yet" from "a relay that hasn't paired with this browser", and the worker
// uses it to find a relay that moved to a fallback port.

/** Whether a browse relay answers on this computer's relay port; "unknown" until the first probe ends. */
export type RelayProbe = "unknown" | "absent" | "found" | "install-waiting"

/**
 * Whether a /version answer is a browse relay's. Every browse relay has sent `buildId`, `startedAt` and a numeric
 * `shutdownProtocol` beside `version` and `instanceId`; another program's server (Playwriter 0.12.0 answers `version`,
 * `pid` and `activeExecutes`, sometimes an `instanceId`) does not.
 */
// Mirrors cli/src/relay/port.ts `isBrowseVersion` and rust/crates/browse-relay/src/protocol.rs `is_browse_version`.
function isBrowseRelay(reply: Record<string, unknown>): boolean {
  return typeof reply.version === "string" &&
    typeof reply.instanceId === "string" &&
    typeof reply.buildId === "string" &&
    typeof reply.startedAt === "string" &&
    typeof reply.shutdownProtocol === "number"
}

/**
 * What a GET of the relay's /version answered: found for browse's own reply, or for the relay's refusal of a
 * cross-site browser request; absent for anything else, or no answer.
 */
export function relayProbeResult(status: number | undefined, body: unknown): Exclude<RelayProbe, "unknown"> {
  if (status === undefined || typeof body !== "object" || body === null) return "absent"
  const reply = body as Record<string, unknown>
  if ((status === 200 && isBrowseRelay(reply)) ||
      (status === 403 && typeof reply.error === "string" && /Cross-origin browser requests/.test(reply.error)))
    return reply.installWaiting === true ? "install-waiting" : "found"
  return "absent"
}

/**
 * GETs the relay's open /version on `port` and says what answered. Anything that isn't browse's own reply, or no
 * answer within `timeoutMs`, reads as absent. Sent without credentials: whoever holds the port can't learn anything.
 */
export async function probeRelayPort(port: number, timeoutMs = 2_000): Promise<Exclude<RelayProbe, "unknown">> {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/version`, {
      headers: { "x-browse-install": "probe" },
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
    })
    return relayProbeResult(response.status, await response.json().catch(() => undefined))
  } catch {
    return "absent"
  }
}

/**
 * Site Buddy: whether a relay answers behind a wss:// address, asked over https before the socket is dialled. Chrome
 * lists every failed WebSocket handshake among the extension's errors, and a stopped site would fill that list on
 * every retry; a fetch that comes back with the tunnel's own error page, or not at all, is logged nowhere.
 */
export async function secureRelayAnswers(host: string, port: number, timeoutMs = 4_000): Promise<boolean> {
  try {
    const response = await fetch(`https://${host}:${port}/version`, {
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
    })
    return relayProbeResult(response.status, await response.json().catch(() => undefined)) !== "absent"
  } catch {
    return false
  }
}
