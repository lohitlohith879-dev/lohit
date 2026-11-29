import { StrictMode, Component } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, error: null, stack: null }
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error }
  }
  componentDidCatch(error, info) {
    console.error('💥 App crashed:', error, info.componentStack)
    this.setState({ stack: info.componentStack })
  }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: '24px', fontFamily: 'monospace', background: '#fff0f0', minHeight: '100vh' }}>
          <h1 style={{ color: '#c00', fontSize: '20px' }}>⚠️ Snakky App Error</h1>
          <p style={{ color: '#900', marginTop: '8px' }}>{String(this.state.error)}</p>
          <pre style={{ marginTop: '16px', background: '#fff', padding: '12px', overflowX: 'auto', fontSize: '12px', border: '1px solid #fcc' }}>
            {this.state.stack}
          </pre>
          <button
            style={{ marginTop: '16px', padding: '8px 16px', background: '#e23744', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer' }}
            onClick={() => this.setState({ hasError: false, error: null, stack: null })}
          >
            Try Again
          </button>
        </div>
      )
    }
    return this.props.children
  }
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
