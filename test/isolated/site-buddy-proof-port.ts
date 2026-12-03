import { expect, test } from "bun:test"
import { installChrome, settle } from "../chrome-stub"
import { installFakeRelaySocket } from "../relay-stub"

// Behind a wss:// address the extension dials 443, but the relay proves itself with the port it listens on. A Site
// Buddy link stores that port (agentRelayProofPort); the handshake must use it, or a relay on any port but 19988 is
// taken for an impostor. The scripted relay here listens on 41000 and holds this browser's token.

const RELAY_PORT = 41000
const TOKEN = "t".repeat(43)
const stub = installChrome()
;(globalThis as { __OPENCODE_BROWSER_BUILD__?: string }).__OPENCODE_BROWSER_BUILD__ = "test"
const socket = installFakeRelaySocket({ port: RELAY_PORT, token: TOKEN })
globalThis.fetch = (async (input: string | URL) =>
  String(input).endsWith("/version")
    ? Response.json({ version: "0.1.5", instanceId: "i", buildId: "b", startedAt: "s", shutdownProtocol: 2 })
    : new Response("not found", { status: 404 })) as typeof fetch

await stub.chrome.storage.local.set({
  agentRelayAddress: "wss://cell-7.mysitebuddy.site",
  agentRelayTokens: { "cell-7.mysitebuddy.site:443": TOKEN },
})
const { createAgentRelay } = await import("../../src/background/agent-relay")
const relay = createAgentRelay({ changed: () => {}, badgesChanged: () => {} })
const until = async (check: () => boolean) => {
  for (let i = 0; i < 300 && !check(); i++) await settle()
  expect(check()).toBe(true)
}

const sent = (method: string) => socket().received.some((message) => message.method === method)
const eventually = async (check: () => boolean, ms = 5_000) => {
  const end = Date.now() + ms
  while (!check() && Date.now() < end) await new Promise((resolve) => setTimeout(resolve, 20))
  expect(check()).toBe(true)
}

test("without the stored port the proof is made for 19988, and the relay on 41000 is not believed", async () => {
  await until(() => sent("hello"))
  for (let i = 0; i < 20; i++) await settle()
  expect(socket().url).toBe("wss://cell-7.mysitebuddy.site:443/extension")
  expect(sent("auth.response")).toBe(false)
  expect(relay.state().status).not.toBe("connected")
})

test("with the port a Site Buddy link stored, the same relay is believed and the browser connects", async () => {
  await stub.chrome.storage.local.set({ agentRelayProofPort: RELAY_PORT })
  const first = socket()
  // The connection drops (not a refusal, which would set the token aside) and the extension dials again.
  first.drop(1006)
  await eventually(() => socket() !== first && sent("auth.response"))
  await eventually(() => relay.state().status === "connected")
})
