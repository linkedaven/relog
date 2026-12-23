import { SectionHeading } from './section-heading'
import { TasteCalculator } from './taste-calculator'

function Fraction({ top, bottom }: { top: React.ReactNode; bottom: React.ReactNode }) {
  return (
    <span className="inline-flex flex-col items-center px-1 align-middle">
      <span className="border-b border-foreground/60 px-1 pb-0.5">{top}</span>
      <span className="px-1 pt-0.5">{bottom}</span>
    </span>
  )
}

export function Taste() {
  return (
    <section id="taste" className="scroll-mt-24 px-4 py-20 md:py-28">
      <div className="mx-auto grid max-w-6xl gap-12 lg:grid-cols-2 lg:items-center">
        <div className="flex flex-col gap-10">
          <SectionHeading
            eyebrow="How the taste score works"
            title="No black box. Two numbers, averaged."
            body="Each person gets a vector of how many titles they've seen in each genre. Then the ratings you both gave are compared."
          />

          <dl className="flex flex-col gap-6">
            <div className="flex flex-col gap-2">
              <dt className="text-sm font-medium">Genre overlap, the cosine similarity</dt>
              <dd className="panel rounded-xl px-5 py-4 font-mono text-sm">
                <span className="italic">g</span> ={' '}
                <Fraction top={<span className="font-semibold">a · b</span>} bottom={<span>‖a‖ ‖b‖</span>} />
              </dd>
            </div>
            <div className="flex flex-col gap-2">
              <dt className="text-sm font-medium">Rating agreement over n shared rated titles</dt>
              <dd className="panel rounded-xl px-5 py-4 font-mono text-sm">
                <span className="italic">r</span> = 1 − <Fraction top="1" bottom="9n" /> Σ |a
                <sub>i</sub> − b<sub>i</sub>|
              </dd>
            </div>
            <p className="text-sm leading-relaxed text-muted-foreground">
              The score is <span className="font-mono text-foreground">0.5g + 0.5r</span> when you share at least three
              rated titles, and <span className="font-mono text-foreground">g</span> alone otherwise.
            </p>
          </dl>
        </div>

        <TasteCalculator />
      </div>
    </section>
  )
}
