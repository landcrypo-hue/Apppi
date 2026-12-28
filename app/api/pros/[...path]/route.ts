import type { NextRequest } from "next/server"
import { handlePros } from "@/lib/server/pros"

export const GET = (request: NextRequest) => handlePros(request)
export const POST = (request: NextRequest) => handlePros(request)
export const DELETE = (request: NextRequest) => handlePros(request)
