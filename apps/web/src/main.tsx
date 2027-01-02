import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Redirect, Route, Switch } from 'wouter'
import { startOffline } from './offline/register.ts'
import { UpdateNotice } from './offline/UpdateNotice.tsx'
import { Boundary } from './ui/Boundary.tsx'
import { TipProvider } from './ui/index.tsx'
import { UnderTheHood } from './pages/UnderTheHood.tsx'
import { Projects } from './tte/pages/Projects.tsx'
import { WorkbenchPage } from './tte/pages/Workbench.tsx'
import { watchTheme } from './tte/theme.ts'
import './tte/tte.css'

watchTheme()
startOffline()

// The styles are loaded without holding back the page (see build/site.ts), so they are put to use here.
// Until they have arrived, and if they never do, the message of app.html stays.
const styles = document.querySelector<HTMLLinkElement>('link[rel=stylesheet][media=print]')
if (styles) {
  if (!styles.sheet) await new Promise((ok) => { styles.onload = ok })
  styles.media = 'all'
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TipProvider>
      <Switch>
        <Route path="/app"><Projects /></Route>
        <Route path="/app/:id/*?">{({ id, '*': rest }) => <Boundary key={id}><WorkbenchPage id={id!} rest={rest} /></Boundary>}</Route>
        <Route path="/under-the-hood"><Boundary><UnderTheHood /></Boundary></Route>
        <Route><Redirect to="/app" /></Route>
      </Switch>
      <UpdateNotice name="TTE" />
    </TipProvider>
  </StrictMode>,
)
