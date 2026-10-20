import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/geist';
import '@fontsource-variable/noto-sans-sc';
import './styles.css';
import './coordinate.css';
import App from './App.jsx';
try {
  document.documentElement.dataset.theme = localStorage.getItem('assistant-theme') || 'dark';
} catch {}
class Boundary extends React.Component {
  constructor(p) {
    super(p);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    if (this.state.error)
      return (
        <main className="fatal">
          <h1>界面暂时无法显示</h1>
          <p>本地记录仍保存在数据库中。</p>
          <pre>{this.state.error.message}</pre>
          <button onClick={() => location.reload()}>重新打开</button>
        </main>
      );
    return this.props.children;
  }
}
createRoot(document.getElementById('root')).render(
  <Boundary>
    <App />
  </Boundary>,
);
