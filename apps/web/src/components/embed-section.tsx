import { useMemo, useState } from "react";
import { Check, Copy, ExternalLink, Code2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useToast } from "@/hooks/use-toast";
import { basePath } from "@/env";

interface EmbedSectionProps {
  publicId: string;
  isPublic: boolean;
  accentColor?: string | null;
}

/**
 * "Embed on your site" — generates a copy-pastable <script> snippet that
 * customers drop into their own site to add a floating chat bubble.
 *
 * The bubble is rendered by the embed widget served from the api-server at
 * /api/embed/v1.js; it opens an iframe pointing at our hosted public chat
 * page in `?embed=1` mode.
 */
export function EmbedSection({ publicId, isPublic, accentColor }: EmbedSectionProps) {
  const [position, setPosition] = useState<"bottom-right" | "bottom-left">("bottom-right");
  const [label, setLabel] = useState("Chat with us");
  const [copied, setCopied] = useState(false);
  const { toast } = useToast();

  const color = accentColor || "#6366f1";

  // The chat URL (the iframe src) and the script URL (the api-server /embed
  // route) are both rooted at window.location.origin in dev. In a deployed
  // setup where the web app and the api-server might live on different hosts,
  // an admin can hand-edit the snippet. The single-server setup works as is.
  const { snippet, chatUrl, scriptUrl } = useMemo(() => {
    if (typeof window === "undefined") {
      return { snippet: "", chatUrl: "", scriptUrl: "" };
    }
    const origin = window.location.origin;
    // basePath is e.g. "/chatbot/" when served under a path. Drop the trailing slash for the join.
    const base = (basePath || "/").replace(/\/$/, "");
    const chatUrl = `${origin}${base}/chat/${publicId}?embed=1`;
    const scriptUrl = `${origin}/api/embed/v1.js`;
    const snippet =
      `<script\n  src="${scriptUrl}"\n  data-chat-url="${chatUrl}"\n  data-color="${color}"\n  data-position="${position}"\n  data-label="${escapeHtmlAttr(label || "Chat with us")}"\n  async\n></script>`;
    return { snippet, chatUrl, scriptUrl };
  }, [publicId, color, position, label]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(snippet);
      setCopied(true);
      toast({ title: "Copied", description: "The embed snippet is on your clipboard." });
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({
        variant: "destructive",
        title: "Couldn't copy",
        description: "Select the snippet manually and copy it.",
      });
    }
  };

  const handlePreview = () => {
    // Open a synthetic host page that already has the snippet embedded so
    // the owner can see exactly what their visitors will see.
    //
    // SECURITY: we pass the bot publicId (validated charset on the preview
    // page) and basePath only — never the raw script/chat URL. The preview
    // page constructs the URLs against its own origin, so it can never be
    // tricked into loading a third-party script.
    const params = new URLSearchParams({
      bot: publicId,
      color,
      position,
      label,
    });
    const base = (basePath || "/").replace(/\/$/, "");
    if (base) params.set("basePath", base);
    // Preview is served by the api-server (alongside the embed JS) so it
    // can't be intercepted by the web app's HTML fallback.
    window.open(`/api/embed/preview?${params.toString()}`, "_blank");
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Code2 className="w-5 h-5" />
          Embed on your site
        </CardTitle>
        <CardDescription>
          Paste this snippet into any web page to add a floating chat bubble.
          It works on plain HTML and on site builders that accept a script tag.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {!isPublic && (
          <Alert variant="default" className="border-amber-500/50 bg-amber-500/5">
            <AlertDescription className="text-xs">
              This bot isn&apos;t public yet. Turn on &quot;Make bot public&quot; above before you
              put the bubble on a site.
            </AlertDescription>
          </Alert>
        )}

        <div className="grid sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="embed-position">Bubble position</Label>
            <Select
              value={position}
              onValueChange={(v) => setPosition(v as "bottom-right" | "bottom-left")}
            >
              <SelectTrigger id="embed-position" data-testid="embed-position-select">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="bottom-right">Bottom right</SelectItem>
                <SelectItem value="bottom-left">Bottom left</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="embed-label">Bubble tooltip / panel title</Label>
            <Input
              id="embed-label"
              value={label}
              onChange={(e) => setLabel(e.target.value.slice(0, 60))}
              placeholder="Chat with us"
              data-testid="embed-label-input"
            />
          </div>
        </div>

        <div className="space-y-2">
          <Label>Snippet</Label>
          <pre
            className="rounded-lg border bg-muted/40 p-4 text-[11px] sm:text-xs font-mono overflow-x-auto leading-relaxed"
            data-testid="embed-snippet"
          >
            {snippet}
          </pre>
          <p className="text-xs text-muted-foreground">
            The bubble uses this bot&apos;s accent color ({color}). Change it under Theme Color in
            Bot Profile, further down this page.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="default"
            onClick={handlePreview}
            data-testid="embed-preview-button"
          >
            <ExternalLink className="w-4 h-4 mr-2" />
            Preview on a sample page
          </Button>
          <Button type="button" variant="outline" onClick={handleCopy}>
            {copied ? (
              <>
                <Check className="w-4 h-4 mr-2 text-emerald-500" />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 mr-2" />
                Copy snippet
              </>
            )}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function escapeHtmlAttr(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
