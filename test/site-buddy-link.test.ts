import { describe, expect, test } from "bun:test"
import { relayAddress, trustedRelayHost } from "../src/shared/protocol"
import { pairingLink } from "../src/status/pairing-link"

// Site Buddy's pairing link (onboarding.html#relay=wss://…&port=…&code=…) and the rule for which hosts it may name.
// A link is how a relay gets to drive tabs in this browser, so both are checked here apart from the pages.

describe("a Site Buddy pairing link", () => {
  test("carries the relay, the port behind it and the code", () => {
    expect(pairingLink("#relay=wss://cell-7.mysitebuddy.site&port=19988&code=CF9F-W4SM")).toEqual({
      code: "CF9F-W4SM",
      port: 19988,
      relay: "wss://cell-7.mysitebuddy.site",
    })
  })

  test("keeps a port typed on the relay address, and takes any port behind it", () => {
    expect(pairingLink("#relay=wss://cell-7.mysitebuddy.site:8443&port=41000&code=CF9FW4SM")).toEqual({
      code: "CF9FW4SM",
      port: 41000,
      relay: "wss://cell-7.mysitebuddy.site:8443",
    })
  })

  test("is refused whole when the relay isn't wss://, has a path, or the port behind it is missing or not a port", () => {
    for (const hash of [
      "#relay=ws://cell-7.mysitebuddy.site&port=19988&code=CF9F-W4SM",
      "#relay=cell-7.mysitebuddy.site&port=19988&code=CF9F-W4SM",
      "#relay=https://cell-7.mysitebuddy.site&port=19988&code=CF9F-W4SM",
      "#relay=wss://cell-7.mysitebuddy.site/elsewhere&port=19988&code=CF9F-W4SM",
      "#relay=wss://user@cell-7.mysitebuddy.site&port=19988&code=CF9F-W4SM",
      "#relay=wss://cell-7.mysitebuddy.site&code=CF9F-W4SM",
      "#relay=wss://cell-7.mysitebuddy.site&port=0&code=CF9F-W4SM",
      "#relay=wss://cell-7.mysitebuddy.site&port=70000&code=CF9F-W4SM",
      "#relay=wss://cell-7.mysitebuddy.site&port=19988.5&code=CF9F-W4SM",
      "#relay=wss://cell-7.mysitebuddy.site&port=19988",
      "#relay=wss://cell-7.mysitebuddy.site&port=19988&code=nope",
    ])
      expect(pairingLink(hash), hash).toBeUndefined()
  })

  test("leaves install's own link as it was: a code, and a port only from the relay's range", () => {
    expect(pairingLink("#code=CF9F-W4SM")).toEqual({ code: "CF9F-W4SM" })
    expect(pairingLink("#code=CF9F-W4SM&port=19990")).toEqual({ code: "CF9F-W4SM", port: 19990 })
    expect(pairingLink("#code=CF9F-W4SM&port=41000")).toEqual({ code: "CF9F-W4SM" })
  })
})

describe("a relay address", () => {
  test("is secure only when written with wss://", () => {
    expect(relayAddress("wss://cell-7.mysitebuddy.site")).toEqual({ host: "cell-7.mysitebuddy.site", secure: true })
    expect(relayAddress("wss://cell-7.mysitebuddy.site:8443/extension")).toEqual({ host: "cell-7.mysitebuddy.site", port: 8443, secure: true })
    expect(relayAddress("ws://devbox:19990")).toEqual({ host: "devbox", port: 19990 })
    expect(relayAddress("devbox")).toEqual({ host: "devbox" })
  })
})

describe("the hosts a pairing link may name", () => {
  test("are the relays' own domain and names under it, however they're cased or dotted", () => {
    for (const host of ["mysitebuddy.site", "browser-t1.mysitebuddy.site", "a.b.mysitebuddy.site", "BROWSER-T1.MySiteBuddy.Site", "browser-t1.mysitebuddy.site."])
      expect(trustedRelayHost(host, false), host).toBe(true)
  })

  test("are never where sites or the panel live: anyone with a site holds a name under the sites' domain", () => {
    for (const host of ["shop.mysitebuddy.dev", "browser-t1.mysitebuddy.dev", "mysitebuddy.dev", "buddy.mysitebuddy.ai", "browser-t1.mysitebuddy.ai"]) {
      expect(trustedRelayHost(host, false), host).toBe(false)
      expect(trustedRelayHost(host, true), `${host} in a development build`).toBe(false)
    }
  })

  test("are nothing that only looks like them", () => {
    for (const host of [
      "evil.example",
      "evilmysitebuddy.site",
      "mysitebuddy.site.evil.example",
      "mysitebuddy.sitee",
      "mysitebuddy.com",
      "xn--mysitebudy-1cb.site",
      "127.0.0.1",
      "localhost",
      "",
    ])
      expect(trustedRelayHost(host, false), host).toBe(false)
  })

  test("include a throwaway tunnel only for a development build", () => {
    expect(trustedRelayHost("some-words.trycloudflare.com", true)).toBe(true)
    expect(trustedRelayHost("some-words.trycloudflare.com", false)).toBe(false)
    expect(trustedRelayHost("trycloudflare.com.evil.example", true)).toBe(false)
  })
})

describe("the pages a web page may open", () => {
  test("are the pairing page alone, and only from Site Buddy's panel", async () => {
    const manifest = await Bun.file(new URL("../public/manifest.json", import.meta.url)).json()
    expect(manifest.web_accessible_resources).toEqual([
      { resources: ["onboarding.html"], matches: ["https://buddy.mysitebuddy.ai/*", "https://ddev-admin.ddev.site/*"] },
    ])
    expect(manifest.externally_connectable).toBeUndefined()
  })
})
