/** A poster that fills its (relatively positioned) parent. */
export default function Img({ className = '', fill: _f, sizes: _s, priority, ...props }: React.ImgHTMLAttributes<HTMLImageElement> & { fill?: boolean; priority?: boolean }) {
  return <img loading={priority ? 'eager' : 'lazy'} decoding="async" {...props} className={`absolute inset-0 size-full ${className}`} />
}
