import { redirect } from "next/navigation";

/** Sign-in is a panel over the room; old /login links open it there. */
export default function LoginPage() {
  redirect("/?login=1");
}
