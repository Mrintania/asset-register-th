"use client";

import { createContext, useContext } from "react";
import { DEFAULT_TERMS, type Terms } from "@/lib/terms";

const Ctx = createContext<Terms>(DEFAULT_TERMS);

/** Makes the organisation's own words available to client components. */
export function TermsProvider({ value, children }: { value: Terms; children: React.ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useTerms = () => useContext(Ctx);
