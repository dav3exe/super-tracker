"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback } from "react";
import { solanaAddressSchema } from "@/schemas/address";

/**
 * The mint being analyzed lives in the URL (`/?mint=…`), so an analysis
 * survives a refresh, works with the back button and can be shared as a link.
 */
export const useToken = () => {
  const router = useRouter();
  const searchParams = useSearchParams();

  // The URL is user input: anything that isn't a valid address counts as no token.
  const parsed = solanaAddressSchema.safeParse(searchParams.get("mint") ?? "");
  const tokenAddress = parsed.success ? parsed.data : "";

  const setTokenAddress = useCallback(
    (address: string) => {
      router.push(address ? `/?mint=${encodeURIComponent(address)}` : "/", { scroll: false });
    },
    [router]
  );

  return { tokenAddress, setTokenAddress };
};
