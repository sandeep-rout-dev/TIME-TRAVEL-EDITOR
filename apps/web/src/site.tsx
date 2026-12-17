/** Entry of the reading pages. They are already drawn; this makes them interactive. */
import { StrictMode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { startOffline } from './offline/register.ts'
import { pageAt } from './pages/site.tsx'
import { watchTheme } from './ui/theme.ts'
import './ui/tokens.css'

watchTheme()
startOffline()

const root = document.getElementById('root')!
const { title, Page } = pageAt(location.pathname)
document.title = title
const page = <StrictMode><Page /></StrictMode>
if (root.hasChildNodes()) hydrateRoot(root, page)
else createRoot(root).render(page) // the development server does not draw pages
