import { Component, type ErrorInfo, type ReactNode } from "react";
import { Refresh, WarningTriangle } from "iconoir-react";
import { Button } from "@/components/ui/Button";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: "" };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || "Непредвиденная ошибка интерфейса",
    };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Error captured in state for user recovery
  }

  handleReset = (): void => {
    this.setState({ hasError: false, message: "" });
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex h-full w-full items-center justify-center bg-[var(--bg-canvas)] p-6 text-[var(--text-primary)]">
        <div className="flex max-w-[420px] flex-col gap-4 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6">
          <div className="flex items-center gap-2.5 text-[var(--status-danger)]">
            <WarningTriangle width={18} height={18} strokeWidth={1.5} />
            <h2 className="text-[18px] leading-[1.3] font-normal text-[var(--text-primary)]">
              Произошла ошибка
            </h2>
          </div>
          <p className="text-[14px] leading-[1.45] font-normal text-[var(--text-secondary)]">
            {this.state.message}
          </p>
          <div className="flex items-center gap-2 pt-1">
            <Button variant="primary" size="md" onClick={this.handleReset}>
              <Refresh width={15} height={15} strokeWidth={1.5} />
              Повторить
            </Button>
          </div>
        </div>
      </div>
    );
  }
}
