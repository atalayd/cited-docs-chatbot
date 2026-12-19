import { useState, useEffect } from "react";
import { Loader2, KeyRound, ExternalLink, AlertCircle } from "lucide-react";
import {
  useConnectOpenAIKey,
  getGetMeQueryKey,
  ApiError,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";

function extractErrorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    const data = err.data as { error?: string } | null;
    return (
      data?.error ??
      `Failed to save key (HTTP ${err.status}). Please try again.`
    );
  }
  if (err instanceof Error) return err.message;
  return "Unexpected error contacting the server.";
}

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";

interface ConnectOpenAIModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Guided "Connect OpenAI" setup flow. Accepts a key, posts it to
 * `POST /api/me/openai-key` (which validates against OpenAI and persists it
 * in the runtime env), then invalidates `getMe` so the mock-mode banner
 * disappears and chat returns real answers without a manual restart.
 */
export function ConnectOpenAIModal({
  open,
  onOpenChange,
}: ConnectOpenAIModalProps) {
  const [key, setKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const mutation = useConnectOpenAIKey();

  // Reset state every time the modal opens so a previous error/key doesn't
  // leak into the next attempt.
  useEffect(() => {
    if (open) {
      setKey("");
      setError(null);
    }
  }, [open]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmed = key.trim();
    if (!trimmed) {
      setError("Please paste an OpenAI API key to continue.");
      return;
    }
    if (!trimmed.startsWith("sk-")) {
      setError("OpenAI keys start with 'sk-'. Double-check what you pasted.");
      return;
    }
    mutation.mutate(
      { data: { key: trimmed } },
      {
        onSuccess: async () => {
          await queryClient.invalidateQueries({ queryKey: getGetMeQueryKey() });
          onOpenChange(false);
        },
        onError: (err) => {
          setError(extractErrorMessage(err));
        },
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" data-testid="connect-openai-modal">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <div className="mx-auto sm:mx-0 mb-3 inline-flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <KeyRound className="h-5 w-5" />
            </div>
            <DialogTitle>Connect your OpenAI key</DialogTitle>
            <DialogDescription>
              Swap demo answers for real ones. Your key is validated with
              OpenAI and stored in this server's runtime environment for the
              rest of its lifetime.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label htmlFor="openai-key">OpenAI API key</Label>
              <Input
                id="openai-key"
                type="password"
                autoComplete="off"
                spellCheck={false}
                placeholder="sk-..."
                value={key}
                onChange={(e) => setKey(e.target.value)}
                disabled={mutation.isPending}
                data-testid="openai-key-input"
              />
              <p className="text-xs text-muted-foreground">
                Don't have one?{" "}
                <a
                  href="https://platform.openai.com/api-keys"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline inline-flex items-center gap-0.5"
                >
                  Create a key on platform.openai.com
                  <ExternalLink className="h-3 w-3" />
                </a>
              </p>
            </div>

            {error && (
              <Alert variant="destructive" data-testid="openai-key-error">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
          </div>

          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
              disabled={mutation.isPending}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={mutation.isPending || !key.trim()}
              data-testid="openai-key-submit"
            >
              {mutation.isPending && (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              )}
              {mutation.isPending ? "Validating..." : "Validate & connect"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
