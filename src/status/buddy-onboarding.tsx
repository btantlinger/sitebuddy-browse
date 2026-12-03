// Site Buddy's onboarding page (onboarding.html): opened on install, by the toolbar button while this browser isn't
// connected, and by the pairing link the Site Buddy panel hands out (onboarding.html#relay=wss://…&port=…&code=…).
// It replaces upstream's page (onboarding.tsx, kept untouched so upstream changes still merge): there is no install
// on this computer, no relay to find here and nothing to type. The user clicks "Connect your browser" on their site in
// Site Buddy, and this page says what happened.
import { createEffect, createMemo, createSignal, Match, Show, Switch, type JSX } from "solid-js"
import { render } from "solid-js/web"
import { Button } from "@opencode/ui/button"
import { Icon } from "@opencode/ui/icon"
import { TextInput } from "@opencode/ui/text-input"
import { developmentBuild, trustedRelayHost, type AgentRelayState } from "../shared/protocol"
import { pairingLink, type PairingLink } from "./pairing-link"
import { applyColorScheme, Brand, createRelay, Note } from "./ui"
import "./onboarding.css"

// Take the link from the URL, then drop the fragment from the address bar and history before anything else: the code
// in it works once and should not sit in a bookmark or a screenshot. A link is never acted on by itself: it names a
// computer that will get to drive tabs here, so the page shows that name and waits for a click.
// The panel may open this page (web_accessible_resources), so a page there could also put it in a frame and dress
// the confirm button up as something else. Framed, the link is ignored: the page shows its ordinary self.
const linked: PairingLink | undefined = window.top === window ? pairingLink(location.hash) : undefined
const linkGiven = location.hash !== ""
if (location.hash !== "") history.replaceState(null, "", location.pathname + location.search)

const settingsUrl = () => chrome.runtime.getURL("settings.html")

