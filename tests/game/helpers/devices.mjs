// Device sizes (CSS px) for stage B3 (B plan v4 section 4): the 34 sizes of plans/website-v2 M3 row plus
// 568x320 (the narrowest landscape), 35 in all. Orientation by aspect ratio: width >= height is landscape.
// ASCII-only.
const S = (width, height, label) => ({ width, height, label });

export const DEVICES = [
  // phones, portrait
  S(320, 568, 'small phone'), S(360, 800, 'small android'), S(375, 667, 'iPhone SE'), S(375, 812, 'phone'),
  S(390, 844, 'phone'), S(402, 874, 'iPhone 17 / 17 Pro'), S(412, 915, 'Pixel, Galaxy'), S(420, 912, 'iPhone Air'),
  S(430, 932, 'phone'), S(440, 956, 'Pro Max'), S(466, 678, 'iPhone Duo closed'), S(344, 882, 'fold cover'),
  S(411, 900, 'Pixel Fold cover'), S(425, 949, 'Huawei Pura 80 Pro'), S(437, 944, 'Huawei Mate 70 Pro'),
  // foldables open
  S(791, 820, 'Pixel Fold open'), S(813, 747, 'Mate X6 open'), S(875, 971, 'Z Fold 7 open'),
  // landscape
  S(667, 375, 'landscape'), S(812, 375, 'landscape'), S(956, 440, 'landscape'), S(890, 626, 'Duo open'), S(626, 890, 'Duo open portrait'),
  // tablets
  S(507, 1133, 'iPad split'), S(744, 1133, 'iPad mini'), S(768, 1024, 'tablet'), S(820, 1180, 'iPad Air 11 / iPad'),
  S(834, 1210, 'iPad Pro 11'), S(1024, 1366, 'iPad Air 13'), S(1032, 1376, 'iPad Pro 13'),
  S(1133, 744, 'iPad mini landscape'), S(1180, 820, 'iPad landscape'), S(1210, 834, 'iPad Pro 11 landscape'), S(1376, 1032, 'iPad Pro 13 landscape'),
  // B plan section 4: added
  S(568, 320, 'narrowest landscape (B plan)'),
];

export const LANDSCAPE = DEVICES.filter((d) => d.width >= d.height);
export const PORTRAIT = DEVICES.filter((d) => d.width < d.height);

// B plan section 5 GT14: interaction subset.
export const INTERACTION = [S(568, 320), S(667, 375), S(812, 375), S(932, 430), S(1024, 768), S(1366, 1024)];
// B plan section 5 GT14 (v4): representative portrait sizes for the watch rotate checks.
export const PORTRAIT_REPRESENTATIVE = [S(375, 812), S(430, 932), S(768, 1024)];

// Concurrency for size loops (pages in parallel). Override with NAVAL_SIZE_CONCURRENCY.
export const SIZE_CONCURRENCY = Number(process.env.NAVAL_SIZE_CONCURRENCY) || 6;
