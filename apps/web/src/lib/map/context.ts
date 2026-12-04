import { mapContextSchema, type MapContext, type MapViewLayerId } from "@ocean/shared";
import { LAYERS, OVERLAP_LAYER } from "./layers";
import type { Selection } from "./types";

/**
 * What the assistant panel sends with a question: the visible area, the layers
 * switched on and the selected feature. Returns undefined when there is no
 * valid view yet (the question is then answered without map context).
 */
export function toMapContext(
  bbox: string | null,
  visible: Partial<Record<MapViewLayerId, boolean>>,
  selection: Selection | null,
): MapContext | undefined {
  if (!bbox) return undefined;
  const layers = (Object.keys(visible) as MapViewLayerId[]).filter((k) => visible[k]);
  const selected = selection
    ? {
        layer: selection.layerId as MapViewLayerId,
        id: Number(selection.feature.id),
        title: configFor(selection.layerId)
          .title(selection.feature.properties ?? {})
          .slice(0, 200),
      }
    : undefined;
  const parsed = mapContextSchema.safeParse({
    bbox: bbox.split(",").map(Number),
    layers,
    selected,
  });
  if (parsed.success) return parsed.data;
  // A bad selection (e.g. a feature without an id) shouldn't lose the view.
  const viewOnly = mapContextSchema.safeParse({ bbox: bbox.split(",").map(Number), layers });
  return viewOnly.success ? viewOnly.data : undefined;
}

const configFor = (layerId: string) =>
  layerId === "overlap" ? OVERLAP_LAYER : LAYERS[layerId as keyof typeof LAYERS];

/** The question "Ask about this" types into the assistant for the selected feature. */
export function askAboutQuestion(selection: Selection): string {
  const config = configFor(selection.layerId);
  const title = config.title(selection.feature.properties ?? {});
  return selection.layerId === "overlap" || selection.layerId === "protected_areas"
    ? `Tell me about the selected protected area, ${title}: what pressures and activity are inside it, and why it matters.`
    : `Tell me about the selected ${config.label.toLowerCase().replace(/s$/, "")} (${title}): what it is, how reliable it is, and what is around it.`;
}
