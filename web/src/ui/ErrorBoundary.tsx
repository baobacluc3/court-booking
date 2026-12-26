import { Component, type ReactNode } from 'react';

/** Without it, a page that throws an error leaves nothing but a white screen. */
export class ErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) {
      return this.props.children;
    }
    return (
      <main className="mx-auto max-w-5xl px-4 py-16">
        <h1>Trang này gặp lỗi</h1>
        <p className="mt-2">
          Tải lại trang, hoặc{' '}
          {/* Not a Link: a page load starts everything anew. */}
          <a href="/" className="underline">
            về trang tìm sân
          </a>
          .
        </p>
      </main>
    );
  }
}
