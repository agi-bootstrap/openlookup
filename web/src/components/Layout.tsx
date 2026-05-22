import { Outlet, Navigate } from "react-router-dom";
import { useMe } from "@/api/queries";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";

export function AuthedLayout() {
  const me = useMe();
  if (me.isLoading) return <div className="p-6 text-sm text-gray-500">Loading…</div>;
  if (me.isError) return <Navigate to="/login" replace />;
  return (
    <div className="flex h-screen">
      <Sidebar />
      <div className="flex-1 flex flex-col overflow-hidden">
        <Topbar />
        <main className="flex-1 overflow-auto p-6"><Outlet /></main>
      </div>
    </div>
  );
}
