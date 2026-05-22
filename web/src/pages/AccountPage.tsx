import { useMe } from "@/api/queries";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";

export default function AccountPage() {
  const me = useMe();
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold text-gray-900">Account</h1>
      <Card>
        <CardHeader><CardTitle>Profile</CardTitle></CardHeader>
        <CardContent>
          <dl className="grid grid-cols-2 gap-y-3 text-sm">
            <dt className="text-gray-500">Email</dt><dd className="text-gray-900">{me.data?.user.email}</dd>
            <dt className="text-gray-500">Plan</dt><dd className="text-gray-900 capitalize">{me.data?.org?.plan ?? "—"}</dd>
            <dt className="text-gray-500">Credits remaining</dt><dd className="text-gray-900">{me.data?.org?.credits_remaining?.toLocaleString() ?? "—"}</dd>
            <dt className="text-gray-500">Credits / cycle</dt><dd className="text-gray-900">{me.data?.org?.credits_included?.toLocaleString() ?? "—"}</dd>
            <dt className="text-gray-500">Cycle anchor</dt><dd className="text-gray-900">{me.data?.org?.cycle_anchor ? new Date(me.data.org.cycle_anchor).toLocaleString() : "—"}</dd>
          </dl>
        </CardContent>
      </Card>
    </div>
  );
}
