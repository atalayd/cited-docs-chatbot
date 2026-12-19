import { lazy, Suspense, useEffect, useRef, type ReactNode } from "react";
import { ClerkProvider, SignIn, SignUp, useClerk } from "@clerk/react";
import { shadcn } from "@clerk/themes";
import { Switch, Route, useLocation, useParams, Router as WouterRouter, Redirect } from "wouter";
import { QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { queryClient } from "./lib/queryClient";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ErrorBoundary } from "@/components/error-boundary";
import { ThemeProvider } from "@/components/theme-provider";
import { basePath } from "./env";
import { useRuntimeConfig } from "./lib/runtime-config";
import {
  ClerkAuthBridge,
  LocalAuthProvider,
  useAuth,
  WhenSignedIn,
  WhenSignedOut,
} from "./lib/auth";

// Each page is its own chunk, so a visitor opening a shared chat link doesn't
// download the dashboard, the admin studio or the landing page.
const Home = lazy(() => import("./pages/home"));
const Dashboard = lazy(() => import("./pages/dashboard"));
const KnowledgeBases = lazy(() => import("./pages/knowledge-bases"));
const KnowledgeBaseNew = lazy(() => import("./pages/knowledge-base-new"));
const KnowledgeBaseDetail = lazy(() => import("./pages/knowledge-base-detail"));
const Chat = lazy(() => import("./pages/chat"));
const Settings = lazy(() => import("./pages/settings"));
const BillingSuccess = lazy(() => import("./pages/billing-success"));
const BillingCancel = lazy(() => import("./pages/billing-cancel"));
const AdminPage = lazy(() => import("./pages/admin"));
const NotFound = lazy(() => import("./pages/not-found"));

function stripBase(path: string): string {
  return basePath && path.startsWith(basePath)
    ? path.slice(basePath.length) || "/"
    : path;
}

const clerkAppearance = {
  theme: shadcn,
  cssLayerName: "clerk",
  options: {
    logoPlacement: "inside" as const,
    logoLinkUrl: basePath || "/",
    logoImageUrl: `${window.location.origin}${basePath}/logo.svg`,
  },
  variables: {
    colorPrimary: "hsl(175 84% 26%)",
    colorForeground: "hsl(222.2 84% 4.9%)",
    colorMutedForeground: "hsl(215.4 16.3% 46.9%)",
    colorDanger: "hsl(0 84.2% 60.2%)",
    colorBackground: "hsl(0 0% 100%)",
    colorInput: "hsl(0 0% 100%)",
    colorInputForeground: "hsl(222.2 84% 4.9%)",
    colorNeutral: "hsl(214.3 31.8% 91.4%)",
    fontFamily: "Inter, sans-serif",
    borderRadius: "0.5rem",
  },
  elements: {
    rootBox: "w-full flex justify-center",
    cardBox: "bg-white rounded-2xl w-[440px] max-w-full overflow-hidden shadow-sm border border-border",
    card: "!shadow-none !border-0 !bg-transparent !rounded-none",
    footer: "!shadow-none !border-0 !bg-transparent !rounded-none",
    headerTitle: "text-foreground font-semibold text-xl",
    headerSubtitle: "text-muted-foreground",
    socialButtonsBlockButtonText: "text-foreground font-medium",
    formFieldLabel: "text-foreground font-medium text-sm",
    footerActionLink: "text-primary hover:text-primary/90 font-medium",
    footerActionText: "text-muted-foreground",
    dividerText: "text-muted-foreground text-sm",
    identityPreviewEditButton: "text-primary hover:text-primary/90",
    formFieldSuccessText: "text-emerald-600 text-sm",
    alertText: "text-destructive text-sm",
    logoBox: "flex justify-center mb-4",
    logoImage: "h-8",
    socialButtonsBlockButton: "border border-border hover:bg-muted/50 rounded-md",
    formButtonPrimary: "bg-primary text-primary-foreground hover:bg-primary/90 rounded-md font-medium",
    formFieldInput: "flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
    footerAction: "bg-muted/30 py-4 px-6 border-t border-border mt-6",
    dividerLine: "bg-border",
    alert: "bg-destructive/10 border-destructive text-destructive rounded-md",
    otpCodeFieldInput: "border-input rounded-md focus:border-primary focus:ring-1 focus:ring-primary",
    formFieldRow: "space-y-2",
    main: "p-6 sm:p-8",
  },
};

