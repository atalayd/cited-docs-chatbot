import { createRoot } from "react-dom/client";
import App from "./App";
import { loadRuntimeConfig, RuntimeConfigProvider } from "./lib/runtime-config";
import "./index.css";

const root = createRoot(document.getElementById("root")!);

loadRuntimeConfig()
  .then((config) =>
    root.render(
      <RuntimeConfigProvider value={config}>
        <App />
      </RuntimeConfigProvider>,
    ),
  )
  .catch((err: unknown) =>
    root.render(
      <div className="flex min-h-[100dvh] items-center justify-center bg-background px-6">
        <div className="max-w-md text-center">
          <h1 className="text-xl font-semibold text-foreground">Can't reach the API</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            The web app loaded but the API server didn't answer. Start both with{" "}
            <code className="font-mono">pnpm dev</code> from the repository root, then reload.
          </p>
          <p className="mt-4 font-mono text-xs text-muted-foreground">
            {err instanceof Error ? err.message : String(err)}
          </p>
        </div>
      </div>,
    ),
  );
