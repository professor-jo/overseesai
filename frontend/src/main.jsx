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

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
