import { useEffect, type ReactNode } from "react";

import { SUPPORT_EMAIL } from "../tally/Document";
import { APP_STORE_URL, PLAY_STORE_OPEN, PLAY_STORE_URL } from "../lib/stores";
import { cn } from "../lib/tw";
import {
  BUILT_RIGHT,
  FEATURES,
  HERO,
  MESSAGES,
  MORE_FEATURES,
  ORGANISATION,
  type Feature,
} from "./content";

// Shown greyed out, without a link, until the repository is public.
const GITHUB_URL: string | null = null;

// From the app's screenshot scripts (scripts/import-screenshots.sh). A screen that
// hasn't been captured yet shows a placeholder.
const SHOTS = import.meta.glob<string>("./screenshots/*.jpg", {
  eager: true,
  import: "default",
});
const shotUrl = (name: string) => SHOTS[`./screenshots/${name}.jpg`];

const link = "text-navy underline dark:text-accent-light";

export default function Landing() {
  useEffect(() => {
    document.title = "Tally: for emergency service volunteers";
  }, []);

  return (
    <div className="min-h-dvh bg-surface text-ink">
      <div className="bg-[radial-gradient(circle_at_top,rgba(255,205,161,0.65),transparent_45%),linear-gradient(180deg,#fff3e7_0%,#f7ede4_100%)] dark:bg-[radial-gradient(circle_at_top,rgba(120,70,30,0.32),transparent_45%),linear-gradient(180deg,#1c1a18_0%,#17181a_100%)]">
        <Header />
        <Hero />
      </div>
      <main>
        <Messages />
        <Features />
        <BuiltRight />
        <Organisation />
        <FinalCall />
      </main>
      <Footer />
    </div>
  );
}

function Container({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("mx-auto w-full max-w-6xl px-4 sm:px-6", className)}>
      {children}
    </div>
  );
}

function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 1024 1024" aria-hidden="true" className={className}>
      <rect width="1024" height="1024" rx="228" fill="#F47B20" />
      <g stroke="#fff" strokeWidth="72" strokeLinecap="round">
        <path d="M282 311v401M436 311v401M590 311v401M743 311v401M262 645l500-265" />
      </g>
    </svg>
  );
}

function Header() {
  return (
    <Container className="flex items-center justify-between py-5">
      <a href="/" className="flex items-center gap-3 font-title text-2xl">
        <Logo className="size-10" />
        <span className="font-bold text-ink-strong">Tally</span>
      </a>
      <div className="flex items-center gap-5">
        <nav className="flex gap-5 text-ink-muted max-sm:hidden">
          <a className="hover:text-ink-strong" href="#features">
            Features
          </a>
          <a className="hover:text-ink-strong" href="#organisations">
            For organisations
          </a>
          <a className="hover:text-ink-strong" href="/support">
            Support
          </a>
        </nav>
        {/* The member area (app/AppRoute.tsx), which sends a signed-out visitor to sign in. */}
        <a
          href="/app"
          className="rounded-full bg-navy px-4 py-1.5 font-bold text-white transition-colors hover:bg-navy-active dark:bg-accent-light dark:text-neutral-900 dark:hover:bg-accent"
        >
          Sign in
        </a>
      </div>
    </Container>
  );
}

function Hero() {
  return (
    <Container className="grid items-center gap-12 pt-8 pb-16 md:grid-cols-[1fr_auto] md:pt-12 md:pb-24">
      <div>
        <p className="mb-4 font-bold tracking-wide text-accent-dark uppercase dark:text-accent-light">
          {HERO.eyebrow}
        </p>
        <h1 className="m-0 max-w-[16ch] font-title text-4xl/tight font-bold text-ink-strong sm:text-5xl/tight lg:text-6xl/tight">
          {HERO.title}
        </h1>
        <p className="mt-6 max-w-[56ch] text-lg/relaxed text-ink-panel sm:text-xl/relaxed">
          {HERO.body}
        </p>
        <StoreButtons className="mt-8" />
      </div>
      <Phone shot="more" alt="Tally's tools" className="mx-auto w-64 lg:w-72" />
    </Container>
  );
}

