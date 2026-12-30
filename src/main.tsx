import { initializeGateway } from './config/gatewaySession'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { I18nProvider } from './i18n/context'
import { AuthProvider, removeLegacyRecoveryKeys } from './contexts/AuthContext'
import { TvErrorBoundary } from './components/TvErrorBoundary'
import { initBugReportBuffer } from './utils/bugReport'

initBugReportBuffer()
removeLegacyRecoveryKeys()

createRoot(document.getElementById('root')!).render(
  <I18nProvider>
    <TvErrorBoundary>
      <AuthProvider>
        <App />
      </AuthProvider>
    </TvErrorBoundary>
  </I18nProvider>,
)

void initializeGateway().catch(() => {})
