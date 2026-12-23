import { LoadingIndicator } from "@/components/tamp/LoadingIndicator";
import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes, useSearchParams } from "react-router-dom";
import { Providers } from "@/context/Providers";
import { RequireRole } from "@/components/tamp/RequireRole";
import { Link } from "@/lib/nav";
const Page0 = lazy(() => import("@/pages/403"));
const Page1 = lazy(() => import("@/pages/admin/oversight"));
const Page2 = lazy(() => import("@/pages/admin/index"));
const Page3 = lazy(() => import("@/pages/admin/profile"));
const Page4 = lazy(() => import("@/pages/admin/trucks"));
const Page5 = lazy(() => import("@/pages/admin/users/$partyId"));
const Page6 = lazy(() => import("@/pages/admin/users/index"));
const Page8 = lazy(() => import("@/pages/transporter/engagements"));
const Page9 = lazy(() => import("@/pages/transporter/fleet"));
const Page10 = lazy(() => import("@/pages/fleet-ops"));
const Page11 = lazy(() => import("@/pages/transporter/history"));
const Page12 = lazy(() => import("@/pages/driver/index"));
const Page13 = lazy(() => import("@/pages/driver/profile"));
const Page14 = lazy(() => import("@/pages/forgot-password"));
const Page15 = lazy(() => import("@/pages/notifications"));
const Page16 = lazy(() => import("@/pages/owner/board"));
const Page17 = lazy(() => import("@/pages/owner/history"));
const Page18 = lazy(() => import("@/pages/owner/loads/$loadId"));
const Page19 = lazy(() => import("@/pages/owner/index"));
const Page20 = lazy(() => import("@/pages/owner/profile"));
const ContractWorkspace = lazy(() => import("@/pages/owner/contracts"));
const MarketInbox = lazy(() => import("@/pages/transporter/market"));
const Market = lazy(() => import("@/pages/market"));
const PublicLanding = lazy(() => import("@/pages/landing"));
const Page21 = lazy(() => import("@/pages/index"));
const Page22 = lazy(() => import("@/pages/register"));
const Page23 = lazy(() => import("@/pages/track/$loadId"));
const Page24 = lazy(() => import("@/pages/transporter/engagements"));
const Page25 = lazy(() => import("@/pages/transporter/fleet"));
const Page26 = lazy(() => import("@/pages/fleet-ops"));
const Page27 = lazy(() => import("@/pages/transporter/history"));
const Page28 = lazy(() => import("@/pages/transporter/index"));
const Page29 = lazy(() => import("@/pages/transporter/profile"));
const Page30 = lazy(() => import("@/pages/trucks/$truckId"));
const Page31 = lazy(() => import("@/pages/welcome"));
const Page32 = lazy(() => import("@/pages/admin/logs"));
const Page33 = lazy(() => import("@/pages/owner/billing"));
const Page34 = lazy(() => import("@/pages/transporter/earnings"));
const Page35 = lazy(() => import("@/pages/admin/finance"));
const Page36 = lazy(() => import("@/pages/dispatch"));
const Page37 = lazy(() => import("@/pages/messages"));
const Page38 = lazy(() => import("@/pages/organisation"));
const Page39 = lazy(() => import("@/pages/transporter/drivers/index"));
const Page40 = lazy(() => import("@/pages/transporter/drivers/$driverId"));
const Page41 = lazy(() => import("@/pages/owner/shipments"));
const Page42 = lazy(() => import("@/pages/owner/control-tower"));
const Page43 = lazy(() => import("@/pages/admin/verification"));

function VerificationRoute() {
  const [params] = useSearchParams();
  return <RequireRole role="ADMIN" permission={params.get("queue") === "passenger" ? "platform.admin" : "trucks.read"}>
    <Page43 />
  </RequireRole>;
}

const AdminModuleAccess = lazy(() => import("@/pages/admin/module-access"));
const Page44 = lazy(() => import("@/pages/admin/access-control"));
const Page45 = lazy(() => import("@/pages/admin/matching"));
const Page46 = lazy(() => import("@/pages/driver/dashboard"));
const Page47 = lazy(() => import("@/pages/owner/directory"));
const Page48 = lazy(() => import("@/pages/owner/insights"));
const PassengerCharter = lazy(() => import("@/pages/passenger-charter"));
const AssetHire = lazy(() => import("@/pages/asset-hire"));
const Page49 = lazy(() => import("@/pages/owner/offers"));

