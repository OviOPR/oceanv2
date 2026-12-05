import type { Metadata } from "next";
import { MapLoader } from "@/components/map/MapLoader";
import { getSyncStatus, updatedAgo } from "@/lib/sync/status";

export const metadata: Metadata = {
  title: "Map",
  description: "Protected areas, species, fishing and pressures — every feature with its source.",
};

export default async function MapPage() {
  const sync = await getSyncStatus();
  return (
    <main className="h-[calc(100dvh-3rem-1px)]">
      <h1 className="sr-only">Nereus map</h1>
      <MapLoader updated={sync?.last_sync ? updatedAgo(sync.last_sync) : null} />
    </main>
  );
}
