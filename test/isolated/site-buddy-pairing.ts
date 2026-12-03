import { expect, test } from "bun:test"
import type { AgentRelayState } from "../../src/shared/protocol"
import { installChrome, settle } from "../chrome-stub"

// What the background does with a Site Buddy pairing link (handshake.ts pairLink) and how it reaches a relay behind
// wss:// (agent-relay.ts start): the host gate, what a link stores, and the quiet /version check that comes before
// every dial so a stopped site puts no failed handshake in Chrome's error list. No relay and no network: WebSocket
// and fetch are fakes.

const stub = installChrome()
;(globalThis as { __OPENCODE_BROWSER_BUILD__?: string }).__OPENCODE_BROWSER_BUILD__ = "test"

class FakeWebSocket {
  static readonly CONNECTING = 0
  static readonly OPEN = 1
  static readonly CLOSING = 2
  static readonly CLOSED = 3
  static readonly made: FakeWebSocket[] = []
  readyState = FakeWebSocket.CONNECTING
  onopen: ((event: unknown) => void) | null = null
  onmessage: ((event: unknown) => void) | null = null
  onclose: ((event: unknown) => void) | null = null
  constructor(readonly url: string) {
    FakeWebSocket.made.push(this)
  }
  sent: string[] = []
  send(message: string) { this.sent.push(message) }
  close(code = 1006, reason = "") {
    if (this.readyState === FakeWebSocket.CLOSED) return
    this.readyState = FakeWebSocket.CLOSED
    queueMicrotask(() => this.onclose?.({ code, reason, wasClean: false }))
  }
}

const RELAY_VERSION = { version: "0.1.5", instanceId: "i", buildId: "b", startedAt: "s", shutdownProtocol: 2 }
/** What https://<host>/version answers, by host; a host that isn't listed doesn't answer at all. */
const answers = new Map<string, Response | (() => Response)>()
const asked: string[] = []
globalThis.fetch = (async (input: string | URL) => {
  const url = new URL(String(input))
  if (url.pathname.endsWith("/relay-pairing.json")) return new Response("not found", { status: 404 })
  asked.push(String(input))
  const answer = answers.get(url.hostname)
  if (answer === undefined) throw new TypeError("Failed to fetch")
  return typeof answer === "function" ? answer() : answer.clone()
}) as typeof fetch
;(globalThis as { WebSocket: unknown }).WebSocket = FakeWebSocket

const manifest = { version: "0.0.0-test" } as { version: string; update_url?: string }
;(stub.chrome.runtime as unknown as { getManifest: () => typeof manifest }).getManifest = () => manifest

const { createAgentRelay } = await import("../../src/background/agent-relay")
const states: AgentRelayState[] = []
const relay = createAgentRelay({ changed: (state) => states.push(state), badgesChanged: () => {} })
const until = async (check: () => boolean) => {
  for (let i = 0; i < 200 && !check(); i++) await settle()
  expect(check()).toBe(true)
}
const stored = (key: string) => stub.chrome.storage.local.get(key).then((values: Record<string, unknown>) => values[key])
const dialled = () => FakeWebSocket.made.map((socket) => socket.url)

const CODE = "CF9FW4SM"

test("a link to a host that isn't Site Buddy's is refused, and nothing is stored or dialled", async () => {
  await until(() => relay.state().status === "unpaired")
  const before = FakeWebSocket.made.length
  for (const host of ["evil.example", "evilmysitebuddy.site", "mysitebuddy.site.evil.example"]) {
    expect(await relay.pairLink(CODE, 19988, `wss://${host}`), host).toBe(false)
  }
  await settle()
  expect(await stored("agentRelayAddress")).toBeUndefined()
  expect(await stored("agentRelayPairingCode")).toBeUndefined()
  expect(await stored("agentRelayProofPort")).toBeUndefined()
  expect(FakeWebSocket.made.length).toBe(before)
  expect(asked.some((url) => url.includes("evil"))).toBe(false)
})

test("a link that isn't wss://, or names no port behind the relay, is refused", async () => {
  expect(await relay.pairLink(CODE, 19988, "ws://cell-7.mysitebuddy.site")).toBe(false)
  expect(await relay.pairLink(CODE, 19988, "cell-7.mysitebuddy.site")).toBe(false)
  expect(await relay.pairLink(CODE, undefined, "wss://cell-7.mysitebuddy.site")).toBe(false)
  expect(await stored("agentRelayAddress")).toBeUndefined()
})

test("a store build refuses a throwaway tunnel that a development build takes", async () => {
  manifest.update_url = "https://clients2.google.com/service/update2/crx"
  expect(await relay.pairLink(CODE, 19988, "wss://some-words.trycloudflare.com")).toBe(false)
  expect(await stored("agentRelayAddress")).toBeUndefined()
  delete manifest.update_url
})

test("a Site Buddy link stores the relay, the port behind it and the code; a stopped site is asked quietly and never dialled", async () => {
  const before = FakeWebSocket.made.length
  expect(await relay.pairLink(CODE, 41000, "wss://cell-7.mysitebuddy.site")).toBe(true)
  expect(await stored("agentRelayAddress")).toBe("wss://cell-7.mysitebuddy.site")
  expect(await stored("agentRelayProofPort")).toBe(41000)
  expect(await stored("agentRelayPairingCode")).toBe(CODE)

  await until(() => asked.includes("https://cell-7.mysitebuddy.site:443/version"))
  await until(() => relay.state().status === "offline")
  expect(relay.state().relay).toEqual({ address: "wss://cell-7.mysitebuddy.site:443", remote: true })
  expect(FakeWebSocket.made.length).toBe(before)
})

test("a tunnel's own error page is not a relay: still no dial", async () => {
  const before = FakeWebSocket.made.length
  answers.set("cell-7.mysitebuddy.site", () => new Response("error code: 1033", { status: 530 }))
  const askedBefore = asked.length
  relay.reconnect()
  await until(() => asked.length > askedBefore)
  await settle()
  expect(FakeWebSocket.made.length).toBe(before)
  expect(relay.state().status).toBe("offline")
})

test("once the relay answers /version, the extension dials it over wss on 443", async () => {
  answers.set("cell-7.mysitebuddy.site", () => Response.json(RELAY_VERSION))
  relay.reconnect()
  await until(() => dialled().includes("wss://cell-7.mysitebuddy.site:443/extension"))
})

test("a new link replaces a working address, because that is how the user switches sites", async () => {
  answers.set("cell-9.mysitebuddy.site", () => Response.json(RELAY_VERSION))
  expect(await relay.pairLink("ZYXW9876", 19988, "wss://cell-9.mysitebuddy.site")).toBe(true)
  expect(await stored("agentRelayAddress")).toBe("wss://cell-9.mysitebuddy.site")
  expect(await stored("agentRelayProofPort")).toBe(19988)
  await until(() => dialled().includes("wss://cell-9.mysitebuddy.site:443/extension"))
})
