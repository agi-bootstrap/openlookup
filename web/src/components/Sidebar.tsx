import { NavLink } from "react-router-dom";
import { LayoutDashboard, Key, History, User } from "lucide-react";
import { cn } from "@/lib/utils";

const items = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/api-keys", label: "API Keys", icon: Key },
  { to: "/lookups-history", label: "Lookups History", icon: History },
  { to: "/account", label: "Account", icon: User },
];

export function Sidebar() {
  return (
    <aside className="w-56 border-r border-gray-200 bg-white">
      <div className="px-6 py-5 text-lg font-bold text-gray-900">openlookup</div>
      <nav className="space-y-1 px-3">
        {items.map((i) => (
          <NavLink key={i.to} to={i.to} className={({ isActive }) => cn(
            "flex items-center gap-2 rounded-md px-3 py-2 text-sm",
            isActive ? "bg-gray-900 text-white" : "text-gray-700 hover:bg-gray-100",
          )}>
            <i.icon className="h-4 w-4" /> {i.label}
          </NavLink>
        ))}
      </nav>
    </aside>
  );
}
