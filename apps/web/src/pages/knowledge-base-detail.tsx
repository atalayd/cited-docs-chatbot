import { useState, useRef, useEffect } from "react";
import { Link, useLocation } from "wouter";
import { env } from "@/env";
import { format } from "date-fns";
import { 
  ArrowLeft, 
  Bot, 
  FileText, 
  MessageSquare, 
  Settings2,
  Upload,
  Globe,
  Link2,
  Lock,
  Copy,
  ExternalLink,
  Trash2,
  MoreVertical,
  Loader2,
  AlertCircle,
  ClipboardPaste,
  BarChart3,
  X,
  Plus,
  RefreshCw,
  Eye
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { 
  useGetKnowledgeBase, 
  useUpdateKnowledgeBase,
  useDeleteKnowledgeBase,
  useListDocuments,
  useCreateDocument,
  useDeleteDocument,
  getGetKnowledgeBaseQueryKey,
  getListKnowledgeBasesQueryKey,
  getListDocumentsQueryKey,
  ApiError
} from "@workspace/api-client-react";

type ApiErrorBody = { message?: string };
import { useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import { AppLayout } from "@/components/layout/app-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Reveal, RevealGroup } from "@/components/reveal";
import { AnalyticsTab } from "@/components/analytics-tab";
import { EmbedSection } from "@/components/embed-section";
import { ConversationsTab } from "@/components/conversations-tab";
import { cn } from "@/lib/utils";

const settingsSchema = z.object({
  name: z.string().min(1, "Name is required").max(80),
  description: z.string().max(500).optional(),
  systemPrompt: z.string().max(2000).optional(),
  welcomeMessage: z.string().max(500).optional(),
  accentColor: z.string().regex(/^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/, "Must be a valid hex color").optional(),
  starterQuestions: z.array(z.string().min(1).max(120)).max(4).optional(),
});

type SettingsValues = z.infer<typeof settingsSchema>;

const PRESET_COLORS = [
  "#0f766e", "#1d4ed8", "#6d28d9", "#b91c1c", 
  "#b45309", "#4d7c0f", "#0f172a", "#475569",
];

export default function KnowledgeBaseDetail({ params }: { params: { id: string } }) {
  const { id } = params;
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: kb, isLoading: isLoadingKb } = useGetKnowledgeBase(id);
  // Poll while any doc is still ingesting so the status pill flips on its own
  // without the owner having to refresh.
  const { data: documents, isLoading: isLoadingDocs } = useListDocuments(id, {
    query: {
      queryKey: getListDocumentsQueryKey(id),
      refetchInterval: (q) => {
        const data = q.state.data as
          | Array<{ status?: string | null }>
          | undefined;
        return data?.some((d) => d.status === "processing") ? 1500 : false;
      },
    },
  });
  type KbWithStarters = NonNullable<typeof kb> & { starterQuestions?: string[] };
  const kbStarters: KbWithStarters | undefined = kb;

  const updateKb = useUpdateKnowledgeBase();
  const deleteKb = useDeleteKnowledgeBase();
  const createDoc = useCreateDocument();
  const deleteDoc = useDeleteDocument();

  const [activeTab, setActiveTab] = useState("documents");
  const [deleteKbOpen, setDeleteKbOpen] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteTitle, setPasteTitle] = useState("");
  const [pasteContent, setPasteContent] = useState("");
  const [urlOpen, setUrlOpen] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [urlBusy, setUrlBusy] = useState(false);
  const [fileBusy, setFileBusy] = useState(false);
  const [bulkQueue, setBulkQueue] = useState<
    Array<{ name: string; status: "pending" | "uploading" | "ok" | "error"; message?: string }>
  >([]);
  const [isDragging, setIsDragging] = useState(false);
  const [reingestingId, setReingestingId] = useState<string | null>(null);
  const [viewTextDoc, setViewTextDoc] = useState<{
    id: string;
    title: string;
    loading: boolean;
    content?: string;
    error?: string;
  } | null>(null);
  const [starterDraft, setStarterDraft] = useState("");

  const fileInputRef = useRef<HTMLInputElement>(null);
  const isPublicRef = useRef<boolean | undefined>(undefined);

  const form = useForm<SettingsValues>({
    resolver: zodResolver(settingsSchema),
    defaultValues: {
      name: "",
      description: "",
      systemPrompt: "",
      welcomeMessage: "",
      accentColor: "",
      starterQuestions: [],
    },
  });

  // Sync form with data
  useEffect(() => {
    if (kb) {
      form.reset({
        name: kb.name,
        description: kb.description || "",
        systemPrompt: kb.systemPrompt || "",
        welcomeMessage: kb.welcomeMessage || "",
        accentColor: kb.accentColor || "#0f766e",
        starterQuestions: kbStarters?.starterQuestions ?? [],
      });
      isPublicRef.current = kb.isPublic;
    }
  }, [kb, kbStarters, form]);

  const publicUrl = kb ? `${window.location.origin}${env.BASE_URL}chat/${kb.publicId}` : "";

  const copyShareLink = () => {
    navigator.clipboard.writeText(publicUrl);
    toast({
      title: "Link copied",
      description: "Share this link with anyone to let them chat with your bot.",
    });
  };

  /**
   * Upload one or many .txt / .pdf files in sequence so the server doesn't
   * need to handle bursts of large embedding requests at once. Each file
   * gets its own queue entry with live status; a final toast summarises
   * how many succeeded vs. failed.
   */
  const uploadFiles = async (filesIn: FileList | File[]) => {
    const files = Array.from(filesIn).filter((f) => {
      const lower = f.name.toLowerCase();
      return lower.endsWith(".txt") || lower.endsWith(".pdf");
    });
    if (files.length === 0) {
      setUploadError("Only .txt or .pdf files are supported.");
      return;
    }
    setUploadError(null);
    setFileBusy(true);
    setBulkQueue(files.map((f) => ({ name: f.name, status: "pending" as const })));
    let okCount = 0;
    let failCount = 0;
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      setBulkQueue((q) =>
        q.map((row, idx) => (idx === i ? { ...row, status: "uploading" } : row)),
      );
      const fd = new FormData();
      fd.append("file", file);
      try {
        const res = await fetch(`/api/knowledge-bases/${id}/documents/upload`, {
          method: "POST",
          body: fd,
          credentials: "include",
        });
        if (!res.ok) {
          const body = (await res.json().catch(() => null)) as { error?: string } | null;
          let msg: string;
          if (res.status === 503) msg = "Missing OPENAI_API_KEY";
          else if (res.status === 402) msg = body?.error || "Quota exceeded";
          else if (res.status === 413) msg = body?.error || "File too large";
          else msg = body?.error || `HTTP ${res.status}`;
          setBulkQueue((q) =>
            q.map((row, idx) =>
              idx === i ? { ...row, status: "error", message: msg } : row,
            ),
          );
          failCount++;
          // Hard-stop on quota/secret errors — they'll just keep failing.
          if (res.status === 402 || res.status === 503) break;
        } else {
          setBulkQueue((q) =>
            q.map((row, idx) => (idx === i ? { ...row, status: "ok" } : row)),
          );
          okCount++;
        }
      } catch {
        setBulkQueue((q) =>
          q.map((row, idx) =>
            idx === i ? { ...row, status: "error", message: "Network error" } : row,
          ),
        );
        failCount++;
      }
    }
    queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey(id) });
    queryClient.invalidateQueries({ queryKey: getGetKnowledgeBaseQueryKey(id) });
    queryClient.invalidateQueries({ queryKey: getListKnowledgeBasesQueryKey() });
    if (okCount > 0) {
      toast({
        title:
          failCount === 0
            ? `Uploaded ${okCount} file${okCount === 1 ? "" : "s"}`
            : `Uploaded ${okCount}, ${failCount} failed`,
        description: "Your knowledge base has been updated.",
      });
    } else if (failCount > 0) {
      toast({
        variant: "destructive",
        title: "Upload failed",
        description: "See the queue below for per-file errors.",
      });
    }
    setFileBusy(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
    // Auto-clear queue after success-only batches.
    if (failCount === 0) setTimeout(() => setBulkQueue([]), 4000);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files;
    if (!list || list.length === 0) return;
    await uploadFiles(list);
  };

  const handleReingest = async (docId: string) => {
    setReingestingId(docId);
    try {
      const res = await fetch(
        `/api/knowledge-bases/${id}/documents/${docId}/reingest`,
        { method: "POST", credentials: "include" },
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        toast({
          variant: "destructive",
          title: "Couldn't read the page again",
          description:
            res.status === 400
              ? body?.error || "Only documents added from a web page can be read again."
              : res.status === 503
                ? "Server is missing OPENAI_API_KEY."
                : body?.error || `HTTP ${res.status}`,
        });
        return;
      }
      queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey(id) });
      queryClient.invalidateQueries({ queryKey: getGetKnowledgeBaseQueryKey(id) });
      toast({
        title: "Page read again",
        description: "The document now has the page's current text.",
      });
    } catch {
      toast({
        variant: "destructive",
        title: "Couldn't read the page again",
        description: "Network error.",
      });
    } finally {
      setReingestingId(null);
    }
  };

  const handleViewText = async (doc: { id: string; title: string }) => {
    setViewTextDoc({ id: doc.id, title: doc.title, loading: true });
    try {
      const r = await fetch(
        `/api/knowledge-bases/${id}/documents/${doc.id}/text`,
        { credentials: "include" },
      );
      if (!r.ok) {
        setViewTextDoc({
          id: doc.id,
          title: doc.title,
          loading: false,
          error: r.status === 404 ? "Document not found." : `HTTP ${r.status}`,
        });
        return;
      }
      const data = (await r.json()) as { text: string; content?: string };
      setViewTextDoc({
        id: doc.id,
        title: doc.title,
        loading: false,
        content: data.text ?? data.content ?? "",
      });
    } catch {
      setViewTextDoc({
        id: doc.id,
        title: doc.title,
        loading: false,
        error: "Network error.",
      });
    }
  };

  const handleUrlSubmit = async () => {
    setUploadError(null);
    const url = urlInput.trim();
    if (!url) {
      setUploadError("Please enter a URL.");
      return;
    }
    setUrlBusy(true);
    try {
      const res = await fetch(`/api/knowledge-bases/${id}/documents/from-url`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
        credentials: "include",
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        if (res.status === 503) setUploadError("The server can't process documents right now. Try again in a minute.");
        else if (res.status === 402) setUploadError(body?.error || "Document quota exceeded. Please upgrade your plan.");
        else setUploadError(body?.error || `Couldn't read that page (HTTP ${res.status}).`);
        return;
      }
      queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey(id) });
      queryClient.invalidateQueries({ queryKey: getGetKnowledgeBaseQueryKey(id) });
      queryClient.invalidateQueries({ queryKey: getListKnowledgeBasesQueryKey() });
      toast({
        title: "Page added",
        description: "The page is now part of the knowledge base.",
      });
      setUrlOpen(false);
    } catch (err) {
      setUploadError("Could not reach the URL.");
    } finally {
      setUrlBusy(false);
    }
  };

  const handlePasteSubmit = () => {
    setUploadError(null);
    const title = pasteTitle.trim();
    const content = pasteContent.trim();
    if (!title) {
      setUploadError("Please enter a title for this snippet.");
      return;
    }
    if (!content) {
      setUploadError("Paste some text content first.");
      return;
    }
    createDoc.mutate(
      { id, data: { title, content } },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey(id) });
          queryClient.invalidateQueries({ queryKey: getGetKnowledgeBaseQueryKey(id) });
          queryClient.invalidateQueries({ queryKey: getListKnowledgeBasesQueryKey() });
          toast({
            title: "Text added",
            description: "The pasted text is now part of the knowledge base.",
          });
          setPasteOpen(false);
        },
        onError: (err: ApiError<ApiErrorBody>) => {
          if (err.status === 503) {
            setUploadError("The server can't process documents right now. Try again in a minute.");
          } else if (err.status === 402) {
            setUploadError("Document quota exceeded. Please upgrade your plan.");
          } else {
            setUploadError(err.data?.message || "Failed to add text.");
          }
        },
      },
    );
  };

  const handleDeleteDoc = (documentId: string) => {
    deleteDoc.mutate(
      { id, documentId },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey(id) });
          queryClient.invalidateQueries({ queryKey: getGetKnowledgeBaseQueryKey(id) });
          toast({ title: "Document deleted" });
        },
        onError: (err: ApiError<ApiErrorBody>) => {
          toast({
            title: "Failed to delete",
            description: err.data?.message || "An unexpected error occurred.",
            variant: "destructive",
          });
        }
      }
    );
  };

  const handleTogglePublic = (checked: boolean) => {
    if (!kb) return;
    
    // Optimistic update
    queryClient.setQueryData(getGetKnowledgeBaseQueryKey(id), {
      ...kb,
      isPublic: checked
    });

    updateKb.mutate(
      { id, data: { isPublic: checked } },
      {
        onError: (err: ApiError<ApiErrorBody>) => {
          // Revert on error
          queryClient.invalidateQueries({ queryKey: getGetKnowledgeBaseQueryKey(id) });
          toast({
            title: "Failed to update visibility",
            description: err.data?.message || "An unexpected error occurred.",
            variant: "destructive",
          });
        }
      }
    );
  };

  const onSaveSettings = (values: SettingsValues) => {
    updateKb.mutate(
      { id, data: values },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getGetKnowledgeBaseQueryKey(id) });
          queryClient.invalidateQueries({ queryKey: getListKnowledgeBasesQueryKey() });
          toast({ title: "Settings saved successfully" });
        },
        onError: (err: ApiError<ApiErrorBody>) => {
          toast({
            title: "Failed to save",
            description: err.data?.message || "An unexpected error occurred.",
            variant: "destructive",
          });
        }
      }
    );
  };

  const executeDeleteKb = () => {
    deleteKb.mutate(
      { id },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListKnowledgeBasesQueryKey() });
          toast({ title: "Knowledge base deleted" });
          setLocation("/knowledge-bases");
        },
        onError: (err: ApiError<ApiErrorBody>) => {
          toast({
            title: "Failed to delete",
            description: err.data?.message || "An unexpected error occurred.",
            variant: "destructive",
          });
          setDeleteKbOpen(false);
        }
      }
    );
  };

  if (isLoadingKb) {
    return (
      <AppLayout>
        <div className="space-y-6">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-[400px] w-full rounded-xl" />
        </div>
      </AppLayout>
    );
  }

  if (!kb) {
    return (
      <AppLayout>
        <div className="text-center py-20">
          <AlertCircle className="mx-auto h-10 w-10 text-muted-foreground mb-4" />
          <h2 className="text-xl font-semibold mb-2">Knowledge Base not found</h2>
          <Link href="/knowledge-bases">
            <Button variant="outline">Go back</Button>
          </Link>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="flex flex-col gap-6 pb-12 max-w-5xl mx-auto">
        <div className="flex flex-col md:flex-row md:flex-wrap md:items-start justify-between gap-4">
          <div className="flex items-start gap-4 min-w-0">
            <Link href="/knowledge-bases">
              <Button variant="outline" size="icon" className="shrink-0 h-9 w-9 mt-1">
                <ArrowLeft className="h-4 w-4" />
              </Button>
            </Link>
            <div>
              <div className="flex items-center gap-3">
                <div 
                  className="w-4 h-4 rounded-full shadow-sm shrink-0" 
                  style={{ backgroundColor: kb.accentColor || 'hsl(var(--primary))' }}
                />
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">{kb.name}</h1>
                <Badge variant={kb.isPublic ? "default" : "secondary"} className="ml-2">
                  {kb.isPublic ? <Globe className="w-3 h-3 mr-1" /> : <Lock className="w-3 h-3 mr-1" />}
                  {kb.isPublic ? "Public" : "Private"}
                </Badge>
              </div>
              <p className="text-muted-foreground mt-1.5 line-clamp-2 max-w-2xl">{kb.description || "No description provided."}</p>
            </div>
          </div>

          {kb.isPublic && (
            <div className="flex items-center gap-2 shrink-0 md:mt-1">
              <Button variant="outline" className="gap-2" onClick={copyShareLink}>
                <Copy className="w-4 h-4" />
                Copy Link
              </Button>
              <Button className="gap-2" onClick={() => window.open(publicUrl, '_blank')}>
                Open Chat
                <ExternalLink className="w-4 h-4" />
              </Button>
            </div>
          )}
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full mt-2">
          <TabsList className="grid w-full grid-cols-[repeat(2,1fr)] sm:grid-cols-[repeat(4,1fr)] max-w-2xl h-auto sm:h-12 gap-1">
            <TabsTrigger value="documents" className="flex items-center gap-2 h-10 md:max-lg:px-2 md:max-lg:gap-1.5 data-[state=active]:bg-background">
              <FileText className="w-4 h-4 shrink-0 md:max-lg:hidden" />
              <span>Documents</span>
              <Badge variant="secondary" className="ml-1 px-1.5 h-5">{kb.documentCount}</Badge>
            </TabsTrigger>
            <TabsTrigger value="conversations" className="flex items-center gap-2 h-10 md:max-lg:px-2 md:max-lg:gap-1.5 data-[state=active]:bg-background">
              <MessageSquare className="w-4 h-4 shrink-0 md:max-lg:hidden" />
              <span>Conversations</span>
              <Badge variant="secondary" className="ml-1 px-1.5 h-5">{kb.conversationCount}</Badge>
            </TabsTrigger>
            <TabsTrigger value="analytics" data-testid="tab-analytics" className="flex items-center gap-2 h-10 md:max-lg:px-2 md:max-lg:gap-1.5 md:max-lg:px-2 md:max-lg:gap-1.5 data-[state=active]:bg-background">
              <BarChart3 className="w-4 h-4 shrink-0 md:max-lg:hidden" />
              <span>Analytics</span>
            </TabsTrigger>
            <TabsTrigger value="settings" className="flex items-center gap-2 h-10 md:max-lg:px-2 md:max-lg:gap-1.5 data-[state=active]:bg-background">
              <Settings2 className="w-4 h-4 shrink-0 md:max-lg:hidden" />
              <span>Settings</span>
            </TabsTrigger>
          </TabsList>

          {/* DOCUMENTS TAB */}
          <TabsContent value="documents" className="mt-6 space-y-6">
            <Card>
              <CardHeader className="bg-muted/30 border-b">
                <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-4">
                  <div>
                    <CardTitle className="text-lg">Knowledge Source Files</CardTitle>
                    <CardDescription>Upload .txt or .pdf files, paste text, or add one public web page.</CardDescription>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2">
                    <input
                      type="file"
                      accept=".txt,.pdf,text/plain,application/pdf"
                      className="hidden"
                      multiple
                      ref={fileInputRef}
                      onChange={handleFileUpload}
                      data-testid="file-input"
                    />
                    <Button
                      variant="outline"
                      className="gap-2 w-full sm:w-auto"
                      onClick={() => { setUploadError(null); setUrlInput(""); setUrlOpen(true); }}
                      disabled={fileBusy || createDoc.isPending}
                    >
                      <Link2 className="w-4 h-4" />
                      Add URL
                    </Button>
                    <Button
                      variant="outline"
                      className="gap-2 w-full sm:w-auto"
                      onClick={() => {
                        setUploadError(null);
                        setPasteTitle("");
                        setPasteContent("");
                        setPasteOpen(true);
                      }}
                      disabled={fileBusy || createDoc.isPending}
                    >
                      <ClipboardPaste className="w-4 h-4" />
                      Paste Text
                    </Button>
                    <Button
                      className="gap-2 w-full sm:w-auto"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={fileBusy || createDoc.isPending}
                    >
                      {fileBusy ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Upload className="w-4 h-4" />
                      )}
                      Upload File
                    </Button>
                  </div>
                </div>
                {uploadError && (
                  <Alert variant="destructive" className="mt-4">
                    <AlertCircle className="h-4 w-4" />
                    <AlertDescription>{uploadError}</AlertDescription>
                  </Alert>
                )}
              </CardHeader>
              
              <CardContent
                className={cn(
                  "p-0 relative transition-colors",
                  isDragging && "bg-primary/5",
                )}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (!isDragging) setIsDragging(true);
                }}
                onDragLeave={(e) => {
                  // Only clear when leaving the container, not its children.
                  if (e.currentTarget === e.target) setIsDragging(false);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const files = e.dataTransfer.files;
                  if (files && files.length > 0) void uploadFiles(files);
                }}
              >
                {isDragging && (
                  <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-md border-2 border-dashed border-primary/60 bg-primary/10 backdrop-blur-sm">
                    <p className="text-sm font-medium text-primary">
                      Drop files to upload
                    </p>
                  </div>
                )}

                {bulkQueue.length > 0 && (
                  <div className="border-b bg-muted/20 p-4 space-y-1.5" data-testid="bulk-queue">
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">
                      Upload queue
                    </p>
                    {bulkQueue.map((row, i) => (
                      <div
                        key={`${row.name}-${i}`}
                        className="flex items-center justify-between text-xs gap-2 rounded px-2 py-1 bg-card border"
                      >
                        <span className="truncate">{row.name}</span>
                        <span
                          className={cn(
                            "shrink-0 inline-flex items-center gap-1 font-medium",
                            row.status === "ok" && "text-emerald-600",
                            row.status === "error" && "text-destructive",
                            row.status === "uploading" && "text-primary",
                          )}
                        >
                          {row.status === "uploading" && (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          )}
                          {row.status === "uploading" && "Uploading…"}
                          {row.status === "pending" && "Queued"}
                          {row.status === "ok" && "Done"}
                          {row.status === "error" && (row.message ?? "Failed")}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {isLoadingDocs ? (
                  <div className="p-6 space-y-4">
                    {[1, 2].map(i => <Skeleton key={i} className="h-16 w-full" />)}
                  </div>
                ) : documents && documents.length > 0 ? (
                  <RevealGroup className="divide-y">
                    {documents.map((doc) => {
                      const docExt = doc as typeof doc & {
                        sourceUrl?: string | null;
                        status?: "processing" | "ready" | "failed";
                        errorMessage?: string | null;
                      };
                      const canReingest = !!docExt.sourceUrl;
                      const status = docExt.status ?? "ready";
                      return (
                      <Reveal key={doc.id}>
                      <div className="flex items-center justify-between p-4 sm:p-6 hover:bg-muted/20 transition-colors group">
                        <div className="flex items-start gap-4 min-w-0">
                          <div className="p-2.5 rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-900/20 dark:text-blue-400 shrink-0">
                            <FileText className="w-5 h-5" />
                          </div>
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="font-medium truncate text-foreground">{doc.title}</p>
                              {status === "processing" && (
                                <Badge
                                  variant="secondary"
                                  className="gap-1 h-5 px-2 text-[10px] uppercase tracking-wide"
                                  data-testid={`doc-status-${doc.id}`}
                                >
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                  Processing
                                </Badge>
                              )}
                              {status === "failed" && (
                                <Badge
                                  variant="destructive"
                                  className="gap-1 h-5 px-2 text-[10px] uppercase tracking-wide"
                                  data-testid={`doc-status-${doc.id}`}
                                  title={docExt.errorMessage ?? undefined}
                                >
                                  <AlertCircle className="w-3 h-3" />
                                  Failed
                                </Badge>
                              )}
                              {status === "ready" && (
                                <Badge
                                  variant="outline"
                                  className="gap-1 h-5 px-2 text-[10px] uppercase tracking-wide border-emerald-500/40 text-emerald-700 dark:text-emerald-400 animate-in fade-in zoom-in-95 duration-300"
                                  data-testid={`doc-status-${doc.id}`}
                                >
                                  Ready
                                </Badge>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                              <span className="whitespace-nowrap">
                                {doc.charCount.toLocaleString()} {doc.charCount === 1 ? "character" : "characters"}
                              </span>
                              <span className="whitespace-nowrap">{doc.chunkCount} {doc.chunkCount === 1 ? "chunk" : "chunks"}</span>
                              <span className="whitespace-nowrap">Added {format(new Date(doc.createdAt), "MMM d, yyyy")}</span>
                              {canReingest && (
                                <span className="inline-flex items-center gap-1 truncate max-w-[200px]" title={docExt.sourceUrl ?? undefined}>
                                  <Link2 className="w-3 h-3" />
                                  Web page
                                </span>
                              )}
                            </div>
                            {status === "failed" && docExt.errorMessage && (
                              <p className="text-xs text-destructive line-clamp-2 max-w-md">
                                {docExt.errorMessage}
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="pl-4">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-muted-foreground opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100 data-[state=open]:opacity-100 transition-opacity"
                                aria-label={`Actions for ${doc.title}`}
                                data-testid={`doc-menu-${doc.id}`}
                              >
                                <MoreVertical className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem
                                onClick={() => void handleViewText({ id: doc.id, title: doc.title })}
                                data-testid={`doc-view-${doc.id}`}
                              >
                                <Eye className="mr-2 h-4 w-4" /> View raw text
                              </DropdownMenuItem>
                              {canReingest && (
                                <DropdownMenuItem
                                  onClick={() => void handleReingest(doc.id)}
                                  disabled={reingestingId === doc.id}
                                  data-testid={`doc-reingest-${doc.id}`}
                                >
                                  {reingestingId === doc.id ? (
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                  ) : (
                                    <RefreshCw className="mr-2 h-4 w-4" />
                                  )}
                                  Read the page again
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuItem 
                                className="text-destructive focus:bg-destructive/10 focus:text-destructive"
                                onClick={() => handleDeleteDoc(doc.id)}
                              >
                                <Trash2 className="mr-2 h-4 w-4" /> Remove Document
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </div>
                      </Reveal>
                      );
                    })}
                  </RevealGroup>
                ) : (
                  <div className="flex flex-col items-center justify-center p-12 text-center">
                    <div className="w-12 h-12 rounded-xl bg-muted flex items-center justify-center mb-4">
                      <FileText className="w-6 h-6 text-muted-foreground" />
                    </div>
                    <p className="text-foreground font-medium mb-1">No documents uploaded</p>
                    <p className="text-sm text-muted-foreground max-w-sm mb-6">
                      This bot has nothing to answer from yet. Drag in a file, paste text or add a web page.
                    </p>
                    <Button variant="outline" onClick={() => fileInputRef.current?.click()}>
                      Select files
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* CONVERSATIONS TAB */}
          <TabsContent value="conversations" className="mt-6 space-y-6">
            <ConversationsTab knowledgeBaseId={id} />
          </TabsContent>

          {/* ANALYTICS TAB */}
          <TabsContent value="analytics" className="mt-6">
            <AnalyticsTab knowledgeBaseId={id} />
          </TabsContent>

          {/* SETTINGS TAB */}
          <TabsContent value="settings" className="mt-6">
            <RevealGroup className="space-y-6">
            
            {/* Visibility Settings */}
            <Reveal>
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Sharing & Visibility</CardTitle>
                <CardDescription>Control who can chat with this bot.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="flex items-center justify-between p-4 rounded-lg border bg-card">
                  <div className="space-y-1">
                    <Label htmlFor="public-toggle" className="text-base font-medium">Make bot public</Label>
                    <p className="text-sm text-muted-foreground">
                      Allow anyone with the link to chat with this bot.
                    </p>
                  </div>
                  <Switch 
                    id="public-toggle" 
                    checked={kb.isPublic}
                    onCheckedChange={handleTogglePublic}
                    disabled={updateKb.isPending}
                  />
                </div>

                {kb.isPublic && (
                  <div className="space-y-3">
                    <Label>Public URL</Label>
                    <div className="flex gap-2">
                      <Input readOnly value={publicUrl} className="bg-muted/30 font-mono text-sm" />
                      <Button variant="secondary" className="shrink-0" onClick={copyShareLink}>
                        <Copy className="w-4 h-4 mr-2" /> Copy
                      </Button>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
            </Reveal>

            {/* Embed widget */}
            <Reveal>
              <EmbedSection
                publicId={kb.publicId}
                isPublic={kb.isPublic}
                accentColor={kb.accentColor}
              />
            </Reveal>

            {/* Profile Settings */}
            <Reveal>
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Bot Profile</CardTitle>
                <CardDescription>How the bot introduces itself and how it answers.</CardDescription>
              </CardHeader>
              <CardContent>
                <Form {...form}>
                  <form onSubmit={form.handleSubmit(onSaveSettings)} className="space-y-6">
                    <FormField
                      control={form.control}
                      name="name"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Bot Name</FormLabel>
                          <FormControl>
                            <Input {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="description"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Description</FormLabel>
                          <FormControl>
                            <Input {...field} value={field.value || ""} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="systemPrompt"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>System Prompt</FormLabel>
                          <FormControl>
                            <Textarea className="min-h-[120px]" {...field} value={field.value || ""} />
                          </FormControl>
                          <FormDescription>The instructions the bot follows for every answer.</FormDescription>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="welcomeMessage"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Welcome Message</FormLabel>
                          <FormControl>
                            <Input {...field} value={field.value || ""} />
                          </FormControl>
                          <FormDescription>First message shown to users.</FormDescription>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="starterQuestions"
                      render={({ field }) => {
                        const value = field.value ?? [];
                        const atLimit = value.length >= 4;
                        const addStarter = () => {
                          const v = starterDraft.trim();
                          if (!v || atLimit) return;
                          field.onChange([...value, v.slice(0, 120)]);
                          setStarterDraft("");
                        };
                        return (
                          <FormItem data-testid="starter-questions-field">
                            <FormLabel>Starter Questions</FormLabel>
                            <FormDescription>
                              Up to 4 example prompts shown as clickable chips before the visitor types anything.
                            </FormDescription>
                            <div className="space-y-2">
                              <div className="flex flex-wrap gap-2 min-h-[2rem]">
                                {value.map((q, i) => (
                                  <span
                                    key={`${q}-${i}`}
                                    className="inline-flex items-center gap-1 rounded-full border bg-muted/40 pl-3 pr-1 py-1 text-xs"
                                    data-testid={`starter-chip-${i}`}
                                  >
                                    <span className="max-w-[260px] truncate">{q}</span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        field.onChange(value.filter((_, idx) => idx !== i))
                                      }
                                      className="ml-1 inline-flex h-5 w-5 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                                      aria-label={`Remove starter question ${i + 1}`}
                                    >
                                      <X className="h-3 w-3" />
                                    </button>
                                  </span>
                                ))}
                                {value.length === 0 && (
                                  <span className="text-xs text-muted-foreground italic">
                                    No starter questions yet.
                                  </span>
                                )}
                              </div>
                              <div className="flex gap-2">
                                <Input
                                  value={starterDraft}
                                  onChange={(e) => setStarterDraft(e.target.value)}
                                  placeholder={
                                    atLimit
                                      ? "Maximum of 4 starter questions reached"
                                      : "What are your business hours?"
                                  }
                                  maxLength={120}
                                  disabled={atLimit}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      e.preventDefault();
                                      addStarter();
                                    }
                                  }}
                                  data-testid="starter-input"
                                />
                                <Button
                                  type="button"
                                  variant="secondary"
                                  onClick={addStarter}
                                  disabled={atLimit || !starterDraft.trim()}
                                  data-testid="starter-add"
                                >
                                  <Plus className="h-4 w-4 mr-1" /> Add
                                </Button>
                              </div>
                            </div>
                            <FormMessage />
                          </FormItem>
                        );
                      }}
                    />

                    <FormField
                      control={form.control}
                      name="accentColor"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Theme Color</FormLabel>
                          <div className="flex flex-wrap items-center gap-3 mt-2">
                            {PRESET_COLORS.map(color => (
                              <button
                                key={color}
                                type="button"
                                className={`w-8 h-8 rounded-full border-2 transition-transform ${field.value === color ? 'border-foreground scale-110 shadow-sm' : 'border-transparent hover:scale-105'}`}
                                style={{ backgroundColor: color }}
                                onClick={() => field.onChange(color)}
                                aria-label={`Select color ${color}`}
                              />
                            ))}
                            <label
                              className={`relative w-8 h-8 rounded-full shrink-0 cursor-pointer border-2 transition-transform ${PRESET_COLORS.includes(field.value ?? "") ? "border-transparent hover:scale-105" : "border-foreground scale-110 shadow-sm"}`}
                              style={{ background: "conic-gradient(#ef4444, #f59e0b, #22c55e, #06b6d4, #6366f1, #d946ef, #ef4444)" }}
                              title="Pick any color"
                            >
                              <span
                                className="absolute inset-[5px] rounded-full border border-white/70"
                                style={{ backgroundColor: field.value }}
                              />
                              <input
                                type="color"
                                className="absolute inset-0 opacity-0 cursor-pointer"
                                aria-label="Pick any color"
                                {...field}
                              />
                            </label>
                          </div>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <div className="flex justify-end pt-4 border-t">
                      <Button type="submit" disabled={updateKb.isPending}>
                        {updateKb.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        Save Settings
                      </Button>
                    </div>
                  </form>
                </Form>
              </CardContent>
            </Card>
            </Reveal>

            {/* Danger Zone */}
            <Reveal>
            <Card className="border-destructive/30 bg-destructive/5">
              <CardHeader>
                <CardTitle className="text-lg text-destructive flex items-center gap-2">
                  <AlertCircle className="w-5 h-5" />
                  Danger Zone
                </CardTitle>
                <CardDescription>These can't be undone.</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <p className="font-medium text-foreground">Delete Knowledge Base</p>
                    <p className="text-sm text-muted-foreground mt-1">
                      Permanently remove this bot, all its documents, and chat history.
                    </p>
                  </div>
                  <Button variant="destructive" onClick={() => setDeleteKbOpen(true)}>
                    Delete Knowledge Base
                  </Button>
                </div>
              </CardContent>
            </Card>
            </Reveal>

            </RevealGroup>
          </TabsContent>
        </Tabs>
      </div>

      <AlertDialog open={deleteKbOpen} onOpenChange={setDeleteKbOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {kb.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              Its documents and every conversation go with it. You can't undo this.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteKb.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction 
              onClick={(e) => { e.preventDefault(); executeDeleteKb(); }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleteKb.isPending}
            >
              {deleteKb.isPending ? "Deleting..." : "Yes, delete it"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={urlOpen} onOpenChange={(open) => { setUrlOpen(open); if (!open) setUploadError(null); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Add a web page</DialogTitle>
            <DialogDescription>
              The app downloads this one page, keeps its main text and adds it as a document. Links on the page are not followed.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="url-input">Page URL</Label>
              <Input
                id="url-input"
                type="url"
                placeholder="https://example.com/docs/getting-started"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !urlBusy) handleUrlSubmit(); }}
                autoFocus
              />
              <p className="text-xs text-muted-foreground">
                Public pages only · 10s timeout · 5 MB max
              </p>
            </div>
            {uploadError && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{uploadError}</AlertDescription>
              </Alert>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setUrlOpen(false)} disabled={urlBusy}>
              Cancel
            </Button>
            <Button onClick={handleUrlSubmit} disabled={urlBusy || !urlInput.trim()}>
              {urlBusy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              Add page
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!viewTextDoc}
        onOpenChange={(o) => { if (!o) setViewTextDoc(null); }}
      >
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle className="truncate">{viewTextDoc?.title}</DialogTitle>
            <DialogDescription>
              The full text we extracted from this document, exactly as it was indexed.
            </DialogDescription>
          </DialogHeader>
          <div
            className="max-h-[60vh] overflow-y-auto rounded-md border bg-muted/20 p-4 text-xs leading-relaxed whitespace-pre-wrap font-mono"
            data-testid="doc-view-content"
          >
            {viewTextDoc?.loading ? (
              <div className="flex items-center justify-center py-8 text-muted-foreground">
                <Loader2 className="w-4 h-4 animate-spin mr-2" /> Loading…
              </div>
            ) : viewTextDoc?.error ? (
              <p className="text-destructive">{viewTextDoc.error}</p>
            ) : (
              viewTextDoc?.content
            )}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={pasteOpen} onOpenChange={(open) => { setPasteOpen(open); if (!open) setUploadError(null); }}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Paste raw text</DialogTitle>
            <DialogDescription>
              Paste text straight in. It is split into chunks and searched the same way as an uploaded file.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="paste-title">Title</Label>
              <Input
                id="paste-title"
                placeholder="e.g. Refund Policy v2"
                value={pasteTitle}
                onChange={(e) => setPasteTitle(e.target.value)}
                maxLength={200}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="paste-content">Content</Label>
              <Textarea
                id="paste-content"
                placeholder="Paste your text here..."
                rows={12}
                value={pasteContent}
                onChange={(e) => setPasteContent(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">{pasteContent.length.toLocaleString()} characters</p>
            </div>
            {uploadError && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{uploadError}</AlertDescription>
              </Alert>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPasteOpen(false)} disabled={createDoc.isPending}>
              Cancel
            </Button>
            <Button onClick={handlePasteSubmit} disabled={createDoc.isPending}>
              {createDoc.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              Add to knowledge base
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
