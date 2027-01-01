export type NavSectionId = 'home' | 'solar' | 'galaxy' | 'ml-lab';

export interface NavSectionItem {
  id: NavSectionId;
  label: string;
  subtitle: string;
}

// Single source of truth for OrbitalGuard top-corner navigation.
// Add new sections here in one line to surface them in the menu.
export const NAV_SECTIONS: NavSectionItem[] = [
  { id: 'home', label: 'Home', subtitle: 'Earth-to-Space Launch Intro' },
  { id: 'solar', label: 'Solar System', subtitle: 'Live 3D Cockpit View' },
  { id: 'galaxy', label: 'Galaxy View', subtitle: 'Milky Way & NASA Exoplanets' },
  { id: 'ml-lab', label: 'ML Agent Lab', subtitle: 'Dataset Upload, Train & Test' },
];
