import type { ComponentProps } from 'react'

export function VibeKingMark(props: ComponentProps<'svg'>) {
  return (
    <svg
      viewBox="0 0 100 100"
      fill="currentColor"
      aria-hidden="true"
      {...props}
    >
      <path d="M16 70 11 30 33 48 50 22 67 48 89 30 84 70ZM16 76H84V84H16Z" />
    </svg>
  )
}
