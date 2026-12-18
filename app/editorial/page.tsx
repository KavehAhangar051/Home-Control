import type { Metadata } from "next";
import { ScrollReveal } from "@/components/editorial/ScrollReveal";
import {
  Accordion,
  EditorialBadge,
  EditorialButton,
  EditorialCard,
  FauxWindow,
  Kbd,
} from "@/components/editorial/ui";
import {
  ActivityIcon,
  ArrowRightIcon,
  BoltIcon,
  BulbIcon,
  CheckIcon,
  GaugeIcon,
  HomeIcon,
  LockIcon,
  PlugIcon,
  ShieldIcon,
  ThermostatIcon,
  WifiIcon,
  WindIcon,
} from "@/components/editorial/icons";

export const metadata: Metadata = {
  title: "Editorial System — Home Control Dashboard",
  description:
    "A quiet, document-style interface for the smart home: warm monochrome surfaces, editorial typography, and flat bento grids.",
};

const devices = [
  { icon: ThermostatIcon, label: "Climate", value: "21.5°C", meta: "Living Room" },
  { icon: BulbIcon, label: "Lighting", value: "8 / 14", meta: "On" },
  { icon: LockIcon, label: "Front door", value: "Locked", meta: "Auto-armed" },
  { icon: BoltIcon, label: "Energy", value: "2.4 kW", meta: "Now" },
];

const bento = [
  {
    icon: ThermostatIcon,
    title: "Climate",
    value: "21.5°C",
    meta: "Living Room · target 21°C",
    tone: "green" as const,
    tag: "Comfort",
    span: "ed-cell--wide",
    extra: "Heat pump running at 38% to hold setpoint through the evening.",
  },
  {
    icon: BoltIcon,
    title: "Energy now",
    value: "2.4 kW",
    meta: "Peak window 18:00–21:00",
    tone: "yellow" as const,
    tag: "Peak",
    span: "",
    extra: "Today 14.2 kWh · 11% below yesterday.",
  },
  {
    icon: ShieldIcon,
    title: "Secured",
    value: "All clear",
    meta: "Front door locked · 3 cameras",
    tone: "green" as const,
    tag: "Armed",
    span: "",
    extra: "No events in the last 6 hours.",
  },
  {
    icon: BulbIcon,
    title: "Lighting",
    value: "8 / 14 on",
    meta: "Kitchen, hall, study",
    tone: "blue" as const,
    tag: "Active",
    span: "",
    extra: "Sunset routine scheduled for 18:42.",
  },
  {
    icon: WindIcon,
    title: "Air quality",
    value: "Good",
    meta: "32 AQI · 48% humidity",
    tone: "neutral" as const,
    tag: "Indoor",
    span: "ed-cell--wide",
    extra: "Ventilation idle — windows recommended open before dusk.",
  },
  {
    icon: WifiIcon,
    title: "Network",
    value: "23 devices",
    meta: "ESP32 · MQTT broker healthy",
    tone: "neutral" as const,
    tag: "Online",
    span: "",
    extra: "Last message 0.4s ago.",
  },
];

const principles = [
  {
    icon: HomeIcon,
    title: "One surface",
    body: "Every light, lock, and sensor reports to a single, calm view. No tab-hopping, no noise.",
  },
  {
    icon: GaugeIcon,
    title: "Read at a glance",
    body: "State is primary. The interface shows what changed, not a wall of controls.",
  },
  {
    icon: PlugIcon,
    title: "Yours to extend",
    body: "Open device protocols and a typed API. Add a node, and it appears where it belongs.",
  },
];

const shortcuts = [
  { keys: ["⌘", "K"], label: "Open command menu" },
  { keys: ["G", "D"], label: "Go to devices" },
  { keys: ["L"], label: "Toggle living-room lights" },
  { keys: ["E"], label: "Open energy view" },
];

const faqs = [
  {
    question: "Does the dashboard need the cloud to work?",
    answer:
      "No. Devices talk over a local MQTT broker on the ESP32 gateway. The cloud is optional for remote access and over-the-air updates only.",
  },
  {
    question: "Can I run my own device types?",
    answer:
      "Yes. Any node that publishes a typed state message appears automatically. The UI renders from the schema, so new hardware needs no custom views.",
  },
  {
    question: "How are scenes and automations stored?",
    answer:
      "As versioned JSON on the gateway. They sync to the app, survive restarts, and can be exported for backup or review.",
  },
  {
    question: "Is the interface accessible?",
    answer:
      "The layout follows a flat, high-contrast structure with keyboard shortcuts, visible focus, and motion that can be turned off entirely.",
  },
];

