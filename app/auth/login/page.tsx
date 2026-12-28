import { redirect } from "next/navigation"

// Old sign-in page, no longer used: signing in is done with Pi from the home screen.
export default function LoginPage() {
  redirect("/")
}
