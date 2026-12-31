/**
 * Builds every Umoja HRMS icon, logo and splash image from branding/source.
 *
 *   npm run brand:assets
 *
 * The results are committed, so builds and CI never need to run this. Run it
 * again only when a file in branding/source changes. See branding/README.md.
 */
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = (name) => join(root, "branding/source", name);
const target = (name) => join(root, name);
const readSource = (name) => readFile(source(name), "utf8");

const INDIGO = "#4546A5";
/** Splash backgrounds; keep in step with android/app.json and desktop/splash.html. */
const DARK_BACKGROUND = "#14152E";

async function save(name, data) {
  await mkdir(dirname(target(name)), { recursive: true });
  await writeFile(target(name), data);
  console.log(name);
}

async function copy(from, to) {
  await mkdir(dirname(target(to)), { recursive: true });
  await copyFile(source(from), target(to));
  console.log(to);
}

/** Renders straight from vector at the final size, so nothing is upscaled. */
function render(svg, width, height = width) {
  const [, , , viewWidth, viewHeight] = svg.match(/viewBox="(\S+) (\S+) (\S+) (\S+)"/).map(Number);
  const density = Math.min(2400, Math.max(72, Math.ceil(72 * Math.max(width / viewWidth, height / viewHeight))));
  return sharp(Buffer.from(svg), { density }).resize(width, height, {
    fit: "contain",
    background: { r: 0, g: 0, b: 0, alpha: 0 },
  });
}

const png = (image) => image.png({ compressionLevel: 9 }).toBuffer();
/** iOS and Android backgrounds must have no transparency at all. */
const opaquePng = (image, background) => png(image.flatten({ background }).removeAlpha());

const symbol = await readSource("umoja-hrms-symbol-indigo.svg");
const appIcon = await readSource("umoja-hrms-app-icon.svg");
const smallIcon = await readSource("favicon.svg");
const logo = await readSource("umoja-hrms-logo-tagline-indigo.svg");

const recolor = (svg, colors) =>
  Object.entries(colors).reduce((result, [from, to]) => result.replaceAll(from, to), svg);
/** The same two tones the supplied app icon uses on indigo. */
const onDark = { "#4546A5": "#FFFFFF", "#8889DB": "#B9BAF0", "#23245C": "#FFFFFF" };
const symbolOnDark = recolor(symbol, onDark);
const symbolWhite = recolor(symbol, { "#4546A5": "#FFFFFF", "#8889DB": "#FFFFFF" });
const logoOnDark = recolor(logo, onDark);

const symbolBody = (svg) => svg.replace(/^[\s\S]*?<\/title>/, "").replace(/<\/svg>\s*$/, "");
/**
 * The symbol centred in a square. `radius` is the share of the square's side
 * reached by its furthest point (64.2 units from its centre in the artwork).
 */
