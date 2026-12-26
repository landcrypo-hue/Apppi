import type { NextRequest } from "next/server"
import { handleReferrals } from "@/lib/server/referrals"

export const POST = (request: NextRequest) => handleReferrals(request)
