// Colors and fonts taken from the "Recipe app page mockups" design canvas.
export const colors = {
  bg: '#F7F6F2',
  surface: '#FFFFFF',
  border: '#E3E2DC',
  borderStrong: '#DAD8D0',
  text: '#1A1C1B',
  textMuted: '#5C625E',
  textSoft: '#3D423F',
  primary: '#2F6B4F',
  primaryDark: '#1F4A36',
  primaryTint: '#E6EFE9',
  hover: '#F1F0EB',
  placeholder: '#ECE9E1',
  tagBg: '#FBEBD8',
  tagText: '#7A400B',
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
