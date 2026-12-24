"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"

// This service was withdrawn from the hub; keep the old address working.
export default function NearbyRedirect() {
  const router = useRouter()
  useEffect(() => {
    router.replace("/services")
  }, [router])
  return null
}
