import { z } from "zod";
import { solanaAddressSchema } from "@/schemas/address";

export const tokenSearchSchema = z.object({
  mint: solanaAddressSchema,
});

export type TokenSearchValues = z.infer<typeof tokenSearchSchema>;
