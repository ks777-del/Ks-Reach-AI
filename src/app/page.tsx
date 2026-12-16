import { Hero, Nav } from "@/components/landing/hero";
import { EditorShowcase, Faq, FinalCta, Features, Footer, HowItWorks, Marquee, SchedulerSection, Stats, Styles } from "@/components/landing/sections";

export default function HomePage() {
  return (
    <div className="grain relative">
      <Nav />
      <Hero />
      <Marquee />
      <HowItWorks />
      <Features />
      <Styles />
      <EditorShowcase />
      <SchedulerSection />
      <Stats />
      <Faq />
      <FinalCta />
      <Footer />
    </div>
  );
}
