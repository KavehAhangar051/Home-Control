"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { MinusIcon, PlusIcon } from "./icons";

type BadgeTone = "red" | "blue" | "green" | "yellow" | "neutral";

const BADGE_TONES: Record<BadgeTone, string> = {
  red: "ed-badge--red",
  blue: "ed-badge--blue",
  green: "ed-badge--green",
  yellow: "ed-badge--yellow",
  neutral: "ed-badge--neutral",
};

export function EditorialBadge({
  tone = "neutral",
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { tone?: BadgeTone }) {
  return (
    <span className={cn("ed-badge", BADGE_TONES[tone], className)} {...props}>
      {children}
    </span>
  );
}

type ButtonVariant = "solid" | "ghost";

export interface EditorialButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  href?: string;
}

export function EditorialButton({
  variant = "solid",
  className,
  children,
  href,
  ...props
}: EditorialButtonProps) {
  const classes = cn("ed-btn", variant === "ghost" && "ed-btn--ghost", className);

  if (href) {
    return (
      <a href={href} className={classes}>
        {children}
      </a>
    );
  }

  return (
    <button type="button" className={classes} {...props}>
      {children}
    </button>
  );
}

export function EditorialCard({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("ed-card", className)} {...props}>
      {children}
    </div>
  );
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="ed-kbd">{children}</kbd>;
}

/** Minimal macOS-style window chrome for software mockups. */
export function FauxWindow({
  className,
  title,
  children,
}: {
  className?: string;
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("ed-window", className)}>
      <div className="ed-window__bar">
        <span className="ed-window__dot" />
        <span className="ed-window__dot" />
        <span className="ed-window__dot" />
        <span className="ed-window__title">{title}</span>
      </div>
      <div className="ed-window__body">{children}</div>
    </div>
  );
}

export interface AccordionItem {
  question: string;
  answer: string;
}

export function Accordion({ items }: { items: AccordionItem[] }) {
  const [open, setOpen] = React.useState<number | null>(0);

  return (
    <div className="ed-accordion">
      {items.map((item, i) => {
        const isOpen = open === i;

        return (
          <div className="ed-accordion__item" key={item.question}>
            <button
              type="button"
              className="ed-accordion__trigger"
              aria-expanded={isOpen}
              onClick={() => setOpen(isOpen ? null : i)}
            >
              <span>{item.question}</span>
              <span className="ed-accordion__icon" aria-hidden>
                {isOpen ? <MinusIcon size={18} /> : <PlusIcon size={18} />}
              </span>
            </button>
            <div className={cn("ed-accordion__panel", isOpen && "is-open")} hidden={!isOpen}>
              <p>{item.answer}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
