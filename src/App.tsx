import { IconoirProvider } from "iconoir-react";
import { AppShell } from "@/components/layout/AppShell";
import { ErrorBoundary } from "@/components/layout/ErrorBoundary";

export function App() {
  return (
    <IconoirProvider iconProps={{ strokeWidth: 1.5, width: 16, height: 16 }}>
      <ErrorBoundary>
        <AppShell />
      </ErrorBoundary>
    </IconoirProvider>
  );
}
