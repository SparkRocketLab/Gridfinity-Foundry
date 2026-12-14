import { useState, type ReactNode } from "react";
import { version as appVersion } from "../../package.json";
import licenseText from "../../../../LICENSE.md?raw";
import changelog from "../../../../CHANGELOG.md?raw";
import { describeBuild } from "./aboutBuild";
import { BrandMark } from "./BrandMark";
import {
  ISSUE_CHOOSER_URL,
  LGPL_URL,
  PRODUCT_SITE_URL,
  TWITTER_URL,
  YOUTUBE_URL,
} from "./links";
import { LucideIcon } from "./LucideIcon";
import { openExternal } from "./openExternal";
import { parseReleaseNotes, type InlinePart, type ReleaseBlock } from "./releaseNotes";

const RELEASE_DATE = "December 12, 2026";
const NOTES = parseReleaseNotes(changelog);

type AboutTab = "notes" | "license";

function ExternalLink({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      className={className}
      onClick={(event) => {
        event.preventDefault();
        void openExternal(href);
      }}
    >
      {children}
    </a>
  );
}

function RichText({ parts }: { parts: readonly InlinePart[] }) {
  return (
    <>
      {parts.map((part, index) => {
        if (part.kind === "strong") {
          return <strong key={index}>{part.text}</strong>;
        }
        if (part.kind === "link") {
          return (
            <ExternalLink key={index} href={part.href}>
              {part.text}
            </ExternalLink>
          );
        }
        return <span key={index}>{part.text}</span>;
      })}
    </>
  );
}

function ReleaseBlockView({ block }: { block: ReleaseBlock }) {
  if (block.kind === "heading") {
    if (block.level === 1) {
      return (
        <h2>
          <RichText parts={block.text} />
        </h2>
      );
    }
    return (
      <h3>
        <RichText parts={block.text} />
      </h3>
    );
  }
  if (block.kind === "list") {
    return (
      <ul>
        {block.items.map((item, index) => (
          <li key={index}>
            <RichText parts={item} />
          </li>
        ))}
      </ul>
    );
  }
  return (
    <p>
      <RichText parts={block.text} />
    </p>
  );
}

export function AboutScreen() {
  const [tab, setTab] = useState<AboutTab>("notes");
  const desktop =
    typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
  const build = describeBuild(
    typeof navigator === "undefined" ? "" : navigator.userAgent,
    desktop,
  );

  const selectTab = (next: AboutTab) => {
    setTab(next);
  };

  return (
    <main className="about-page">
      <section className="about-identity" aria-labelledby="about-title">
        <BrandMark className="about-mark" />
        <div>
          <h1 id="about-title" className="about-name">
            Gridfinity Foundry
          </h1>
          <p className="about-publisher">
            <ExternalLink href={PRODUCT_SITE_URL}>Spark Rocket Lab</ExternalLink>
          </p>
        </div>
        <dl className="about-facts">
          <dt>Version</dt>
          <dd>{appVersion}</dd>
          <dt>Released</dt>
          <dd>{RELEASE_DATE}</dd>
          <dt>Running as</dt>
          <dd>
            {build.runtime} on {build.system}
          </dd>
        </dl>
        <button
          type="button"
          className="primary about-issue"
          onClick={() => {
            void openExternal(ISSUE_CHOOSER_URL);
          }}
        >
          <LucideIcon name="pencil-line" className="menu-item-icon" />
          File an issue or feature request
        </button>
        <div className="about-socials">
          <ExternalLink href={YOUTUBE_URL} className="about-social">
            <LucideIcon name="youtube" className="menu-item-icon" />
            YouTube
          </ExternalLink>
          <ExternalLink href={TWITTER_URL} className="about-social">
            <LucideIcon name="twitter" className="menu-item-icon" />
            Twitter
          </ExternalLink>
        </div>
      </section>
      <section className="about-panel" aria-label="License and release notes">
        <div
          className="about-tabs"
          role="tablist"
          aria-label="License and release notes"
          onKeyDown={(event) => {
            if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") {
              return;
            }
            event.preventDefault();
            const next: AboutTab = tab === "notes" ? "license" : "notes";
            selectTab(next);
            document
              .getElementById(next === "notes" ? "about-tab-notes" : "about-tab-license")
              ?.focus();
          }}
        >
          <button
            type="button"
            role="tab"
            id="about-tab-notes"
            aria-selected={tab === "notes"}
            aria-controls="about-panel-notes"
            tabIndex={tab === "notes" ? 0 : -1}
            onClick={() => selectTab("notes")}
          >
            Release notes
          </button>
          <button
            type="button"
            role="tab"
            id="about-tab-license"
            aria-selected={tab === "license"}
            aria-controls="about-panel-license"
            tabIndex={tab === "license" ? 0 : -1}
            onClick={() => selectTab("license")}
          >
            License
          </button>
        </div>
        {tab === "notes" ? (
          <div
            className="about-copy"
            role="tabpanel"
            id="about-panel-notes"
            aria-labelledby="about-tab-notes"
          >
            {NOTES.map((block, index) => (
              <ReleaseBlockView key={index} block={block} />
            ))}
          </div>
        ) : (
          <div
            className="about-copy"
            role="tabpanel"
            id="about-panel-license"
            aria-labelledby="about-tab-license"
          >
            <p className="about-note">
              Gridfinity Foundry is MIT licensed. Open CASCADE Technology, used
              by the geometry kernel, stays under the{" "}
              <ExternalLink href={LGPL_URL}>LGPL-2.1</ExternalLink>.
            </p>
            <pre className="about-license">{licenseText.trim()}</pre>
          </div>
        )}
      </section>
    </main>
  );
}
