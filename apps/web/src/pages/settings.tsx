import { useState } from "react";
import {
  CreditCard,
  Crown,
  CheckCircle2,
  CheckCircle,
  LogOut,
  AlertCircle,
  Loader2,
  KeyRound,
  FlaskConical,
} from "lucide-react";
import {
  useGetMe,
  useCreateCheckoutSession,
  useCreateBillingPortalSession,
} from "@workspace/api-client-react";
import { useAuth } from "@/lib/auth";

import { AppLayout } from "@/components/layout/app-layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { ConnectOpenAIModal } from "@/components/connect-openai-modal";
import { Reveal, RevealGroup } from "@/components/reveal";

function RedeemCodeCard() {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;
    setBusy(true); setErr(null); setResult(null);
    try {
      const r = await fetch("/api/me/redeem-code", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: code.trim() }),
      });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body.error || `HTTP ${r.status}`);
      setResult(`Your account is on ${body.plan === "pro" ? "Pro" : body.plan} until ${new Date(body.activeUntil).toLocaleDateString()}.`);
      setCode("");
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="max-w-3xl mx-auto px-0 mt-2">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2"><KeyRound className="w-4 h-4" /> Redeem code</CardTitle>
          <CardDescription>
            If the person running this server gave you a code, enter it here. It moves your account to Pro for the number of days the code allows.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="flex gap-2">
            <input
              data-testid="redeem-code-input"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="ABCD-EFGH-IJKL"
              className="flex-1 h-10 rounded-md border bg-background px-3 text-sm font-mono"
            />
            <Button type="submit" disabled={busy} data-testid="redeem-submit">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : "Redeem"}
            </Button>
          </form>
          {result && <p className="text-sm text-green-600 mt-2" data-testid="redeem-success">{result}</p>}
          {err && <p className="text-sm text-destructive mt-2" data-testid="redeem-error">{err}</p>}
        </CardContent>
      </Card>
    </div>
  );
}

