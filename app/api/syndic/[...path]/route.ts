import type { NextRequest } from "next/server"
import { handleSyndic } from "@/lib/server/syndic"

export const GET = (request: NextRequest) => handleSyndic(request)
export const POST = (request: NextRequest) => handleSyndic(request)
export const PATCH = (request: NextRequest) => handleSyndic(request)
export const DELETE = (request: NextRequest) => handleSyndic(request)
