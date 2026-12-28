/**
 * Logo di un'impresa. Quasi tutti i loghi arrivano come JPG con il fondo bianco: con «multiply»
 * il bianco sparisce nella carta. La base resta sempre chiara, anche nelle fasce scure:
 * moltiplicato sul blu notte il logo diventerebbe illeggibile.
 */
export function LogoImpresa({ src, alt, className = '' }: { src: string; alt: string; className?: string }) {
  return (
    <span className={`isolate block shrink-0 overflow-hidden bg-paper ${className}`}>
      <img src={src} alt={alt} className="h-full w-full object-contain mix-blend-multiply" />
    </span>
  );
}
