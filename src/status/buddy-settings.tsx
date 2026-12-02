// Site Buddy's settings page (settings.html, the extension's options page). It replaces upstream's page (settings.tsx,
// kept untouched so upstream changes still merge). One card: the connection's state at the top, then a row per setting
// (this browser's name, where Buddy's tabs open and how they're grouped, collapsed, muted and closed, human-like input
// and handoff notifications), then a Troubleshooting section. What upstream's page has and this one leaves out: the
// relay address and pairing code form (a Site Buddy link sets both), the command-line tool's update rows, and labs.
// Each row is a chrome.storage.local key the background reads when it needs it; a setting the relay fixes is shown as
// such.
import { createSignal, Show, type JSX } from "solid-js"
import { render } from "solid-js/web"
import { Button } from "@opencode/ui/button"
import { Icon } from "@opencode/ui/icon"
import { SegmentedControl, SegmentedControlItem } from "@opencode/ui/segmented-control"
import { Switch } from "@opencode/ui/switch"
import { TextInput } from "@opencode/ui/text-input"
import { showToast, Toast } from "@opencode/ui/toast"
import {
  AGENT_DIAGNOSTICS,
  AGENT_GROUPING_KEY,
  AGENT_GROUP_COLLAPSE_KEY,
  AGENT_WINDOW_KEY,
  BROWSER_NAME_KEY,
  HANDOFF_NOTIFICATIONS_KEY,
  HUMAN_INPUT_KEY,
  IDLE_MINUTES_KEY,
  MUTE_TABS_KEY,
  agentGroupCollapse,
  agentGrouping,
  agentWindowPlacement,
  handoffNotifications,
  humanInput,
  idleMinutesSetting,
  muteTabs,
  type AgentGroupCollapse,
  type AgentGrouping,
  type AgentRelayState,
  type AgentWindowPlacement,
  type RelayOverrides,
} from "../shared/protocol"
import { applyColorScheme, Brand, createRelay, createStored, Note } from "./ui"
import "./settings.css"

const onboardingUrl = () => chrome.runtime.getURL("onboarding.html")

