import { useState } from "react";
import { Link, useLocation } from "wouter";
import { format } from "date-fns";
import { 
  Bot, 
  Plus, 
  Search, 
  MessageSquare, 
  FileText, 
  MoreVertical,
  Edit,
  Share2,
  Trash,
  Globe,
  Lock,
  Copy as CopyIcon,
  Loader2
} from "lucide-react";
import { useListKnowledgeBases, useDeleteKnowledgeBase, getListKnowledgeBasesQueryKey, ApiError } from "@workspace/api-client-react";

type ApiErrorBody = { message?: string };
import { useQueryClient } from "@tanstack/react-query";
import { env } from "@/env";
import { AppLayout } from "@/components/layout/app-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import { useToast } from "@/hooks/use-toast";
import { Reveal, RevealGroup, fadeUpScale } from "@/components/reveal";

export default function KnowledgeBases() {
  const [, setLocation] = useLocation();
  const { data: knowledgeBases, isLoading } = useListKnowledgeBases();
  const deleteMutation = useDeleteKnowledgeBase();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  
  const [search, setSearch] = useState("");
  const [kbToDelete, setKbToDelete] = useState<string | null>(null);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);

  /**
   * Server-side KB clone (copies docs + chunks + embeddings — no re-embed).
   * Uses raw fetch because the new endpoint hasn't been added to the
   * generated client yet (would require an extra codegen round).
   */
  const handleDuplicate = async (kbId: string, kbName: string) => {
    setDuplicatingId(kbId);
    try {
      const res = await fetch(`/api/knowledge-bases/${kbId}/duplicate`, {
        method: "POST",
        credentials: "include",
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        toast({
          variant: "destructive",
          title: "Couldn't duplicate",
          description:
            res.status === 402
              ? body?.error ||
                "You've reached the knowledge base limit on your plan."
              : body?.error || `Failed (HTTP ${res.status}).`,
        });
        return;
      }
      queryClient.invalidateQueries({ queryKey: getListKnowledgeBasesQueryKey() });
      toast({
        title: "Duplicated",
        description: `Cloned "${kbName}" as a private bot. Edit and publish when ready.`,
      });
    } catch {
      toast({
        variant: "destructive",
        title: "Couldn't duplicate",
        description: "Network error.",
      });
    } finally {
      setDuplicatingId(null);
    }
  };

  const filteredKbs = knowledgeBases?.filter(kb => 
    kb.name.toLowerCase().includes(search.toLowerCase()) || 
    (kb.description && kb.description.toLowerCase().includes(search.toLowerCase()))
  );

  const handleDelete = () => {
    if (!kbToDelete) return;
    
    deleteMutation.mutate(
      { id: kbToDelete },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListKnowledgeBasesQueryKey() });
          toast({
            title: "Knowledge base deleted",
            description: "The bot and all its documents have been removed.",
          });
          setKbToDelete(null);
        },
        onError: (err: ApiError<ApiErrorBody>) => {
          toast({
            title: "Failed to delete",
            description: err.data?.message || "An unexpected error occurred.",
            variant: "destructive",
          });
          setKbToDelete(null);
        }
      }
    );
  };

  const copyShareLink = (publicId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const url = `${window.location.origin}${env.BASE_URL}chat/${publicId}`;
    navigator.clipboard.writeText(url);
    toast({
      title: "Link copied",
      description: "Share this link with anyone to let them chat with your bot.",
    });
  };

  return (
    <AppLayout>
      <div className="flex flex-col gap-8 pb-10">
        <Reveal>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-3xl font-bold tracking-tight text-foreground">Knowledge Bases</h1>
              <p className="text-muted-foreground mt-1">Each knowledge base is one chatbot with its own documents and share link.</p>
            </div>
            <Link href="/knowledge-bases/new">
              <Button className="gap-2">
                <Plus className="w-4 h-4" />
                New Knowledge Base
              </Button>
            </Link>
          </div>
        </Reveal>

        <Reveal>
          <div className="flex items-center gap-2">
            <div className="relative flex-1 max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input 
                placeholder="Search knowledge bases..." 
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>
          </div>
        </Reveal>

        {isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map(i => (
              <Card key={i} className="overflow-hidden">
                <div className="h-2 w-full bg-muted animate-pulse" />
                <CardHeader className="pb-3">
                  <Skeleton className="h-6 w-2/3 mb-2" />
                  <Skeleton className="h-4 w-full" />
                </CardHeader>
                <CardContent>
                  <div className="flex gap-4 mb-4">
                    <Skeleton className="h-4 w-16" />
                    <Skeleton className="h-4 w-16" />
                  </div>
                </CardContent>
                <CardFooter className="bg-muted/30 py-3">
                  <Skeleton className="h-8 w-full" />
                </CardFooter>
              </Card>
            ))}
          </div>
        ) : filteredKbs && filteredKbs.length > 0 ? (
          <RevealGroup className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredKbs.map((kb) => (
              <Reveal key={kb.id} variants={fadeUpScale} className="flex">
              <Card 
                className="overflow-hidden hover:shadow-md transition-shadow cursor-pointer flex flex-col group relative w-full"
                onClick={() => setLocation(`/knowledge-bases/${kb.id}`)}
              >
                {/* Accent border top */}
                <div 
                  className="h-2 w-full shrink-0" 
                  style={{ backgroundColor: kb.accentColor || 'hsl(var(--primary))' }} 
                />
                
                <CardHeader className="pb-3 flex-1 relative">
                  <div className="flex justify-between items-start gap-4">
                    <div className="space-y-1.5 flex-1 min-w-0">
                      <div className="flex items-start gap-2">
                        <h3 className="font-semibold text-lg leading-snug line-clamp-2 break-words" title={kb.name}>{kb.name}</h3>
                        {kb.isPublic ? (
                          <span title="Public" className="inline-flex mt-1.5"><Globe className="w-3.5 h-3.5 text-muted-foreground shrink-0" /></span>
                        ) : (
                          <span title="Private" className="inline-flex mt-1.5"><Lock className="w-3.5 h-3.5 text-muted-foreground shrink-0" /></span>
                        )}
                      </div>
                      <p className="text-sm text-muted-foreground line-clamp-2 min-h-[40px]">
                        {kb.description || "No description provided."}
                      </p>
                    </div>

                    <DropdownMenu>
                      <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                        <Button variant="ghost" size="icon" className="h-8 w-8 -mt-1 -mr-2 shrink-0 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100 data-[state=open]:opacity-100 transition-opacity">
                          <span className="sr-only">Open menu</span>
                          <MoreVertical className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={(e) => { e.stopPropagation(); setLocation(`/knowledge-bases/${kb.id}`); }}>
                          <Edit className="mr-2 h-4 w-4" /> Edit Bot
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={(e) => copyShareLink(kb.publicId, e)}>
                          <Share2 className="mr-2 h-4 w-4" /> Copy Link
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={(e) => { e.stopPropagation(); void handleDuplicate(kb.id, kb.name); }}
                          disabled={duplicatingId === kb.id}
                          data-testid={`duplicate-kb-${kb.id}`}
                        >
                          {duplicatingId === kb.id ? (
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          ) : (
                            <CopyIcon className="mr-2 h-4 w-4" />
                          )}
                          Duplicate
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem 
                          className="text-destructive focus:bg-destructive/10 focus:text-destructive"
                          onClick={(e) => { e.stopPropagation(); setKbToDelete(kb.id); }}
                        >
                          <Trash className="mr-2 h-4 w-4" /> Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </CardHeader>
                
                <CardContent className="pb-4">
                  <div className="flex items-center gap-4 text-sm text-muted-foreground">
                    <div className="flex items-center gap-1.5" title="Documents">
                      <FileText className="w-4 h-4" />
                      <span>{kb.documentCount}</span>
                    </div>
                    <div className="flex items-center gap-1.5" title="Conversations">
                      <MessageSquare className="w-4 h-4" />
                      <span>{kb.conversationCount}</span>
                    </div>
                    <div className="flex items-center gap-1.5 ml-auto text-xs" title="Created">
                      <span>{format(new Date(kb.createdAt), "MMM d, yyyy")}</span>
                    </div>
                  </div>
                </CardContent>
                
                <CardFooter className="bg-muted/30 p-0 overflow-hidden">
                  <Button 
                    variant="ghost" 
                    className="w-full rounded-none h-11 text-muted-foreground hover:text-foreground hover:bg-muted/50"
                    onClick={(e) => {
                      e.stopPropagation();
                      window.open(`${env.BASE_URL}chat/${kb.publicId}`, '_blank');
                    }}
                  >
                    Open Chat <Share2 className="ml-2 w-3.5 h-3.5" />
                  </Button>
                </CardFooter>
              </Card>
              </Reveal>
            ))}
          </RevealGroup>
        ) : (
          <Reveal className="flex flex-col items-center justify-center py-20 text-center border rounded-xl bg-card border-dashed">
            <div className="w-16 h-16 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mb-4">
              <Bot className="w-8 h-8" />
            </div>
            <h2 className="text-xl font-semibold mb-2">No knowledge bases yet</h2>
            <p className="text-muted-foreground mb-6 max-w-sm">
              Create your first knowledge base by uploading some text documents, then share the chat link with others.
            </p>
            <Link href="/knowledge-bases/new">
              <Button className="gap-2">
                <Plus className="w-4 h-4" />
                Create Knowledge Base
              </Button>
            </Link>
          </Reveal>
        )}
      </div>

      <AlertDialog open={!!kbToDelete} onOpenChange={(open) => !open && setKbToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this knowledge base?</AlertDialogTitle>
            <AlertDialogDescription>
              Its documents and every conversation go with it. You can't undo this.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteMutation.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction 
              onClick={(e) => {
                e.preventDefault();
                handleDelete();
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? "Deleting..." : "Delete Knowledge Base"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppLayout>
  );
}
