import type { Metadata } from "next";
import { MapLoader } from "@/components/map/MapLoader";

export const metadata: Metadata = {
  title: "Map · Ocean Intelligence",
  description: "Protected areas, species, fishing and pressures — every feature with its source.",
};

export default function MapPage() {
  return (
    <main className="h-[calc(100dvh-3.25rem-1px)]">
      <h1 className="sr-only">Ocean Intelligence Map</h1>
      <MapLoader />
    </main>
  );
}
