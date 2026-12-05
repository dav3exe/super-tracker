"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Search, X } from "lucide-react";
import { useId } from "react";
import { useForm, useWatch } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToken } from "@/hooks/use-token";
import { useActiveToken } from "@/hooks/use-token-overview";
import { cn } from "@/lib/utils";
import { tokenSearchSchema, type TokenSearchValues } from "@/schemas/token-search";

export function TokenSearch() {
  const { setTokenAddress } = useToken();
  const { tokenAddress, status, query } = useActiveToken();
  const inputId = useId();
  const messageId = useId();

  const {
    register,
    handleSubmit,
    reset,
    control,
    formState: { errors },
  } = useForm<TokenSearchValues>({
    resolver: zodResolver(tokenSearchSchema),
    defaultValues: { mint: "" },
    // Follows the URL, so the back button and shared links fill the field too.
    values: { mint: tokenAddress },
    // First check on submit, then re-check as the address is corrected.
    mode: "onSubmit",
    reValidateMode: "onChange",
  });

  const typed = useWatch({ control, name: "mint" });

  // The server's message says what went wrong: not a token, a provider down, rate limited.
  const lookupError =
    status === "invalid" || status === "error"
      ? query.error instanceof Error
        ? query.error.message
        : "Couldn't load this token. Try again in a moment."
      : null;
  const error = errors.mint?.message ?? lookupError;
  const isLoading = status === "loading";

  const onSubmit = ({ mint }: TokenSearchValues) => {
    if (mint === tokenAddress) {
      // Same token again: retry a failed lookup rather than pushing the same URL.
      if (status === "error") void query.refetch();
      return;
    }
    setTokenAddress(mint);
  };

  const handleClear = () => {
    reset({ mint: "" });
    setTokenAddress("");
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="w-full">
      <label htmlFor={inputId} className="mb-2 block text-sm font-medium text-muted-foreground">
        Token mint address
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            id={inputId}
            {...register("mint")}
            placeholder="e.g. DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            aria-invalid={error ? true : undefined}
            aria-describedby={messageId}
            className={cn(
              "glass h-12 rounded-xl pr-11 pl-10 font-mono text-sm shadow-none md:text-sm",
              "placeholder:font-sans placeholder:text-muted-foreground/70"
            )}
          />
          {(typed || tokenAddress) && (
            <button
              type="button"
              onClick={handleClear}
              aria-label="Clear search"
              className="absolute top-1/2 right-2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <X aria-hidden className="size-4" />
            </button>
          )}
        </div>
        <Button
          type="submit"
          disabled={isLoading}
          className="h-12 rounded-xl px-6 text-sm font-semibold sm:w-auto"
        >
          {isLoading ? (
            <>
              <Loader2 aria-hidden className="animate-spin" />
              Analyzing
            </>
          ) : (
            "Analyze token"
          )}
        </Button>
      </div>
      <p
        id={messageId}
        role={error ? "alert" : undefined}
        className={cn("mt-2 min-h-5 text-sm", error ? "text-negative" : "text-muted-foreground")}
      >
        {error ?? (tokenAddress ? null : "Solana tokens only. Paste the mint, not a wallet or pair address.")}
      </p>
    </form>
  );
}