/** The site's address without the scheme or port: what the user recognises. */
const siteName = (state: AgentRelayState | undefined) =>
  state?.relay.remote ? state.relay.address.replace(/^wss:\/\//, "").replace(/:\d+$/, "") : undefined

type Stage = "start" | "connecting" | "connected" | "refused" | "conflict" | "update"

function stageOf(state: AgentRelayState | undefined, sent: boolean): Stage {
  if (!state) return sent ? "connecting" : "start"
  if (state.status === "connected") return "connected"
  if (state.status === "conflict") return "conflict"
  if (state.status === "incompatible") return "update"
  if (state.codeRejected || state.status === "untrusted") return "refused"
  if (state.pairing === "none") return sent ? "connecting" : "start"
  return "connecting"
}

function Onboarding() {
  const relay = createRelay()
  const [sent, setSent] = createSignal(false)
  const [pasted, setPasted] = createSignal("")
  const [pasteError, setPasteError] = createSignal<string>()
  const [usedTab, setUsedTab] = createSignal(false)
  const [asking, setAsking] = createSignal<PairingLink | undefined>()

  const hostOf = (link: PairingLink) => (link.relay ?? "").replace(/^wss:\/\//, "").replace(/:\d+$/, "")
  /** Puts a link in front of the user, or says why it can't be used. */
  const offer = (link: PairingLink | undefined) => {
    if (!link || link.relay === undefined || link.port === undefined)
      return setPasteError("That isn't a Site Buddy connection link. Click Connect your browser on your site again.")
    if (!trustedRelayHost(hostOf(link), developmentBuild()))
      return setPasteError(`That link points to ${hostOf(link)}, which isn't a Site Buddy address, so it was ignored.`)
    setPasteError(undefined)
    setAsking(link)
  }
  if (linkGiven) offer(linked)

  const send = (link: PairingLink) => {
    if (link.relay === undefined || link.port === undefined) return false
    relay.send({ type: "pairing.link", code: link.code, port: link.port, relay: link.relay })
    setSent(true)
    return true
  }

  createEffect(() => {
    const state = relay.state()
    if (!state) return
    if (state.status === "connected" && state.tabs.length > 0) setUsedTab(true)
  })
  relay.onMessage((message) => {
    if (message?.type === "pairing.link.result" && !message.ok) {
      setSent(false)
      setPasteError("That connection link couldn't be used. Click Connect your browser on your site again.")
    }
  })

  const stage = createMemo(() => stageOf(relay.state(), sent()))
  const site = () => siteName(relay.state())

  const usePasted = () => {
    const text = pasted().trim()
    const hash = text.includes("#") ? text.slice(text.indexOf("#")) : text
    offer(pairingLink(hash))
    if (asking()) setPasted("")
  }

  return (
    <main class="page">
      <Brand />

      <section class="guide" aria-labelledby="guide-title">
        <header class="guide-head">
          <h1 id="guide-title" class="guide-title">
            Let Buddy use this browser
            <Show when={stage() === "connected"}>
              <span class="guide-connected">
                <span aria-hidden="true">·</span>
                <span class="ok">Connected</span>
              </span>
            </Show>
          </h1>
          <p class="guide-sub">
            Buddy opens his own tabs for your site's work, and can use a tab you lend him. He never touches your other
            tabs.
          </p>
        </header>

        <div class="guide-body">
          <div class="steps">
            <Step
              number={1}
              title="Connect from your site"
              done={stage() === "connected"}
              description={
                <Switch>
                  <Match when={stage() === "connected"}>
                    This browser is connected{site() ? ` to ${site()}` : ""}.
                  </Match>
                  <Match when={stage() === "start"}>
                    Open your site in Site Buddy and click <strong>Connect your browser</strong>. This page finishes the
                    rest by itself.
                  </Match>
                  <Match when={stage() === "connecting"}>
                    <Waiting>Connecting{site() ? ` to ${site()}` : ""}…</Waiting>
                  </Match>
                  <Match when={stage() === "refused"}>
                    That connection link was already used or has expired. Click <strong>Connect your browser</strong> on
                    your site again for a new one.
                  </Match>
                  <Match when={stage() === "conflict"}>
                    Another browser or browser profile is already connected to this site. Close Site Buddy there, then
                    click <strong>Connect your browser</strong> again.
                  </Match>
                  <Match when={stage() === "update"}>
                    This extension and your site don't match versions. Update the extension, then click{" "}
                    <strong>Connect your browser</strong> again.
                  </Match>
                </Switch>
              }
            >
              <Show when={asking()}>
                {(link) => (
                  <div class="confirm-link">
                    <p>
                      Let Buddy on <strong>{hostOf(link())}</strong> open and use tabs in this browser?
                      <Show when={stage() === "connected"}> This replaces the site this browser is connected to now.</Show>
                    </p>
                    <div class="paste-row">
                      <Button
                        size="small"
                        onClick={() => {
                          const chosen = link()
                          setAsking(undefined)
                          send(chosen)
                        }}
                      >
                        Connect this browser
                      </Button>
                      <Button size="small" variant="ghost" onClick={() => setAsking(undefined)}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                )}
              </Show>
              <Show when={!asking() && stage() !== "connected" && stage() !== "connecting"}>
                <details class="paste-link">
                  <summary>Have a connection link instead?</summary>
                  <div class="paste-row">
                    <TextInput
                      value={pasted()}
                      placeholder="Paste the link from Site Buddy"
                      onInput={(event: InputEvent & { currentTarget: HTMLInputElement }) => setPasted(event.currentTarget.value)}
                    />
                    <Button size="small" onClick={usePasted} disabled={pasted().trim() === ""}>
                      Connect
                    </Button>
                  </div>
                </details>
              </Show>
              <Show when={pasteError()}>{(message) => <Note tone="warn">{message()}</Note>}</Show>
            </Step>

            <Step
              number={2}
              title="Ask Buddy to use it"
              done={usedTab()}
              description={
                usedTab()
                  ? "Buddy opened a tab. You're set."
                  : "In a conversation on your site, ask Buddy for something that needs a browser, like checking a page on your live site."
              }
            >
              <Show when={stage() === "connected" && !usedTab()}>
                <Waiting>Watching for Buddy's first tab…</Waiting>
              </Show>
            </Step>
          </div>
        </div>

        <footer class="guide-foot">
          <Button size="small" variant="ghost" onClick={() => void chrome.tabs.create({ url: settingsUrl() })}>
            Open settings
          </Button>
          <span class="sep" aria-hidden="true" />
          <span class="muted">
            When Buddy needs you, for a login or a decision, the page shows a card. Do the step, then click Continue.
            To lend him a tab, click the Site Buddy button in the toolbar while you're on it.
          </span>
        </footer>
      </section>
    </main>
  )
}

/** One numbered step on the rail: the number turns into a check once it's done. */
function Step(props: { number: number; title: string; description?: JSX.Element; done?: boolean; children?: JSX.Element }) {
  return (
    <div class="step" data-done={props.done ? "" : undefined}>
      <div class="rail" aria-hidden="true">
        <span class="num">
          <Show when={props.done} fallback={props.number}>
            <Icon name="check" size="small" />
          </Show>
        </span>
        <span class="line" />
      </div>
      <div class="step-body">
        <div class="step-text">
          <h2 class="step-title">{props.title}</h2>
          <Show when={props.description}>
            <p class="step-desc">{props.description}</p>
          </Show>
        </div>
        {props.children}
      </div>
    </div>
  )
}

function Waiting(props: { children: JSX.Element }) {
  return (
    <span class="waiting" aria-live="polite">
      <span class="pulse" aria-hidden="true" />
      <span>{props.children}</span>
    </span>
  )
}

applyColorScheme()
render(() => <Onboarding />, document.getElementById("root")!)
