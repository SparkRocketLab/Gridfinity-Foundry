import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { configureOrtWasmPaths } from "@gridfinity-studio/vision";
import { App } from "./App";
import { ErrorReportHost, RootErrorBoundary } from "./studio/ErrorReportDialog";
import { installGlobalErrorReporting } from "./studio/errorReport";
import { ThemeProvider } from "./studio/ThemeProvider";
import { applyTheme, readInitialTheme } from "./studio/theme";
import { ORT_WASM_ASSETS } from "./vision/ortWasmAssets";
import "./styles.css";

configureOrtWasmPaths(ORT_WASM_ASSETS);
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
