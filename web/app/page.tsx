import { Features } from '@/components/site/features'
import { Hero } from '@/components/site/hero'
import { Install } from '@/components/site/install'
import { Privacy } from '@/components/site/privacy'
import { SiteFooter } from '@/components/site/site-footer'
import { SiteHeader } from '@/components/site/site-header'
import { Taste } from '@/components/site/taste'

export default function Page() {
  return (
    <>
      <SiteHeader />
      <main>
        <Hero />
        <Features />
        <Taste />
        <Install />
        <Privacy />
      </main>
      <SiteFooter />
    </>
  )
}
