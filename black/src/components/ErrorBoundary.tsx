import { Component, type ErrorInfo, type ReactNode } from "react";
import { ShieldAlert } from "lucide-react";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, errorMessage: "" };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, errorMessage: error.message || "Noma’lum xatolik yuz berdi." };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("UI ErrorBoundary caught:", error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      const raw = this.state.errorMessage || "";
      const isRawJson = raw.trim().startsWith("{") && raw.trim().endsWith("}");
      const displayMessage = isRawJson
        ? "Ma’lumotlar bazasiga ulanishda yoki ruxsatni tekshirishda xatolik yuz berdi. Sahifani yangilab qayta urining."
        : raw.slice(0, 240);
      return (
        <div className="min-h-screen bg-[#070E1A] text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full frost-panel-solid rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-2.5 text-rose-300">
              <ShieldAlert className="w-5 h-5 shrink-0" />
              <h1 className="text-base font-semibold">Kutilmagan xatolik yuz berdi</h1>
            </div>
            <p className="text-xs text-slate-300/85 leading-relaxed break-words">
              {displayMessage}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-xl frost-button-primary text-xs cursor-pointer transition-colors"
            >
              Sahifani qayta yuklash
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
