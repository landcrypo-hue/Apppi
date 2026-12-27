import { redirect } from "next/navigation"

// Service withdrawn until an official data partner exists: send visitors to the services list.
export default function Page() {
  redirect("/services")
}
