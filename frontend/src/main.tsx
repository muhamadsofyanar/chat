// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

/*
 * WA AI Assistant — WhatsApp AI & Blast.
 * © 2026 ngertikode.id. Hak cipta dilindungi.
 * Penggunaan tunduk pada EULA (docs/EULA.md). Dilarang menjual ulang atau
 * mendistribusikan source code ini.
 */
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import './index.css'
import App from './App.tsx'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,      // anggap data segar 30 detik (kurangi refetch)
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
})

createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={queryClient}>
    <App />
  </QueryClientProvider>,
)
