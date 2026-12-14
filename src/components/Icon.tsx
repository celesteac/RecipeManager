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
  | 'heart'
  | 'check'
  | 'circle'
  | 'circleCheck'
  | 'send'
  | 'share'
  | 'printer'
  | 'copy'
  | 'grid'
  | 'table'
  | 'link'
  | 'camera'
  | 'file'
  | 'close'
  | 'edit'
  | 'trash'
  | 'up'
  | 'down'
  | 'grip'
  | 'megaphone'
  | 'image'
  | 'bug'
  | 'sliders'
  | 'bulb'
  | 'external'
  | 'back'
  | 'inbox'
  | 'list';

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
      {name === 'check' && <Path d="M5 12l5 5L20 7" {...stroke} />}
      {name === 'circle' && <Circle cx="12" cy="12" r="9" {...stroke} />}
      {name === 'circleCheck' && (
        <>
          <Circle cx="12" cy="12" r="9" {...stroke} fill={color} />
          <Path d="M8 12.5l2.7 2.7L16.2 9.5" {...stroke} stroke="#FFFDF7" strokeWidth={2.2} />
        </>
      )}
      {name === 'send' && <Path d="M4 12l16-8-6 16-3-7z" {...stroke} />}
      {name === 'share' && (
        <>
          <Path d="M12 3v12M7 8l5-5 5 5" {...stroke} />
          <Path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" {...stroke} />
        </>
      )}
      {name === 'printer' && (
        <>
          <Path d="M7 9V3h10v6" {...stroke} />
          <Path d="M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2" {...stroke} />
          <Path d="M7 14h10v7H7z" {...stroke} />
        </>
      )}
      {name === 'copy' && (
        <>
          <Path d="M9 9h11v11H9z" {...stroke} />
          <Path d="M5 15H4V4h11v1" {...stroke} />
        </>
      )}
      {name === 'grid' && <Path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" {...stroke} />}
      {name === 'table' && <Path d="M4 5h16v14H4zM4 10h16M4 15h16M10 5v14" {...stroke} />}
      {name === 'filters' && <Path d="M4 6h16M7 12h10M10 18h4" {...stroke} />}
      {name === 'link' && (
        <>
          <Path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1" {...stroke} />
          <Path d="M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1" {...stroke} />
        </>
      )}
      {name === 'camera' && (
        <>
          <Path d="M3 8a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" {...stroke} />
          <Circle cx="12" cy="13" r="3.5" {...stroke} />
        </>
      )}
      {name === 'file' && <Path d="M6 3h9l4 4v14H6z" {...stroke} />}
      {name === 'close' && <Path d="M6 6l12 12M18 6L6 18" {...stroke} />}
      {name === 'edit' && <Path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4" {...stroke} />}
      {name === 'trash' && <Path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" {...stroke} />}
      {name === 'up' && <Path d="M6 15l6-6 6 6" {...stroke} />}
      {name === 'down' && <Path d="M6 9l6 6 6-6" {...stroke} />}
      {name === 'megaphone' && (
        <>
          <Path d="M3 11l16-6v14L3 13z" {...stroke} />
          <Path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" {...stroke} />
        </>
      )}
      {name === 'image' && (
        <>
          <Path d="M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" {...stroke} />
          <Circle cx="9" cy="10" r="2" {...stroke} />
          <Path d="M21 16l-5-5-9 9" {...stroke} />
        </>
      )}
      {name === 'bug' && (
        <Path d="M12 6a4 4 0 0 1 4 4v6a4 4 0 0 1-8 0v-6a4 4 0 0 1 4-4zM12 20v-9M8 11H4M20 11h-4M8 16H5M19 16h-3M9 7L7 4M15 7l2-3" {...stroke} />
      )}
      {name === 'sliders' && (
        <>
          <Path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12" {...stroke} />
          <Circle cx="16" cy="6" r="2" {...stroke} />
          <Circle cx="10" cy="12" r="2" {...stroke} />
          <Circle cx="18" cy="18" r="2" {...stroke} />
        </>
      )}
      {name === 'bulb' && (
        <Path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.8.8 1 1.5 1 2.5h6c0-1 .2-1.7 1-2.5A6 6 0 0 0 12 3z" {...stroke} />
      )}
      {name === 'external' && <Path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" {...stroke} />}
      {name === 'inbox' && <Path d="M4 13l2-8h12l2 8v6H4zM4 13h5l1 2h4l1-2h5" {...stroke} />}
      {name === 'list' && <Path d="M4 6h16M4 12h16M4 18h10" {...stroke} />}
      {name === 'back' && <Path d="M15 5l-7 7 7 7" {...stroke} />}
      {name === 'grip' &&
        [6, 12, 18].flatMap((cy) =>
          [9, 15].map((cx) => <Circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="1.6" fill={color} />),
        )}
    </Svg>
  );
}
