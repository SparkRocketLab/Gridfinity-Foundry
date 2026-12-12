import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import {
  copyErrorReport,
  fileErrorReport,
  presentErrorReport,
  subscribeErrorReports,
  takePendingNativeCrash,
} from "./errorReport";

export function ErrorReportHost() {
  const [report, setReport] = useState<string | null>(null);

  useEffect(() => {
    return subscribeErrorReports((next) => {
      setReport(next.text);
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    void takePendingNativeCrash()
      .then((text) => {
        if (!cancelled && text) {
          presentErrorReport({ source: "previous launch", error: text });
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  return <ErrorReportDialog report={report} onDismiss={() => setReport(null)} />;
}

export function ErrorReportDialog({
  report,
  onDismiss,
}: {
  report: string | null;
  onDismiss: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const reportRef = useRef<HTMLTextAreaElement>(null);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    if (report && !dialog.open) {
      setStatus(null);
      dialog.showModal();
    } else if (!report && dialog.open) {
      dialog.close();
    }
  }, [report]);

  const selectReport = () => {
    reportRef.current?.focus();
    reportRef.current?.select();
  };

  return (
    <dialog
      ref={dialogRef}
      className="export-dialog error-report-dialog"
      aria-labelledby="error-report-title"
      onCancel={(event) => {
        event.preventDefault();
        onDismiss();
      }}
      onClose={onDismiss}
    >
      <h2 id="error-report-title">Something went wrong</h2>
      <p>
        Copy this report and paste it into a GitHub issue. You will sign in
        with your own account. Delete anything you do not want to share.
      </p>
      <textarea
        ref={reportRef}
        readOnly
        value={report ?? ""}
        aria-label="Error report"
        spellCheck={false}
      />
      {status ? (
        <p className="error-report-status" role="status">
          {status}
        </p>
      ) : null}
      <div className="error-report-actions">
        <button
          type="button"
          className="primary"
          onClick={() => {
            if (!report) {
              return;
            }
            void fileErrorReport(report).then((result) => {
              if (result === "copied") {
                setStatus(
                  "Copied. Paste it into the GitHub issue. Sign in if GitHub asks.",
                );
                return;
              }
              selectReport();
              setStatus(
                "Could not copy automatically. Select the report, copy it, and paste it on GitHub.",
              );
            });
          }}
        >
          File report
        </button>
        <button
          type="button"
          onClick={() => {
            if (!report) {
              return;
            }
            void copyErrorReport(report).then((copied) => {
              if (copied) {
                setStatus("Copied.");
                return;
              }
              selectReport();
              setStatus("Could not copy automatically. Select the report and copy it.");
            });
          }}
        >
          Copy report
        </button>
        <button type="button" onClick={onDismiss}>
          Close
        </button>
      </div>
    </dialog>
  );
}

export class RootErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    presentErrorReport({ source: "react", error });
  }

  render() {
    if (this.state.error) {
      return (
        <div className="upload-gate">
          <p className="error">{this.state.error.message}</p>
          <button
            type="button"
            onClick={() => {
              this.setState({ error: null });
            }}
          >
            Try again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