export default function App() {
  return (
    <BrowserRouter>
      <Providers>
        <Suspense
          fallback={
            <LoadingIndicator />
          }
        >
          <Routes>
            <Route
              path="/asset-hire"
              element={<RequireRole role={["FREIGHT_OWNER", "TRANSPORTER"]} permission="loads.read"><AssetHire /></RequireRole>}
            />
            <Route path="/passenger-charter" element={<RequireRole role={["FREIGHT_OWNER", "TRANSPORTER"]} permission="loads.read"><PassengerCharter mode="catalogue" /></RequireRole>} />
            <Route path="/transporter/passenger-fleet" element={<RequireRole role="TRANSPORTER" permission="trucks.read"><PassengerCharter mode="fleet" /></RequireRole>} />
            <Route path="/admin/passenger-fleet" element={<RequireRole role="ADMIN" permission="platform.admin"><Navigate to="/admin/verification?queue=passenger" replace /></RequireRole>} />
            <Route path="/admin/module-access" element={<RequireRole role="ADMIN" permission="platform.admin"><AdminModuleAccess /></RequireRole>} />
            <Route path="/403" element={<Page0 />} />
            <Route
              path="/admin/oversight"
              element={
                <RequireRole role={"ADMIN"} permission="incidents.manage">
                  <Page1 />
                </RequireRole>
              }
            />
            <Route
              path="/admin"
              element={
                <RequireRole role={"ADMIN"} permission="platform.admin">
                  <Page2 />
                </RequireRole>
              }
            />
            <Route
              path="/admin/profile"
              element={
                <RequireRole role={"ADMIN"} permission="platform.admin">
                  <Page3 />
                </RequireRole>
              }
            />
            <Route
              path="/admin/trucks"
              element={
                <RequireRole role={"ADMIN"} permission="trucks.read">
                  <Page4 />
                </RequireRole>
              }
            />
            <Route
              path="/admin/users/:partyId"
              element={
                <RequireRole role={"ADMIN"} permission="users.read">
                  <Page5 />
                </RequireRole>
              }
            />
            <Route
              path="/admin/users"
              element={
                <RequireRole role={"ADMIN"} permission="users.read">
                  <Page6 />
                </RequireRole>
              }
            />
            <Route
              path="/driver/dashboard"
              element={<Navigate to="/driver/home" replace />}
            />
            <Route
              path="/driver/home"
              element={
                <RequireRole role={"DRIVER"} permission="trips.read">
                  <Page46 />
                </RequireRole>
              }
            />
            <Route
              path="/driver/engagements"
              element={
                <RequireRole role={["TRANSPORTER", "DRIVER"]} permission="matches.manage">
                  <Page8 />
                </RequireRole>
              }
            />
            <Route
              path="/driver/fleet"
              element={
                <RequireRole role={["TRANSPORTER", "DRIVER"]} permission="trucks.manage">
                  <Page9 />
                </RequireRole>
              }
            />
            <Route
              path="/driver/fleet-ops"
              element={
                <RequireRole role={["TRANSPORTER", "DRIVER"]} permission="trucks.manage">
                  <Page10 />
                </RequireRole>
              }
            />
            <Route
              path="/driver/history"
              element={
                <RequireRole role={["TRANSPORTER", "DRIVER"]} permission="trips.read">
                  <Page11 />
                </RequireRole>
              }
            />
            <Route
              path="/driver"
              element={
                <RequireRole role={["TRANSPORTER", "DRIVER"]} permission="trips.read">
                  <Page12 />
                </RequireRole>
              }
            />
            <Route
              path="/driver/profile"
              element={
                <RequireRole role={["TRANSPORTER", "DRIVER"]}>
                  <Page13 />
                </RequireRole>
              }
            />
            <Route path="/forgot-password" element={<Page14 />} />
            <Route
              path="/notifications"
              element={
                <RequireRole
                  role={["FREIGHT_OWNER", "TRANSPORTER", "DRIVER", "ADMIN"]}
                  permission="notifications.read"
                >
                  <Page15 />
                </RequireRole>
              }
            />
            <Route
              path="/owner/board"
              element={
                <RequireRole role={"FREIGHT_OWNER"} permission="loads.read">
                  <Page16 />
                </RequireRole>
              }
            />
            <Route
              path="/owner/history"
              element={
                <RequireRole role={"FREIGHT_OWNER"} permission="trips.read">
                  <Page17 />
                </RequireRole>
              }
            />
            <Route
              path="/owner/shipments"
              element={
                <RequireRole role={"FREIGHT_OWNER"} permission="loads.read">
                  <Page41 />
                </RequireRole>
              }
            />
            <Route
              path="/owner/control-tower"
              element={
                <RequireRole role={"FREIGHT_OWNER"} permission="tracking.read">
                  <Page42 />
                </RequireRole>
              }
            />
            <Route
              path="/owner/directory"
              element={<RequireRole role={"FREIGHT_OWNER"} permission="loads.read"><Page47 /></RequireRole>}
            />
            <Route
              path="/owner/offers"
              element={<RequireRole role={"FREIGHT_OWNER"} permission="matches.read"><Page49 /></RequireRole>}
            />
            <Route path="/owner/contracts" element={<RequireRole role="FREIGHT_OWNER" permission="loads.read"><ContractWorkspace /></RequireRole>} />
            <Route
              path="/owner/insights"
              element={<RequireRole role={"FREIGHT_OWNER"} permission="finance.read"><Page48 /></RequireRole>}
            />
            <Route
              path="/owner/loads/:loadId"
              element={
                <RequireRole role={["FREIGHT_OWNER", "TRANSPORTER"]} permission="loads.read">
                  <Page18 />
                </RequireRole>
              }
            />
            <Route
              path="/owner"
              element={
                <RequireRole role={"FREIGHT_OWNER"} permission="loads.read">
                  <Page19 />
                </RequireRole>
              }
            />
            <Route
              path="/owner/profile"
              element={
                <RequireRole role={"FREIGHT_OWNER"}>
                  <Page20 />
                </RequireRole>
              }
            />
            <Route path="/" element={<PublicLanding />} />
            <Route path="/login" element={<Page21 />} />
            <Route path="/market" element={<Market />} />
            <Route path="/transporter/market" element={<RequireRole role="TRANSPORTER" permission="matches.read"><MarketInbox /></RequireRole>} />
            <Route path="/register" element={<Page22 />} />
            <Route path="/track/:loadId" element={<Page23 />} />
            <Route
              path="/transporter/engagements"
              element={
                <RequireRole role={"TRANSPORTER"} permission="matches.read">
                  <Page24 />
                </RequireRole>
              }
            />
            <Route
              path="/transporter/fleet"
              element={
                <RequireRole role={"TRANSPORTER"} permission="trucks.read">
                  <Page25 />
                </RequireRole>
              }
            />
            <Route
              path="/transporter/fleet-ops"
              element={
                <RequireRole role={"TRANSPORTER"} permission="trucks.read">
                  <Page26 />
                </RequireRole>
              }
            />
            <Route
              path="/transporter/drivers"
              element={
                <RequireRole role={"TRANSPORTER"} permission="organisations.read">
                  <Page39 />
                </RequireRole>
              }
            />
            <Route
              path="/transporter/drivers/:driverId"
              element={
                <RequireRole role={"TRANSPORTER"} permission="organisations.read">
                  <Page40 />
                </RequireRole>
              }
            />
            <Route
              path="/transporter/history"
              element={
                <RequireRole role={"TRANSPORTER"} permission="trips.read">
                  <Page27 />
                </RequireRole>
              }
            />
            <Route
              path="/transporter"
              element={
                <RequireRole role={"TRANSPORTER"} permission="trucks.read">
                  <Page28 />
                </RequireRole>
              }
            />
            <Route
              path="/transporter/profile"
              element={
                <RequireRole role={"TRANSPORTER"}>
                  <Page29 />
                </RequireRole>
              }
            />
            <Route
              path="/trucks/:truckId"
              element={
                <RequireRole
                  role={["FREIGHT_OWNER", "TRANSPORTER", "DRIVER", "ADMIN"]}
                  permission="trucks.read"
                >
                  <Page30 />
                </RequireRole>
              }
            />
            <Route path="/welcome" element={<Page31 />} />
            <Route
              path="/admin/logs"
              element={
                <RequireRole role={"ADMIN"} permission="system.logs.read">
                  <Page32 />
                </RequireRole>
              }
            />
            <Route
              path="/owner/billing"
              element={
                <RequireRole role={"FREIGHT_OWNER"} permission="finance.read">
                  <Page33 />
                </RequireRole>
              }
            />
            <Route
              path="/transporter/earnings"
              element={
                <RequireRole role={["TRANSPORTER", "DRIVER"]} permission="finance.read">
                  <Page34 />
                </RequireRole>
              }
            />
            <Route
              path="/admin/finance"
              element={
                <RequireRole role={"ADMIN"} permission="finance.manage">
                  <Page35 />
                </RequireRole>
              }
            />
            <Route
              path="/transporter/dispatch"
              element={
                <RequireRole role={"TRANSPORTER"} permission="dispatch.manage">
                  <Page36 />
                </RequireRole>
              }
            />
            <Route
              path="/driver/dispatch"
              element={<Navigate to="/driver" replace />}
            />
            <Route
              path="/messages"
              element={
                <RequireRole
                  role={["FREIGHT_OWNER", "TRANSPORTER", "DRIVER", "ADMIN"]}
                  permission="messages.read"
                >
                  <Page37 />
                </RequireRole>
              }
            />
            <Route
              path="/admin/matching"
              element={
                <RequireRole role={"ADMIN"} permission="platform.admin">
                  <Page45 />
                </RequireRole>
              }
            />
            <Route
              path="/admin/access-control"
              element={
                <RequireRole role={"ADMIN"} permission="organisations.members.manage">
                  <Page44 />
                </RequireRole>
              }
            />
            <Route
              path="/admin/verification"
              element={<VerificationRoute />}
            />
            <Route
              path="/admin/organisations"
              element={
                <RequireRole role={"ADMIN"} permission="organisations.read">
                  <Page38 />
                </RequireRole>
              }
            />
            <Route
              path="/organisation"
              element={
                <RequireRole
                  role={["FREIGHT_OWNER", "TRANSPORTER", "ADMIN"]}
                  permission="organisations.read"
                >
                  <Page38 />
                </RequireRole>
              }
            />
            <Route
              path="*"
              element={
                <main className="p-8">
                  <h1 className="text-2xl font-bold">Page not found</h1>
                  <Link to="/" className="underline">
                    Return home
                  </Link>
                </main>
              }
            />
          </Routes>
        </Suspense>
      </Providers>
    </BrowserRouter>
  );
}
