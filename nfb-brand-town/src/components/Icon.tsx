// 선으로 그린 작은 그림 글자. 글자 색과 크기를 그대로 따른다.
const PATHS = {
  sun: ['M12 8a4 4 0 100 8 4 4 0 000-8z', 'M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4'],
  home: ['M3 11l9-8 9 8', 'M5 10v10h14V10', 'M10 20v-6h4v6'],
  map: ['M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2z', 'M9 4v14M15 6v14'],
  tool: ['M4 6h8M16 6h4M4 12h2M10 12h10M4 18h8M16 18h4', 'M14 4a2 2 0 100 4 2 2 0 000-4zM8 10a2 2 0 100 4 2 2 0 000-4zM14 16a2 2 0 100 4 2 2 0 000-4z'],
  camera: ['M4 8h3l2-3h6l2 3h3v11H4z', 'M12 9.5a3.5 3.5 0 100 7 3.5 3.5 0 000-7z'],
  sparkle: ['M11 3l1.9 5.1L18 10l-5.1 1.9L11 17l-1.9-5.1L4 10l5.1-1.9z', 'M19 15v5M16.5 17.5h5'],
  roller: ['M5 4h12a1 1 0 011 1v3a1 1 0 01-1 1H5a1 1 0 01-1-1V5a1 1 0 011-1z', 'M18 6.5h2v5h-8v3', 'M10.5 14.5h3v6h-3z'],
  bag: ['M5 8h14l-1 12H6z', 'M9 8V6a3 3 0 016 0v2'],
  box: ['M3 8l9-4 9 4v8l-9 4-9-4z', 'M3 8l9 4 9-4M12 12v8'],
  plus: ['M12 5v14M5 12h14'],
  chevron: ['M9 6l6 6-6 6'],
  back: ['M15 6l-6 6 6 6'],
  pencil: ['M4 20l1-4L16 5l3 3L8 19z', 'M14 7l3 3'],
  share: ['M6 9.5a2.5 2.5 0 100 5 2.5 2.5 0 000-5zM17 3.5a2.5 2.5 0 100 5 2.5 2.5 0 000-5zM17 15.5a2.5 2.5 0 100 5 2.5 2.5 0 000-5z', 'M8.2 10.8l6.6-3.6M8.2 13.2l6.6 3.6'],
  phone: ['M9 3h6a2 2 0 012 2v14a2 2 0 01-2 2H9a2 2 0 01-2-2V5a2 2 0 012-2z', 'M11 17.5h2'],
  logout: ['M10 4H5v16h5', 'M14 8l4 4-4 4M18 12H9'],
  play: ['M8 5l11 7-11 7z'],
  cap: ['M2 9l10-5 10 5-10 5z', 'M6 11.5V16c3 2.5 9 2.5 12 0v-4.5'],
  star: ['M12 3l2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 16.9l-5.4 2.9 1.1-6.1-4.5-4.3 6.1-.8z'],
  layers: ['M12 3l9 5-9 5-9-5z', 'M3 13l9 5 9-5'],
  close: ['M6 6l12 12M18 6L6 18'],
  external: ['M14 4h6v6M20 4l-9 9', 'M18 14v6H4V6h6'],
  calendar: ['M6 5h12a2 2 0 012 2v11a2 2 0 01-2 2H6a2 2 0 01-2-2V7a2 2 0 012-2z', 'M4 10h16M8 3v4M16 3v4'],
  help: ['M12 3a9 9 0 100 18 9 9 0 000-18z', 'M9.5 9.5a2.5 2.5 0 114 2c-.9.6-1.5 1.2-1.5 2.3', 'M12 17h.01'],
  undo: ['M4 8h10a5 5 0 010 10H8', 'M8 4L4 8l4 4'],
  check: ['M5 12l5 5 9-10'],
  book: ['M5 4h11a3 3 0 013 3v13H8a3 3 0 01-3-3z', 'M5 17a3 3 0 013-3h11'],
  target: ['M12 4a8 8 0 100 16 8 8 0 000-16z', 'M12 9a3 3 0 100 6 3 3 0 000-6z'],
  heart: ['M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z'],
} as const

export type IconName = keyof typeof PATHS

export function Icon({ name, size = 24, fill }: { name: IconName; size?: number; fill?: boolean }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill={fill ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false">
      {PATHS[name].map((d) => <path key={d} d={d} />)}
    </svg>
  )
}
