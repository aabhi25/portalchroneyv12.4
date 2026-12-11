// The agency portal's menu. Its own small file so the sidebar can show it without loading the agency pages.
import { Building2, Package, Receipt, UsersRound, Palette, Mail } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { AgencyPermissions } from "@shared/agency";

export const AGENCY_NAV: { key: string; label: string; href: string; icon: LucideIcon; tint: string; perm?: keyof AgencyPermissions }[] = [
  { key: "clients", label: "Clients", href: "/agency", icon: Building2, tint: "bg-teal-600" },
  { key: "packages", label: "Packages", href: "/agency/packages", icon: Package, tint: "bg-amber-500" },
  { key: "statement", label: "Monthly bill", href: "/agency/statement", icon: Receipt, tint: "bg-emerald-600", perm: "seeStatement" },
  { key: "team", label: "Team", href: "/agency/team", icon: UsersRound, tint: "bg-indigo-600" },
  { key: "brand", label: "Brand", href: "/agency/brand", icon: Palette, tint: "bg-fuchsia-600", perm: "editBranding" },
  { key: "email", label: "Email", href: "/agency/email", icon: Mail, tint: "bg-sky-600", perm: "editEmail" },
];
