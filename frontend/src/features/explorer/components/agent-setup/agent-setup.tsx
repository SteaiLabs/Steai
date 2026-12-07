"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";

import { cn } from "@/lib/utils";

import { BridgeSetup } from "@/features/explorer/components/bridge-setup/bridge-setup";
import { CustomAgentSetup } from "@/features/explorer/components/custom-agent-setup/custom-agent-setup";

const tabs = [
  { id: "claude", label: "Claude Desktop" },
  { id: "cursor", label: "Cursor" },
  { id: "custom", label: "Custom agent" }
] as const;
type Tab = (typeof tabs)[number]["id"];

export function AgentSetup({ gateway, slug }: { gateway: string; slug: string }) {
  const id = useId();
  const [active, setActive] = useState<Tab>("claude");
  const refs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, tab: Tab): void {
    const index = tabs.findIndex((item) => item.id === tab);
    const next =
      event.key === "ArrowRight"
        ? (index + 1) % tabs.length
        : event.key === "ArrowLeft"
          ? (index + tabs.length - 1) % tabs.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? tabs.length - 1
              : null;
    if (next === null) return;
    event.preventDefault();
    const target = tabs[next];
    if (!target) return;
    setActive(target.id);
    refs.current[target.id]?.focus();
  }

  return (
    <section
      className="min-w-0 space-y-6 rounded-2xl border bg-card p-5 sm:p-8"
      aria-labelledby={`${id}-title`}
    >
      <h2 id={`${id}-title`} className="text-2xl font-semibold">
        Connect your agent
      </h2>
      <div
        role="tablist"
        aria-label="Agent setup"
        className="flex flex-wrap gap-2 rounded-xl bg-muted p-1.5"
      >
        {tabs.map((tab) => (
          <button
            key={tab.id}
            ref={(element) => {
              refs.current[tab.id] = element;
            }}
            type="button"
            role="tab"
            id={`${id}-tab-${tab.id}`}
            aria-controls={`${id}-panel-${tab.id}`}
            aria-selected={active === tab.id}
            tabIndex={active === tab.id ? 0 : -1}
            onClick={() => setActive(tab.id)}
            onKeyDown={(event) => onKeyDown(event, tab.id)}
            className={cn(
              "rounded-lg px-4 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
              active === tab.id
                ? "bg-primary text-primary-foreground"
                : "bg-muted text-muted-foreground hover:text-foreground"
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {tabs.map((tab) => (
        <div
          key={tab.id}
          role="tabpanel"
          id={`${id}-panel-${tab.id}`}
          aria-labelledby={`${id}-tab-${tab.id}`}
          hidden={active !== tab.id}
          tabIndex={0}
          className="min-w-0 rounded-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          {active === tab.id &&
            (tab.id === "custom" ? (
              <CustomAgentSetup gateway={gateway} slug={slug} />
            ) : (
              <BridgeSetup gateway={gateway} slug={slug} client={tab.id} />
            ))}
        </div>
      ))}
    </section>
  );
}
