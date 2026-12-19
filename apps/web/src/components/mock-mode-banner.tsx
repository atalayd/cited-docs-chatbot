import { useState } from "react";
import { FlaskConical } from "lucide-react";
import { useGetMe } from "@workspace/api-client-react";

import { Button } from "@/components/ui/button";
import { ConnectOpenAIModal } from "@/components/connect-openai-modal";

/**
 * Yellow "Demo mode" banner shown when the API server is running without an
 * `OPENAI_API_KEY`. In that mode search uses keyword embeddings and answers
 * are quoted straight from the documents, so we want the user to know up
 * front that answers aren't real LLM output.
 *
 * The "Connect OpenAI" button opens an in-app setup flow that validates a
 * supplied key against OpenAI and persists it server-side, dismissing the
 * banner on success without a manual restart.
 *
 * Renders nothing for users on a server with a real OpenAI key configured.
 */
export function MockModeBanner() {
  const { data: me } = useGetMe();
  const [open, setOpen] = useState(false);

  if (!me?.flags?.openaiMockMode) return null;

  return (
    <>
      <div
        role="status"
        aria-live="polite"
        className="border-b border-amber-200 bg-amber-50 text-amber-900"
        data-testid="mock-mode-banner"
      >
        <div className="mx-auto max-w-5xl flex items-start sm:items-center gap-3 px-4 md:px-8 py-2.5 text-sm">
          <FlaskConical className="w-4 h-4 mt-0.5 sm:mt-0 shrink-0" />
          <div className="flex-1">
            <span className="font-medium">Demo mode.</span>{" "}
            <span className="text-amber-900/80">
              No OpenAI key, so search matches on keywords and answers quote the
              documents word for word. Everything else works the same.
            </span>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="shrink-0 border-amber-300 bg-white/60 text-amber-900 hover:bg-white hover:text-amber-900"
            onClick={() => setOpen(true)}
            data-testid="banner-connect-openai"
          >
            Connect OpenAI
          </Button>
        </div>
      </div>
      <ConnectOpenAIModal open={open} onOpenChange={setOpen} />
    </>
  );
}
