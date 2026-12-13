export const siteConfig = {
  name: "PackAM",

  description:
    "Need something but can't leave where you are? Order it. We'll get it to you.",

  /**
   * The canonical production origin (www; the apex packam.app redirects here). Metadata, robots.txt and the
   * sitemap use it. Emails and payment links are built from APP_URL instead (src/lib/app-url.ts).
   */
  url: "https://www.packam.app",

  /**
   * The company behind PackAM, shown in the site footer. Payments are taken by Avenz Lab, so its legal pages
   * (on the Avenz Lab site) are PackAM's terms, privacy and refund policy. Change `siteUrl` when Avenz Lab moves
   * to its own domain.
   */
  company: {
    name: "Avenz Lab",
    registration: "CAC BN 9905110",
    address: "25 Aiyegbami, Isara, Ogun State, Nigeria",
    siteUrl: "https://avenzlab-production.up.railway.app",
  },

  brand: {
    colors: {
      yellow: "#FEB80A",
      red: "#F04438",
      black: "#080808",
      cream: "#FFFDF7",
      white: "#FFFFFF",
    },
  },

  navigation: {
    student: [
      {
        label: "Home",
        href: "/",
      },
      {
        label: "Search",
        href: "/search",
      },
      {
        label: "Cart",
        href: "/cart",
      },
    ],
  },

  categories: [
    {
      name: "Food & Drinks",
      slug: "food-drinks",
    },
    {
      name: "Academic Materials",
      slug: "academic-materials",
    },
    {
      name: "Printing",
      slug: "printing",
    },
    {
      name: "Everyday Essentials",
      slug: "everyday-essentials",
    },
    {
      name: "Phones & Accessories",
      slug: "phones-accessories",
    },
  ],

  messaging: {
    headline: "Need something? We PackAM.",

    description:
      "Whatever you need around campus, we'll help you get it without you having to leave where you are.",

    shortDescription:
      "Food, academic materials, everyday essentials and more — ordered from campus and delivered to wherever you are.",

    requestProduct: "Can't find it? Request a Product.",

    humour: {
      emptyCart: "Your cart is looking lonely 😭",
      noSearchResults:
        "Hmm... we couldn't find that one. Try another search or place a custom order.",
      findingRunner:
        "We're still looking for someone brave enough to run this mission 🫡",
      runnerAssigned: "Someone has accepted the mission 🫡",
      sourcing: "We don dey find your stuff 😂",
      almostThere: "Almost there 👀",
      delivered: "Your package don land. 🎒",
    },
  },
} as const;

