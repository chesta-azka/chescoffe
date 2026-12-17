'use client';

import React from 'react';
import { AlertCircle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'Terjadi kesalahan saat memuat aplikasi.',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('Chescoffe ErrorBoundary caught error:', error);
  }

  handleReset = () => {
    this.setState({ hasError: false, message: '' });
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F5F7F6] flex items-center justify-center p-6">
          <div className="w-full max-w-sm bg-white border border-[#E5E7EB] rounded-2xl p-6 text-center">
            <div className="w-10 h-10 rounded-xl bg-[#F5F7F6] border border-[#E5E7EB] flex items-center justify-center mx-auto mb-4 text-[#B91C1C]">
              <AlertCircle className="w-5 h-5" strokeWidth={1.5} />
            </div>
            <h1 className="text-base font-semibold tracking-[-0.02em] text-[#0A1410]">
              Gagal memuat halaman
            </h1>
            <p className="mt-2 text-xs leading-relaxed text-[#4B5563]">
              Koneksi ke layanan sedang terganggu. Muat ulang halaman untuk mencoba kembali.
            </p>
            <button
              type="button"
              onClick={this.handleReset}
              className="mt-5 inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl bg-[#003D29] text-white text-sm font-medium hover:bg-[#002B1D] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" strokeWidth={1.5} />
              Muat Ulang
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
