import type { NextRequest } from "next/server"
import { handleRentals } from "@/lib/server/rentals"

export const GET = (request: NextRequest) => handleRentals(request)
export const POST = (request: NextRequest) => handleRentals(request)
export const PATCH = (request: NextRequest) => handleRentals(request)
export const DELETE = (request: NextRequest) => handleRentals(request)
