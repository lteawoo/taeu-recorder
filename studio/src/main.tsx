import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from '@/App'
import '@/index.css'

// 배포본에서는 웹 페이지용 우클릭 메뉴(뒤로, 새로 고침 등)가 뜨지 않게 한다. 글자를 넣는 칸의 복사·붙여넣기 메뉴는 남긴다
if (import.meta.env.PROD) {
  document.addEventListener('contextmenu', (event) => {
    const target = event.target instanceof Element ? event.target.closest('input, textarea, [contenteditable="true"]') : null
    if (!target) {
      event.preventDefault()
    }
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
