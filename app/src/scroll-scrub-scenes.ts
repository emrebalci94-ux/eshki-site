/**
 * Scene data for the Eshki journey. One continuous 15 s film, cut into four
 * consecutive chapter clips (frames 20-76, the dark lead-in trimmed; 77-189, 190-311, 312-360) so every
 * seam is a pair of adjacent frames from the same take. Every poster is the
 * first frame of the encoded clip beside it.
 *
 * Keep this array a module constant.
 */
import type { ScrollScrubScene, ScrollScrubTheme } from "@/components/scroll-scrub/scroll-scrub";

export const scrollScrubTheme: ScrollScrubTheme = {
  accent: "#EFCB2C",
  background: "#4B0004",
  ink: "#FFF7EC",
  muted: "#DCD3B7",
};

export const scrollScrubScenes: ScrollScrubScene[] = [
  {
    id: "nar",
    label: "Nar",
    title: "Aynı toprakların aynı lezzeti",
    body: "Akdeniz ve Güneydoğu Anadolu'nun seçkin narlarından, Kahramanmaraş'ta yapılır. İçinde nardan başka hiçbir şey yoktur.",
    clip: "https://eshki-medya.pages.dev/world/ch1.mp4",
    mobileClip: "https://eshki-medya.pages.dev/world/ch1-mobile.mp4",
    poster: "/assets/world/ch1-poster.jpg",
    mobilePoster: "/assets/world/ch1-mobile-poster.jpg",
    align: "left",
    scroll: 1.4,
  },
  {
    id: "tane",
    label: "Tane",
    title: "Her tane bir yakut",
    body: "Her nar değil, doğru nar: boyut, renk ve olgunluğa göre seçilir. Bir kilo Eshki için on dört kilo nar ayrılır.",
    tags: ["14 kg nar, 1 kg Eshki"],
    clip: "https://eshki-medya.pages.dev/world/ch2.mp4",
    mobileClip: "https://eshki-medya.pages.dev/world/ch2-mobile.mp4",
    poster: "/assets/world/ch2-poster.jpg",
    mobilePoster: "/assets/world/ch2-mobile-poster.jpg",
    align: "right",
    scroll: 1.8,
  },
  {
    id: "atessiz",
    label: "Ateşsiz",
    title: "Ateş görmeden koyulaşır",
    body: "Hiçbir ısıl işleme maruz kalmadan, soğuk vakum sistemiyle işlenir. Aroması ve doğal yapısı korunur.",
    tags: ["Katkısız", "Koruyucusuz", "İlave şekersiz"],
    clip: "https://eshki-medya.pages.dev/world/ch3.mp4",
    mobileClip: "https://eshki-medya.pages.dev/world/ch3-mobile.mp4",
    poster: "/assets/world/ch3-poster.jpg",
    mobilePoster: "/assets/world/ch3-mobile-poster.jpg",
    align: "left",
    scroll: 1.9,
  },
  {
    id: "muhur",
    label: "Mühür",
    title: "Mühürlü, el yapımı şişede",
    body: "Kapalı sistemde, el değmeden şişelenir. Nar biçimli el yapımı şişesi mühürlenir ve özel kutusunda yola çıkar.",
    clip: "https://eshki-medya.pages.dev/world/ch4.mp4",
    mobileClip: "https://eshki-medya.pages.dev/world/ch4-mobile.mp4",
    poster: "/assets/world/ch4-poster.jpg",
    mobilePoster: "/assets/world/ch4-mobile-poster.jpg",
    align: "right",
    scroll: 1.4,
    linger: 0.25,
  },
];
