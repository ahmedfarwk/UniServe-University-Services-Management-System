import { redirect } from "next/navigation";

import { getCurrentUser, ROLE_HOME } from "@/lib/auth/current-user";

/** The site root sends people where they belong: their home, or sign-in. */
export default async function RootPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  redirect(user.mustChangePassword ? "/change-password" : ROLE_HOME[user.role]);
}
