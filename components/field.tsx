"use client";
import { cloneElement, isValidElement, useId, useState, type ReactElement, type ReactNode } from "react";

/**
 * Shared validation UI. One look everywhere (wizards, Add/Edit trailer, Add driver, Settings):
 *  - <Field> wraps one input / select / textarea: label, red asterisk when required, red 2px border + tint,
 *    a message directly under the control, aria-invalid + aria-describedby.
 *  - <InvalidGroup> does the same for controls that are not one input: OK/Issue segments, quick-picks, photo tiles, signatures.
 *  - useAttempt() keeps "the user tried to continue" so nothing is red on page load; errors are derived from the
 *    values on every render, so a field turns normal the moment it is filled in correctly.
 *  - focusFirstInvalid() scrolls to and focuses the first invalid field; <InvalidSummary> is the clickable "3 fields missing".
 * The red look itself lives in app/globals.css ([aria-invalid] and [data-invalid]).
 */

export const MSG = "mt-1 text-xs font-medium text-red-600";

export function Req() {
  return (
    <span className="ml-0.5 font-bold text-red-600">
      <span aria-hidden="true">*</span>
      <span className="sr-only"> (required)</span>
    </span>
  );
}

const visible = (el: Element) => el instanceof HTMLElement && (el.offsetParent !== null || el.getClientRects().length > 0);

/** Scrolls smoothly to the first invalid field on the page and focuses it. Returns false when there is none. */
export function focusFirstInvalid(): boolean {
  const first = [...document.querySelectorAll<HTMLElement>('[aria-invalid="true"], [data-invalid="true"]')].find(visible);
  if (!first) return false;
  first.scrollIntoView({ behavior: "smooth", block: "center" });
  const target = first.matches("input, select, textarea, button") ? first : (first.querySelector<HTMLElement>("input:not([type=hidden]):not([type=file]), select, textarea, button") ?? first);
  if (target === first && !first.hasAttribute("tabindex") && !first.matches("input, select, textarea, button, a")) first.setAttribute("tabindex", "-1");
  target.focus({ preventScroll: true });
  return true;
}
/** Run after the invalid state has rendered. */
export function jumpToInvalid() {
  setTimeout(focusFirstInvalid, 80);
}

/** "The user has tried to continue": errors stay hidden until then. */
export function useAttempt() {
  const [attempted, setAttempted] = useState(false);
  return {
    attempted,
    /** call from the Next / Save click; pass whether anything is invalid so the page can jump there */
    attempt: (hasErrors = true) => {
      setAttempted(true);
      if (hasErrors) jumpToInvalid();
    },
    reset: () => setAttempted(false),
  };
}

type Control = ReactElement<{ id?: string; className?: string; "aria-invalid"?: boolean; "aria-describedby"?: string; "aria-required"?: boolean }>;

export function Field({ label, required, error, hint, className = "", children }: { label: ReactNode; required?: boolean; error?: string; hint?: ReactNode; className?: string; children: Control }) {
  const uid = useId();
  const id = children.props.id ?? `f${uid}`;
  const msgId = `${id}-msg`;
  const invalid = !!error;
  return (
    <div className={className}>
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
        {required && <Req />}
      </label>
      {isValidElement(children) ? cloneElement(children, { id, "aria-invalid": invalid || undefined, "aria-describedby": invalid ? msgId : undefined, "aria-required": required || undefined }) : children}
      {invalid ? (
        <p id={msgId} className={MSG}>
          {error}
        </p>
      ) : (
        hint && <p className="mt-1 text-xs text-muted">{hint}</p>
      )}
    </div>
  );
}

/** Wraps something that is not a single input. The group gets the red outline and the message under it. */
export function InvalidGroup({ error, className = "", children, as: Tag = "div", ...rest }: { error?: string; className?: string; children: ReactNode; as?: "div" | "section" } & React.HTMLAttributes<HTMLElement>) {
  const uid = useId();
  const msgId = `g${uid}-msg`;
  const props = { ...rest, className, "data-invalid": error ? "true" : undefined, "aria-describedby": error ? msgId : undefined } as React.HTMLAttributes<HTMLElement>;
  return (
    <>
      <Tag {...props}>{children}</Tag>
      {error && (
        <p id={msgId} className={MSG}>
          {error}
        </p>
      )}
    </>
  );
}

/** Message for a control that carries its own aria-invalid (see messageProps). */
export function ErrorText({ id, children }: { id: string; children?: ReactNode }) {
  return children ? (
    <p id={id} className={MSG}>
      {children}
    </p>
  ) : null;
}
/** aria props for a standalone invalid input that has an <ErrorText id>. */
export const invalidProps = (id: string, error?: string) => (error ? { "aria-invalid": true as const, "aria-describedby": id } : {});

/** The clickable "3 fields missing" summary. */
export function InvalidSummary({ count, className = "" }: { count: number; className?: string }) {
  if (count <= 0) return null;
  return (
    <button type="button" data-testid="invalid-summary" onClick={() => focusFirstInvalid()} className={`rounded-md px-2 py-1 text-xs font-bold text-red-600 underline decoration-dotted underline-offset-2 hover:bg-red-50 ${className}`}>
      {count} {count === 1 ? "field" : "fields"} missing · go to first
    </button>
  );
}
