import { loadRasterImage } from "@/lib/image-raster";
import type { ReferenceImage } from "@/types/image";
import type { Copy, Style } from "./prompts";

export type Section = Copy & { name: string; photos: ReferenceImage[] };
export type Listing = { style: Style; overview: Section; hero: ReferenceImage[]; sections: Section[] };
type Rect = [number, number, number, number];
type Variants<T> = Record<string, Record<string, T>>;
type Layout = {
    hero: { height: number; background: string; overlay: string; text_rect: Rect; photo_rect: Rect };
    gallery: { height: number; assets: Record<string, string>; photo_windows: Record<string, Rect[]> };
    section: { mode_sequence: string[]; variant_heights: Variants<number>; assets: Variants<string>; photo_windows: Variants<Rect[]>; text_rects: Variants<Rect> };
    footer: { height: number; asset: string; text_rect: Rect };
};

const palette = {
    business: { page: "#F4EFE4", title: "#0B2232", body: "#536068", accent: "#B89552", kicker: "品质商务 · 安然入宿" },
    couple: { page: "#FFF2EC", title: "#7A2F25", body: "#654D47", accent: "#D97861", kicker: "温柔时光 · 相伴而行" },
    fashion: { page: "#F4E8DF", title: "#201817", body: "#665A54", accent: "#B97055", kicker: "城市漫游 · 自在停留" },
};

function canvas(height: number) {
    const element = document.createElement("canvas");
    element.width = 1000;
    element.height = height;
    return element.getContext("2d")!;
}

function drawCover(ctx: CanvasRenderingContext2D, image: HTMLImageElement, [x, y, right, bottom]: Rect) {
    const width = right - x;
    const height = bottom - y;
    const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
    const cropWidth = width / scale;
    const cropHeight = height / scale;
    ctx.drawImage(image, (image.naturalWidth - cropWidth) / 2, (image.naturalHeight - cropHeight) / 2, cropWidth, cropHeight, x, y, width, height);
}

function text(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, width: number, size: number, color: string, heading = false) {
    ctx.fillStyle = color;
    ctx.textBaseline = "top";
    ctx.font = `${heading ? "bold" : "normal"} ${size}px ${heading ? "Songti SC, SimSun, serif" : "Microsoft YaHei, PingFang SC, sans-serif"}`;
    const height = Math.ceil(size * 1.45);
    let line = "";
    for (const char of value) {
        if (char === "\n" || ctx.measureText(line + char).width > width) {
            ctx.fillText(line, x, y);
            y += height;
            line = "";
        }
        if (char !== "\n") line += char;
    }
    ctx.fillText(line, x, y);
    return y + height;
}

function sectionText(ctx: CanvasRenderingContext2D, section: Section, box: Rect, style: Style, dark: boolean) {
    const [x, top, right] = box;
    const width = right - x;
    const colors = palette[style];
    const title = dark ? "#FFF9EE" : colors.title;
    let y = text(ctx, section.name, x, top + 10, width, 24, dark ? "#E1C492" : colors.accent);
    y = text(ctx, section.title, x, y + 15, width, 48, title, true);
    ctx.fillStyle = colors.accent;
    ctx.fillRect(x, y + 8, 64, 3);
    y += 28;
    if (section.description) y = text(ctx, section.description, x, y, width, 32, dark ? "#F2EDE5" : colors.body);
    for (const item of section.highlights) {
        if (item.trim()) y = text(ctx, "· " + item, x, y + 10, width, 29, title);
    }
    return y;
}

