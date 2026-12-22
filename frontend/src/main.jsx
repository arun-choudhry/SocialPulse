import React from 'react'
import { createRoot } from 'react-dom/client'
import FirebaseApp from './FirebaseApp.jsx'
import './styles.css'

createRoot(document.getElementById('root')).render(<React.StrictMode><FirebaseApp /></React.StrictMode>)
