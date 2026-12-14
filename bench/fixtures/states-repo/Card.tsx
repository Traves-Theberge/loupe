// Loupe bench — the source the minified "a" in states.html comes from.
// components map --repo must match it through the props interface (with extends).
interface Openable {
  onOpen?: () => void
}

export interface CardProps extends Openable {
  title: string
  subtitle?: string
}

export function Card(props: CardProps) {
  return (
    <article onClick={props.onOpen}>
      <h2>{props.title}</h2>
      <p>{props.subtitle}</p>
    </article>
  )
}

// A decoy that shares one prop name: never the match.
export function Panel({ title, footer }: { title: string; footer: string }) {
  return <section><h2>{title}</h2>{footer}</section>
}

type BadgeProps = { tone: 'info' | 'ok'; label: string }
export const Badge = ({ tone, label }: BadgeProps) => <span data-tone={tone}>{label}</span>
