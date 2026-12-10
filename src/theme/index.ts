// Happy Recipes palette: sage green on cream.
// Matches the logo: sage #8FA67E, dark sage #4F6142, cream #F7F1E3.
// Buttons use dark sage so cream text stays readable (6.6:1); the lighter
// sage is for accents and illustrations, not text.
export const colors = {
  bg: '#F7F1E3', // cream page background
  surface: '#FFFDF7', // warm white cards and panels
  border: '#E8E0CC',
  borderStrong: '#DCD2BA',
  text: '#1F2620',
  textMuted: '#5E665C',
  textSoft: '#3E463F',
  primary: '#4F6142', // dark sage (logo)
  primaryDark: '#3F4E35',
  primaryTint: '#E3EAD9',
  primaryTintHover: '#D5DFC8',
  sage: '#8FA67E', // sage (logo): recipe card bottoms
  onPrimaryMuted: '#DDE5D4', // secondary text on dark sage
  heart: '#B3261E', // favorite hearts
  danger: '#B3261E', // delete buttons (white text 6.5:1)
  dangerDark: '#8C1D17',
  dangerTint: '#FBE7E4', // light red buttons (red text 5.9:1)
  dangerTintHover: '#F6D5D0',
  hover: '#EFE8D6',
  placeholder: '#EAE2CD',
  tagBg: '#F3E6C6',
  tagText: '#6B4E16',
};

// Font family names as registered by useFonts() in src/app/_layout.tsx.
// On native, custom fonts pick their weight by family name, not fontWeight.
export const fonts = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
  headingSemibold: 'SpaceGrotesk_600SemiBold',
  headingBold: 'SpaceGrotesk_700Bold',
};

/** Screen width at which the web layout switches from bottom tabs to the left sidebar. */
export const WIDE_BREAKPOINT = 900;
