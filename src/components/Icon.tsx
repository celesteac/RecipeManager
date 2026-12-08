import Svg, { Circle, Path } from 'react-native-svg';

// Stroke icons drawn from the mockups' inline SVGs.
export type IconName =
  | 'book'
  | 'chat'
  | 'friends'
  | 'profile'
  | 'settings'
  | 'plus'
  | 'search'
  | 'filters'
  | 'heart';

type Props = { name: IconName; size?: number; color?: string; filled?: boolean };

export function Icon({ name, size = 20, color = 'currentColor', filled }: Props) {
  const stroke = {
    stroke: color,
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: 'none',
  };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      {name === 'book' && (
        <>
          <Path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z" {...stroke} />
          <Path d="M5 17a3 3 0 0 1 3-3h11" {...stroke} />
        </>
      )}
      {name === 'heart' && (
        <Path
          d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"
          {...stroke}
          fill={filled ? color : 'none'}
        />
      )}
      {name === 'chat' && <Path d="M4 5h16v11H9l-5 4z" {...stroke} />}
      {name === 'friends' && (
        <>
          <Circle cx="9" cy="8" r="3" {...stroke} />
          <Path d="M3 20a6 6 0 0 1 12 0" {...stroke} />
          <Path d="M16 5a3 3 0 0 1 0 6M18 20a6 6 0 0 0-3-5" {...stroke} />
        </>
      )}
      {name === 'profile' && (
        <>
          <Circle cx="12" cy="8" r="4" {...stroke} />
          <Path d="M4 21a8 8 0 0 1 16 0" {...stroke} />
        </>
      )}
      {name === 'settings' && (
        <>
          <Circle cx="12" cy="12" r="3" {...stroke} />
          <Path
            d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"
            {...stroke}
          />
        </>
      )}
      {name === 'plus' && <Path d="M12 5v14M5 12h14" {...stroke} />}
      {name === 'search' && (
        <>
          <Circle cx="11" cy="11" r="7" {...stroke} />
          <Path d="M20 20l-4-4" {...stroke} />
        </>
      )}
      {name === 'filters' && <Path d="M4 6h16M7 12h10M10 18h4" {...stroke} />}
    </Svg>
  );
}
