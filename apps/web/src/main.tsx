import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Redirect, Route, Switch } from 'wouter'
import { Documents } from './pages/Documents.tsx'
import { startOffline } from './offline/register.ts'
import { UpdateNotice } from './offline/UpdateNotice.tsx'
import { EditorPage } from './pages/EditorPage.tsx'
import { Boundary } from './ui/Boundary.tsx'
import { UnderTheHood } from './pages/UnderTheHood.tsx'
import { TipProvider } from './ui/index.tsx'
import { watchTheme } from './ui/theme.ts'
import './ui/tokens.css'

watchTheme()
startOffline()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TipProvider>
      <Switch>
        <Route path="/app"><Documents /></Route>
        <Route path="/app/:id">{({ id }) => <Boundary key={id}><EditorPage id={id} /></Boundary>}</Route>
        <Route path="/under-the-hood"><Boundary><UnderTheHood /></Boundary></Route>
        <Route><Redirect to="/app" /></Route>
      </Switch>
      <UpdateNotice />
    </TipProvider>
  </StrictMode>,
)
