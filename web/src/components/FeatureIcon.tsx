import { ClockIcon, DatabaseIcon, FileTextIcon, NetworkIcon, ScaleIcon, SearchIcon, ShieldCheckIcon, TerminalIcon } from 'lucide-react';
import type { FeatureIcon as Name } from '@/content';

const ICONS = {
  graph: NetworkIcon,
  scale: ScaleIcon,
  clock: ClockIcon,
  file: FileTextIcon,
  search: SearchIcon,
  terminal: TerminalIcon,
  shield: ShieldCheckIcon,
  database: DatabaseIcon,
} satisfies Record<Name, typeof NetworkIcon>;

export function FeatureIcon({ name, className }: { name: Name; className?: string }) {
  const Icon = ICONS[name];
  return <Icon className={className} aria-hidden="true" />;
}
