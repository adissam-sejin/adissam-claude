/** 픽셀 아이콘 (9x9 격자, 시안과 동일) */
type P = { size?: number; color?: string; accent?: string };

function Px({ size = 18, children }: { size?: number; children: React.ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 9 9" aria-hidden="true" shapeRendering="crispEdges">
      {children}
    </svg>
  );
}

export const IcChat = ({ size, color = "currentColor", accent }: P) => (
  <Px size={size}>
    <path fill={color} d="M1 1h7v5H4L2 8V6H1z" />
    {accent && <path fill={accent} d="M2 3h1v1H2zM4 3h1v1H4zM6 3h1v1H6z" />}
  </Px>
);
export const IcList = ({ size, color = "currentColor", accent = "transparent" }: P) => (
  <Px size={size}>
    <path fill={color} d="M2 1h5v7H2z" />
    <path fill={accent} d="M3 3h3v1H3zM3 5h3v1H3z" />
  </Px>
);
export const IcCrown = ({ size, color = "currentColor" }: P) => (
  <Px size={size}>
    <path fill={color} d="M1 2h1v1h1V2h1v1h1V2h1v1h1V2h1v5H1z" />
  </Px>
);
export const IcUsers = ({ size, color = "currentColor" }: P) => (
  <Px size={size}>
    <path fill={color} d="M2 1h2v2H2zM1 4h4v3H1zM6 2h2v2H6zM5 5h3v2H5z" />
  </Px>
);
export const IcGear = ({ size, color = "currentColor" }: P) => (
  <Px size={size}>
    <path fill={color} d="M4 0h1v1h1v1h1v1h1v3H7v1H6v1H5v1H4V8H3V7H2V6H1V3h1V2h1V1h1zM4 3v3h1V3z" />
  </Px>
);
export const IcSend = ({ size, color = "currentColor" }: P) => (
  <Px size={size}>
    <path fill={color} d="M1 1h1v1h1v1h1v1h1v1H4v1H3v1H2v1H1V6h1V5h2V4H2V3H1zM5 4h3v1H5z" />
  </Px>
);
export const IcPlus = ({ size, color = "currentColor" }: P) => (
  <Px size={size}>
    <path fill={color} d="M4 1h1v3h3v1H5v3H4V5H1V4h3z" />
  </Px>
);
export const IcBack = ({ size, color = "currentColor" }: P) => (
  <Px size={size}>
    <path fill={color} d="M5 1h1v1H5v1H4v1H3v1h1v1h1v1h1v1H5V7H4V6H3V5H2V4h1V3h1V2h1z" />
  </Px>
);
export const IcRocket = ({ size, color = "currentColor", accent = "#E1251A" }: P) => (
  <Px size={size}>
    <path fill={color} d="M4 0h1v1h1v4h1v2H6V6H3v1H2V5h1V1h1z" />
    <path fill={accent} d="M4 2h1v1H4zM3 7h3v1H3z" />
  </Px>
);
export const IcLink = ({ size, color = "currentColor" }: P) => (
  <Px size={size}>
    <path fill={color} d="M1 3h3v1H2v1h2v1H1zM5 3h3v3H5V5h2V4H5zM3 4h3v1H3z" />
  </Px>
);
export const IcCheck = ({ size, color = "currentColor" }: P) => (
  <Px size={size}>
    <path fill={color} d="M7 2h1v1H7v1H6v1H5v1H4v1H3V6H2V5H1V4h1v1h1v1h1V5h1V4h1V3h1z" />
  </Px>
);
export const IcClose = ({ size, color = "currentColor" }: P) => (
  <Px size={size}>
    <path fill={color} d="M1 1h1v1h1v1h1v1h1V3h1V2h1V1h1v1H7v1H6v1H5v1h1v1h1v1h1v1H7V7H6V6H5V5H4v1H3v1H2v1H1V7h1V6h1V5h1V4H3V3H2V2H1z" />
  </Px>
);
