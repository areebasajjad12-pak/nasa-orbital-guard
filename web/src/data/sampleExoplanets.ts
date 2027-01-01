// Curated sample table of well-known confirmed exoplanets modeled after
// published NASA Exoplanet Archive parameters (for in-browser ML exploration).
export interface SampleExoplanetRow {
  pl_name: string;
  hostname: string;
  discoverymethod: string;
  disc_year: number;
  pl_orbper_days: number;
  pl_rade_earth: number;
  pl_bmasse_earth: number;
  pl_eqt_k: number;
  sy_dist_ly: number;
  st_teff_k: number;
  planet_type: string;
  habitable_zone: 'Yes' | 'No';
}

export const SAMPLE_EXOPLANET_ROWS: SampleExoplanetRow[] = [
  { pl_name: 'Proxima Cen b', hostname: 'Proxima Centauri', discoverymethod: 'Radial Velocity', disc_year: 2016, pl_orbper_days: 11.186, pl_rade_earth: 1.07, pl_bmasse_earth: 1.07, pl_eqt_k: 234, sy_dist_ly: 4.24, st_teff_k: 3042, planet_type: 'Terrestrial', habitable_zone: 'Yes' },
  { pl_name: 'TRAPPIST-1 b', hostname: 'TRAPPIST-1', discoverymethod: 'Transit', disc_year: 2016, pl_orbper_days: 1.511, pl_rade_earth: 1.116, pl_bmasse_earth: 1.374, pl_eqt_k: 400, sy_dist_ly: 40.66, st_teff_k: 2566, planet_type: 'Terrestrial', habitable_zone: 'No' },
  { pl_name: 'TRAPPIST-1 c', hostname: 'TRAPPIST-1', discoverymethod: 'Transit', disc_year: 2016, pl_orbper_days: 2.422, pl_rade_earth: 1.097, pl_bmasse_earth: 1.308, pl_eqt_k: 342, sy_dist_ly: 40.66, st_teff_k: 2566, planet_type: 'Terrestrial', habitable_zone: 'No' },
  { pl_name: 'TRAPPIST-1 d', hostname: 'TRAPPIST-1', discoverymethod: 'Transit', disc_year: 2016, pl_orbper_days: 4.05, pl_rade_earth: 0.788, pl_bmasse_earth: 0.388, pl_eqt_k: 288, sy_dist_ly: 40.66, st_teff_k: 2566, planet_type: 'Terrestrial', habitable_zone: 'Yes' },
  { pl_name: 'TRAPPIST-1 e', hostname: 'TRAPPIST-1', discoverymethod: 'Transit', disc_year: 2017, pl_orbper_days: 6.101, pl_rade_earth: 0.92, pl_bmasse_earth: 0.692, pl_eqt_k: 251, sy_dist_ly: 40.66, st_teff_k: 2566, planet_type: 'Terrestrial', habitable_zone: 'Yes' },
  { pl_name: 'TRAPPIST-1 f', hostname: 'TRAPPIST-1', discoverymethod: 'Transit', disc_year: 2017, pl_orbper_days: 9.208, pl_rade_earth: 1.045, pl_bmasse_earth: 1.039, pl_eqt_k: 219, sy_dist_ly: 40.66, st_teff_k: 2566, planet_type: 'Terrestrial', habitable_zone: 'Yes' },
  { pl_name: 'TRAPPIST-1 g', hostname: 'TRAPPIST-1', discoverymethod: 'Transit', disc_year: 2017, pl_orbper_days: 12.353, pl_rade_earth: 1.129, pl_bmasse_earth: 1.321, pl_eqt_k: 199, sy_dist_ly: 40.66, st_teff_k: 2566, planet_type: 'Terrestrial', habitable_zone: 'Yes' },
  { pl_name: 'TRAPPIST-1 h', hostname: 'TRAPPIST-1', discoverymethod: 'Transit', disc_year: 2017, pl_orbper_days: 18.767, pl_rade_earth: 0.755, pl_bmasse_earth: 0.326, pl_eqt_k: 173, sy_dist_ly: 40.66, st_teff_k: 2566, planet_type: 'Terrestrial', habitable_zone: 'No' },
  { pl_name: 'Kepler-186 f', hostname: 'Kepler-186', discoverymethod: 'Transit', disc_year: 2014, pl_orbper_days: 129.944, pl_rade_earth: 1.17, pl_bmasse_earth: 1.44, pl_eqt_k: 188, sy_dist_ly: 582, st_teff_k: 3755, planet_type: 'Terrestrial', habitable_zone: 'Yes' },
  { pl_name: 'Kepler-452 b', hostname: 'Kepler-452', discoverymethod: 'Transit', disc_year: 2015, pl_orbper_days: 384.843, pl_rade_earth: 1.63, pl_bmasse_earth: 3.29, pl_eqt_k: 265, sy_dist_ly: 1799, st_teff_k: 5757, planet_type: 'Super-Earth', habitable_zone: 'Yes' },
  { pl_name: 'Kepler-442 b', hostname: 'Kepler-442', discoverymethod: 'Transit', disc_year: 2015, pl_orbper_days: 112.305, pl_rade_earth: 1.34, pl_bmasse_earth: 2.36, pl_eqt_k: 233, sy_dist_ly: 1206, st_teff_k: 4402, planet_type: 'Super-Earth', habitable_zone: 'Yes' },
  { pl_name: 'Kepler-62 f', hostname: 'Kepler-62', discoverymethod: 'Transit', disc_year: 2013, pl_orbper_days: 267.291, pl_rade_earth: 1.41, pl_bmasse_earth: 2.8, pl_eqt_k: 208, sy_dist_ly: 981, st_teff_k: 4925, planet_type: 'Super-Earth', habitable_zone: 'Yes' },
  { pl_name: 'Kepler-62 e', hostname: 'Kepler-62', discoverymethod: 'Transit', disc_year: 2013, pl_orbper_days: 122.387, pl_rade_earth: 1.61, pl_bmasse_earth: 4.5, pl_eqt_k: 270, sy_dist_ly: 981, st_teff_k: 4925, planet_type: 'Super-Earth', habitable_zone: 'Yes' },
  { pl_name: 'Kepler-22 b', hostname: 'Kepler-22', discoverymethod: 'Transit', disc_year: 2011, pl_orbper_days: 289.862, pl_rade_earth: 2.38, pl_bmasse_earth: 9.1, pl_eqt_k: 262, sy_dist_ly: 635, st_teff_k: 5518, planet_type: 'Sub-Neptune', habitable_zone: 'Yes' },
  { pl_name: 'K2-18 b', hostname: 'K2-18', discoverymethod: 'Transit', disc_year: 2015, pl_orbper_days: 32.94, pl_rade_earth: 2.61, pl_bmasse_earth: 8.63, pl_eqt_k: 255, sy_dist_ly: 124, st_teff_k: 3457, planet_type: 'Sub-Neptune', habitable_zone: 'Yes' },
  { pl_name: 'TOI-700 d', hostname: 'TOI-700', discoverymethod: 'Transit', disc_year: 2020, pl_orbper_days: 37.424, pl_rade_earth: 1.19, pl_bmasse_earth: 1.72, pl_eqt_k: 269, sy_dist_ly: 101.4, st_teff_k: 3480, planet_type: 'Terrestrial', habitable_zone: 'Yes' },
  { pl_name: 'TOI-700 e', hostname: 'TOI-700', discoverymethod: 'Transit', disc_year: 2023, pl_orbper_days: 27.81, pl_rade_earth: 0.95, pl_bmasse_earth: 0.82, pl_eqt_k: 295, sy_dist_ly: 101.4, st_teff_k: 3480, planet_type: 'Terrestrial', habitable_zone: 'Yes' },
  { pl_name: 'LHS 1140 b', hostname: 'LHS 1140', discoverymethod: 'Transit', disc_year: 2017, pl_orbper_days: 24.737, pl_rade_earth: 1.73, pl_bmasse_earth: 5.6, pl_eqt_k: 226, sy_dist_ly: 48.9, st_teff_k: 3216, planet_type: 'Super-Earth', habitable_zone: 'Yes' },
  { pl_name: 'Ross 128 b', hostname: 'Ross 128', discoverymethod: 'Radial Velocity', disc_year: 2017, pl_orbper_days: 9.866, pl_rade_earth: 1.11, pl_bmasse_earth: 1.4, pl_eqt_k: 280, sy_dist_ly: 11.0, st_teff_k: 3192, planet_type: 'Terrestrial', habitable_zone: 'Yes' },
  { pl_name: 'Teegarden b', hostname: 'Teegarden', discoverymethod: 'Radial Velocity', disc_year: 2019, pl_orbper_days: 4.91, pl_rade_earth: 1.02, pl_bmasse_earth: 1.05, pl_eqt_k: 264, sy_dist_ly: 12.5, st_teff_k: 2904, planet_type: 'Terrestrial', habitable_zone: 'Yes' },
  { pl_name: 'GJ 667 C c', hostname: 'GJ 667 C', discoverymethod: 'Radial Velocity', disc_year: 2011, pl_orbper_days: 28.14, pl_rade_earth: 1.54, pl_bmasse_earth: 3.8, pl_eqt_k: 277, sy_dist_ly: 23.6, st_teff_k: 3350, planet_type: 'Super-Earth', habitable_zone: 'Yes' },
  { pl_name: 'Tau Ceti e', hostname: 'Tau Ceti', discoverymethod: 'Radial Velocity', disc_year: 2017, pl_orbper_days: 162.87, pl_rade_earth: 1.81, pl_bmasse_earth: 3.93, pl_eqt_k: 267, sy_dist_ly: 11.9, st_teff_k: 5344, planet_type: 'Super-Earth', habitable_zone: 'Yes' },
  { pl_name: '55 Cnc e', hostname: '55 Cancri', discoverymethod: 'Radial Velocity', disc_year: 2004, pl_orbper_days: 0.737, pl_rade_earth: 1.875, pl_bmasse_earth: 7.99, pl_eqt_k: 1958, sy_dist_ly: 41.0, st_teff_k: 5196, planet_type: 'Super-Earth', habitable_zone: 'No' },
  { pl_name: 'Kepler-10 b', hostname: 'Kepler-10', discoverymethod: 'Transit', disc_year: 2011, pl_orbper_days: 0.837, pl_rade_earth: 1.47, pl_bmasse_earth: 3.26, pl_eqt_k: 2130, sy_dist_ly: 608, st_teff_k: 5708, planet_type: 'Super-Earth', habitable_zone: 'No' },
  { pl_name: 'CoRoT-7 b', hostname: 'CoRoT-7', discoverymethod: 'Transit', disc_year: 2009, pl_orbper_days: 0.854, pl_rade_earth: 1.58, pl_bmasse_earth: 4.73, pl_eqt_k: 1810, sy_dist_ly: 523, st_teff_k: 5275, planet_type: 'Super-Earth', habitable_zone: 'No' },
  { pl_name: 'GJ 1214 b', hostname: 'GJ 1214', discoverymethod: 'Transit', disc_year: 2009, pl_orbper_days: 1.58, pl_rade_earth: 2.74, pl_bmasse_earth: 8.17, pl_eqt_k: 596, sy_dist_ly: 47.8, st_teff_k: 3026, planet_type: 'Sub-Neptune', habitable_zone: 'No' },
  { pl_name: 'TOI-849 b', hostname: 'TOI-849', discoverymethod: 'Transit', disc_year: 2020, pl_orbper_days: 0.766, pl_rade_earth: 3.44, pl_bmasse_earth: 39.1, pl_eqt_k: 1800, sy_dist_ly: 735, st_teff_k: 5329, planet_type: 'Sub-Neptune', habitable_zone: 'No' },
  { pl_name: 'HAT-P-11 b', hostname: 'HAT-P-11', discoverymethod: 'Transit', disc_year: 2009, pl_orbper_days: 4.888, pl_rade_earth: 4.36, pl_bmasse_earth: 23.4, pl_eqt_k: 878, sy_dist_ly: 123, st_teff_k: 4780, planet_type: 'Neptune-like', habitable_zone: 'No' },
  { pl_name: 'GJ 436 b', hostname: 'GJ 436', discoverymethod: 'Radial Velocity', disc_year: 2004, pl_orbper_days: 2.644, pl_rade_earth: 4.17, pl_bmasse_earth: 21.4, pl_eqt_k: 649, sy_dist_ly: 31.8, st_teff_k: 3479, planet_type: 'Neptune-like', habitable_zone: 'No' },
  { pl_name: 'Kepler-11 f', hostname: 'Kepler-11', discoverymethod: 'Transit', disc_year: 2011, pl_orbper_days: 46.689, pl_rade_earth: 2.49, pl_bmasse_earth: 2.0, pl_eqt_k: 544, sy_dist_ly: 2140, st_teff_k: 5663, planet_type: 'Sub-Neptune', habitable_zone: 'No' },
  { pl_name: 'Kepler-11 e', hostname: 'Kepler-11', discoverymethod: 'Transit', disc_year: 2011, pl_orbper_days: 31.999, pl_rade_earth: 4.19, pl_bmasse_earth: 8.0, pl_eqt_k: 617, sy_dist_ly: 2140, st_teff_k: 5663, planet_type: 'Sub-Neptune', habitable_zone: 'No' },
  { pl_name: 'HD 189733 b', hostname: 'HD 189733', discoverymethod: 'Transit', disc_year: 2005, pl_orbper_days: 2.219, pl_rade_earth: 12.76, pl_bmasse_earth: 362.0, pl_eqt_k: 1201, sy_dist_ly: 64.5, st_teff_k: 5052, planet_type: 'Gas Giant', habitable_zone: 'No' },
  { pl_name: 'HD 209458 b', hostname: 'HD 209458', discoverymethod: 'Transit', disc_year: 1999, pl_orbper_days: 3.525, pl_rade_earth: 15.13, pl_bmasse_earth: 218.0, pl_eqt_k: 1450, sy_dist_ly: 159, st_teff_k: 6091, planet_type: 'Gas Giant', habitable_zone: 'No' },
  { pl_name: '51 Peg b', hostname: '51 Pegasi', discoverymethod: 'Radial Velocity', disc_year: 1995, pl_orbper_days: 4.231, pl_rade_earth: 14.0, pl_bmasse_earth: 146.0, pl_eqt_k: 1284, sy_dist_ly: 50.9, st_teff_k: 5793, planet_type: 'Gas Giant', habitable_zone: 'No' },
  { pl_name: 'WASP-12 b', hostname: 'WASP-12', discoverymethod: 'Transit', disc_year: 2008, pl_orbper_days: 1.091, pl_rade_earth: 21.3, pl_bmasse_earth: 467.0, pl_eqt_k: 2580, sy_dist_ly: 1410, st_teff_k: 6300, planet_type: 'Gas Giant', habitable_zone: 'No' },
  { pl_name: 'WASP-39 b', hostname: 'WASP-39', discoverymethod: 'Transit', disc_year: 2011, pl_orbper_days: 4.055, pl_rade_earth: 14.2, pl_bmasse_earth: 89.0, pl_eqt_k: 1116, sy_dist_ly: 700, st_teff_k: 5400, planet_type: 'Gas Giant', habitable_zone: 'No' },
  { pl_name: 'WASP-121 b', hostname: 'WASP-121', discoverymethod: 'Transit', disc_year: 2015, pl_orbper_days: 1.275, pl_rade_earth: 20.9, pl_bmasse_earth: 376.0, pl_eqt_k: 2358, sy_dist_ly: 858, st_teff_k: 6460, planet_type: 'Gas Giant', habitable_zone: 'No' },
  { pl_name: 'KELT-9 b', hostname: 'KELT-9', discoverymethod: 'Transit', disc_year: 2017, pl_orbper_days: 1.481, pl_rade_earth: 21.2, pl_bmasse_earth: 915.0, pl_eqt_k: 4050, sy_dist_ly: 670, st_teff_k: 10170, planet_type: 'Gas Giant', habitable_zone: 'No' },
  { pl_name: 'Kepler-16 b', hostname: 'Kepler-16', discoverymethod: 'Transit', disc_year: 2011, pl_orbper_days: 228.776, pl_rade_earth: 8.45, pl_bmasse_earth: 105.8, pl_eqt_k: 188, sy_dist_ly: 245, st_teff_k: 4450, planet_type: 'Gas Giant', habitable_zone: 'No' },
  { pl_name: 'Jupiter Analog (HR 8799 e)', hostname: 'HR 8799', discoverymethod: 'Imaging', disc_year: 2010, pl_orbper_days: 16425.0, pl_rade_earth: 13.1, pl_bmasse_earth: 2860.0, pl_eqt_k: 1150, sy_dist_ly: 133, st_teff_k: 7430, planet_type: 'Gas Giant', habitable_zone: 'No' },
  { pl_name: 'Beta Pic b', hostname: 'Beta Pictoris', discoverymethod: 'Imaging', disc_year: 2008, pl_orbper_days: 7890.0, pl_rade_earth: 16.4, pl_bmasse_earth: 3500.0, pl_eqt_k: 1724, sy_dist_ly: 63.4, st_teff_k: 8052, planet_type: 'Gas Giant', habitable_zone: 'No' },
  { pl_name: 'GJ 357 d', hostname: 'GJ 357', discoverymethod: 'Radial Velocity', disc_year: 2019, pl_orbper_days: 55.661, pl_rade_earth: 2.34, pl_bmasse_earth: 6.1, pl_eqt_k: 219, sy_dist_ly: 30.8, st_teff_k: 3505, planet_type: 'Super-Earth', habitable_zone: 'Yes' },
  { pl_name: 'LP 890-9 c', hostname: 'LP 890-9', discoverymethod: 'Transit', disc_year: 2022, pl_orbper_days: 8.458, pl_rade_earth: 1.367, pl_bmasse_earth: 2.5, pl_eqt_k: 272, sy_dist_ly: 105.7, st_teff_k: 2850, planet_type: 'Super-Earth', habitable_zone: 'Yes' },
  { pl_name: 'TOI-1452 b', hostname: 'TOI-1452', discoverymethod: 'Transit', disc_year: 2022, pl_orbper_days: 11.062, pl_rade_earth: 1.672, pl_bmasse_earth: 4.82, pl_eqt_k: 326, sy_dist_ly: 100.0, st_teff_k: 3185, planet_type: 'Super-Earth', habitable_zone: 'Yes' },
  { pl_name: 'TOI-2109 b', hostname: 'TOI-2109', discoverymethod: 'Transit', disc_year: 2021, pl_orbper_days: 0.672, pl_rade_earth: 15.1, pl_bmasse_earth: 1595.0, pl_eqt_k: 3631, sy_dist_ly: 874, st_teff_k: 6530, planet_type: 'Gas Giant', habitable_zone: 'No' },
  { pl_name: 'Gliese 12 b', hostname: 'Gliese 12', discoverymethod: 'Transit', disc_year: 2024, pl_orbper_days: 12.761, pl_rade_earth: 0.958, pl_bmasse_earth: 0.88, pl_eqt_k: 315, sy_dist_ly: 39.7, st_teff_k: 3296, planet_type: 'Terrestrial', habitable_zone: 'Yes' },
  { pl_name: 'K2-141 b', hostname: 'K2-141', discoverymethod: 'Transit', disc_year: 2018, pl_orbper_days: 0.28, pl_rade_earth: 1.51, pl_bmasse_earth: 4.97, pl_eqt_k: 2100, sy_dist_ly: 202, st_teff_k: 4599, planet_type: 'Super-Earth', habitable_zone: 'No' },
  { pl_name: 'GJ 367 b', hostname: 'GJ 367', discoverymethod: 'Transit', disc_year: 2021, pl_orbper_days: 0.322, pl_rade_earth: 0.699, pl_bmasse_earth: 0.633, pl_eqt_k: 1365, sy_dist_ly: 30.7, st_teff_k: 3522, planet_type: 'Terrestrial', habitable_zone: 'No' },
];
