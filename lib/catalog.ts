import type { RailGarment } from "@/components/ui/product-rail-gallery";

export type CategoryId = "all" | "full-sleeves" | "hoodies" | "knitwear";
export type GarmentSize = "S" | "M" | "L" | "XL";

export interface StoreGarment extends RailGarment {
  category: Exclude<CategoryId, "all">;
  categoryLabel: string;
  price: number;
  sizes: GarmentSize[];
}

export const GARMENT_SIZES: GarmentSize[] = ["S", "M", "L", "XL"];

export const STORE_CATEGORIES: { id: CategoryId; label: string }[] = [
  { id: "all", label: "All" },
  { id: "full-sleeves", label: "Full Sleeves" },
  { id: "hoodies", label: "Hoodies" },
  { id: "knitwear", label: "Knitwear" },
];

export function formatBDT(amount: number): string {
  return `৳${amount.toLocaleString("en-US")}`;
}

export const DRIP4_CATALOG: StoreGarment[] = [
  {
    id: "black-full-sleeve",
    name: "Black Full Sleeve · Adrenaline",
    category: "full-sleeves",
    categoryLabel: "Full Sleeves",
    price: 999,
    sizes: GARMENT_SIZES,
    kind: "tee",
    color: "#141415",
    tag: "৳999",
    description:
      "Heavyweight boxy black full sleeve with white gothic Adrenaline calligraphy printed down both sleeves.",
    details: ["৳999", "Boxy fit", "Adrenaline sleeve print", "Full sleeve"],
    image: "/garments/black-full-sleeve/front.webp",
    backImage: "/garments/black-full-sleeve/back.webp",
    sideImage: "/garments/black-full-sleeve/side.webp",
    gallery: [
      {
        src: "/lookbook/black-full-sleeve-front.jpeg",
        alt: "Black Adrenaline full sleeve front lookbook photo",
        label: "Front fit",
      },
      {
        src: "/lookbook/black-full-sleeve-back.jpeg",
        alt: "Black Adrenaline full sleeve back lookbook photo",
        label: "Back fit",
      },
      {
        src: "/lookbook/black-full-sleeve-side-1.jpeg",
        alt: "Black Adrenaline full sleeve side script detail",
        label: "Sleeve script",
      },
      {
        src: "/lookbook/black-full-sleeve-side-2.jpeg",
        alt: "Black Adrenaline full sleeve side angle",
        label: "Side angle",
      },
      {
        src: "/lookbook/adrenaline-duo-hanger.jpeg",
        alt: "Black and White Adrenaline full sleeves on hangers",
        label: "Black & White duo",
      },
    ],
  },
  {
    id: "white-full-sleeve",
    name: "White Full Sleeve · Adrenaline",
    category: "full-sleeves",
    categoryLabel: "Full Sleeves",
    price: 999,
    sizes: GARMENT_SIZES,
    kind: "tee",
    color: "#EFE9DB",
    tag: "৳999",
    description:
      "Heavyweight boxy off-white full sleeve finished with black gothic Adrenaline calligraphy along both sleeves.",
    details: ["৳999", "Boxy fit", "Adrenaline sleeve print", "Full sleeve"],
    image: "/garments/white-full-sleeve/front.webp",
    backImage: "/garments/white-full-sleeve/back.webp",
    sideImage: "/garments/white-full-sleeve/side.webp",
    gallery: [
      {
        src: "/lookbook/white-full-sleeve-front.jpeg",
        alt: "White Adrenaline full sleeve front lookbook photo",
        label: "Front fit",
      },
      {
        src: "/lookbook/white-full-sleeve-detail.jpeg",
        alt: "White Adrenaline full sleeve graphic sleeve detail",
        label: "Sleeve detail",
      },
      {
        src: "/lookbook/white-full-sleeve-back.jpeg",
        alt: "White Adrenaline full sleeve back lookbook photo",
        label: "Back fit",
      },
      {
        src: "/lookbook/white-full-sleeve-side.jpeg",
        alt: "White Adrenaline full sleeve side script detail",
        label: "Sleeve script",
      },
      {
        src: "/lookbook/adrenaline-duo-hanger.jpeg",
        alt: "Black and White Adrenaline full sleeves on hangers",
        label: "Black & White duo",
      },
    ],
  },
  {
    id: "chocolate-hoodie",
    name: "Chocolate Hoodie · 4",
    category: "hoodies",
    categoryLabel: "Hoodies",
    price: 1700,
    sizes: GARMENT_SIZES,
    kind: "hoodie",
    color: "#5B443A",
    tag: "৳1,700",
    description:
      "Structured heavyweight chocolate fleece hoodie with rolled raw-edge hem, wide cuffs, and a tonal stitched 4 on the back.",
    details: ["৳1,700", "Heavyweight fleece", "Raw hem & cuffs", "Stitched back 4"],
    image: "/garments/chocolate-hoodie/front.webp",
    backImage: "/garments/chocolate-hoodie/back.webp",
    sideImage: "/garments/chocolate-hoodie/side.webp",
    gallery: [
      {
        src: "/lookbook/chocolate-hoodie-back.jpeg",
        alt: "Chocolate hoodie back showing raised stitched 4",
        label: "Back 4 applique",
      },
      {
        src: "/lookbook/chocolate-hoodie-side.jpeg",
        alt: "Chocolate hoodie side profile with structured hood",
        label: "Side profile",
      },
      {
        src: "/lookbook/chocolate-hoodie-front-light.jpeg",
        alt: "Chocolate hoodie raw hem and cuff close-up",
        label: "Fabric close-up",
      },
      {
        src: "/lookbook/chocolate-hoodie-front-dark.jpeg",
        alt: "Chocolate hoodie dark studio lighting detail",
        label: "Studio detail",
      },
    ],
  },
  {
    id: "bredrin-black-hoodie",
    name: "Bredrin Black Hoodie",
    category: "hoodies",
    categoryLabel: "Hoodies",
    price: 999,
    sizes: GARMENT_SIZES,
    kind: "hoodie",
    color: "#121213",
    tag: "৳999",
    description:
      "Jet-black pullover hoodie with crimson-red shoulder panels and a bold dripping Bredrin chest print.",
    details: ["৳999", "Red shoulder panels", "Kangaroo pocket", "Bredrin chest print"],
    image: "/garments/bredrin-black-hoodie/front.webp",
    backImage: "/garments/bredrin-black-hoodie/back.webp",
    sideImage: "/garments/bredrin-black-hoodie/side.webp",
    gallery: [
      {
        src: "/lookbook/bredrin-hoodie-front.jpeg",
        alt: "Bredrin black hoodie front lookbook photo",
        label: "Front print",
      },
      {
        src: "/lookbook/bredrin-hoodie-back.jpeg",
        alt: "Bredrin black hoodie back lookbook photo",
        label: "Back fit",
      },
      {
        src: "/lookbook/bredrin-hoodie-side.jpeg",
        alt: "Bredrin black hoodie side profile showing red sleeve stripe",
        label: "Red sleeve panel",
      },
    ],
  },
  {
    id: "blue-pullover-sweater",
    name: "Blue Pullover Sweater",
    category: "knitwear",
    categoryLabel: "Knitwear",
    price: 1000,
    sizes: GARMENT_SIZES,
    kind: "knit",
    color: "#2C7BD1",
    tag: "৳1,000",
    description:
      "Cobalt-blue chunky fisherman-ribbed raglan pullover with red cursive script embroidered above the left cuff.",
    details: ["৳1,000", "Chunky ribbed knit", "Raglan sleeves", "Cuff embroidery"],
    image: "/garments/blue-pullover-sweater/front.webp",
    backImage: "/garments/blue-pullover-sweater/back.webp",
    sideImage: "/garments/blue-pullover-sweater/side.webp",
    gallery: [
      {
        src: "/lookbook/blue-sweater-front.jpeg",
        alt: "Blue chunky ribbed knit pullover sweater front photo",
        label: "Front fit",
      },
      {
        src: "/lookbook/knit-sweaters-duo.jpeg",
        alt: "Blue and yellow knit pullover sweaters side by side",
        label: "Blue & Yellow duo",
      },
    ],
  },
  {
    id: "yellow-pullover-sweater",
    name: "Yellow Pullover Sweater",
    category: "knitwear",
    categoryLabel: "Knitwear",
    price: 1000,
    sizes: GARMENT_SIZES,
    kind: "knit",
    color: "#EFE096",
    tag: "৳1,000",
    description:
      "Butter-yellow chunky fisherman-ribbed raglan pullover with red cursive script embroidered above the left cuff.",
    details: ["৳1,000", "Chunky ribbed knit", "Raglan sleeves", "Cuff embroidery"],
    image: "/garments/yellow-pullover-sweater/front.webp",
    backImage: "/garments/yellow-pullover-sweater/back.webp",
    sideImage: "/garments/yellow-pullover-sweater/side.webp",
    gallery: [
      {
        src: "/lookbook/yellow-sweater-front.jpeg",
        alt: "Yellow chunky ribbed knit pullover sweater front photo",
        label: "Front fit",
      },
      {
        src: "/lookbook/knit-sweaters-duo.jpeg",
        alt: "Blue and yellow knit pullover sweaters side by side",
        label: "Blue & Yellow duo",
      },
    ],
  },
];