function SignInPage() {
  // Without Clerk there is nothing to sign in to; the demo user is already in.
  if (useAuth().mode === "local") return <Redirect to="/dashboard" />;
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-background px-4 py-12">
      <SignIn routing="path" path={`${basePath}/sign-in`} signUpUrl={`${basePath}/sign-up`} />
    </div>
  );
}

function SignUpPage() {
  if (useAuth().mode === "local") return <Redirect to="/dashboard" />;
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-background px-4 py-12">
      <SignUp routing="path" path={`${basePath}/sign-up`} signInUrl={`${basePath}/sign-in`} />
    </div>
  );
}

function HomeRedirect() {
  return (
    <>
      <WhenSignedIn>
        <Redirect to="/dashboard" />
      </WhenSignedIn>
      <WhenSignedOut>
        <Home />
      </WhenSignedOut>
    </>
  );
}

function ProtectedRoute({ component: Component }: { component: React.ComponentType<{ params: Record<string, string> }> }) {
  const params = useParams() as Record<string, string>;
  return (
    <>
      <WhenSignedIn>
        <Component params={params} />
      </WhenSignedIn>
      <WhenSignedOut>
        <Redirect to="/sign-in" />
      </WhenSignedOut>
    </>
  );
}

function ClerkQueryClientCacheInvalidator() {
  const { addListener } = useClerk();
  const qc = useQueryClient();
  const prevUserIdRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    const unsubscribe = addListener(({ user }) => {
      const userId = user?.id ?? null;
      if (prevUserIdRef.current !== undefined && prevUserIdRef.current !== userId) {
        qc.clear();
      }
      prevUserIdRef.current = userId;
    });
    return unsubscribe;
  }, [addListener, qc]);
  return null;
}

function Routes() {
  return (
    <Suspense fallback={<div className="min-h-[100dvh] bg-background" />}>
    <Switch>
      <Route path="/" component={HomeRedirect} />
      <Route path="/home" component={Home} />
      <Route path="/sign-in/*?" component={SignInPage} />
      <Route path="/sign-up/*?" component={SignUpPage} />
      <Route path="/chat/:publicId" component={Chat} />

      {/* Protected Routes */}
      <Route path="/dashboard"><ProtectedRoute component={Dashboard} /></Route>
      <Route path="/knowledge-bases"><ProtectedRoute component={KnowledgeBases} /></Route>
      <Route path="/knowledge-bases/new"><ProtectedRoute component={KnowledgeBaseNew} /></Route>
      <Route path="/knowledge-bases/:id"><ProtectedRoute component={KnowledgeBaseDetail} /></Route>
      <Route path="/settings"><ProtectedRoute component={Settings} /></Route>
      <Route path="/billing/success"><ProtectedRoute component={BillingSuccess} /></Route>
      <Route path="/billing/cancel"><ProtectedRoute component={BillingCancel} /></Route>
      <Route path="/admin"><ProtectedRoute component={AdminPage} /></Route>

      <Route component={NotFound} />
    </Switch>
    </Suspense>
  );
}

function ClerkAuth({ publishableKey, children }: { publishableKey: string; children: ReactNode }) {
  const [, setLocation] = useLocation();
  return (
    <ClerkProvider
      publishableKey={publishableKey}
      appearance={clerkAppearance}
      signInUrl={`${basePath}/sign-in`}
      signUpUrl={`${basePath}/sign-up`}
      localization={{
        signIn: {
          start: {
            title: "Welcome back",
            subtitle: "Sign in to access your knowledge bases",
          },
        },
        signUp: {
          start: {
            title: "Create your account",
            subtitle: "Get started turning documents into bots",
          },
        },
      }}
      routerPush={(to) => setLocation(stripBase(to))}
      routerReplace={(to) => setLocation(stripBase(to), { replace: true })}
    >
      <ClerkQueryClientCacheInvalidator />
      <ClerkAuthBridge>{children}</ClerkAuthBridge>
    </ClerkProvider>
  );
}

function App() {
  const config = useRuntimeConfig();

  return (
    <ErrorBoundary>
    <ThemeProvider>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={basePath}>
          {config.auth === "clerk" && config.clerkPublishableKey ? (
            <ClerkAuth publishableKey={config.clerkPublishableKey}>
              <Routes />
            </ClerkAuth>
          ) : (
            <LocalAuthProvider>
              <Routes />
            </LocalAuthProvider>
          )}
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
    </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