function centred(svg, radius, background) {
  const scale = (radius * 160) / 64.2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160">${
    background ? `<rect width="160" height="160" fill="${background}"/>` : ""
  }<g transform="translate(80 80) scale(${scale}) translate(-60 -59.5)">${symbolBody(svg)}</g></svg>`;
}

/** Classic bitmap frames up to 128 px and PNG for 256 px: what Windows and NSIS expect. */
async function ico(sizes) {
  const frames = await Promise.all(sizes.map(async (size) => {
    // The favicon artwork has a larger symbol, which stays readable when tiny.
    const image = render(size <= 48 ? smallIcon : appIcon, size);
    if (size >= 256) return png(image);
    const rgba = await image.ensureAlpha().raw().toBuffer();
    const maskStride = Math.ceil(size / 32) * 4;
    const frame = Buffer.alloc(40 + size * size * 4 + maskStride * size);
    frame.writeUInt32LE(40, 0);
    frame.writeInt32LE(size, 4);
    frame.writeInt32LE(size * 2, 8);
    frame.writeUInt16LE(1, 12);
    frame.writeUInt16LE(32, 14);
    frame.writeUInt32LE(size * size * 4 + maskStride * size, 20);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const from = (y * size + x) * 4;
        const to = 40 + ((size - 1 - y) * size + x) * 4;
        frame[to] = rgba[from + 2];
        frame[to + 1] = rgba[from + 1];
        frame[to + 2] = rgba[from];
        frame[to + 3] = rgba[from + 3];
        if (rgba[from + 3] === 0) {
          frame[40 + size * size * 4 + (size - 1 - y) * maskStride + (x >> 3)] |= 0x80 >> (x & 7);
        }
      }
    }
    return frame;
  }));
  const header = Buffer.alloc(6 + frames.length * 16);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(frames.length, 4);
  let offset = header.length;
  frames.forEach((frame, index) => {
    const at = 6 + index * 16;
    header[at] = header[at + 1] = sizes[index] % 256;
    header.writeUInt16LE(1, at + 4);
    header.writeUInt16LE(32, at + 6);
    header.writeUInt32LE(frame.length, at + 8);
    header.writeUInt32LE(offset, at + 12);
    offset += frame.length;
  });
  return Buffer.concat([header, ...frames]);
}

// Web and installed web app. Supplied sizes are used exactly as delivered.
await copy("favicon.svg", "public/favicon.svg");
await copy("favicon.ico", "public/favicon.ico");
await copy("icon-192.png", "public/icon-192.png");
await copy("icon-512.png", "public/icon.png");
await copy("apple-touch-icon.png", "public/apple-icon.png");
await copy("umoja-hrms-logo-tagline-indigo.svg", "public/logo.svg");
await save("public/logo-dark.svg", logoOnDark);
// Launchers may crop maskable icons to a circle 80% of the side across.
for (const size of [192, 512]) {
  await save(`public/icon-maskable-${size}.png`, await opaquePng(render(centred(symbolOnDark, 0.385, INDIGO), size), INDIGO));
}
// Android status bars use only the shape of the badge.
await save("public/badge-96.png", await png(render(centred(symbolWhite, 0.48), 96)));
await save("public/assets/hrms-sharing.png", await opaquePng(
  sharp({ create: { width: 1200, height: 630, channels: 4, background: "#FFFFFF" } })
    .composite([{ input: await png(render(logo, 860, 208)), gravity: "centre" }]),
  "#FFFFFF",
));

// Windows desktop app, shortcuts and installer.
await save("desktop/icon.ico", await ico([16, 20, 24, 32, 40, 48, 64, 128, 256]));
await save("desktop/icon.png", await png(render(appIcon, 512)));
await copy("umoja-hrms-logo-tagline-animated.svg", "desktop/splash-logo.svg");
await save("desktop/splash-logo-dark.svg", recolor(await readSource("umoja-hrms-logo-tagline-animated.svg"), onDark));

// Mobile app.
const mobile = "android/assets/images";
const iosIcons = "android/ios/HRMS/Images.xcassets/AppIcon.appiconset";
const iosIcon = await opaquePng(render(centred(symbolOnDark, 0.393, INDIGO), 1024), INDIGO);
await save(`${mobile}/icon.png`, iosIcon);
await save(`${iosIcons}/App-Icon-1024x1024@1x.png`, iosIcon);
// Adaptive icons: only a 66 dp circle of the 108 dp canvas is always visible.
await save(`${mobile}/android-icon-foreground.png`, await png(render(centred(symbolOnDark, 0.29), 1024)));
await save(`${mobile}/android-icon-monochrome.png`, await png(render(centred(symbolWhite, 0.29), 1024)));
await save(`${mobile}/android-icon-background.png`, await opaquePng(
  sharp({ create: { width: 1024, height: 1024, channels: 4, background: INDIGO } }), INDIGO,
));
await save(`${mobile}/notification-icon.png`, await png(render(centred(symbolWhite, 0.48), 96)));
await save(`${mobile}/splash-icon.png`, await png(render(centred(symbol, 0.48), 1024)));
await save(`${mobile}/splash-icon-dark.png`, await png(render(centred(symbolOnDark, 0.48), 1024)));
await save(`${mobile}/favicon.png`, await png(render(smallIcon, 48)));
for (const [scale, suffix] of [[1, ""], [2, "@2x"], [3, "@3x"]]) {
  await save(`android/ios/HRMS/Images.xcassets/SplashScreenLogo.imageset/image${suffix}.png`, await png(render(centred(symbol, 0.48), 120 * scale)));
  await save(`android/ios/HRMS/Images.xcassets/SplashScreenLogo.imageset/dark_image${suffix}.png`, await png(render(centred(symbolOnDark, 0.48), 120 * scale)));
}

console.log(`\nDone. Dark splash background: ${DARK_BACKGROUND}`);
