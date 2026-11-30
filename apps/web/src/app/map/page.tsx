import type { Metadata } from "next";
import { MapLoader } from "@/components/map/MapLoader";

export const metadata: Metadata = {
  title: "Map",
  description: "Protected areas, species, fishing and pressures — every feature with its source.",
};

export default function MapPage() {
  return (
    <main className="h-[calc(100dvh-3rem-1px)]">
      <h1 className="sr-only">Nereus map</h1>
      <MapLoader />
    </main>
  );
}
