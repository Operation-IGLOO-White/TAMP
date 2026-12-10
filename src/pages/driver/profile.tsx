import { DriverRatings } from "@/components/tamp/DriverRatings";

import { AppShell } from "@/components/tamp/AppShell";
import { ProfileView } from "@/components/tamp/ProfileView";

export default function DriverProfile() {
  return (
    <AppShell>
      <ProfileView />
      <div className="mx-auto w-full max-w-5xl p-4 sm:p-6"><DriverRatings /></div>
    </AppShell>
  );
}