function StoreButtons({ className }: { className?: string }) {
  return (
    <div className={className}>
      <div className="flex flex-wrap gap-3">
        <StoreButton
          href={APP_STORE_URL}
          open
          small="Download on the"
          big="App Store"
        />
        <StoreButton
          href={PLAY_STORE_URL}
          open={PLAY_STORE_OPEN}
          small="Get it on"
          big="Google Play"
        />
      </div>
      {!PLAY_STORE_OPEN && (
        <p className="mt-3 text-ink-muted">Coming soon to Google Play.</p>
      )}
    </div>
  );
}

function StoreButton({
  href,
  open,
  small,
  big,
}: {
  href: string;
  /** Off until Tally is in that store: the badge shows greyed out, without a link. */
  open: boolean;
  small: string;
  big: string;
}) {
  const content = (
    <>
      <span className="block text-xs">{small}</span>
      <span className="block font-title text-xl/tight font-bold">{big}</span>
    </>
  );
  const style =
    "min-w-44 rounded-xl bg-neutral-900 px-5 py-2 text-white dark:bg-white dark:text-neutral-900";
  if (!open) {
    return (
      <span
        aria-disabled="true"
        className={cn(style, "cursor-not-allowed opacity-40")}
      >
        {content}
      </span>
    );
  }
  return (
    <a href={href} className={cn(style, "transition-opacity hover:opacity-85")}>
      {content}
    </a>
  );
}

/** A screenshot in a phone-shaped frame, or a placeholder until it's captured. */
function Phone({
  shot,
  alt,
  className,
}: {
  shot: string;
  alt: string;
  className?: string;
}) {
  const url = shotUrl(shot);
  return (
    // The frame is padding around the screen, so the screen alone keeps the phone's shape.
    <div
      className={cn(
        "shrink-0 rounded-[2.5rem] bg-neutral-900 p-1.5 shadow-[0_24px_60px_rgba(101,53,30,0.22)] dark:bg-neutral-700 dark:shadow-[0_24px_60px_rgba(0,0,0,0.6)]",
        className,
      )}
    >
      <div className="aspect-[1206/2622] overflow-hidden rounded-[2.1rem] bg-surface-raised">
        {url ? (
          <img
            src={url}
            alt={alt}
            loading="lazy"
            className="size-full object-cover"
          />
        ) : (
          <div className="flex size-full items-center justify-center p-6 text-center text-ink-muted">
            {alt}
          </div>
        )}
      </div>
    </div>
  );
}

function SectionTitle({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="mb-12 max-w-3xl">
      <p className="mb-3 font-bold tracking-wide text-accent-dark uppercase dark:text-accent-light">
        {eyebrow}
      </p>
      <h2 className="m-0 font-title text-3xl/tight font-bold text-ink-strong sm:text-4xl/tight">
        {title}
      </h2>
      {children && (
        <p className="mt-4 text-lg/relaxed text-ink-muted">{children}</p>
      )}
    </div>
  );
}

function Messages() {
  return (
    <section className="py-20">
      <Container>
        <SectionTitle
          eyebrow="Why Tally"
          title="Get organised and win back your time"
        />
        <div className="grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
          {MESSAGES.map((m) => (
            <div key={m.title} className="border-l-4 border-accent pl-5">
              <h3 className="m-0 font-title text-xl font-bold text-ink-strong">
                {m.title}
              </h3>
              <p className="mt-2 text-ink-muted">{m.body}</p>
            </div>
          ))}
        </div>
      </Container>
    </section>
  );
}

function Features() {
  return (
    <section id="features" className="scroll-mt-4 bg-surface-raised py-20">
      <Container>
        <SectionTitle eyebrow="Features" title="Everything your unit runs on">
          Shared with everyone at your unit, and ready the moment you join.
        </SectionTitle>
        <div className="grid gap-6 lg:grid-cols-2">
          {FEATURES.map((f) => (
            <FeatureCard key={f.title} feature={f} />
          ))}
        </div>
        <h3 className="mt-16 mb-6 font-title text-2xl font-bold text-ink-strong">
          And more
        </h3>
        <div className="grid gap-6 sm:grid-cols-3">
          {MORE_FEATURES.map((f) => (
            <FeatureCard key={f.title} feature={f} />
          ))}
        </div>
      </Container>
    </section>
  );
}

