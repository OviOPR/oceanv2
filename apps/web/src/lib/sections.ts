export interface Section {
  title: string;
  description: string;
  phase: number;
  href?: string;
}

export const SECTIONS: readonly Section[] = [
  {
    title: "Ocean Intelligence Map",
    description: "Protected areas, species, fishing, pressures, waste and incidents.",
    phase: 3,
    href: "/map",
  },
  {
    title: "Assistant",
    description: "Answers grounded only in our datasets, with citations and confidence.",
    phase: 4,
    href: "/chat",
  },
  {
    title: "Agents",
    description: "Autonomous discovery and analysis, reviewed before publication.",
    phase: 5,
  },
];
