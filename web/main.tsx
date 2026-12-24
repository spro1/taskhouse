import { createRoot } from 'react-dom/client'
import './theme.ts'
import { App, toast } from './App.tsx'
import { ApiError, message } from './api.ts'
import './style.css'

// A request nobody handled the failure of still says so, instead of doing nothing visible.
addEventListener('unhandledrejection', (e) => { if (e.reason instanceof ApiError) toast(message(e.reason)) })

createRoot(document.getElementById('root')!).render(<App />)