function FeatureCard({ feature }: { feature: Feature }) {
  return (
    <article className="flex flex-col overflow-hidden rounded-3xl border border-line bg-surface sm:flex-row">
      <div className="p-6 sm:flex-1">
        <h3 className="m-0 flex items-center gap-3 font-title text-xl font-bold text-ink-strong">
          <span
            aria-hidden="true"
            className="size-3.5 shrink-0 rounded-full"
            style={{ backgroundColor: feature.color }}
          />
          {feature.title}
        </h3>
        <p className="mt-2 mb-0 text-ink-muted">{feature.body}</p>
      </div>
      {feature.shot && (
        // The top of the phone: enough to see the screen without making every card tall.
        <div className="h-80 overflow-hidden px-10 sm:mt-6 sm:w-52 sm:px-0 sm:pr-6">
          <Phone
            shot={feature.shot}
            alt={`${feature.title} in Tally`}
            className="mx-auto w-full max-w-56 shadow-none"
          />
        </div>
      )}
    </article>
  );
}

function BuiltRight() {
  return (
    <section className="bg-neutral-900 py-20 text-white">
      <Container>
        <h2 className="m-0 mb-10 font-title text-3xl font-bold">Built right</h2>
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {BUILT_RIGHT.map((b) => (
            <div key={b.title}>
              <h3 className="m-0 font-title text-xl font-bold text-accent-light">
                {b.title}
              </h3>
              <p className="mt-2 text-neutral-300">{b.body}</p>
            </div>
          ))}
        </div>
      </Container>
    </section>
  );
}

function Organisation() {
  return (
    <section id="organisations" className="scroll-mt-4 py-20">
      <Container>
        <SectionTitle eyebrow="For organisations" title={ORGANISATION.title}>
          {ORGANISATION.body}
        </SectionTitle>
        <div className="grid items-start gap-12 lg:grid-cols-[1fr_auto]">
          <div>
            <ul className="m-0 grid list-none gap-x-10 gap-y-6 p-0 sm:grid-cols-2">
              {ORGANISATION.features.map((f) => (
                <li key={f.title}>
                  <h3 className="m-0 font-title text-lg font-bold text-ink-strong">
                    {f.title}
                  </h3>
                  <p className="mt-1 mb-0 text-ink-muted">{f.body}</p>
                </li>
              ))}
            </ul>
            <a
              href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("Tally for our organisation")}`}
              className="mt-10 inline-block rounded-xl bg-accent px-6 py-3 font-title text-lg font-bold text-white transition-colors hover:bg-accent-dark"
            >
              Talk to us about your organisation
            </a>
          </div>
          <div className="flex justify-center gap-3 max-lg:order-first sm:gap-4">
            {ORGANISATION.shots.map((s) => (
              <Phone key={s} shot={s} alt="" className="w-24 sm:w-40 lg:w-36" />
            ))}
          </div>
        </div>
      </Container>
    </section>
  );
}

function FinalCall() {
  return (
    <section className="bg-[linear-gradient(180deg,#fff3e7_0%,#f7ede4_100%)] py-20 dark:bg-[linear-gradient(180deg,#1c1a18_0%,#17181a_100%)]">
      <Container className="flex flex-col items-center text-center">
        <Logo className="size-16" />
        <h2 className="mt-6 mb-0 font-title text-3xl font-bold text-ink-strong sm:text-4xl">
          Ready when your unit is
        </h2>
        <p className="mt-3 text-lg text-ink-muted">
          Built by volunteers, for volunteers.
        </p>
        <StoreButtons className="mt-6 flex flex-col items-center" />
      </Container>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t border-line py-8 text-ink-muted">
      <Container className="flex flex-wrap items-center justify-between gap-4">
        <p className="m-0">
          Built by volunteers · © {new Date().getFullYear()} Tally
        </p>
        <nav className="flex gap-6">
          <a className={link} href="/privacy">
            Privacy policy
          </a>
          <a className={link} href="/support">
            Support
          </a>
          {GITHUB_URL ? (
            <a className={link} href={GITHUB_URL}>
              GitHub
            </a>
          ) : (
            <span
              aria-disabled="true"
              className="cursor-not-allowed opacity-50"
            >
              GitHub
            </span>
          )}
        </nav>
      </Container>
    </footer>
  );
}
