import { StrictMode, Suspense, Component, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Dashboard } from '@/components/mind/dashboard';
import './styles.css';

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } } });

class Boundary extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(e: unknown) { return { error: e instanceof Error ? e.message : 'Unknown error' }; }
  render() {
    if (this.state.error) {
      return <div className="boot"><strong>Could not load the dashboard</strong><p>{this.state.error}</p><button onClick={() => location.reload()}>Reload · إعادة التحميل</button></div>;
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <Boundary>
        <Suspense fallback={<div className="boot"><span className="brand-mark">◉</span><p>Waking the mind… · جارٍ التحميل</p></div>}>
          <Dashboard />
        </Suspense>
      </Boundary>
    </QueryClientProvider>
  </StrictMode>,
);
