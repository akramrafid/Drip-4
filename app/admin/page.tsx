import type { Metadata } from "next";
import { AdminShell } from "@/components/admin/admin-shell";

export const metadata: Metadata = {
  title: "Store Admin",
  description: "DRIP 4 store administration dashboard.",
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  return <AdminShell />;
}
