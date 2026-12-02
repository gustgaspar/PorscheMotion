import { useEffect, useState } from 'react';
import { Cursor, Grain, Nav } from './components/Chrome';
import { Preloader } from './components/Preloader';
import { startSmoothScroll } from './lib/motion';
import { Details } from './sections/Details';
import { Footer } from './sections/Footer';
import { Hero } from './sections/Hero';
import { Links } from './sections/Links';
import { Manifesto } from './sections/Manifesto';
import { Orbit } from './sections/Orbit';
import { Projects } from './sections/Projects';
import { Specs } from './sections/Specs';

export default function App() {
  const [started, setStarted] = useState(false);

  useEffect(() => {
    startSmoothScroll();
  }, []);

  return (
    <>
      <Preloader onDone={() => setStarted(true)} />
      <Nav />
      <main id="top">
        <Hero started={started} />
        <Manifesto />
        <Orbit />
        <Details />
        <Specs />
        <Projects />
        <Links />
      </main>
      <Footer />
      <Cursor />
      <Grain />
    </>
  );
}
