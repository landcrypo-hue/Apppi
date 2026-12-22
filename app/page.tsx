import { Header } from "@/components/header"
import { BottomNav } from "@/components/bottom-nav"
import { ErrorBoundary } from "@/components/error-boundary"
import { HomeDashboard } from "@/components/home-dashboard"

export default function HomePage() {
  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-background">
        <Header />
        <main className="container px-4 pb-24 pt-6">
          <HomeDashboard />
        </main>
        <BottomNav />
      </div>
    </ErrorBoundary>
  )
}
