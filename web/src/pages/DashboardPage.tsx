import { useMe, useLookups } from "@/api/queries";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Link } from "react-router-dom";

export default function DashboardPage() {
  const me = useMe();
  const lk = useLookups({ limit: 1 });
  const credits = me.data?.org?.credits_remaining ?? 0;
  const today = lk.data?.total_today ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">Dashboard</h1>
          <p className="text-sm text-gray-500">Monitor usage and manage your lookups.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" disabled title="Coming soon">Batch Upload</Button>
          <Link to="/api-keys"><Button>Manage Keys</Button></Link>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card>
          <CardHeader><CardTitle>Available Credits</CardTitle></CardHeader>
          <CardContent>
            <div className="text-3xl font-semibold text-gray-900">{credits.toLocaleString()}</div>
            <p className="mt-1 text-xs text-gray-500">You can perform ~{credits.toLocaleString()} lookups</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Lookups Today</CardTitle></CardHeader>
          <CardContent><div className="text-3xl font-semibold text-gray-900">{today}</div></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Plan</CardTitle></CardHeader>
          <CardContent><div className="text-3xl font-semibold capitalize text-gray-900">{me.data?.org?.plan ?? "—"}</div></CardContent>
        </Card>
      </div>
    </div>
  );
}
