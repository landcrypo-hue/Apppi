import type { NextRequest } from "next/server"
import { handleSupport } from "@/lib/server/phase4"

export const GET = (request: NextRequest) => handleSupport(request)
export const POST = (request: NextRequest) => handleSupport(request)
export const PATCH = (request: NextRequest) => handleSupport(request)
export const DELETE = (request: NextRequest) => handleSupport(request)
