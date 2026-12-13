import { Features } from './Features';
import { FinalCta } from './FinalCta';
import { Hero } from './Hero';
import { LandingFooter } from './LandingFooter';
import { LandingSession } from './LandingSession';
import { WhyVerso } from './WhyVerso';

export function LandingPage() {
  return (
    <>
      <LandingSession />
      <main>
        <Hero />
        <Features />
        <WhyVerso />
        <FinalCta />
      </main>
      <LandingFooter />
    </>
  );
}
