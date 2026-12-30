import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import { ToastProvider } from './toast.jsx'
import InventoryPage from './InventoryPage.jsx'
createRoot(document.getElementById('root')).render(<BrowserRouter><ToastProvider><div style={{ height: '100vh', overflow: 'auto' }}><InventoryPage v2 isAdmin tab="health" /></div></ToastProvider></BrowserRouter>)
