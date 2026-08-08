import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './OnlineApp'
import { LocaleBoundary } from './i18n'
import './styles.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <LocaleBoundary><App /></LocaleBoundary>
  </React.StrictMode>,
)
