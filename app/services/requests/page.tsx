import { redirect } from "next/navigation"

// Page without a real service behind it: send visitors to the services list instead of an empty screen.
export default function Page() {
  redirect("/services")
}