export async function renderListing(listing: Listing, signal: AbortSignal) {
    const { style, overview, hero, sections } = listing;
    const base = "/ota/" + style + "/";
    const response = await fetch(base + "template-assets.json", { signal });
    if (!response.ok) throw new Error("无法加载长图版式");
    const layout: Layout = await response.json();
    const colors = palette[style];
    const parts: HTMLCanvasElement[] = [];
    const layer = (filename: string) => loadRasterImage(base + filename, signal);
    const drawPhotos = async (ctx: CanvasRenderingContext2D, photos: ReferenceImage[], windows: Rect[]) => {
        for (const [index, photo] of photos.entries()) drawCover(ctx, await loadRasterImage(photo.url!, signal), windows[index]);
    };
    const head = canvas(layout.hero.height);
    head.drawImage(await layer(layout.hero.background), 0, 0);
    if (hero.length) {
        const photo = canvas(layout.hero.height);
        await drawPhotos(photo, hero, [layout.hero.photo_rect]);
        const fade = photo.createLinearGradient(0, 0, 0, layout.hero.height);
        fade.addColorStop(0, "rgba(0,0,0,.85)");
        fade.addColorStop(0.62, "rgba(0,0,0,.75)");
        fade.addColorStop(1, "transparent");
        photo.globalCompositeOperation = "destination-in";
        photo.fillStyle = fade;
        photo.fillRect(0, 0, 1000, layout.hero.height);
        head.drawImage(photo.canvas, 0, 0);
    }
    head.drawImage(await layer(layout.hero.overlay), 0, 0);
    const [x, top, right, bottom] = layout.hero.text_rect;
    const heading = text(head, colors.kicker, x, top, right - x, 18, "#D5BFA5");
    const measure = canvas(1);
    let titleSize = 54;
    const descriptionHeight = text(measure, overview.description, x, 0, right - x, 22, "#FFF3E7");
    const measureTitle = () => text(measure, overview.title, x, heading + 34, right - x, titleSize, "#FFF9EE", true);
    let end = measureTitle();
    while (titleSize > 38 && end + 22 + descriptionHeight > bottom) {
        titleSize -= 2;
        end = measureTitle();
    }
    text(head, overview.title, x, heading + 34, right - x, titleSize, "#FFF9EE", true);
    if (text(head, overview.description, x, end + 22, right - x, 22, "#FFF3E7") > bottom) throw new Error("请缩短酒店标题或介绍");
    parts.push(head.canvas);
    const count = overview.photos.length;
    if (count) {
        const gallery = canvas(layout.gallery.height);
        await drawPhotos(gallery, overview.photos, layout.gallery.photo_windows[count]);
        gallery.drawImage(await layer(layout.gallery.assets[count]), 0, 0);
        parts.push(gallery.canvas);
    }
    const visible = sections.filter((section) => section.description.trim() || section.photos.length || section.highlights.some((item) => item.trim()));
    for (const [index, section] of visible.entries()) {
        const chapter = style === "business" && section.name === "特色展示" ? "chapter-6" : layout.section.mode_sequence[index];
        const variant = section.photos.length < 3 ? String(section.photos.length) : index % 2 ? "3-right" : "3-left";
        const box = layout.section.text_rects[chapter][variant];
        const height = layout.section.variant_heights[chapter][variant];
        const windows = layout.section.photo_windows[chapter][variant];
        const number = Number(chapter.split("-")[1]);
        const dark = (style === "business" && number === 6) || (style === "fashion" && number % 2 === 0);
        const end = sectionText(measure, section, box, style, dark);
        const extra = Math.max(0, end - box[3]);
        const panel = canvas(height + extra);
        await drawPhotos(panel, section.photos, windows);
        const background = await layer(layout.section.assets[chapter][variant]);
        const split = Math.max(box[3] - 32, ...windows.map((window) => window[3] + 2));
        const band = box[3] - split;
        if (extra && band > 0) {
            panel.drawImage(background, 0, 0, 1000, split, 0, 0, 1000, split);
            panel.drawImage(background, 0, split, 1000, band, 0, split, 1000, band + extra);
            panel.drawImage(background, 0, box[3], 1000, height - box[3], 0, box[3] + extra, 1000, height - box[3]);
        } else panel.drawImage(background, 0, 0, 1000, height + extra);
        sectionText(panel, section, box, style, dark);
        parts.push(panel.canvas);
    }
    const footer = canvas(layout.footer.height);
    footer.drawImage(await layer(layout.footer.asset), 0, 0);
    footer.textAlign = "center";
    text(footer, "期待与您相遇", 500, layout.footer.text_rect[1] + 20, 820, 30, "#FFF9EE", true);
    parts.push(footer.canvas);
    const height = parts.reduce((sum, part) => sum + part.height, 0);
    if (height > 9000) throw new Error("长图超过 9000 像素，请精简正文");
    const output = canvas(height);
    output.fillStyle = colors.page;
    output.fillRect(0, 0, 1000, height);
    let offset = 0;
    for (const part of parts) {
        output.drawImage(part, 0, offset);
        offset += part.height;
    }
    return output.canvas;
}
