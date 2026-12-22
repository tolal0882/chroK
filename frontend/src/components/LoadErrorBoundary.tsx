import { Component, type ReactNode } from 'react';

/** Shows a message and a Reload button when a screen fails to load or crashes, instead of a blank page. */
export class LoadErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const { lang, dataset } = document.documentElement;
    const km = lang === 'km';
    const light = dataset.theme === 'light';
    return (
      <div
        role="alert"
        style={{
          position: 'fixed', inset: 0, zIndex: 9999, display: 'grid', placeContent: 'center', justifyItems: 'center',
          gap: 16, padding: 24, textAlign: 'center', font: '500 17px/1.6 system-ui, sans-serif',
          background: light ? '#eef3f8' : '#07111e', color: light ? '#0a1322' : '#fff',
        }}
      >
        <p style={{ margin: 0 }}>
          {km ? 'មិនអាចផ្ទុក Chrok បានទេ។ សូមពិនិត្យអ៊ីនធឺណិត រួចផ្ទុកម្តងទៀត។' : 'Chrok could not load. Check your internet, then reload.'}
        </p>
        <button
          type="button"
          onClick={() => location.reload()}
          style={{ minHeight: 48, padding: '0 28px', border: 0, borderRadius: 12, background: '#0062ff', color: '#fff', font: 'inherit', cursor: 'pointer' }}
        >
          {km ? 'ផ្ទុកម្តងទៀត' : 'Reload'}
        </button>
      </div>
    );
  }
}
