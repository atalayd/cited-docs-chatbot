import { useEffect, useState } from "react";
import { useGetMe } from "@workspace/api-client-react";
import { useLocation } from "wouter";
import { AppLayout } from "@/components/layout/app-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { Loader2, Trash2, Copy, Check, Search, Crown, ShieldOff, Shield, Ban, RotateCcw } from "lucide-react";

type AdminStats = {
  users: { total: number; today: number; week: number; pro: number; banned: number };
  knowledgeBases: { total: number; public: number };
  documents: { total: number };
  messages: { total: number; today: number };
  codes: { total: number };
  flags: { mockMode: boolean; stripeEnabled: boolean; resendEnabled: boolean };
};

type AdminUser = {
  id: string;
  email: string;
  name: string | null;
  plan: "free" | "pro";
  role: "user" | "admin";
  banned: boolean;
  featureFlags: Record<string, boolean>;
  planOverrideUntil: string | null;
  monthlyMessagesUsed: number;
  kbCount: number;
  createdAt: string;
};

type AdminCode = {
  id: string;
  code: string;
  plan: string;
  durationDays: number;
  maxUses: number;
  usedCount: number;
  note: string | null;
  expiresAt: string | null;
  createdAt: string;
  createdBy: string;
};

async function jfetch<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { credentials: "include", ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  if (!r.ok) {
    const body = await r.json().catch(() => ({}));
    throw new Error(body.error || `HTTP ${r.status}`);
  }
  return (await r.json()) as T;
}

export default function AdminPage() {
  const [, setLocation] = useLocation();
  const { data: me, isLoading: meLoading } = useGetMe();
  const meAny = me as ({ role?: string } & typeof me) | undefined;

  useEffect(() => {
    if (!meLoading && meAny && meAny.role !== "admin") {
      setLocation("/dashboard");
    }
  }, [meLoading, meAny, setLocation]);

  if (meLoading) {
    return (
      <AppLayout>
        <div className="flex items-center justify-center py-20"><Loader2 className="w-6 h-6 animate-spin" /></div>
      </AppLayout>
    );
  }
  if (meAny?.role !== "admin") {
    return (
      <AppLayout>
        <div className="text-center py-20 text-muted-foreground">Only admins can open this page.</div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Admin Studio</h1>
          <p className="text-sm text-muted-foreground">Users, plans, promo codes and platform health.</p>
        </div>
        <Tabs defaultValue="overview">
          <TabsList>
            <TabsTrigger value="overview" data-testid="admin-tab-overview">Overview</TabsTrigger>
            <TabsTrigger value="users" data-testid="admin-tab-users">Users</TabsTrigger>
            <TabsTrigger value="codes" data-testid="admin-tab-codes">Codes</TabsTrigger>
            <TabsTrigger value="kbs" data-testid="admin-tab-kbs">Knowledge Bases</TabsTrigger>
          </TabsList>
          <TabsContent value="overview"><OverviewTab /></TabsContent>
          <TabsContent value="users"><UsersTab currentUserId={meAny.id ?? ""} /></TabsContent>
          <TabsContent value="codes"><CodesTab /></TabsContent>
          <TabsContent value="kbs"><KbsTab /></TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
}

// ============================================================================

function StatCard({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="text-xs uppercase tracking-wider text-muted-foreground">{label}</div>
        <div className="text-2xl font-bold">{value}</div>
        {sub && <div className="text-xs text-muted-foreground mt-1">{sub}</div>}
      </CardContent>
    </Card>
  );
}

function OverviewTab() {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    jfetch<AdminStats>("/api/admin/stats").then(setStats).catch((e) => setError(String(e.message)));
  }, []);
  if (error) return <div className="text-destructive py-8">{error}</div>;
  if (!stats) return <div className="py-8"><Loader2 className="w-5 h-5 animate-spin" /></div>;
  return (
    <div className="space-y-6 mt-4">
      <div>
        <h3 className="font-semibold text-sm mb-2">Users</h3>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <StatCard label="Total" value={stats.users.total} />
          <StatCard label="New today" value={stats.users.today} />
          <StatCard label="New this week" value={stats.users.week} />
          <StatCard label="Pro" value={stats.users.pro} />
          <StatCard label="Banned" value={stats.users.banned} />
        </div>
      </div>
      <div>
        <h3 className="font-semibold text-sm mb-2">Content & traffic</h3>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <StatCard label="Knowledge bases" value={stats.knowledgeBases.total} sub={`${stats.knowledgeBases.public} public`} />
          <StatCard label="Documents" value={stats.documents.total} />
          <StatCard label="Messages (all-time)" value={stats.messages.total} />
          <StatCard label="Messages today" value={stats.messages.today} />
        </div>
      </div>
      <div>
        <h3 className="font-semibold text-sm mb-2">Platform health</h3>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          <StatCard label="OpenAI" value={stats.flags.mockMode ? "Demo" : "Live"} sub={stats.flags.mockMode ? "Set OPENAI_API_KEY" : "Real answers"} />
          <StatCard label="Stripe" value={stats.flags.stripeEnabled ? "Enabled" : "Disabled"} sub={stats.flags.stripeEnabled ? "Checkout active" : "STRIPE_SECRET_KEY missing"} />
          <StatCard label="Resend (email)" value={stats.flags.resendEnabled ? "Enabled" : "Disabled"} sub={stats.flags.resendEnabled ? "Outbound email on" : "RESEND_API_KEY missing"} />
        </div>
      </div>
    </div>
  );
}

