import { Link, useLocation } from "wouter";
import { useAuth } from "@/lib/auth";
import { 
  Library, 
  Settings as SettingsIcon, 
  LogOut, 
  Menu, 
  Bot, 
  LayoutDashboard,
  Crown,
  Shield,
  Globe
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useGetMe } from "@workspace/api-client-react";
import { Badge } from "@/components/ui/badge";
import { MockModeBanner } from "@/components/mock-mode-banner";
import { ThemeToggle } from "@/components/theme-provider";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/logo";

export function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, signOut, mode } = useAuth();
  const { data: me } = useGetMe();
  const [location] = useLocation();
  const isCurrent = (href: string): boolean =>
    location === href || location.startsWith(`${href}/`);

  const meWithRole = me as (typeof me & { role?: string }) | undefined;
  const isAdmin = meWithRole?.role === "admin";
  const navItems = [
    { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
    { href: "/knowledge-bases", label: "Knowledge Bases", icon: Library },
    { href: "/settings", label: "Settings", icon: SettingsIcon },
    ...(isAdmin ? [{ href: "/admin", label: "Admin Studio", icon: Shield }] : []),
    // With sign-in on, signed-out visitors land on /home. Without it nobody
    // would ever see that page, so link it here.
    ...(mode === "local" ? [{ href: "/home", label: "Landing Page", icon: Globe }] : []),
  ];

  return (
    <div className="min-h-[100dvh] flex flex-col md:flex-row bg-background">
      {/* Mobile Header */}
      <header className="md:hidden flex items-center justify-between p-4 border-b bg-card">
        <Link href="/dashboard" className="flex items-center gap-2">
          <Logo className="w-6 h-6 text-primary" />
          <span className="font-semibold">Cited Docs Chatbot</span>
        </Link>
        <div className="flex items-center gap-1">
        <ThemeToggle />
        <Sheet>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="Open menu">
              <Menu className="w-5 h-5" />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-[240px] sm:w-[280px]">
            <SheetTitle className="sr-only">Navigation</SheetTitle>
            <div className="flex flex-col gap-6 py-6 h-full">
              <Link href="/dashboard" className="flex items-center gap-2 px-2">
                <Logo className="w-6 h-6 text-primary" />
                <span className="font-semibold">Cited Docs Chatbot</span>
              </Link>
              <nav className="flex flex-col gap-2">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={isCurrent(item.href) ? "page" : undefined}
                      className={cn(
                        "flex items-center gap-3 px-3 py-2 rounded-md transition-colors",
                        isCurrent(item.href)
                          ? "bg-muted text-foreground font-medium"
                          : "text-muted-foreground hover:text-foreground hover:bg-muted",
                      )}
                    >
                      <Icon className="w-4 h-4" />
                      {item.label}
                    </Link>
                  );
                })}
              </nav>
            </div>
          </SheetContent>
        </Sheet>
        </div>
      </header>

      {/* Desktop Sidebar */}
      <aside className="hidden md:flex flex-col w-64 shrink-0 sticky top-0 h-[100dvh] overflow-y-auto border-r bg-card/50 px-4 py-6">
        <Link href="/dashboard" className="flex items-center gap-2 px-2 mb-8">
          <Logo className="w-6 h-6 text-primary" />
          <span className="font-semibold tracking-tight">Cited Docs Chatbot</span>
        </Link>

        <nav className="flex flex-col gap-1 flex-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isCurrent(item.href) ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-colors",
                  isCurrent(item.href)
                    ? "bg-muted text-foreground"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted/80",
                )}
              >
                <Icon className={cn("w-4 h-4", isCurrent(item.href) && "text-primary")} />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto pt-6 border-t">
          <div className="flex items-center justify-between px-2 mb-2">
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground">Appearance</span>
            <ThemeToggle />
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" className="w-full justify-start gap-3 px-2 h-auto py-2">
                <Avatar className="w-8 h-8">
                  <AvatarImage src={user?.imageUrl} />
                  <AvatarFallback>{user?.name[0]?.toUpperCase()}</AvatarFallback>
                </Avatar>
                <div className="flex flex-col items-start text-left flex-1 min-w-0">
                  <span className="text-sm font-medium truncate w-full">{user?.name ?? "User"}</span>
                  <span className="text-xs text-muted-foreground truncate w-full">{user?.email}</span>
                </div>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel className="font-normal">
                <div className="flex flex-col space-y-1">
                  <p className="text-sm font-medium leading-none">{user?.name}</p>
                  <p className="text-xs leading-none text-muted-foreground">
                    {user?.email}
                  </p>
                  {me && (
                    <div className="mt-2 flex items-center gap-2">
                      <Badge variant={me.plan === "pro" ? "default" : "secondary"} className="text-[10px] uppercase">
                        {me.plan === "pro" ? <Crown className="w-3 h-3 mr-1" /> : null}
                        {me.plan} Plan
                      </Badge>
                    </div>
                  )}
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href="/settings" className="cursor-pointer flex w-full items-center">
                  <SettingsIcon className="mr-2 h-4 w-4" />
                  <span>Settings</span>
                </Link>
              </DropdownMenuItem>
              {signOut && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={signOut} className="text-destructive focus:bg-destructive/10 focus:text-destructive cursor-pointer">
                    <LogOut className="mr-2 h-4 w-4" />
                    <span>Log out</span>
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col overflow-hidden">
        <MockModeBanner />
        <div className="flex-1 overflow-y-auto p-4 md:p-8">
          <div className="mx-auto max-w-5xl w-full">
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}
