import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import './pwa.js'
import './focusModality.js'
import { installStickyTables } from './shell/stickyTables.js'
import { installChunkReload } from './lazyRetry.js'
import App from './App.jsx'
import { ToastProvider } from './toast.jsx'

installStickyTables()
installChunkReload()
createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <ToastProvider>
      <App />
    </ToastProvider>
  </BrowserRouter>
)
