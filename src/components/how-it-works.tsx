import { ChevronRight } from "lucide-react";

/**
 * Method notes that most visits don't need. Closed by default so a panel
 * leads with its findings; a native disclosure, so it works without script.
 */
export function HowItWorks({ children }: { children: React.ReactNode }) {
  return (
    <details className="group mt-4">
      <summary className="inline-flex min-h-6 cursor-pointer list-none items-center gap-1 rounded-md text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&::-webkit-details-marker]:hidden">
        <ChevronRight
          aria-hidden
          className="size-3.5 transition-transform duration-200 group-open:rotate-90"
        />
        How this works
      </summary>
      <div className="mt-2 max-w-[70ch] space-y-2 text-sm leading-relaxed text-muted-foreground">
        {children}
      </div>
    </details>
  );
}
