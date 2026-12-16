import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Redirect, Route, Switch } from 'wouter'
import { Documents } from './pages/Documents.tsx'
import { TipProvider } from './ui/index.tsx'
import { watchTheme } from './ui/theme.ts'
import './ui/tokens.css'

watchTheme()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TipProvider>
      <Switch>
        <Route path="/app"><Documents /></Route>
        <Route><Redirect to="/app" /></Route>
      </Switch>
    </TipProvider>
  </StrictMode>,
)
