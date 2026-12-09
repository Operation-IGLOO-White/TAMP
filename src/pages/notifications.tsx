import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@/lib/nav";
import { Bell, CheckCheck, ChevronRight } from "lucide-react";
import { AppShell, PageHeader } from "@/components/tamp/AppShell";
import { fetchNotifications, markNotificationsRead as markServerRead } from "@/fns/notifications";
import {
  maintenanceAlerts,
  type Notification,
  notificationTarget,
  toClientTone,
} from "@/lib/tamp-selectors";
import { useTamp } from "@/context/TampContext";
import { loadReadNotificationIds, saveReadNotificationIds } from "@/lib/notification-read-state";
import { useState } from "react";

const toneDot: Record<Notification["tone"], string> = {
  success: "bg-positive",
  warning: "bg-danger",
  info: "bg-signal",
};

function NotificationsPage() {
  const {
    role,
    authParty,
    matches,
    trips,
    disputes,
    trucks,
    maintenance,
    notificationsReadAt,
    markNotificationsRead,
  } = useTamp();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [locallyRead, setLocallyRead] = useState<Set<string>>(() =>
    loadReadNotificationIds(authParty?.id, authParty?.activeOrganisationId),
  );

  // Server-side notification store (written on domain events).
  const { data: server = [] } = useQuery({
    queryKey: ["notifications", authParty?.id, authParty?.activeOrganisationId],
    queryFn: () => fetchNotifications(50),
  });
  const serverNotifs: Notification[] = server.map((n) => ({
    id: n.id,
    title: n.title,
    detail: n.detail,
    at: n.at,
    unread: n.unread && !locallyRead.has(n.id),
    tone: toClientTone(n.tone),
    subjectType: (n.subjectType ?? "LOAD") as Notification["subjectType"],
    subjectId: n.subjectId ?? "",
  }));

  // Maintenance reminders remain client-derived. Licence reminders are created
  // by the server so vehicle compliance data cannot leak across organisations.
  const derived = [...maintenanceAlerts(maintenance, trucks, notificationsReadAt[role])];
  const notifications = [...derived, ...serverNotifs]
    .map((notification) => ({
      ...notification,
      unread: notification.unread && !locallyRead.has(notification.id),
    }))
    .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
  const unread = notifications.filter((n) => n.unread).length;

  const markAll = useMutation({
    mutationFn: () => markServerRead(),
    onMutate: () => {
      setLocallyRead((current) =>
        saveReadNotificationIds(authParty?.id, authParty?.activeOrganisationId, [
          ...current,
          ...notifications.map((notification) => notification.id),
        ]),
      );
      markNotificationsRead(); // clear the derived-alert read timestamp too
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });

  const go = async (n: Notification) => {
    if (n.unread) {
      setLocallyRead((current) =>
        saveReadNotificationIds(authParty?.id, authParty?.activeOrganisationId, [...current, n.id]),
      );
      const isServerNotification = server.some((item) => item.id === n.id);
      if (isServerNotification) {
        queryClient.setQueryData<typeof server>(
          ["notifications", authParty?.id, authParty?.activeOrganisationId],
          (items) => items?.map((item) => (item.id === n.id ? { ...item, unread: false } : item)),
        );
        try {
          await markServerRead([n.id]);
        } catch {
          void queryClient.invalidateQueries({ queryKey: ["notifications"] });
        }
      } else {
        markNotificationsRead();
      }
    }
    const target = notificationTarget(role, n, { matches, trips, disputes });
    if (target.kind === "load")
      navigate({ to: "/owner/loads/$loadId", params: { loadId: target.loadId } });
    else navigate({ to: target.to });
  };

  return (
    <AppShell>
      <PageHeader
        title="Notifications"
        actions={
          unread > 0 ? (
            <button
              onClick={() => markAll.mutate()}
              disabled={markAll.isPending}
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-[11px] font-bold uppercase tracking-wide text-muted-foreground hover:text-foreground disabled:opacity-50"
            >
              <CheckCheck className="size-3.5" /> Mark all read
            </button>
          ) : undefined
        }
      />

      <div className="mx-auto max-w-3xl p-6">
        {unread > 0 && (
          <div className="mb-3 text-xs font-semibold text-muted-foreground">
            {unread} unread notification{unread === 1 ? "" : "s"}
          </div>
        )}

        {notifications.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border p-12 text-center">
            <Bell className="size-8 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">No notifications yet.</p>
          </div>
        ) : (
          <ol className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-graphite">
            {notifications.map((n) => (
              <li key={n.id}>
                <button
                  onClick={() => void go(n)}
                  className={`flex w-full items-start gap-3 px-4 py-3.5 text-left transition-colors hover:bg-steel/40 ${
                    n.unread ? "bg-signal/5" : ""
                  }`}
                >
                  <span className={`mt-1.5 size-2 shrink-0 rounded-full ${toneDot[n.tone]}`} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold">{n.title}</span>
                      {n.unread && (
                        <span className="rounded-full bg-signal/20 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-signal-foreground">
                          New
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 whitespace-normal break-words text-xs leading-5 text-muted-foreground">
                      {n.detail}
                    </div>
                    {n.subjectType === "RETURN_MATCH" && <span className="mt-2 inline-block text-[10px] font-bold text-signal">View return-load match →</span>}
                    {n.subjectType === "RETURN_DISPATCH" && (
                      <span className="mt-2 inline-block rounded-md bg-signal px-2 py-1 text-[10px] font-bold text-signal-foreground">
                        {role === "TRANSPORTER" ? "Open Dispatch" : "View shipment"}
                      </span>
                    )}
                    {n.subjectType === "RETURN_RESERVATION" && (
                      <span className="mt-2 inline-block text-[10px] font-bold text-signal">
                        Review reservation →
                      </span>
                    )}
                    <div className="mt-1 font-mono text-[10px] text-muted-foreground">
                      {new Date(n.at).toLocaleString("en-ZA", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </div>
                  </div>
                  <ChevronRight className="mt-1 size-4 shrink-0 text-muted-foreground" />
                </button>
              </li>
            ))}
          </ol>
        )}
      </div>
    </AppShell>
  );
}

export default NotificationsPage;
