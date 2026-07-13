import type { Metadata } from 'next'

// The exported Next.js font name mirrors the CSS family name.
import { Geist_Mono as GeistMono } from 'next/font/google'

import './globals.css'

const mono = GeistMono({ subsets: ['latin'], variable: '--font-mono' })

export const metadata: Metadata = { description: 'Public AI subscription usage status', title: 'Usage status' }

export default function RootLayout ({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html className={mono.variable} lang='en'><body>{children}</body></html>
}
