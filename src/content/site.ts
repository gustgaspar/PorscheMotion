// Tudo que é texto editável do site mora aqui.

export const site = {
  name: 'Gustavo Gaspar',
  role: 'Desenvolvedor',
  manifesto:
    'Sou Gustavo Gaspar, desenvolvedor. Construo interfaces que respondem rápido, aguentam pressão e guardam detalhes que só aparecem quando você chega perto.',
  marquee: ['Código', 'Motion', 'Detalhe', 'Interface', 'Performance', 'Assinatura'],

  links: [
    { label: 'GitHub', handle: '@gustgaspar', href: 'https://github.com/gustgaspar' },
    {
      label: 'LinkedIn',
      handle: '/in/gustavo-gaspar-de-campos',
      href: 'https://www.linkedin.com/in/gustavo-gaspar-de-campos-0a87722b7/',
    },
    { label: 'Instagram', handle: '@gust_gaspar', href: 'https://www.instagram.com/gust_gaspar/' },
    { label: 'E-mail', handle: 'gustavogaspar248@gmail.com', href: 'mailto:gustavogaspar248@gmail.com' },
  ],

  // Giro 360°: nomes das vistas (as chaves vêm de src/orbit/views.json)
  orbit: {
    title: 'Giro 360°',
    note: '8 ângulos, um a cada 45°',
    hintMouse: 'Arraste para girar',
    hintTouch: 'Deslize para girar',
    views: {
      frente: 'Frente',
      'dianteira-esquerda': 'Dianteira esquerda',
      'lateral-esquerda': 'Lateral esquerda',
      'traseira-esquerda': 'Traseira esquerda',
      traseira: 'Traseira',
      'traseira-direita': 'Traseira direita',
      'lateral-direita': 'Lateral direita',
      'dianteira-direita': 'Dianteira direita',
      planta: 'Vista de cima',
    } as Record<string, string>,
  },

  detailsNote: '8 recortes da mesma foto, sem retoque',
  // Fotos com motion. Hoje são detalhes do carro; adicione as suas em public/photos e liste aqui.
  details: [
    { src: '/car/details/wheel-rear.webp', label: 'Pinça de freio', note: 'Roda traseira' },
    { src: '/car/details/wing.webp', label: 'Aerofólio', note: 'Pescoço de cisne' },
    { src: '/car/details/intake.webp', label: 'Entrada de ar', note: 'Lateral' },
    { src: '/car/details/headlight.webp', label: 'Farol', note: 'Dianteira' },
    { src: '/car/details/taillight.webp', label: 'Lanterna', note: 'Traseira' },
    { src: '/car/details/mirror.webp', label: 'Retrovisor', note: 'Lado direito' },
    { src: '/car/details/wheel-front.webp', label: 'Roda dianteira', note: 'Pneu e disco' },
    { src: '/car/details/decal.webp', label: 'Decal lateral', note: 'Porta' },
  ],

  // Ficha técnica do 718 Cayman GT4 RS — conferir com a Porsche antes de publicar
  specsSubject: '718 Cayman GT4 RS',
  specs: [
    { value: '500', unit: 'cv', label: 'Potência' },
    { value: '9000', unit: 'rpm', label: 'Corte do motor' },
    { value: '3,4', unit: 's', label: '0 a 100 km/h' },
    { value: '315', unit: 'km/h', label: 'Velocidade máxima' },
  ],

  // Projetos entram aqui depois; a seção só aparece quando a lista tiver itens.
  projects: [] as { title: string; href: string; year: string; image?: string }[],
};
