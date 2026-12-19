import { useState } from "react";
import { Link, useLocation } from "wouter";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, Loader2, Wand2 } from "lucide-react";
import { useCreateKnowledgeBase, getListKnowledgeBasesQueryKey, useGetMe, ApiError } from "@workspace/api-client-react";

type ApiErrorBody = { message?: string };
import { useQueryClient } from "@tanstack/react-query";

import { AppLayout } from "@/components/layout/app-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { useToast } from "@/hooks/use-toast";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Label } from "@/components/ui/label";

const formSchema = z.object({
  name: z.string().min(1, "Name is required").max(80),
  description: z.string().max(500).optional(),
  systemPrompt: z.string().max(2000).optional(),
  welcomeMessage: z.string().max(500).optional(),
  accentColor: z.string().regex(/^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/, "Must be a valid hex color").optional(),
});

type FormValues = z.infer<typeof formSchema>;

const PRESET_COLORS = [
  "#0f766e", // Teal
  "#1d4ed8", // Blue
  "#6d28d9", // Purple
  "#b91c1c", // Red
  "#b45309", // Amber
  "#4d7c0f", // Emerald
  "#0f172a", // Slate
  "#475569", // Gray
];

export default function KnowledgeBaseNew() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const createMutation = useCreateKnowledgeBase();
  const { data: me } = useGetMe();

  const [quotaExceeded, setQuotaExceeded] = useState(false);

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: "",
      description: "",
      systemPrompt: "Answer questions using only the documents in this knowledge base. Keep answers short. If the documents don't cover the question, say so.",
      welcomeMessage: "Hi, I answer questions from the documents in this knowledge base. What would you like to know?",
      accentColor: PRESET_COLORS[0],
    },
  });

  const onSubmit = (values: FormValues) => {
    createMutation.mutate(
      { data: values },
      {
        onSuccess: (data) => {
          queryClient.invalidateQueries({ queryKey: getListKnowledgeBasesQueryKey() });
          toast({
            title: "Knowledge base created",
            description: "Add a document so it has something to answer from.",
          });
          setLocation(`/knowledge-bases/${data.id}`);
        },
        onError: (err: ApiError<ApiErrorBody>) => {
          if (err.status === 402) {
            setQuotaExceeded(true);
          } else {
            toast({
              title: "Failed to create",
              description: err.data?.message || "An unexpected error occurred.",
              variant: "destructive",
            });
          }
        },
      }
    );
  };

  return (
    <AppLayout>
      <div className="max-w-2xl mx-auto flex flex-col gap-6 pb-12">
        <div className="flex items-center gap-4">
          <Link href="/knowledge-bases">
            <Button variant="outline" size="icon" className="shrink-0 h-9 w-9">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">Create Knowledge Base</h1>
            <p className="text-muted-foreground text-sm">Give it a name and a welcome message. You add documents on the next page.</p>
          </div>
        </div>

        {quotaExceeded && me?.plan === "free" && (
          <Alert variant="destructive" className="bg-destructive/10">
            <AlertTitle>Quota Exceeded</AlertTitle>
            <AlertDescription className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mt-2">
              <span>You have reached your limit of {me.knowledgeBaseQuota} knowledge bases on the Free plan.</span>
              <Link href="/settings">
                <Button variant="destructive" size="sm">Upgrade to Pro</Button>
              </Link>
            </AlertDescription>
          </Alert>
        )}

        <div className="bg-card border rounded-xl p-6 shadow-sm">
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
              
              <div className="space-y-4">
                <h3 className="font-medium text-lg border-b pb-2">Basic Info</h3>
                
                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Bot Name</FormLabel>
                      <FormControl>
                        <Input placeholder="e.g. Acme Support Bot, CS101 Tutor" {...field} />
                      </FormControl>
                      <FormDescription>
                        The public-facing name for your bot.
                      </FormDescription>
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
                        <Input placeholder="e.g. Answers questions about our product features and pricing." {...field} value={field.value || ""} />
                      </FormControl>
                      <FormDescription>
                        Visitors see this under the bot's name in the chat. It also shows on the bot's card in your list.
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <div className="space-y-4 pt-4 border-t">
                <h3 className="font-medium text-lg pb-2 flex items-center gap-2">
                  <Wand2 className="w-4 h-4 text-primary" />
                  How it answers
                </h3>

                <FormField
                  control={form.control}
                  name="systemPrompt"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>System Prompt</FormLabel>
                      <FormControl>
                        <Textarea 
                          className="min-h-[120px] resize-y" 
                          placeholder="Answer questions for our support team. Keep answers short." 
                          {...field} 
                          value={field.value || ""} 
                        />
                      </FormControl>
                      <FormDescription>
                        The instructions the bot follows for every answer.
                      </FormDescription>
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
                        <Input 
                          placeholder="e.g. Hi, ask me about our refund policy." 
                          {...field} 
                          value={field.value || ""} 
                        />
                      </FormControl>
                      <FormDescription>
                        The first message the bot sends when someone opens the chat.
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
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
                      <FormDescription className="mt-2">
                        Used for the chat header, buttons, and user message bubbles.
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <div className="pt-6 flex justify-end gap-3 border-t">
                <Link href="/knowledge-bases">
                  <Button variant="outline" type="button" disabled={createMutation.isPending}>
                    Cancel
                  </Button>
                </Link>
                <Button type="submit" disabled={createMutation.isPending || quotaExceeded}>
                  {createMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Create Bot
                </Button>
              </div>
            </form>
          </Form>
        </div>
      </div>
    </AppLayout>
  );
}
