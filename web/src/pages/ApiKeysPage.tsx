import { useState } from "react";
import type { FormEvent } from "react";
import { useApiKeys, useCreateApiKey, useRevokeApiKey } from "@/api/queries";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog } from "@/components/ui/dialog";
import { Table, Thead, Tbody, Tr, Th, Td } from "@/components/ui/table";
import { KeyMaskedDisplay } from "@/components/KeyMaskedDisplay";

export default function ApiKeysPage() {
  const list = useApiKeys();
  const create = useCreateApiKey();
  const revoke = useRevokeApiKey();
  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState("");
  const [revealed, setRevealed] = useState<string | null>(null);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    const r = await create.mutateAsync({ label });
    setRevealed(r.plaintext);
    setLabel("");
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">API Keys</h1>
          <p className="text-sm text-gray-500">Manage your API keys and monitor usage.</p>
        </div>
        <Button onClick={() => { setOpen(true); setRevealed(null); }}>Create New Key</Button>
      </div>

      <div className="rounded-lg border border-gray-200 bg-white">
        <Table>
          <Thead><Tr><Th>Label</Th><Th>Key</Th><Th>Requests</Th><Th>Last used</Th><Th>Status</Th><Th></Th></Tr></Thead>
          <Tbody>
            {list.data?.keys.map((k) => (
              <Tr key={k.id}>
                <Td>{k.label ?? "—"}</Td>
                <Td><KeyMaskedDisplay prefix={k.prefix_hint} /></Td>
                <Td>{k.request_count}</Td>
                <Td>{k.last_used_at ? new Date(k.last_used_at).toLocaleString() : "—"}</Td>
                <Td>{k.revoked ? <span className="text-red-600">Revoked</span> : <span className="text-green-700">Active</span>}</Td>
                <Td className="text-right">
                  {!k.revoked && (
                    <Button variant="destructive" size="sm" onClick={() => revoke.mutate(k.id)}>Revoke</Button>
                  )}
                </Td>
              </Tr>
            ))}
            {list.data && list.data.keys.length === 0 && (
              <Tr><Td colSpan={6} className="py-6 text-center text-sm text-gray-500">No keys yet — create one to start hitting the API.</Td></Tr>
            )}
          </Tbody>
        </Table>
      </div>

      <Dialog open={open} onClose={() => { setOpen(false); setRevealed(null); }}>
        {revealed ? (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-gray-900">Your new API key</h2>
            <p className="text-sm text-gray-600">Copy this now — it won't be shown again.</p>
            <pre className="overflow-x-auto rounded-md bg-gray-100 px-3 py-2 font-mono text-sm">{revealed}</pre>
            <div className="flex justify-end gap-2">
              <Button onClick={() => navigator.clipboard.writeText(revealed)}>Copy</Button>
              <Button variant="outline" onClick={() => { setOpen(false); setRevealed(null); }}>Done</Button>
            </div>
          </div>
        ) : (
          <form onSubmit={onCreate} className="space-y-4">
            <h2 className="text-lg font-semibold text-gray-900">Create API key</h2>
            <div className="space-y-1">
              <Label htmlFor="label">Label</Label>
              <Input id="label" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. production-server" required />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={create.isPending}>Create</Button>
            </div>
          </form>
        )}
      </Dialog>
    </div>
  );
}
