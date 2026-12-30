import type { Metadata } from 'next'
import './globals.css'
import { ToastProvider } from './components/toast'
import { CommandPalette } from './components/command-palette'

export const metadata: Metadata = {
  title: '影游设计工具',
  description: '互动影游全流程案头设计系统',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body className="min-h-screen">
        <ToastProvider>
          {children}
          <CommandPalette />
        </ToastProvider>
      </body>
    </html>
  )
}
