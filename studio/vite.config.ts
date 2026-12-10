import { readFileSync } from 'node:fs'
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const bridgePort = Number(process.env.STUDIO_BRIDGE_PORT ?? 1421)
// 화면에 보이는 버전은 저장소 루트 package.json 한 곳에서 온다(설치 파일의 버전도 같은 파일을 본다)
const { version } = JSON.parse(readFileSync(path.resolve(import.meta.dirname, '../package.json'), 'utf8')) as { version: string }

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: { __APP_VERSION__: JSON.stringify(version) },
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, 'src'), '@engine': path.resolve(import.meta.dirname, '../src') },
  },
  clearScreen: false,
  build: { chunkSizeWarningLimit: 800 },
  server: {
    port: 1420,
    strictPort: true,
    // 엔진의 theme.ts를 그대로 불러 미리보기를 그린다
    fs: { allow: ['..'] },
    proxy: {
      '/bridge': { target: `http://127.0.0.1:${bridgePort}`, changeOrigin: false },
    },
    watch: { ignored: ['**/src-tauri/**', '**/.verify/**'] },
  },
})
