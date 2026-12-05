/**
 * Photos and satellite images on the home page, with their credits. Files are
 * in public/images/home, downloaded from Wikimedia Commons (resized). Every
 * caption and the credits on the Sources page come from this list.
 */
export interface HomeImage {
  src: string;
  width: number;
  height: number;
  alt: string;
  /** Short caption shown on the image, Apple-style. */
  caption: string;
  credit: string;
  license: string;
  licenseUrl: string | null;
  /** The file page on Wikimedia Commons. */
  sourceUrl: string;
}

const COPERNICUS = "Copernicus data: free, full and open use, with attribution.";

export const HOME_IMAGES = {
  hero: {
    src: "/images/home/black-sea-bloom.jpg",
    width: 2560,
    height: 1847,
    alt: "Satellite view of turquoise phytoplankton swirls in the Black Sea off the Danube Delta.",
    caption: "Phytoplankton swirls off the Danube Delta",
    credit: "European Union, Copernicus Sentinel-2 imagery",
    license: COPERNICUS,
    licenseUrl: "https://www.copernicus.eu/en/access-data/copyright-and-licences",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Phytoplankton_bloom_in_the_Black_Sea.jpg",
  },
  blackSea: {
    src: "/images/home/danube-delta.jpg",
    width: 1280,
    height: 1280,
    alt: "Satellite view of Musura Bay at the mouth of the Danube, with green water and sand spits.",
    caption: "Musura Bay, Danube Delta",
    credit: "ESA, contains modified Copernicus Sentinel data",
    license: COPERNICUS,
    licenseUrl: "https://www.copernicus.eu/en/access-data/copyright-and-licences",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:Danube_Delta_ESA23450088_(cropped_to_Musura_Bay_and_K_island).jpg",
  },
  mediterranean: {
    src: "/images/home/tilos-aegean.jpg",
    width: 1920,
    height: 1227,
    alt: "Satellite view of the island of Tilos surrounded by deep blue Aegean water.",
    caption: "Tilos, Aegean Sea, 13 March 2021",
    credit: "European Union, Copernicus Sentinel-2 imagery",
    license: COPERNICUS,
    licenseUrl: "https://www.copernicus.eu/en/access-data/copyright-and-licences",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Tilos_island_in_the_Aegean_Sea,_Greece.jpg",
  },
  pelican: {
    src: "/images/home/dalmatian-pelican.jpg",
    width: 1920,
    height: 1280,
    alt: "A Dalmatian pelican in flight against a pale blue sky.",
    caption: "Dalmatian pelican over the Danube Delta",
    credit: "Charles J. Sharp",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:Dalmatian_pelican_(Pelecanus_crispus)_in_flight_Danube_delta.jpg",
  },
  swirls: {
    src: "/images/home/black-sea-swirls.jpg",
    width: 1920,
    height: 1385,
    alt: "Satellite view of blue and green eddies in the eastern Black Sea.",
    caption: "Eddies in the eastern Black Sea",
    credit: "European Union, Copernicus Sentinel-3 imagery",
    license: COPERNICUS,
    licenseUrl: "https://www.copernicus.eu/en/access-data/copyright-and-licences",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:Swirls_in_the_Black_Sea_(swirls-black-sea).jpg",
  },
} satisfies Record<string, HomeImage>;
