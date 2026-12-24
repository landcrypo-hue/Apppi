import type { NextRequest } from "next/server"
import { handlePlaces } from "@/lib/server/phase4"

// Bare /api/places (create a place); everything else is under [...path].
export const POST = (request: NextRequest) => handlePlaces(request)