// ============================================================================

function UsersTab({ currentUserId }: { currentUserId: string }) {
  const [q, setQ] = useState("");
  const [items, setItems] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState<AdminUser | null>(null);
  const { toast } = useToast();

  const load = async () => {
    setLoading(true);
    try {
      const r = await jfetch<{ items: AdminUser[] }>(`/api/admin/users?q=${encodeURIComponent(q)}`);
      setItems(r.items);
    } catch (e) {
      toast({ variant: "destructive", title: "Failed to load users", description: (e as Error).message });
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="space-y-4 mt-4">
      <form onSubmit={(e) => { e.preventDefault(); void load(); }} className="flex gap-2">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-2 top-2.5 w-4 h-4 text-muted-foreground" />
          <Input data-testid="admin-users-search" placeholder="Search by email, name or id" className="pl-8" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <Button type="submit" variant="secondary" disabled={loading}>{loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Search"}</Button>
      </form>
      <Card>
        <CardContent className="p-0">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/40 text-left">
              <tr>
                <th className="px-3 py-2 font-medium">Email</th>
                <th className="px-3 py-2 font-medium">Plan</th>
                <th className="px-3 py-2 font-medium">Role</th>
                <th className="px-3 py-2 font-medium">KBs</th>
                <th className="px-3 py-2 font-medium">Msgs</th>
                <th className="px-3 py-2 font-medium">Joined</th>
                <th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {items.map((u) => (
                <tr key={u.id} className="border-b last:border-0" data-testid={`admin-user-row-${u.id}`}>
                  <td className="px-3 py-2">
                    <div className="font-medium">{u.email || "(no email)"}</div>
                    <div className="text-xs text-muted-foreground">{u.name || u.id}</div>
                  </td>
                  <td className="px-3 py-2">
                    <Badge variant={u.plan === "pro" ? "default" : "secondary"}>
                      {u.plan === "pro" ? <Crown className="w-3 h-3 mr-1" /> : null}
                      {u.plan}
                    </Badge>
                    {u.planOverrideUntil && (
                      <div className="text-[10px] text-muted-foreground mt-0.5">until {new Date(u.planOverrideUntil).toLocaleDateString()}</div>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    {u.role === "admin" ? <Badge><Shield className="w-3 h-3 mr-1" />admin</Badge> : <span className="text-muted-foreground text-xs">user</span>}
                    {u.banned && <Badge variant="destructive" className="ml-1"><Ban className="w-3 h-3 mr-1" />banned</Badge>}
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">{u.kbCount}</td>
                  <td className="px-3 py-2 text-muted-foreground">{u.monthlyMessagesUsed}</td>
                  <td className="px-3 py-2 text-muted-foreground text-xs">{new Date(u.createdAt).toLocaleDateString()}</td>
                  <td className="px-3 py-2 text-right">
                    <Button size="sm" variant="outline" data-testid={`admin-edit-user-${u.id}`} onClick={() => setEditing(u)}>Edit</Button>
                  </td>
                </tr>
              ))}
              {!items.length && !loading && (
                <tr><td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">No users found.</td></tr>
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {editing && (
        <EditUserDialog
          user={editing}
          isSelf={editing.id === currentUserId}
          onClose={(changed) => {
            setEditing(null);
            if (changed) void load();
          }}
        />
      )}
    </div>
  );
}

function EditUserDialog({ user, isSelf, onClose }: { user: AdminUser; isSelf: boolean; onClose: (changed: boolean) => void }) {
  const [plan, setPlan] = useState(user.plan);
  const [role, setRole] = useState(user.role);
  const [banned, setBanned] = useState(user.banned);
  const [notes, setNotes] = useState("");
  const [grantDays, setGrantDays] = useState<number>(0);
  const [flagKey, setFlagKey] = useState("");
  const [flags, setFlags] = useState<Record<string, boolean>>({ ...(user.featureFlags ?? {}) });
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  const save = async () => {
    setSaving(true);
    try {
      const body: Record<string, unknown> = { plan, role, banned, featureFlags: flags };
      if (grantDays > 0) {
        body.plan = "pro";
        body.planOverrideUntil = new Date(Date.now() + grantDays * 86400_000).toISOString();
      }
      if (notes.trim()) body.notes = notes;
      await jfetch(`/api/admin/users/${user.id}`, { method: "PATCH", body: JSON.stringify(body) });
      toast({ title: "User updated" });
      onClose(true);
    } catch (e) {
      toast({ variant: "destructive", title: "Save failed", description: (e as Error).message });
    } finally {
      setSaving(false);
    }
  };

  const resetMessages = async () => {
    try {
      await jfetch(`/api/admin/users/${user.id}`, { method: "PATCH", body: JSON.stringify({ resetMessagesUsed: true }) });
      toast({ title: "Messages-used counter reset" });
      onClose(true);
    } catch (e) {
      toast({ variant: "destructive", title: "Failed", description: (e as Error).message });
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose(false)}>
      <DialogContent className="max-w-lg" data-testid="admin-edit-user-dialog">
        <DialogHeader>
          <DialogTitle>Edit user</DialogTitle>
          <DialogDescription>{user.email}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Plan</Label>
              <select className="mt-1 w-full h-9 rounded-md border bg-background px-2 text-sm" value={plan} onChange={(e) => setPlan(e.target.value as "free" | "pro")}>
                <option value="free">free</option>
                <option value="pro">pro</option>
              </select>
            </div>
            <div>
              <Label>Role</Label>
              <select disabled={isSelf} className="mt-1 w-full h-9 rounded-md border bg-background px-2 text-sm" value={role} onChange={(e) => setRole(e.target.value as "user" | "admin")}>
                <option value="user">user</option>
                <option value="admin">admin</option>
              </select>
              {isSelf && <p className="text-[11px] text-muted-foreground mt-1">Can't demote yourself.</p>}
            </div>
          </div>

          <div className="flex items-center justify-between rounded-md border px-3 py-2">
            <div>
              <Label>Banned</Label>
              <p className="text-xs text-muted-foreground">Suspended users see 403 on every request.</p>
            </div>
            <Switch checked={banned} onCheckedChange={setBanned} disabled={isSelf} />
          </div>

          <div>
            <Label>Grant Pro for N days (free comp)</Label>
            <div className="flex gap-2 mt-1">
              <Input type="number" min={0} max={3650} value={grantDays} onChange={(e) => setGrantDays(Math.max(0, parseInt(e.target.value || "0")))} className="max-w-[120px]" />
              <span className="text-xs text-muted-foreground self-center">days. After that they auto-revert to free.</span>
            </div>
            {user.planOverrideUntil && (
              <p className="text-xs text-muted-foreground mt-1">Currently active until {new Date(user.planOverrideUntil).toLocaleString()}.</p>
            )}
          </div>

          <div>
            <Label>Feature flags</Label>
            <div className="space-y-1 mt-1">
              {Object.entries(flags).map(([k, v]) => (
                <div key={k} className="flex items-center justify-between rounded border px-2 py-1 text-sm">
                  <code className="text-xs">{k}</code>
                  <div className="flex items-center gap-2">
                    <Switch checked={v} onCheckedChange={(b) => setFlags({ ...flags, [k]: b })} />
                    <Button size="sm" variant="ghost" onClick={() => { const c = { ...flags }; delete c[k]; setFlags(c); }}><Trash2 className="w-3 h-3" /></Button>
                  </div>
                </div>
              ))}
              <div className="flex gap-2 mt-1">
                <Input placeholder="flag_key" value={flagKey} onChange={(e) => setFlagKey(e.target.value)} className="text-xs h-8" />
                <Button size="sm" type="button" onClick={() => { if (flagKey.trim()) { setFlags({ ...flags, [flagKey.trim()]: true }); setFlagKey(""); } }}>Add</Button>
              </div>
            </div>
          </div>

          <div>
            <Label>Internal notes</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Why this change? (kept private)" className="mt-1" />
          </div>

          <Button variant="outline" size="sm" onClick={resetMessages}>
            <RotateCcw className="w-3 h-3 mr-1" /> Reset monthly message count
          </Button>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onClose(false)}>Cancel</Button>
          <Button onClick={save} disabled={saving} data-testid="admin-save-user">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================

function CodesTab() {
  const [items, setItems] = useState<AdminCode[]>([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [form, setForm] = useState({ code: "", plan: "pro", durationDays: 30, maxUses: 1, note: "" });
  const { toast } = useToast();

  const load = async () => {
    setLoading(true);
    try {
      const r = await jfetch<{ items: AdminCode[] }>("/api/admin/codes");
      setItems(r.items);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { void load(); }, []);

  const create = async () => {
    setCreating(true);
    try {
      const body: Record<string, unknown> = {
        plan: form.plan,
        durationDays: Number(form.durationDays),
        maxUses: Number(form.maxUses),
      };
      if (form.code.trim()) body.code = form.code.trim();
      if (form.note.trim()) body.note = form.note.trim();
      await jfetch("/api/admin/codes", { method: "POST", body: JSON.stringify(body) });
      toast({ title: "Code created" });
      setForm({ code: "", plan: "pro", durationDays: 30, maxUses: 1, note: "" });
      await load();
    } catch (e) {
      toast({ variant: "destructive", title: "Failed", description: (e as Error).message });
    } finally {
      setCreating(false);
    }
  };

  const remove = async (id: string) => {
    if (!confirm("Delete this code? Anyone holding it won't be able to redeem.")) return;
    try {
      await jfetch(`/api/admin/codes/${id}`, { method: "DELETE" });
      await load();
    } catch (e) {
      toast({ variant: "destructive", title: "Failed", description: (e as Error).message });
    }
  };

  const copy = async (code: string) => {
    await navigator.clipboard.writeText(code);
    setCopied(code);
    setTimeout(() => setCopied(null), 1500);
  };

  return (
    <div className="space-y-4 mt-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Generate redemption code</CardTitle>
          <CardDescription>Give time-bound free Pro access. Leave the code blank to auto-generate.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
            <div className="md:col-span-2">
              <Label>Code (optional)</Label>
              <Input data-testid="admin-code-input" placeholder="e.g. LAUNCH50" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
            </div>
            <div>
              <Label>Plan</Label>
              <select className="w-full h-9 rounded-md border bg-background px-2 text-sm" value={form.plan} onChange={(e) => setForm({ ...form, plan: e.target.value })}>
                <option value="pro">pro</option>
                <option value="free">free</option>
              </select>
            </div>
            <div>
              <Label>Duration (days)</Label>
              <Input data-testid="admin-code-duration" type="number" min={1} max={3650} value={form.durationDays} onChange={(e) => setForm({ ...form, durationDays: parseInt(e.target.value || "0") })} />
            </div>
            <div>
              <Label>Max uses</Label>
              <Input data-testid="admin-code-maxuses" type="number" min={1} value={form.maxUses} onChange={(e) => setForm({ ...form, maxUses: parseInt(e.target.value || "0") })} />
            </div>
            <div className="md:col-span-4">
              <Label>Note</Label>
              <Input placeholder="Internal label, e.g. 'Launch promo'" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
            </div>
            <Button onClick={create} disabled={creating} data-testid="admin-create-code">
              {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : "Create"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/40 text-left">
              <tr>
                <th className="px-3 py-2 font-medium">Code</th>
                <th className="px-3 py-2 font-medium">Plan</th>
                <th className="px-3 py-2 font-medium">Duration</th>
                <th className="px-3 py-2 font-medium">Used / Max</th>
                <th className="px-3 py-2 font-medium">Note</th>
                <th className="px-3 py-2 font-medium">Created</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {items.map((c) => (
                <tr key={c.id} className="border-b last:border-0" data-testid={`admin-code-row-${c.id}`}>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-2">
                      <code className="font-mono font-semibold">{c.code}</code>
                      <Button size="sm" variant="ghost" onClick={() => copy(c.code)}>
                        {copied === c.code ? <Check className="w-3 h-3 text-green-600" /> : <Copy className="w-3 h-3" />}
                      </Button>
                    </div>
                  </td>
                  <td className="px-3 py-2"><Badge variant={c.plan === "pro" ? "default" : "secondary"}>{c.plan}</Badge></td>
                  <td className="px-3 py-2 text-muted-foreground">{c.durationDays}d</td>
                  <td className="px-3 py-2 text-muted-foreground">{c.usedCount} / {c.maxUses}</td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">{c.note}</td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">{new Date(c.createdAt).toLocaleDateString()}</td>
                  <td className="px-3 py-2 text-right">
                    <Button size="sm" variant="ghost" onClick={() => remove(c.id)} data-testid={`admin-delete-code-${c.id}`}><Trash2 className="w-3 h-3" /></Button>
                  </td>
                </tr>
              ))}
              {!items.length && !loading && (
                <tr><td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">No codes yet.</td></tr>
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}

// ============================================================================

function KbsTab() {
  type Row = { id: string; name: string; isPublic: boolean; publicId: string | null; ownerEmail: string | null; userId: string; docCount: number; createdAt: string };
  const [items, setItems] = useState<Row[]>([]);
  useEffect(() => {
    jfetch<{ items: Row[] }>("/api/admin/knowledge-bases").then((r) => setItems(r.items)).catch(() => {});
  }, []);
  return (
    <div className="mt-4">
      <Card>
        <CardContent className="p-0">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/40 text-left">
              <tr>
                <th className="px-3 py-2 font-medium">Name</th>
                <th className="px-3 py-2 font-medium">Owner</th>
                <th className="px-3 py-2 font-medium">Visibility</th>
                <th className="px-3 py-2 font-medium">Docs</th>
                <th className="px-3 py-2 font-medium">Created</th>
              </tr>
            </thead>
            <tbody>
              {items.map((r) => (
                <tr key={r.id} className="border-b last:border-0">
                  <td className="px-3 py-2 font-medium">{r.name}</td>
                  <td className="px-3 py-2 text-muted-foreground">{r.ownerEmail || r.userId}</td>
                  <td className="px-3 py-2">
                    {r.isPublic ? <Badge>public</Badge> : <Badge variant="secondary">private</Badge>}
                    {r.publicId && <code className="ml-2 text-xs text-muted-foreground">{r.publicId}</code>}
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">{r.docCount}</td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">{new Date(r.createdAt).toLocaleDateString()}</td>
                </tr>
              ))}
              {!items.length && (
                <tr><td colSpan={5} className="px-3 py-8 text-center text-muted-foreground">No KBs.</td></tr>
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
