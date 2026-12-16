import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
// Cinematic фонтууд (өөрөө host хийнэ; cyrillic-ext нь Ө/Ү үсгийг агуулна)
import '@fontsource-variable/inter'
import '@fontsource/oswald/400.css'
import '@fontsource/oswald/500.css'
import '@fontsource/oswald/600.css'
import '@fontsource/cormorant-garamond/500-italic.css'
import '@fontsource/cormorant-garamond/600-italic.css'
import './styles.css'
import './extra.css'
import './qpay.css'
import './cinema.css'
import './trade.css'
ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode><BrowserRouter><App /></BrowserRouter></React.StrictMode>
)