export default function Settings() {
  const { data: me, isLoading } = useGetMe();
  const { signOut, mode } = useAuth();
  const [openaiModalOpen, setOpenaiModalOpen] = useState(false);

  const checkoutMutation = useCreateCheckoutSession();
  const portalMutation = useCreateBillingPortalSession();

  const handleUpgrade = () => {
    checkoutMutation.mutate(undefined, {
      onSuccess: (res) => {
        window.location.href = res.url;
      }
    });
  };

  const handleManageBilling = () => {
    portalMutation.mutate(undefined, {
      onSuccess: (res) => {
        window.location.href = res.url;
      }
    });
  };

  const usagePercentage = me 
    ? Math.min(100, (me.messagesUsedThisMonth / me.monthlyMessageQuota) * 100)
    : 0;

  const isPro = me?.plan === "pro";
  const stripeEnabled = me?.flags?.stripeEnabled ?? false;

  return (
    <AppLayout>
      <div className="max-w-3xl mx-auto flex flex-col gap-8 pb-12">
        <Reveal>
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-foreground">Settings</h1>
            <p className="text-muted-foreground mt-1">Your plan, usage and billing.</p>
          </div>
        </Reveal>

        <RevealGroup className="flex flex-col gap-8">
        {/* Account Settings */}
        <Reveal>
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Account</CardTitle>
            <CardDescription>Your personal information.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {isLoading ? (
              <div className="space-y-4">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : me ? (
              <>
                <div className="grid gap-2">
                  <label className="text-sm font-medium text-muted-foreground">Email</label>
                  <div className="flex items-center h-10 px-3 rounded-md border bg-muted/30 font-medium">
                    {me.email}
                  </div>
                </div>
                {signOut ? (
                  <div className="pt-2">
                    <Button variant="outline" className="text-muted-foreground" onClick={signOut}>
                      <LogOut className="w-4 h-4 mr-2" />
                      Sign out
                    </Button>
                  </div>
                ) : mode === "local" ? (
                  <p className="text-sm text-muted-foreground">
                    Running without sign-in, so everyone using this server shares this demo account.
                    Set the Clerk keys in <code className="font-mono text-xs">.env</code> to give each person their own.
                  </p>
                ) : null}
              </>
            ) : null}
          </CardContent>
        </Card>
        </Reveal>

        {/* OpenAI Integration */}
        <Reveal>
        <Card data-testid="settings-openai-card">
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <KeyRound className="w-4 h-4" />
              OpenAI Integration
            </CardTitle>
            <CardDescription>
              Use your own OpenAI key for meaning-based search and written answers.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {isLoading ? (
              <Skeleton className="h-20 w-full" />
            ) : me?.flags?.openaiMockMode ? (
              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 p-4 rounded-lg border border-amber-200 bg-amber-50">
                <div className="p-2 bg-amber-100 rounded-md text-amber-900 shrink-0">
                  <FlaskConical className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-amber-900">Demo answers</p>
                  <p className="text-sm text-amber-900/80 mt-0.5">
                    Search matches on keywords and answers quote the best sentences from your
                    documents. Connect a key and the documents you already have are re-indexed
                    with OpenAI embeddings.
                  </p>
                </div>
                <Button
                  onClick={() => setOpenaiModalOpen(true)}
                  data-testid="settings-connect-openai"
                  className="shrink-0 w-full sm:w-auto"
                >
                  Connect OpenAI
                </Button>
              </div>
            ) : (
              <div
                className="flex items-center gap-3 p-4 rounded-lg border border-emerald-200 bg-emerald-50"
                data-testid="settings-openai-connected"
              >
                <div className="p-2 bg-emerald-100 rounded-md text-emerald-700 shrink-0">
                  <CheckCircle className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-emerald-900">OpenAI connected</p>
                  <p className="text-sm text-emerald-900/80 mt-0.5">
                    The server has a valid OpenAI key. Embeddings and chat
                    completions are using real OpenAI responses.
                  </p>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
        </Reveal>

        {/* Billing & Plan */}
        <Reveal>
        <Card className={isPro ? "border-primary/20 bg-primary/5" : ""}>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-lg flex items-center gap-2">
                  Subscription Plan
                  {me && (
                    <Badge variant={isPro ? "default" : "secondary"} className="uppercase text-[10px] tracking-wider font-semibold">
                      {isPro && <Crown className="w-3 h-3 mr-1" />}
                      {me.plan}
                    </Badge>
                  )}
                </CardTitle>
                <CardDescription>Your plan's limits and this month's usage.</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-8">
            {isLoading ? (
              <div className="space-y-4">
                <Skeleton className="h-20 w-full" />
              </div>
            ) : me ? (
              <>
                <div className="grid gap-6 sm:grid-cols-2">
                  <div className="space-y-2 p-4 rounded-lg bg-card border">
                    <p className="text-sm font-medium text-muted-foreground">Knowledge Bases</p>
                    <p className="text-2xl font-bold">{me.knowledgeBaseQuota}</p>
                    <p className="text-xs text-muted-foreground">Maximum bots</p>
                  </div>
                  <div className="space-y-2 p-4 rounded-lg bg-card border">
                    <p className="text-sm font-medium text-muted-foreground">Documents</p>
                    <p className="text-2xl font-bold">{me.documentQuota}</p>
                    <p className="text-xs text-muted-foreground">Per knowledge base</p>
                  </div>
                </div>

                <div className="space-y-3 p-5 rounded-lg bg-card border">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium">Monthly Messages</span>
                    <span className="text-muted-foreground">
                      <span className="font-bold text-foreground">{me.messagesUsedThisMonth}</span> / {me.monthlyMessageQuota}
                    </span>
                  </div>
                  <Progress 
                    value={usagePercentage} 
                    className={`h-2.5 ${usagePercentage >= 100 ? "[&>div]:bg-destructive" : usagePercentage >= 80 ? "[&>div]:bg-amber-500" : ""}`} 
                  />
                  <p className="text-xs text-muted-foreground pt-1">
                    {usagePercentage >= 100 ? (
                      <span className="text-destructive font-medium flex items-center gap-1">
                        <AlertCircle className="w-3 h-3" /> Quota exceeded. Upgrade for more.
                      </span>
                    ) : (
                      "A message is one question a visitor sends. The count resets on the 1st of each month."
                    )}
                  </p>
                </div>

                {!isPro && (
                  <div className="bg-gradient-to-br from-primary/10 to-primary/5 rounded-xl p-6 border border-primary/20">
                    <div className="flex items-start gap-4">
                      <div className="p-3 bg-primary/20 rounded-lg text-primary shrink-0 mt-1">
                        <Crown className="w-6 h-6" />
                      </div>
                      <div>
                        <h3 className="text-lg font-semibold mb-2">Upgrade to Pro</h3>
                        <ul className="space-y-2 mb-6">
                          <li className="flex items-center gap-2 text-sm text-muted-foreground">
                            <CheckCircle2 className="w-4 h-4 text-primary" /> Up to 50 Knowledge Bases
                          </li>
                          <li className="flex items-center gap-2 text-sm text-muted-foreground">
                            <CheckCircle2 className="w-4 h-4 text-primary" /> 200 Documents per base
                          </li>
                          <li className="flex items-center gap-2 text-sm text-muted-foreground">
                            <CheckCircle2 className="w-4 h-4 text-primary" /> 10,000 Messages / month
                          </li>
                        </ul>
                        <Button 
                          onClick={handleUpgrade} 
                          disabled={checkoutMutation.isPending || !stripeEnabled}
                          className="w-full sm:w-auto"
                        >
                          {checkoutMutation.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                          Upgrade to Pro
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
              </>
            ) : null}
          </CardContent>
          <CardFooter className="bg-muted/30 border-t py-4 px-6 flex flex-col sm:flex-row items-center justify-between gap-4">
            <p className="text-sm text-muted-foreground" data-testid="billing-note">
              {stripeEnabled
                ? "Payments go through Stripe."
                : "Billing is off on this server. Add the Stripe keys to .env to turn on upgrades."}
            </p>
            {me?.billingPortalAvailable && (
              <Button 
                variant="outline" 
                onClick={handleManageBilling}
                disabled={portalMutation.isPending}
              >
                {portalMutation.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                <CreditCard className="w-4 h-4 mr-2" />
                Manage Billing
              </Button>
            )}
          </CardFooter>
        </Card>
        </Reveal>
        </RevealGroup>
      </div>

      {me && !isPro && <RedeemCodeCard />}

      <ConnectOpenAIModal
        open={openaiModalOpen}
        onOpenChange={setOpenaiModalOpen}
      />
    </AppLayout>
  );
}
