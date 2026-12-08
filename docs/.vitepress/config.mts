import { defineConfig } from 'vitepress';

export default defineConfig({
  title: 'Aureliafire',
  description: 'Firebase integration for Aurelia 2',
  base: '/aureliafire/',
  cleanUrls: true,

  head: [
    ['link', { rel: 'preconnect', href: 'https://fonts.googleapis.com' }],
    ['link', { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' }],
    ['link', { href: 'https://fonts.googleapis.com/css2?family=Public+Sans:wght@400;500;600;700&display=swap', rel: 'stylesheet' }],
    ['link', { rel: 'icon', type: 'image/svg+xml', href: '/aureliafire/logo.svg' }],
  ],

  themeConfig: {
    logo: '/logo.svg',

    nav: [
      { text: 'Guide', link: '/guide/getting-started' },
      { text: 'Services', link: '/services/auth' },
      { text: 'Router', link: '/services/router' },
      { text: 'API', link: '/reference/api' },
    ],

    sidebar: [
      {
        text: 'Guide',
        items: [
          { text: 'Getting Started', link: '/guide/getting-started' },
          { text: 'Configuration', link: '/guide/configuration' },
          { text: 'Emulators', link: '/guide/emulators' },
          { text: 'Named Apps', link: '/guide/named-apps' },
          { text: 'Testing', link: '/guide/testing' },
        ],
      },
      {
        text: 'Services',
        items: [
          { text: 'Auth', link: '/services/auth' },
          { text: 'Cloud Firestore', link: '/services/firestore' },
          { text: 'Realtime Database', link: '/services/database' },
          { text: 'Cloud Storage', link: '/services/storage' },
          { text: 'Cloud Functions', link: '/services/functions' },
          { text: 'Analytics', link: '/services/analytics' },
          { text: 'Remote Config', link: '/services/remote-config' },
          { text: 'Router', link: '/services/router' },
        ],
      },
      {
        text: 'Reference',
        items: [
          { text: 'Subpath Imports', link: '/reference/subpaths' },
          { text: 'API Reference', link: '/reference/api' },
        ],
      },
    ],

    socialLinks: [
      { icon: 'github', link: 'https://github.com/Vheissu/aureliafire' },
    ],

    search: {
      provider: 'local',
    },

    footer: {
      message: 'MIT License · Maintained by Dwayne Charrington',
    },
  },
});
