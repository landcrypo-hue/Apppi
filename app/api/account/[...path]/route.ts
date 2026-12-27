import type { NextRequest } from "next/server"
import { handleAccount } from "@/lib/server/account"

export const GET = (request: NextRequest) => handleAccount(request)
export const POST = (request: NextRequest) => handleAccount(request)
