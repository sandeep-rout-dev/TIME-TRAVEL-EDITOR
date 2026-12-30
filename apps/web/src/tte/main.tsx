import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Redirect, Route, Switch } from 'wouter'
import { startOffline } from '../offline/register.ts'
import { UpdateNotice } from '../offline/UpdateNotice.tsx'
import { Boundary } from '../ui/Boundary.tsx'
import { TipProvider } from '../ui/index.tsx'
import { Projects } from './pages/Projects.tsx'
import { WorkbenchPage } from './pages/Workbench.tsx'
import { watchTheme } from './theme.ts'
import './tte.css'

watchTheme()
startOffline()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TipProvider>
      <Switch>
        <Route path="/next"><Projects /></Route>
        <Route path="/next/:id">{({ id }) => <Boundary key={id}><WorkbenchPage id={id} /></Boundary>}</Route>
        <Route><Redirect to="/next" /></Route>
      </Switch>
      <UpdateNotice name="TTE" />
    </TipProvider>
  </StrictMode>,
)
