import type React from "react"
import "./globals.css"
import { Inter } from "next/font/google"
import { ThemeProvider } from "@/components/theme-provider"
import { AuthProvider } from "@/contexts/auth-context"
import { AutoTranslationProvider } from "@/contexts/auto-translation-context"
import { PatientPickupRequests } from "@/components/pickup-requests"
import { Navbar } from "@/components/navbar"
import { Footer } from "@/components/footer"
import { Toaster } from "@/components/ui/sonner"
import { Toaster as ShadcnToaster } from "@/components/ui/toaster"
import { QayenAssistant } from "@/components/qayen-assistant"
import { PageViewTracker } from "@/components/page-view-tracker"
import type { Metadata } from "next"

const inter = Inter({ subsets: ["latin"] })

export const metadata: Metadata = {
  title: "Qayen - Find Medications & Pharmacies",
  description: "Find medications and pharmacies near you with real-time availability and pricing.",
    generator: 'v0.dev'
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={inter.className}>
        <AutoTranslationProvider>
          <ThemeProvider attribute="class" defaultTheme="light" enableSystem>
            <AuthProvider>
              <div className="flex min-h-screen flex-col">
                <Navbar />
                <main className="flex-1"><PatientPickupRequests />{children}</main>
                <Footer />
              </div>
              <PageViewTracker />
              <Toaster />
              <ShadcnToaster />
              <QayenAssistant />
            </AuthProvider>
          </ThemeProvider>
        </AutoTranslationProvider>
      </body>
    </html>
  )
}
