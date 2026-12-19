import { Link } from "wouter";
import { format } from "date-fns";
import { 
  Bot, 
  FileText, 
  MessageSquare, 
  Activity, 
  Plus, 
  ArrowRight,
  TrendingUp,
  AlertCircle
} from "lucide-react";
import { useGetDashboardSummary, useGetMe } from "@workspace/api-client-react";
import { AppLayout } from "@/components/layout/app-layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Reveal, RevealGroup, fadeUpScale } from "@/components/reveal";

export default function Dashboard() {
  const { data: summary, isLoading: isLoadingSummary } = useGetDashboardSummary();
  const { data: me, isLoading: isLoadingMe } = useGetMe();

  const usagePercentage = me 
    ? Math.min(100, (me.messagesUsedThisMonth / me.monthlyMessageQuota) * 100)
    : 0;

  const isNearLimit = usagePercentage >= 80;
  const isOverLimit = usagePercentage >= 100;

  return (
    <AppLayout>
      <div className="flex flex-col gap-8 pb-10">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-foreground">Dashboard</h1>
            <p className="text-muted-foreground mt-1">Overview of your knowledge bases and bot activity.</p>
          </div>
          <Link href="/knowledge-bases/new">
            <Button className="gap-2">
              <Plus className="w-4 h-4" />
              New Knowledge Base
            </Button>
          </Link>
        </div>

        {/* Quota Alert */}
        {me && isNearLimit && (
          <Alert variant={isOverLimit ? "destructive" : "default"} className={isNearLimit && !isOverLimit ? "border-amber-500/50 text-amber-600 bg-amber-50/50 dark:bg-amber-950/10" : ""}>
            <AlertCircle className={`h-4 w-4 ${isNearLimit && !isOverLimit ? "text-amber-600" : ""}`} />
            <AlertTitle>{isOverLimit ? "Message quota exceeded" : "Approaching message quota"}</AlertTitle>
            <AlertDescription className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mt-2">
              <span>
                You have used {me.messagesUsedThisMonth} out of {me.monthlyMessageQuota} messages this month.
                {isOverLimit ? " Your bots stop replying until next month unless you upgrade." : " Your bots stop replying when you reach the limit."}
              </span>
              {me.plan === "free" && (
                <Link href="/settings">
                  <Button variant={isOverLimit ? "destructive" : "outline"} size="sm" className={isNearLimit && !isOverLimit ? "border-amber-500/30 hover:bg-amber-100 dark:hover:bg-amber-900/30" : ""}>
                    Upgrade to Pro
                  </Button>
                </Link>
              )}
            </AlertDescription>
          </Alert>
        )}

        {/* Stats Grid */}
        <RevealGroup className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <Reveal variants={fadeUpScale}>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Knowledge Bases</CardTitle>
                <Bot className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                {isLoadingSummary ? (
                  <Skeleton className="h-7 w-16" />
                ) : (
                  <div className="text-2xl font-bold">{summary?.knowledgeBaseCount || 0}</div>
                )}
              </CardContent>
            </Card>
          </Reveal>
          <Reveal variants={fadeUpScale}>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Documents</CardTitle>
                <FileText className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                {isLoadingSummary ? (
                  <Skeleton className="h-7 w-16" />
                ) : (
                  <div className="text-2xl font-bold">{summary?.documentCount || 0}</div>
                )}
              </CardContent>
            </Card>
          </Reveal>
          <Reveal variants={fadeUpScale}>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Questions Asked</CardTitle>
                <MessageSquare className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                {isLoadingSummary ? (
                  <Skeleton className="h-7 w-16" />
                ) : (
                  <div className="text-2xl font-bold">{summary?.totalMessages || 0}</div>
                )}
              </CardContent>
            </Card>
          </Reveal>
          <Reveal variants={fadeUpScale}>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Last 7 Days</CardTitle>
                <TrendingUp className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                {isLoadingSummary ? (
                  <Skeleton className="h-7 w-16" />
                ) : (
                  <div className="text-2xl font-bold">{summary?.messagesLast7Days || 0}</div>
                )}
              </CardContent>
            </Card>
          </Reveal>
        </RevealGroup>

        <div className="grid gap-6 md:grid-cols-7 lg:grid-cols-3 items-start">
          <div className="md:col-span-4 lg:col-span-2 flex flex-col gap-6">
            {/* Top Bots */}
            <Card>
              <CardHeader>
                <CardTitle>Most Active Bots</CardTitle>
                <CardDescription>Knowledge bases ranked by questions asked.</CardDescription>
              </CardHeader>
              <CardContent>
                {isLoadingSummary ? (
                  <div className="space-y-4">
                    {[1, 2, 3].map(i => (
                      <div key={i} className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <Skeleton className="h-10 w-10 rounded-full" />
                          <div className="space-y-2">
                            <Skeleton className="h-4 w-32" />
                            <Skeleton className="h-3 w-20" />
                          </div>
                        </div>
                        <Skeleton className="h-8 w-16 rounded-full" />
                      </div>
                    ))}
                  </div>
                ) : summary?.topBots && summary.topBots.length > 0 ? (
                  <div className="space-y-6">
                    {summary.topBots.map((bot) => (
                      <div key={bot.knowledgeBaseId} className="flex items-center justify-between group">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                            <Bot className="h-5 w-5 text-primary" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-medium truncate">{bot.name}</p>
                            <p className="text-xs text-muted-foreground">
                              {bot.messageCount} {bot.messageCount === 1 ? "question" : "questions"}
                            </p>
                          </div>
                        </div>
                        <Link href={`/knowledge-bases/${bot.knowledgeBaseId}`}>
                          <Button variant="ghost" size="icon" aria-label={`Open ${bot.name}`} className="sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity">
                            <ArrowRight className="h-4 w-4" />
                          </Button>
                        </Link>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center py-8 text-center">
                    <Bot className="h-12 w-12 text-muted-foreground/30 mb-3" />
                    <p className="text-sm font-medium text-foreground">No bot activity yet</p>
                    <p className="text-xs text-muted-foreground mt-1 mb-4">Create a knowledge base and share it to get started.</p>
                    <Link href="/knowledge-bases/new">
                      <Button variant="outline" size="sm">Create Bot</Button>
                    </Link>
                  </div>
                )}
              </CardContent>
            </Card>
            {/* Recent Activity */}
            <Card>
              <CardHeader>
                <CardTitle className="text-sm flex items-center gap-2">
                  <Activity className="h-4 w-4" />
                  Recent Questions
                </CardTitle>
              </CardHeader>
              <CardContent>
                {isLoadingSummary ? (
                  <div className="space-y-4">
                    {[1, 2, 3, 4].map(i => (
                      <div key={i} className="flex gap-3">
                        <Skeleton className="h-2 w-2 rounded-full mt-2 shrink-0" />
                        <div className="space-y-2 flex-1">
                          <Skeleton className="h-3 w-full" />
                          <Skeleton className="h-3 w-2/3" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : summary?.recentActivity && summary.recentActivity.length > 0 ? (
                  <div className="relative pl-3 border-l space-y-6">
                    {summary.recentActivity.slice(0, 5).map((activity) => (
                      <div key={activity.id} className="relative">
                        <span className="absolute -left-[17px] top-1 h-3 w-3 rounded-full border-2 border-background bg-primary" />
                        <div className="flex flex-col gap-1">
                          <p className="text-sm text-foreground">
                            {activity.summary}
                          </p>
                          <div className="flex items-center gap-2 text-xs text-muted-foreground min-w-0">
                            <span className="font-medium text-foreground/70 truncate">{activity.knowledgeBaseName}</span>
                            <span aria-hidden>·</span>
                            <span className="whitespace-nowrap shrink-0">{format(new Date(activity.createdAt), "MMM d, h:mm a")}</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground text-center py-4">No recent activity</p>
                )}
              </CardContent>
            </Card>

          </div>

          <div className="md:col-span-3 lg:col-span-1 flex flex-col gap-6">
            {/* Usage */}
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">Monthly Usage</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {isLoadingMe ? (
                  <div className="space-y-2">
                    <Skeleton className="h-2 w-full" />
                    <Skeleton className="h-4 w-24" />
                  </div>
                ) : me ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">Questions this month</span>
                      <span className="font-medium">{me.messagesUsedThisMonth} / {me.monthlyMessageQuota}</span>
                    </div>
                    <Progress 
                      value={usagePercentage} 
                      className={`h-2 ${isOverLimit ? "[&>div]:bg-destructive" : isNearLimit ? "[&>div]:bg-amber-500" : ""}`} 
                    />
                    {me.plan === "free" && (
                      <p className="text-xs text-muted-foreground pt-2">
                        Upgrade to Pro for more messages.
                      </p>
                    )}
                  </div>
                ) : null}
              </CardContent>
            </Card>

          </div>
        </div>
      </div>
    </AppLayout>
  );
}
