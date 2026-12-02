"use client";
import { useSyncExternalStore } from "react";

const noop = () => () => {};
/** Renders children only in the browser (pages that read localStorage while rendering). */
export function ClientOnly({ children }: { children: React.ReactNode }) {
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  return mounted ? <>{children}</> : null;
}
