import type { IngestSource } from "../types";
import { copernicus } from "./copernicus";
import { emodnetLitter } from "./emodnet-litter";
import { gfw } from "./gfw";
import { obis } from "./obis";
import { wdpa } from "./wdpa";

/** Order matters for `ingest:all`. Sources needing missing keys are skipped. */
export const SOURCES: readonly IngestSource[] = [wdpa, obis, gfw, copernicus, emodnetLitter];
