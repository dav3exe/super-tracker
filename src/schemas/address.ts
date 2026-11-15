import { z } from "zod";

const BASE58_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/** A Solana address: a token mint or a wallet. Used by the search form and every API route. */
export const solanaAddressSchema = z
  .string()
  .trim()
  .min(1, "Paste a token mint address to analyze.")
  .refine((value) => !(value.startsWith("0x") && value.length === 42), {
    message: "That's an EVM address. Paste a Solana mint address instead.",
  })
  .regex(
    BASE58_ADDRESS,
    "That doesn't look like a Solana mint address. Check for missing or extra characters."
  );
