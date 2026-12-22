import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

function BaseSvg({ children, className = "w-4 h-4", ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...props}
    >
      {children}
    </svg>
  );
}

export function SearchIcon(props: IconProps) {
  return (
    <BaseSvg {...props}>
      <circle cx="8.75" cy="8.75" r="5.25" />
      <path d="M12.75 12.75L16.5 16.5" />
    </BaseSvg>
  );
}

export function PlusIcon(props: IconProps) {
  return (
    <BaseSvg {...props}>
      <path d="M10 4.25V15.75" />
      <path d="M4.25 10H15.75" />
    </BaseSvg>
  );
}

export function PinIcon({
  filled = false,
  ...props
}: IconProps & { filled?: boolean }) {
  return (
    <BaseSvg {...props}>
      <path
        d="M11.8 3.5L16.5 8.2L14.2 10.5L12.6 9.8L9.4 13L10 15.2L8.7 16.5L5.8 13.6L3.2 16.2L3.8 13.6L6.4 11L3.5 8.1L4.8 6.8L7 7.4L10.2 4.2L9.5 2.6L11.8 3.5Z"
        fill={filled ? "currentColor" : "none"}
      />
    </BaseSvg>
  );
}

export function CopyIcon(props: IconProps) {
  return (
    <BaseSvg {...props}>
      <rect x="7" y="7" width="9.5" height="9.5" rx="1.75" />
      <path d="M4.5 13H4.25C3.56 13 3 12.44 3 11.75V4.75C3 4.06 3.56 3.5 4.25 3.5H11.25C11.94 3.5 12.5 4.06 12.5 4.75V5" />
    </BaseSvg>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <BaseSvg {...props}>
      <path d="M4 10.5L8 14.5L16 6" />
    </BaseSvg>
  );
}

export function ExternalIcon(props: IconProps) {
  return (
    <BaseSvg {...props}>
      <path d="M11 3.75H16.25V9" />
      <path d="M16 4L9.25 10.75" />
      <path d="M15.25 11.75V15C15.25 15.69 14.69 16.25 14 16.25H5C4.31 16.25 3.75 15.69 3.75 15V6C3.75 5.31 4.31 4.75 5 4.75H8.25" />
    </BaseSvg>
  );
}

export function PulseIcon(props: IconProps) {
  return (
    <BaseSvg {...props}>
      <path d="M2.75 10H6L8.1 5.25L11.6 14.75L13.8 10H17.25" />
    </BaseSvg>
  );
}

export function EditIcon(props: IconProps) {
  return (
    <BaseSvg {...props}>
      <path d="M13.6 3.6L16.4 6.4L7.1 15.7L3.5 16.5L4.3 12.9L13.6 3.6Z" />
    </BaseSvg>
  );
}

export function TrashIcon(props: IconProps) {
  return (
    <BaseSvg {...props}>
      <path d="M4 5.75H16" />
      <path d="M7.5 5.75V4.25C7.5 3.84 7.84 3.5 8.25 3.5H11.75C12.16 3.5 12.5 3.84 12.5 4.25V5.75" />
      <path d="M5.5 5.75L6.2 15.5C6.25 16.06 6.72 16.5 7.28 16.5H12.72C13.28 16.5 13.75 16.06 13.8 15.5L14.5 5.75" />
    </BaseSvg>
  );
}

export function DownloadIcon(props: IconProps) {
  return (
    <BaseSvg {...props}>
      <path d="M10 3.5V12.75" />
      <path d="M6.5 9.5L10 13L13.5 9.5" />
      <path d="M4 16H16" />
    </BaseSvg>
  );
}

export function UploadIcon(props: IconProps) {
  return (
    <BaseSvg {...props}>
      <path d="M10 13V3.75" />
      <path d="M6.5 7.25L10 3.75L13.5 7.25" />
      <path d="M4 16H16" />
    </BaseSvg>
  );
}

export function LockIcon(props: IconProps) {
  return (
    <BaseSvg {...props}>
      <rect x="4.5" y="9" width="11" height="7.5" rx="1.75" />
      <path d="M6.75 9V6.5C6.75 4.7 8.2 3.25 10 3.25C11.8 3.25 13.25 4.7 13.25 6.5V9" />
    </BaseSvg>
  );
}

export function CloseIcon(props: IconProps) {
  return (
    <BaseSvg {...props}>
      <path d="M5 5L15 15" />
      <path d="M15 5L5 15" />
    </BaseSvg>
  );
}

export function LogoutIcon(props: IconProps) {
  return (
    <BaseSvg {...props}>
      <path d="M12.5 6.5L16 10L12.5 13.5" />
      <path d="M16 10H7.5" />
      <path d="M8.5 3.75H5C4.31 3.75 3.75 4.31 3.75 5V15C3.75 15.69 4.31 16.25 5 16.25H8.5" />
    </BaseSvg>
  );
}

export function StackIcon(props: IconProps) {
  return (
    <BaseSvg {...props}>
      <path d="M3.75 12.75L10 16.25L16.25 12.75" />
      <path d="M3.75 9L10 12.5L16.25 9" />
      <path d="M10 3.75L16.25 7.25L10 10.75L3.75 7.25L10 3.75Z" />
    </BaseSvg>
  );
}

export function NextArrowIcon(props: IconProps) {
  return (
    <BaseSvg {...props}>
      <path d="M3.75 10H12" />
      <path d="M8 5.75L12.25 10L8 14.25" />
      <path d="M16.25 5.75V14.25" />
    </BaseSvg>
  );
}

export function PrinterIcon(props: IconProps) {
  return (
    <BaseSvg {...props}>
      <path d="M5.5 7V3.75H14.5V7" />
      <rect x="3.5" y="7" width="13" height="6.5" rx="1.5" />
      <rect x="6" y="11.5" width="8" height="4.75" rx="1" fill="currentColor" fillOpacity="0.12" />
      <path d="M6 13.5H14" />
    </BaseSvg>
  );
}

export function SettingsIcon(props: IconProps) {
  return (
    <BaseSvg {...props}>
      <circle cx="10" cy="10" r="2.75" />
      <path d="M10 3.25V5M10 15V16.75M3.25 10H5M15 10H16.75M5.23 5.23L6.47 6.47M13.53 13.53L14.77 14.77M14.77 5.23L13.53 6.47M6.47 13.53L5.23 14.77" />
    </BaseSvg>
  );
}

export function ArrowLeftIcon(props: IconProps) {
  return (
    <BaseSvg {...props}>
      <path d="M15.75 10H4.25" />
      <path d="M9.25 5L4.25 10L9.25 15" />
    </BaseSvg>
  );
}

export function DuplicateIcon(props: IconProps) {
  return (
    <BaseSvg {...props}>
      <rect x="7" y="7" width="9.5" height="9.5" rx="1.5" />
      <path d="M13 4.25H5.25C4.42 4.25 3.75 4.92 3.75 5.75V13.5" />
    </BaseSvg>
  );
}

export function ChevronUpIcon(props: IconProps) {
  return (
    <BaseSvg {...props}>
      <path d="M5.5 12.25L10 7.75L14.5 12.25" />
    </BaseSvg>
  );
}

export function ChevronDownIcon(props: IconProps) {
  return (
    <BaseSvg {...props}>
      <path d="M5.5 7.75L10 12.25L14.5 7.75" />
    </BaseSvg>
  );
}