/** The site's address without the scheme or port: what the user recognises. */
const siteName = (state: AgentRelayState) =>
  state.relay.remote ? state.relay.address.replace(/^wss:\/\//, "").replace(/:\d+$/, "") : undefined

function Settings() {
  const relay = createRelay()
  const state = relay.state

  const [agentWindow, setAgentWindow] = createStored(AGENT_WINDOW_KEY, agentWindowPlacement)
  const [grouping, setGrouping] = createStored(AGENT_GROUPING_KEY, agentGrouping)
  const [collapse, setCollapse] = createStored(AGENT_GROUP_COLLAPSE_KEY, agentGroupCollapse)
  const [idle, setIdle] = createStored(IDLE_MINUTES_KEY, idleMinutesSetting)
  const [muted, setMuted] = createStored(MUTE_TABS_KEY, muteTabs)
  const [human, setHuman] = createStored(HUMAN_INPUT_KEY, humanInput)
  const [notifications, setNotifications] = createStored(HANDOFF_NOTIFICATIONS_KEY, handoffNotifications)
  const [storedName] = createStored(BROWSER_NAME_KEY, (value) => (typeof value === "string" ? value : ""))

  const [name, setName] = createSignal<string>()
  const saveName = (event: SubmitEvent) => {
    event.preventDefault()
    const next = (name() ?? storedName()).trim().slice(0, 60)
    // The background reconnects on the change, and the relay names the browser afresh.
    void (next ? chrome.storage.local.set({ [BROWSER_NAME_KEY]: next }) : chrome.storage.local.remove(BROWSER_NAME_KEY)).then(() => {
      setName(undefined)
      showToast({ title: next ? "Name saved" : "Name reset", description: "Site Buddy reconnects so Buddy sees it.", variant: "success" })
    })
  }

  const reconnect = () => relay.send({ type: "agents.reconnect" })
  const action = () => primaryAction(state())

  const copyDiagnostics = () =>
    void chrome.runtime
      .sendMessage({ action: AGENT_DIAGNOSTICS })
      .then((response: { text?: string } | undefined) => navigator.clipboard.writeText(response?.text ?? "No diagnostics."))
      .then(() => showToast({ title: "Diagnostics copied", description: "Paste them into a message to support.", variant: "success" }))

  return (
    <main class="settings">
      <Brand
        end={
          <a class="link" href={onboardingUrl()}>
            Connect guide
          </a>
        }
      />

      <section class="card">
        <header class="card-head" data-state={state()?.status ?? "connecting"}>
          <div class="head-line">
            <span class="dot" aria-hidden="true" />
            <h1 class="head-status">{statusText(state())}</h1>
            <Show when={action()}>
              {(kind) => (
                <Button
                  class="head-action"
                  variant="neutral"
                  size="small"
                  icon={kind() === "reconnect" ? "refresh" : undefined}
                  onClick={kind() === "connect" ? () => void chrome.tabs.create({ url: onboardingUrl() }) : reconnect}
                >
                  {kind() === "connect" ? "How to connect" : "Reconnect"}
                </Button>
              )}
            </Show>
          </div>
          <Show when={statusDetail(state())}>{(detail) => <p class="head-sub">{detail()}</p>}</Show>
        </header>

        <Section title="this browser">
          <Row
            label="Name Buddy sees"
            description="If you connect more than one browser, Buddy tells them apart by this name. The first to connect is the one he uses."
          >
            <form class="name-form" onSubmit={saveName}>
              <TextInput
                value={name() ?? storedName()}
                onInput={(event) => setName(event.currentTarget.value)}
                maxlength={60}
                placeholder="Browser and computer"
                aria-label="Name Buddy sees"
                autocomplete="off"
                spellcheck={false}
              />
              <Button type="submit" variant="neutral">
                Save
              </Button>
            </form>
          </Row>
        </Section>

        <Section title="buddy's tabs">
          <Row label="Where Buddy opens his tabs" description="In the background of your window, or in a window of his own.">
            <SegmentedControl
              class="seg-window"
              value={agentWindow()}
              onChange={(value) => value && setAgentWindow(value as AgentWindowPlacement)}
            >
              <SegmentedControlItem value="current">Your window</SegmentedControlItem>
              <SegmentedControlItem value="separate">Own window</SegmentedControlItem>
            </SegmentedControl>
          </Row>
          <Override overrides={state()?.overrides} setting="agentWindow" />
          <Row label="Group tabs" description="One group for all of Buddy's tabs, or one per task.">
            <SegmentedControl
              class="seg-group"
              value={grouping()}
              onChange={(value) => value && setGrouping(value as AgentGrouping)}
            >
              <SegmentedControlItem value="shared">One group</SegmentedControlItem>
              <SegmentedControlItem value="session">Per task</SegmentedControlItem>
              <SegmentedControlItem value="none">None</SegmentedControlItem>
            </SegmentedControl>
          </Row>
          <Row
            label="Collapse Buddy's groups"
            description="Folded away unless you're on one of his tabs (automatically), or left as you set them in the tab strip (never). When Buddy needs you, the group opens so you can find the tab."
          >
            <SegmentedControl
              class="seg-collapse"
              value={collapse()}
              onChange={(value) => value && setCollapse(value as AgentGroupCollapse)}
            >
              <SegmentedControlItem value="auto">Automatically</SegmentedControlItem>
              <SegmentedControlItem value="off">Never</SegmentedControlItem>
            </SegmentedControl>
          </Row>
          <Row label="Close idle tabs after" description="A tab stays open while Buddy is working in it or waiting for you.">
            <SegmentedControl class="seg-idle" value={String(idle())} onChange={(value) => value !== null && setIdle(Number(value))}>
              <SegmentedControlItem value="10">10 min</SegmentedControlItem>
              <SegmentedControlItem value="30">30 min</SegmentedControlItem>
              <SegmentedControlItem value="60">1 hour</SegmentedControlItem>
              <SegmentedControlItem value="0">Never</SegmentedControlItem>
            </SegmentedControl>
          </Row>
          <Row label="Mute Buddy's tabs" description="Silent when he opens them, so nothing plays from a tab you aren't looking at.">
            <Switch hideLabel checked={muted() === "on"} onChange={(on) => setMuted(on ? "on" : "off")}>
              Mute Buddy's tabs
            </Switch>
          </Row>
        </Section>

        <Section title="how buddy types and clicks">
          <Row
            label="Human-like input"
            description="Curved mouse paths, paced typing and scrolling. Off is faster, but easier for sites to flag as a bot."
          >
            <Switch hideLabel checked={human() === "on"} onChange={(on) => setHuman(on ? "on" : "off")}>
              Human-like input
            </Switch>
          </Row>
          <Override overrides={state()?.overrides} setting="humanInput" />
        </Section>

        <Section title="when buddy needs you">
          <Row
            label="Notify me every time"
            description="A system notification as well as the card on the page, whenever Buddy hands a tab to you for a login or a decision."
          >
            <Switch hideLabel checked={notifications() === "always"} onChange={(on) => setNotifications(on ? "always" : "recording")}>
              Notify me every time
            </Switch>
          </Row>
        </Section>

        <div class="hr" />
        <details class="advanced">
          <summary class="advanced-summary">
            <span class="advanced-title">troubleshooting</span>
            <span class="advanced-hint">reconnect, close Buddy's tabs, diagnostics</span>
            <Icon class="advanced-chevron" name="chevron-down" size="small" />
          </summary>
          <div class="advanced-body">
            <p class="row-desc">
              To connect this browser to a different site, open that site in Site Buddy and click Connect your browser.
            </p>
            <div class="actions">
              <Button variant="neutral" icon="refresh" onClick={reconnect}>
                Reconnect
              </Button>
              <Button
                variant="neutral"
                onClick={() => {
                  relay.send({ type: "tabs.cleanup" })
                  showToast({ title: "Buddy's tabs closed", variant: "success" })
                }}
              >
                Close Buddy's tabs
              </Button>
              <Button variant="neutral" icon="copy" onClick={copyDiagnostics}>
                Copy diagnostics
              </Button>
            </div>
            <p class="advanced-id">
              Extension ID <code>{chrome.runtime.id}</code>
            </p>
          </div>
        </details>
      </section>

      <footer class="settings-foot">
        Buddy opens his own tabs. To share one of yours, click the Site Buddy button on it. The debugging bar's button
        (Cancel or OK) disconnects Site Buddy from every tab; click the Site Buddy button on a tab to lend it again.
      </footer>
      <Toast.Region />
    </main>
  )
}

/** A section of the card, under a hairline: a small heading, then a row per setting. */
function Section(props: { title: string; children: JSX.Element }) {
  return (
    <>
      <div class="hr" />
      <section class="section">
        <h2 class="section-title">{props.title}</h2>
        <div class="section-body">{props.children}</div>
      </section>
    </>
  )
}

/** A setting on one line: what it is (and a sentence on it) on the left, the control on the right; a narrow page stacks them. */
function Row(props: { label: string; description?: string; children: JSX.Element }) {
  return (
    <div class="row">
      <div class="row-text">
        <span class="row-label">{props.label}</span>
        <Show when={props.description}>{(description) => <span class="row-desc">{description()}</span>}</Show>
      </div>
      <div class="row-control">{props.children}</div>
    </div>
  )
}

/** The connection in a few words, for the top of the card. */
function statusText(state: AgentRelayState | undefined) {
  if (state === undefined) return "Checking the connection…"
  const site = siteName(state)
  switch (state.status) {
    case "connected":
      return site ? `Connected to ${site}` : "Connected"
    case "connecting":
      return site ? `Connecting to ${site}…` : "Connecting…"
    case "conflict":
      return "Another browser is already connected"
    case "incompatible":
      return "This extension needs an update"
    case "unpaired":
      return "Not connected to a site yet"
    case "untrusted":
      return "This browser's connection was removed"
    default:
      return site ? `Waiting for ${site}` : "Not connected to a site yet"
  }
}

/** The line under the status: where this browser stands, or the one thing to do next. */
function statusDetail(state: AgentRelayState | undefined) {
  if (state === undefined) return undefined
  switch (state.status) {
    case "connected":
      return state.tabs.length ? `Buddy is using ${state.tabs.length} tab${state.tabs.length === 1 ? "" : "s"}.` : "Buddy isn't using a tab right now."
    case "offline":
      return state.relay.remote
        ? "Your site isn't answering. This reconnects by itself when it does."
        : "Open your site in Site Buddy and click Connect your browser."
    case "conflict":
      return "Close Site Buddy in the other browser or browser profile, then reconnect."
    case "incompatible":
      return "Update this extension, then reconnect."
    case "unpaired":
      return "Open your site in Site Buddy and click Connect your browser."
    case "untrusted":
      return "Open your site in Site Buddy and click Connect your browser to connect it again."
    default:
      return undefined
  }
}

/** The one action the state calls for, if any. */
const primaryAction = (state: AgentRelayState | undefined) =>
  state?.status === "unpaired" || state?.status === "untrusted" || (state?.status === "offline" && !state.relay.remote)
    ? "connect"
    : state?.status === "conflict" || state?.status === "incompatible"
      ? "reconnect"
      : undefined

// A setting the site's relay fixes wins over the page's; say so, with the value in effect.
const overrideLabels: { [Key in keyof RelayOverrides]-?: Record<NonNullable<RelayOverrides[Key]>, string> } = {
  agentWindow: { current: "in your window", separate: "in a separate window" },
  humanInput: { on: "on", off: "off" },
}
function Override(props: { overrides: RelayOverrides | undefined; setting: keyof RelayOverrides }) {
  const value = () => props.overrides?.[props.setting]
  return (
    <Show when={value()}>
      {(current) => (
        <Note tone="warn">
          In effect: {(overrideLabels[props.setting] as Record<string, string>)[current()]}. Your Site Buddy workspace sets this.
        </Note>
      )}
    </Show>
  )
}

applyColorScheme()
render(() => <Settings />, document.getElementById("root")!)
