import { useState } from "react";
import { useLookups } from "@/api/queries";
import { Table, Thead, Tbody, Tr, Th, Td } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function LookupsHistoryPage() {
  const [endpoint, setEndpoint] = useState("");
  const lk = useLookups({ endpoint: endpoint || undefined, limit: 100 });

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold text-gray-900">Lookups History</h1>
      <div className="flex items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="ep">Endpoint filter</Label>
          <Input id="ep" value={endpoint} onChange={(e) => setEndpoint(e.target.value)} placeholder="/api/v1/phone" />
        </div>
      </div>
      <div className="rounded-lg border border-gray-200 bg-white">
        <Table>
          <Thead><Tr><Th>Time</Th><Th>Endpoint</Th><Th>Status</Th><Th>Cost</Th><Th>Duration</Th></Tr></Thead>
          <Tbody>
            {lk.data?.requests.map((r) => (
              <Tr key={r.id}>
                <Td>{new Date(r.ts).toLocaleString()}</Td>
                <Td className="font-mono text-xs">{r.endpoint}</Td>
                <Td><span className={r.status >= 400 ? "text-red-600" : "text-green-700"}>{r.status}</span></Td>
                <Td>{r.cost}</Td>
                <Td>{r.duration_ms}ms</Td>
              </Tr>
            ))}
            {lk.data && lk.data.requests.length === 0 && (
              <Tr><Td colSpan={5} className="py-6 text-center text-sm text-gray-500">No requests yet.</Td></Tr>
            )}
          </Tbody>
        </Table>
      </div>
    </div>
  );
}
