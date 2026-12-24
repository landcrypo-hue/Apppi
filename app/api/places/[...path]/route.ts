import type { NextRequest } from "next/server"
import { handlePlaces } from "@/lib/server/phase4"

export const GET = (request: NextRequest) => handlePlaces(request)
export const POST = (request: NextRequest) => handlePlaces(request)
export const DELETE = (request: NextRequest) => handlePlaces(request)
