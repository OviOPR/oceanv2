import { ICON_PATHS, type IconName } from "@/lib/icons";

/** A line icon from the shared set in lib/icons (stroke = currentColor). */
export function Icon({ name, className = "h-5 w-5" }: { name: IconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
      // Static markup from lib/icons (constants, never user data).
      dangerouslySetInnerHTML={{ __html: ICON_PATHS[name] }}
    />
  );
}
