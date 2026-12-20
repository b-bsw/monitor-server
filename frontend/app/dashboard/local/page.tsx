import { redirect } from "next/navigation";

export default function LocalPage() {
  redirect("/dashboard?node=local");
}
