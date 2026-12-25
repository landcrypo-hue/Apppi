import type { NextRequest } from "next/server"
import { handleReminders } from "@/lib/server/reminders"

export const GET = (request: NextRequest) => handleReminders(request)
export const POST = (request: NextRequest) => handleReminders(request)
