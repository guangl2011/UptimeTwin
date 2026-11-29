import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import { LanguageProvider } from './i18n'
import { UsersProvider } from './users'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LanguageProvider>
      <UsersProvider>
        <App />
      </UsersProvider>
    </LanguageProvider>
  </StrictMode>,
)
