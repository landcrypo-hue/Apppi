import type { NextRequest } from "next/server"
import { handleLetters } from "@/lib/server/letters"

export const GET = (request: NextRequest) => handleLetters(request)
export const POST = (request: NextRequest) => handleLetters(request)
