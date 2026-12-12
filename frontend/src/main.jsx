import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import 'leaflet/dist/leaflet.css'
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css'
import './fonts.css'
import './index.css'
import App from './App.jsx'
import { ensureBackendAwake } from "./api";

// Start the backend now if it is asleep, so it is ready by the time it is needed.
ensureBackendAwake();

// No page zoom: only the map zooms (it handles pinch and wheel itself).
// Chrome/Firefox report a trackpad pinch as ctrl+wheel; Safari (macOS and iOS)
// sends gesture events. Keyboard zoom (Cmd/Ctrl + plus, minus, 0) is blocked too.
window.addEventListener('wheel', (e) => { if (e.ctrlKey) e.preventDefault() }, { passive: false })
for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
  document.addEventListener(type, (e) => e.preventDefault(), { passive: false })
}
document.addEventListener('touchmove', (e) => { if (e.touches.length > 1 && !e.target.closest?.('[data-map-zoom]')) e.preventDefault() }, { passive: false })
window.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && ['=', '+', '-', '_', '0'].includes(e.key)) e.preventDefault()
})

// The document is never meant to scroll (each page scrolls itself), but browsers
// still shift it to reveal a focused field and can leave it there, which pushes
// the top of the page out of reach. Put it back once nobody is typing.
const isTyping = () => document.activeElement?.matches?.('input:not([readonly]), textarea') ?? false
const unshift = () => {
  if (isTyping()) return
  if (window.scrollY) window.scrollTo(0, 0)
  if (document.body.scrollTop) document.body.scrollTop = 0
}
document.addEventListener('scroll', (e) => { if (e.target === document || e.target === document.body) unshift() }, { capture: true, passive: true })
document.addEventListener('focusout', () => setTimeout(unshift, 100))

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