export default function EditorialPage() {
  return (
    <main className="editorial ed-root" dir="ltr">
      <div className="ed-ambient" aria-hidden />

      <nav className="ed-nav ed-container">
        <div className="ed-nav__brand">
          <HomeIcon size={18} />
          <span>Home Control</span>
        </div>
        <div className="ed-nav__links">
          <a className="ed-nav__link" href="#system">
            System
          </a>
          <a className="ed-nav__link" href="#principles">
            Principles
          </a>
          <a className="ed-nav__link" href="#faq">
            FAQ
          </a>
          <EditorialButton href="#system" variant="solid">
            Open dashboard
          </EditorialButton>
        </div>
      </nav>

      {/* Hero */}
      <header className="ed-hero ed-container" id="top">
        <ScrollReveal index={0}>
          <p className="ed-eyebrow">SMART HOME OS · BUILD 1.54</p>
        </ScrollReveal>
        <ScrollReveal index={1}>
          <h1 className="ed-h1">A calmer way to run the home.</h1>
        </ScrollReveal>
        <ScrollReveal index={2}>
          <p className="ed-lead">
            Home Control Dashboard gives every light, lock, and sensor a single, quiet surface. No
            noise, no clutter — just the state of your home at a glance, and the few controls you
            actually reach for.
          </p>
        </ScrollReveal>
        <ScrollReveal index={3}>
          <div className="ed-actions">
            <EditorialButton href="#system" variant="solid">
              Explore the system
              <ArrowRightIcon size={16} />
            </EditorialButton>
            <EditorialButton href="#faq" variant="ghost">
              Read the FAQ
            </EditorialButton>
          </div>
        </ScrollReveal>

        <ScrollReveal index={4} className="ed-hero__window">
          <FauxWindow title="living-room.home">
            <div className="ed-mock__head">
              <span className="ed-mock__room">Living Room</span>
              <EditorialBadge tone="green">Comfort</EditorialBadge>
            </div>
            <div className="ed-mock__grid">
              {devices.map((d) => {
                const Icon = d.icon;

                return (
                  <div className="ed-mock__cell" key={d.label}>
                    <Icon size={18} />
                    <div>
                      <div className="ed-mock__value">{d.value}</div>
                      <div className="ed-mock__label">{d.label}</div>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="ed-mock__foot">
              <CheckIcon size={14} />
              <span>3 automations active · 0 alerts</span>
            </div>
          </FauxWindow>
        </ScrollReveal>
      </header>

      {/* Bento system */}
      <section className="ed-section ed-container" id="system">
        <div className="ed-section__head">
          <ScrollReveal index={0}>
            <p className="ed-eyebrow">THE COMMAND SURFACE</p>
          </ScrollReveal>
          <ScrollReveal index={1}>
            <h2 className="ed-h2">Everything the home is doing, on one grid.</h2>
          </ScrollReveal>
          <ScrollReveal index={2}>
            <p className="ed-section__sub">
              Flat cards, a single hairline border, and muted pastels reserved for meaning — not
              decoration.
            </p>
          </ScrollReveal>
        </div>

        <div className="ed-bento">
          {bento.map((cell, i) => {
            const Icon = cell.icon;

            return (
              <ScrollReveal key={cell.title} index={i} className={`ed-cell ${cell.span}`}>
                <EditorialCard className="ed-cell__card">
                  <div className="ed-card__row">
                    <span className="ed-card__icon">
                      <Icon size={20} />
                    </span>
                    <EditorialBadge tone={cell.tone}>{cell.tag}</EditorialBadge>
                  </div>
                  <div className="ed-card__title">{cell.title}</div>
                  <div className="ed-card__value">{cell.value}</div>
                  <div className="ed-card__meta">{cell.meta}</div>
                  <p className="ed-card__note">{cell.extra}</p>
                </EditorialCard>
              </ScrollReveal>
            );
          })}
        </div>
      </section>

      {/* Principles + pull quote */}
      <section className="ed-section ed-container" id="principles">
        <div className="ed-section__head">
          <ScrollReveal index={0}>
            <p className="ed-eyebrow">DESIGN PRINCIPLES</p>
          </ScrollReveal>
          <ScrollReveal index={1}>
            <h2 className="ed-h2">Built to disappear.</h2>
          </ScrollReveal>
        </div>

        <div className="ed-principles">
          {principles.map((p, i) => {
            const Icon = p.icon;

            return (
              <ScrollReveal key={p.title} index={i} className="ed-principle">
                <span className="ed-principle__icon">
                  <Icon size={20} />
                </span>
                <h3 className="ed-principle__title">{p.title}</h3>
                <p className="ed-principle__body">{p.body}</p>
              </ScrollReveal>
            );
          })}
        </div>

        <ScrollReveal index={1} className="ed-prose">
          <blockquote className="ed-pullquote">
            “The best home interface is the one you stop noticing — it simply tells you the truth
            about the house, then gets out of the way.”
          </blockquote>
          <p className="ed-byline">— Design note, Home Control Dashboard</p>
        </ScrollReveal>
      </section>

      {/* Shortcuts */}
      <section className="ed-section ed-container">
        <div className="ed-section__head">
          <ScrollReveal index={0}>
            <p className="ed-eyebrow">KEYBOARD</p>
          </ScrollReveal>
          <ScrollReveal index={1}>
            <h2 className="ed-h2">Hands on the keyboard.</h2>
          </ScrollReveal>
        </div>
        <div className="ed-keys">
          {shortcuts.map((s, i) => (
            <ScrollReveal key={s.label} index={i} className="ed-key">
              <span className="ed-key__keys">
                {s.keys.map((k) => (
                  <span className="ed-key__group" key={k}>
                    <Kbd>{k}</Kbd>
                    {k !== s.keys[s.keys.length - 1] && <span className="ed-key__plus">then</span>}
                  </span>
                ))}
              </span>
              <span className="ed-key__label">{s.label}</span>
            </ScrollReveal>
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section className="ed-section ed-container" id="faq">
        <div className="ed-section__head">
          <ScrollReveal index={0}>
            <p className="ed-eyebrow">QUESTIONS</p>
          </ScrollReveal>
          <ScrollReveal index={1}>
            <h2 className="ed-h2">What people ask.</h2>
          </ScrollReveal>
        </div>
        <ScrollReveal index={1} className="ed-faq">
          <Accordion items={faqs} />
        </ScrollReveal>
      </section>

      <footer className="ed-footer ed-container">
        <div className="ed-footer__brand">
          <ActivityIcon size={16} />
          <span>Home Control Dashboard</span>
        </div>
        <p className="ed-footer__meta">Editorial system · warm monochrome · flat bento grids</p>
        <a className="ed-footer__back" href="#top">
          Back to top <ArrowRightIcon size={14} />
        </a>
      </footer>
    </main>
  );
}
