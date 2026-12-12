import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { ErrorReportHost, RootErrorBoundary } from "./studio/ErrorReportDialog";
import { installGlobalErrorReporting } from "./studio/errorReport";
import { ThemeProvider } from "./studio/ThemeProvider";
import { applyTheme, readInitialTheme } from "./studio/theme";
import "./styles.css";

installGlobalErrorReporting();
applyTheme(readInitialTheme());

const root = document.getElementById("root");
if (!root) {
  throw new Error("Root element #root not found");
}

createRoot(root).render(
  <StrictMode>
    <ThemeProvider>
      <ErrorReportHost />
      <RootErrorBoundary>
        <App />
      </RootErrorBoundary>
    </ThemeProvider>
  </StrictMode>,
);
