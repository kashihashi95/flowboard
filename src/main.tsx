import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { handleSignInReturn } from './cloud/oauth'

// A cloud sign-in pop-up coming back hands its result to the main window and closes.
if (!handleSignInReturn())
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
