import { useMe, useLogout } from "@/api/queries";
import { Button } from "@/components/ui/button";

export function Topbar() {
  const me = useMe();
  const logout = useLogout();
  const credits = me.data?.org?.credits_remaining ?? 0;
  return (
    <header className="flex items-center justify-between border-b border-gray-200 bg-white px-6 py-3">
      <div className="text-sm text-gray-600">Available Credits <span className="font-semibold text-gray-900">{credits.toLocaleString()}</span></div>
      <div className="flex items-center gap-3">
        <span className="text-sm text-gray-600">{me.data?.user.email}</span>
        <Button variant="ghost" size="sm" onClick={() => logout.mutate()}>Sign out</Button>
      </div>
    </header>
  );
}
