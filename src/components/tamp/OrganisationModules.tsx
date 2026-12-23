import * as Dialog from "@radix-ui/react-dialog";
import { BusFront, ClipboardList, Repeat, Route, Store, Check, Forklift, Layers, X } from "lucide-react";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LoadingIndicator } from "@/components/tamp/LoadingIndicator";
import {
  moduleLabels,
  moduleRequest,
  organisationModuleEnabled,
  type AdminModuleSettings,
  type Module,
  type ModulePolicy,
} from "@/lib/module-access";

const modules = [
  { id: "assetRental", icon: Forklift },
  { id: "passengerCharter", icon: BusFront },
  { id: "market", icon: Store },
  { id: "freightContracts", icon: ClipboardList },
  { id: "sharedLoads", icon: Route },
  { id: "returnLoads", icon: Repeat },
] as const;

export function OrganisationModules({ organisation }: { organisation: { id: string; name: string } }) {
  const [open, setOpen] = useState(false);
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ["admin-module-access"],
    queryFn: () => moduleRequest<AdminModuleSettings>("admin/module-access"),
    enabled: open,
    retry: false,
  });
  const toggle = useMutation({
    mutationFn: ({ module, enabled }: { module: Module; enabled: boolean }) =>
      moduleRequest<ModulePolicy>(
        `admin/organisations/${encodeURIComponent(organisation.id)}/modules/${module}`, { enabled },
      ),
    onSuccess: (policy, { module }) => {
      client.setQueryData<AdminModuleSettings>(["admin-module-access"], settings => settings && ({
        ...settings, policies: { ...settings.policies, [module]: policy },
      }));
      return client.invalidateQueries({ queryKey: ["module-access"] });
    },
    onError: () => { void query.refetch(); },
  });

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <button type="button" className="inline-flex min-h-9 items-center gap-2 rounded-md border border-border bg-background px-4 py-2 text-xs font-bold hover:bg-steel/40">
          <Layers aria-hidden="true" className="size-4 text-signal" /> Modules
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[100] bg-black/45 motion-safe:data-[state=open]:animate-in motion-safe:data-[state=open]:fade-in" />
        <Dialog.Content className="fixed inset-y-0 right-0 z-[101] flex w-full max-w-md flex-col border-l border-border bg-background shadow-2xl motion-safe:data-[state=open]:animate-in motion-safe:data-[state=open]:slide-in-from-right motion-safe:data-[state=closed]:animate-out motion-safe:data-[state=closed]:slide-out-to-right motion-safe:duration-200">
          <header className="flex items-start justify-between gap-4 border-b border-border bg-graphite px-5 py-4">
            <div className="min-w-0">
              <Dialog.Title className="text-base font-black">Modules</Dialog.Title>
              <Dialog.Description className="mt-1 break-words text-xs text-muted-foreground">{organisation.name}</Dialog.Description>
            </div>
            <Dialog.Close aria-label="Close modules" className="grid size-9 shrink-0 place-items-center rounded-md border border-border hover:bg-steel/40">
              <X aria-hidden="true" className="size-4" />
            </Dialog.Close>
          </header>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
            <p className="text-xs text-muted-foreground">Changes apply immediately to new requests. Existing bookings remain accessible.</p>
            {query.isPending && <LoadingIndicator />}
            {query.isError && <div className="app-surface space-y-2 p-4 text-sm">
              <p role="alert">{query.error.message}</p>
              <button type="button" className="font-bold underline" onClick={() => query.refetch()}>Retry</button>
            </div>}
            {toggle.isError && <p role="alert" className="text-xs text-danger">{toggle.error.message}</p>}
            {query.data && <div className="app-surface divide-y divide-border overflow-hidden">
              {modules.map(({ id, icon: Icon }) => {
                const policy = query.data.policies[id];
                const enabled = organisationModuleEnabled(policy, organisation.id);
                const locked = policy.mode === "off";
                return (
                  <div key={id} className="flex items-center justify-between gap-4 p-4">
                    <div className="flex min-w-0 items-center gap-3">
                      <Icon aria-hidden="true" className="size-5 shrink-0 text-signal" />
                      <div>
                        <p className="text-sm font-bold">{moduleLabels[id]}</p>
                        <p className="text-xs text-muted-foreground">
                          {locked ? "Off across the platform" : enabled ? "Enabled for this organisation" : "Disabled for this organisation"}
                        </p>
                      </div>
                    </div>
                    <button type="button" role="switch" aria-checked={enabled} aria-label={moduleLabels[id]}
                      disabled={locked || toggle.isPending || query.isFetching}
                      onClick={() => toggle.mutate({ module: id, enabled: !enabled })}
                      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${enabled ? "bg-signal" : "bg-steel"} disabled:cursor-not-allowed disabled:opacity-50`}>
                      <span className={`absolute left-0 top-0.5 size-5 rounded-full bg-white shadow transition-transform ${enabled ? "translate-x-5" : "translate-x-0.5"}`}>
                        {enabled && <Check aria-hidden="true" className="m-1 size-3 text-signal-foreground" />}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
