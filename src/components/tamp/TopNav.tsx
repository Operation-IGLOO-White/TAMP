import { marketDriver } from "@/lib/market-fleet";
import { Link, useNavigate } from "@/lib/nav";
import {
  Bell,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  LogOut,
  Moon,
  Menu,
  Sun,
  UserRound,
  Building2,
  ShieldAlert,
} from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { fetchNotifications, markNotificationsRead as markServerRead } from "@/fns/notifications";
import { HOME_BY_ROLE, PROFILE_BY_ROLE, ROLE_SHORT } from "@/lib/role-routes";
import { playNotificationSound } from "@/lib/notification-sound";
import {
  maintenanceAlerts,
  type Notification,
  notificationTarget,
  toClientTone,
} from "@/lib/tamp-selectors";
import { useTamp } from "@/context/TampContext";
import { Avatar } from "./Avatar";
import { BrandLogo } from "./BrandLogo";
import { AppVersion } from "./AppVersion";
import { MobileNavigation } from "./Sidebar";
import { switchOrganisation } from "@/fns/organisations";
import type { Party } from "@/types/domain";
import { loadReadNotificationIds, saveReadNotificationIds } from "@/lib/notification-read-state";

// Owner-driver merge: DRIVER folds into TRANSPORTER, so it isn't a separate
// switchable workspace.

function useClickAway(onAway: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onAway();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onAway();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [onAway]);
  return ref;
}

export function TopNav() {
  const { role, authParty } = useTamp();
  const [mobileMenu, setMobileMenu] = useState(false);

  // No chrome until an account is signed in.
  if (!authParty) return null;

  return (
    <>
      <nav className="sticky top-0 z-50 flex h-16 items-center justify-between border-b border-border bg-graphite/95 px-4 shadow-sm backdrop-blur-xl md:px-5">
        <div className="flex items-center gap-2.5">
          {role !== "DRIVER" && !marketDriver(authParty) && (
            <button
              onClick={() => setMobileMenu((open) => !open)}
              className="grid size-10 place-items-center rounded-xl border border-border text-muted-foreground hover:bg-steel/50 hover:text-foreground md:hidden"
              aria-label="Open navigation"
              aria-expanded={mobileMenu}
            >
              <Menu className="size-5" />
            </button>
          )}
          <Link to={HOME_BY_ROLE[role]} className="transition-transform hover:scale-[1.02]">
            <BrandLogo className="h-12 w-[clamp(5rem,28vw,10rem)] [&>img]:max-w-full [&>img]:object-contain" priority />
          </Link>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="hidden min-[380px]:inline-flex"><AppVersion /></span>
          <OrganisationSwitcher />
          <NotificationsMenu />
          <ProfileMenu />
        </div>
      </nav>
      <VerificationNotice party={authParty} profilePath={PROFILE_BY_ROLE[role]} />
      {role !== "DRIVER" && !marketDriver(authParty) && (
        <MobileNavigation open={mobileMenu} onClose={() => setMobileMenu(false)} />
      )}
    </>
  );
}

function VerificationNotice({ party, profilePath }: { party: Party; profilePath: string }) {
  if (window.location.pathname === profilePath) return null;
  if (party.verification === "VERIFIED" || party.role === "ADMIN") return null;
  const rejected = party.verification === "REJECTED";
  return (
    <div
      role="status"
      className={`fixed inset-x-3 ${party.role === "DRIVER" || marketDriver(party) ? "bottom-[calc(6rem+env(safe-area-inset-bottom))]" : "bottom-3"} z-[45] mx-auto flex max-w-lg items-center gap-3 rounded-xl border px-3 py-2.5 shadow-2xl backdrop-blur-xl md:inset-x-auto md:bottom-5 md:right-5 md:mx-0 md:w-[390px] ${
        rejected ? "border-danger/40 bg-background/95" : "border-signal/50 bg-background/95"
      }`}
    >
      <span
        className={`grid size-9 shrink-0 place-items-center rounded-lg ${
          rejected ? "bg-danger/10 text-danger" : "bg-signal/15 text-signal"
        }`}
      >
        <ShieldAlert className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-xs font-bold">
          {rejected ? "Verification needs attention" : "Verification in progress"}
        </div>
        <div className="mt-0.5 text-[10px] leading-relaxed text-muted-foreground">
          {rejected
            ? "Your account is read-only. Review your submitted information."
            : "You can browse TAMP. Actions unlock after your account is approved."}
        </div>
      </div>
      <Link
        to={profilePath}
        className="shrink-0 rounded-lg border border-border px-2.5 py-1.5 text-[10px] font-bold uppercase hover:border-signal"
      >
        Profile
      </Link>
    </div>
  );
}

