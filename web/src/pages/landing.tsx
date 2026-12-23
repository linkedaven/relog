import { Features } from '@/components/site/features'
import { Hero } from '@/components/site/hero'
import { Install } from '@/components/site/install'
import { Privacy } from '@/components/site/privacy'
import { SiteFooter } from '@/components/site/site-footer'
import { SiteHeader } from '@/components/site/site-header'
import { Taste } from '@/components/site/taste'
import { useEffect } from 'react'

export default function Landing() {
  useEffect(() => {
    document.title = 'Relog — a clear record of everything you have watched'
  }, [])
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