function OrganisationSwitcher() {
  const { authParty } = useTamp();
  const [open, setOpen] = useState(false);
  const ref = useClickAway(() => setOpen(false));
  const organisations = authParty?.organisations ?? [];
  const active =
    organisations.find((item) => item.id === authParty?.activeOrganisationId) ?? organisations[0];
  if (!active) return null;
  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((value) => !value)}
        className="hidden max-w-48 items-center gap-2 rounded-md border border-border px-2.5 py-1.5 text-xs font-semibold text-muted-foreground hover:bg-steel/50 sm:flex"
      >
        <Building2 className="size-4 text-signal" />
        <span className="truncate">{active.name}</span>
        {organisations.length > 1 && <ChevronDown className="size-3.5" />}
      </button>
      {open && organisations.length > 1 && (
        <div className="absolute right-0 mt-2 w-64 overflow-hidden rounded-lg border border-border bg-graphite p-1 shadow-xl">
          {organisations.map((organisation) => (
            <button
              key={organisation.id}
              onClick={() => {
                setOpen(false);
                if (organisation.id !== active.id)
                  void switchOrganisation(organisation.id).then(() => window.location.reload());
              }}
              className={`w-full rounded-md px-3 py-2 text-left hover:bg-steel/40 ${organisation.id === active.id ? "bg-signal/10" : ""}`}
            >
              <div className="truncate text-xs font-bold">{organisation.name}</div>
              <div className="text-[10px] uppercase text-muted-foreground">
                {organisation.type.replaceAll("_", " ")}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function NotificationsMenu() {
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
  const [open, setOpen] = useState(false);
  const [locallyRead, setLocallyRead] = useState<Set<string>>(() =>
    loadReadNotificationIds(authParty?.id, authParty?.activeOrganisationId),
  );
  const ref = useClickAway(() => setOpen(false));
  const seenServerNotifications = useRef<Set<string>>(new Set());

  useEffect(() => {
    setLocallyRead(loadReadNotificationIds(authParty?.id, authParty?.activeOrganisationId));
  }, [authParty?.id, authParty?.activeOrganisationId]);

  // Poll the server notification store so the bell reflects domain events the
  // scheduler or other users trigger, not just this session's actions.
  const { data: server = [] } = useQuery({
    queryKey: ["notifications", authParty?.id, authParty?.activeOrganisationId],
    queryFn: () => fetchNotifications(30),
    refetchInterval: 10_000,
  });

  useEffect(() => {
    const now = Date.now();
    for (const notification of server) {
      if (seenServerNotifications.current.has(notification.id)) continue;
      seenServerNotifications.current.add(notification.id);
      if (notification.unread && now - new Date(notification.at).getTime() < 120_000) {
        playNotificationSound();
        toast.info(notification.title, {
          description: notification.detail,
          duration: 10_000,
          ...((notification.title === "New matching load" || notification.subjectType === "RETURN_MATCH")
            ? {
                action: {
                  label: notification.subjectType === "RETURN_MATCH" ? "View return load" : "View job",
                  onClick: () => {
                    setLocallyRead((current) =>
                      saveReadNotificationIds(authParty?.id, authParty?.activeOrganisationId, [
                        ...current,
                        notification.id,
                      ]),
                    );
                    queryClient.setQueryData<typeof server>(
                      ["notifications", authParty?.id, authParty?.activeOrganisationId],
                      (items) =>
                        items?.map((item) =>
                          item.id === notification.id ? { ...item, unread: false } : item,
                        ),
                    );
                    void markServerRead([notification.id]).catch(() =>
                      queryClient.invalidateQueries({ queryKey: ["notifications"] }),
                    );
                    navigate({ to: notification.subjectType === "RETURN_MATCH" ? "/transporter/engagements?service=freight#return-reservations" : "/transporter/engagements" });
                  },
                },
              }
            : {}),
        });
      }
    }
  }, [server, navigate, authParty?.id, authParty?.activeOrganisationId, queryClient]);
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
  const notifications = [
    ...maintenanceAlerts(maintenance, trucks, notificationsReadAt[role]),
    ...serverNotifs,
  ]
    .map((notification) => ({
      ...notification,
      unread: notification.unread && !locallyRead.has(notification.id),
    }))
    .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
  const unread = notifications.filter((n) => n.unread).length;

  const markAll = () => {
    setLocallyRead((current) =>
      saveReadNotificationIds(authParty?.id, authParty?.activeOrganisationId, [
        ...current,
        ...notifications.map((notification) => notification.id),
      ]),
    );
    markNotificationsRead();
    void markServerRead().then(() =>
      queryClient.invalidateQueries({ queryKey: ["notifications"] }),
    );
  };

  const go = async (n: (typeof notifications)[number]) => {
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
        // Locally-derived maintenance alerts share a read timestamp.
        markNotificationsRead();
      }
    }
    setOpen(false);
    if (n.subjectType === "MARKET" && role === "TRANSPORTER") {
      navigate({ to: n.title === "New Market message" ? "/messages?market=1" : "/transporter/market" });
      return;
    }
    const target = notificationTarget(role, n, { matches, trips, disputes });
    if (target.kind === "load")
      navigate({ to: "/owner/loads/$loadId", params: { loadId: target.loadId } });
    else navigate({ to: target.to });
  };

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        className="relative grid size-9 place-items-center rounded-md text-muted-foreground hover:bg-steel/50 hover:text-foreground"
        aria-label="Notifications"
      >
        <Bell className="size-[18px]" />
        {unread > 0 && (
          <span className="absolute right-1.5 top-1.5 grid min-w-4 place-items-center rounded-full bg-signal px-1 text-[9px] font-bold text-signal-foreground">
            {unread}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed left-3 right-3 top-[4.5rem] z-[60] w-auto overflow-hidden rounded-xl border border-border bg-graphite shadow-2xl sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-80">
          <div className="flex min-h-12 items-center justify-between gap-3 border-b border-border px-3.5 py-2.5 sm:px-4">
            <span className="min-w-0 truncate text-[11px] font-bold uppercase tracking-widest text-muted-foreground sm:text-xs">
              Notifications
            </span>
            {unread > 0 && (
              <button
                onClick={markAll}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[10px] font-bold uppercase tracking-wide text-signal hover:underline"
              >
                <CheckCheck className="size-3.5" /> Mark all read
              </button>
            )}
          </div>
          <ol className="max-h-[min(24rem,calc(100dvh-10rem))] divide-y divide-border overflow-y-auto overscroll-contain">
            {notifications.length === 0 && (
              <li className="px-4 py-6 text-center text-xs text-muted-foreground">Nothing yet.</li>
            )}
            {notifications.slice(0, 8).map((n) => (
              <li key={n.id}>
                <button
                  onClick={() => void go(n)}
                  className={`flex w-full min-w-0 gap-2.5 px-3.5 py-3 text-left hover:bg-steel/40 sm:gap-3 sm:px-4 ${
                    n.unread ? "bg-signal/5" : ""
                  }`}
                >
                  <span
                    className={`mt-1 size-2 shrink-0 rounded-full ${
                      n.tone === "success"
                        ? "bg-positive"
                        : n.tone === "warning"
                          ? "bg-danger"
                          : n.unread
                            ? "bg-signal"
                            : "bg-border"
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="break-words text-xs font-semibold leading-4">{n.title}</div>
                    <div className="mt-0.5 break-words text-[11px] leading-4 text-muted-foreground">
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
                    <div className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                      {new Date(n.at).toLocaleString("en-ZA", {
                        day: "2-digit",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </div>
                  </div>
                  <ChevronRight className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                </button>
              </li>
            ))}
          </ol>
          <Link
            to="/notifications"
            onClick={() => setOpen(false)}
            className="block min-h-11 border-t border-border px-4 py-3 text-center text-[11px] font-bold uppercase tracking-wide text-signal hover:bg-steel/30"
          >
            See all notifications
          </Link>
        </div>
      )}
    </div>
  );
}

function ProfileMenu() {
  const { me, role, logout } = useTamp();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useClickAway(() => setOpen(false));
  const [dark, setDark] = useTheme();

  const signOut = async () => {
    setOpen(false);
    await logout();
    navigate({ to: "/" });
  };

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 rounded-md py-1 pl-1 pr-2 hover:bg-steel/50"
      >
        <Avatar party={me} size="sm" />
        <span className="hidden text-left sm:block">
          <span className="block text-xs font-bold leading-tight">{me.contactName}</span>
          <span className="block text-[10px] leading-tight text-muted-foreground">
            {ROLE_SHORT[role]}
          </span>
        </span>
        <ChevronDown className="size-4 text-muted-foreground" />
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-64 overflow-hidden rounded-lg border border-border bg-graphite shadow-xl">
          <div className="flex items-center gap-3 border-b border-border px-4 py-3">
            <Avatar party={me} size="md" />
            <div className="min-w-0">
              <div className="truncate text-sm font-bold">{me.contactName}</div>
              <div className="truncate text-[11px] text-muted-foreground">{me.companyName}</div>
            </div>
          </div>

          <div className="p-1.5">
            <Link
              to={PROFILE_BY_ROLE[role]}
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium hover:bg-steel/50"
            >
              <UserRound className="size-4 text-muted-foreground" /> View profile
            </Link>
            <button
              onClick={() => setDark(!dark)}
              className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium hover:bg-steel/50"
            >
              {dark ? (
                <Sun className="size-4 text-muted-foreground" />
              ) : (
                <Moon className="size-4 text-muted-foreground" />
              )}
              {dark ? "Light mode" : "Dark mode"}
            </button>
          </div>

          <div className="border-t border-border p-1.5">
            <div className="flex items-center justify-between px-2.5 py-1.5 text-[11px]">
              <span className="font-semibold text-muted-foreground">{ROLE_SHORT[role]}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                  me.verification === "VERIFIED"
                    ? "bg-positive/15 text-positive"
                    : "bg-steel text-muted-foreground"
                }`}
              >
                {me.verification}
              </span>
            </div>
            <button
              onClick={signOut}
              className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium text-danger hover:bg-danger/10"
            >
              <LogOut className="size-4" /> Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// Light is the default; the toggle flips a `dark` class on <html> and persists.
function useTheme(): [boolean, (v: boolean) => void] {
  const [dark, setDarkState] = useState(false);

  useEffect(() => {
    const stored = localStorage.getItem("tamp-theme");
    const isDark = stored === "dark";
    setDarkState(isDark);
    document.documentElement.classList.toggle("dark", isDark);
  }, []);

  const setDark = (v: boolean) => {
    setDarkState(v);
    document.documentElement.classList.toggle("dark", v);
    localStorage.setItem("tamp-theme", v ? "dark" : "light");
  };

  return [dark, setDark];
}
