import { listZipEntries, readZipEntry } from "@/lib/zip-entries";
import { supplyOptions, type Product, type Supplier } from "@/services/api/hotel-suppliers";

const companyColumns = ["公司／品牌名称", "联系人", "联系电话", "主营品类", "供货条件", "现有合作酒店", "补充说明"];
const productColumns = ["品类", "系列名称", "品名", "规格", "供货价", "供货价单位", "建议售价", "建议售价单位", "起订量", "起订单位", "产品图 1", "产品图 2", "产品图 3"];
const split = (value: string) =>
    value
        .split(/[;；\n]+/)
        .map((text) => text.trim())
        .filter(Boolean);
const productKey = (item: Product) => JSON.stringify([item.category, item.series, item.name, item.spec]);

async function openWorkbook(file: File) {
    if (!file.name.toLowerCase().endsWith(".xlsx") || file.size > 16 * 1024 * 1024) throw new Error("请选择不超过 16 MB 的 Excel 文件");
    const entries = await listZipEntries(file, { maxEntries: 500, maxDirectoryBytes: 1024 * 1024 });
    const index = new Map(entries.map((item) => [item.name, item]));
    if (index.size !== entries.length || entries.reduce((total, item) => total + item.size, 0) > 48 * 1024 * 1024) throw new Error("Excel 文件过大或包含重复内容");
    const read = async (path: string) => {
        const entry = index.get(path);
        if (!entry) throw new Error("Excel 文件缺少工作表或图片");
        return readZipEntry(file, entry);
    };
    const xml = async (path: string) => {
        const text = await (await read(path)).text();
        if (/<!DOCTYPE/i.test(text)) throw new Error("不支持的 Excel 格式");
        const doc = new DOMParser().parseFromString(text, "application/xml");
        if (doc.querySelector("parsererror")) throw new Error("Excel 格式有误");
        return doc;
    };
    async function relationships(path: string) {
        const parts = path.split("/");
        const name = parts.pop();
        const list = await xml([...parts, "_rels", name + ".rels"].join("/"));
        return new Map(
            Array.from(list.querySelectorAll("Relationship"), (link) => {
                const target = new URL(link.getAttribute("Target") || "", "https://workbook.invalid/" + path);
                if (target.origin !== "https://workbook.invalid") throw new Error("Excel 仅支持内嵌图片");
                return [link.getAttribute("Id"), target.pathname.slice(1)];
            }),
        );
    }
    const book = await xml("xl/workbook.xml");
    const paths = await relationships("xl/workbook.xml");
    const strings = index.has("xl/sharedStrings.xml") ? Array.from((await xml("xl/sharedStrings.xml")).querySelectorAll("si"), (node) => node.textContent || "") : [];
    async function sheet(title: string, headers: string[]) {
        const node = Array.from(book.querySelectorAll("sheet")).find((s) => s.getAttribute("name") === title);
        const path = paths.get(node?.getAttribute("r:id") || "");
        if (!path) throw new Error("缺少「" + title + "」工作表，请使用供应商模板");
        const doc = await xml(path);
        const rows = new Map<number, string[]>();
        for (const row of doc.querySelectorAll("sheetData > row")) {
            const number = Number(row.getAttribute("r"));
            if (!Number.isInteger(number) || number < 1 || number > 10000 || rows.has(number)) throw new Error("无效的 Excel 行号");
            const values = Array<string>(headers.length).fill("");
            for (const cell of row.querySelectorAll("c")) {
                const column = cell.getAttribute("r")?.match(/^[A-Z]+/)?.[0];
                if (!column || column.length !== 1 || cell.querySelector("f")) throw new Error("第 " + number + " 行请使用普通文本或数字");
                const pos = column.charCodeAt(0) - 65;
                const raw = cell.querySelector("v")?.textContent || "";
                const type = cell.getAttribute("t");
                const value = (type === "s" ? strings[Number(raw)] : type === "inlineStr" ? cell.querySelector("is")?.textContent : raw)?.trim() || "";
                if (value && pos >= headers.length) throw new Error("工作表包含模板以外的列");
                if (pos < headers.length) values[pos] = value;
            }
            if (values.some(Boolean)) rows.set(number, values);
        }
        if (headers.some((name, i) => rows.get(1)?.[i] !== name)) throw new Error("「" + title + "」表头不匹配，请使用下载的模板");
        rows.delete(1);
        return { path, doc, rows };
    }
    async function photos(sheet: { path: string; doc: Document; rows: Map<number, string[]> }) {
        const result = new Map<number, Map<number, File>>();
        const drawing = sheet.doc.querySelector("drawing");
        if (!drawing) return result;
        const path = (await relationships(sheet.path)).get(drawing.getAttribute("r:id"));
        if (!path) throw new Error("无法解析 Excel 图片");
        const links = await relationships(path);
        const anchors = (await xml(path)).querySelectorAll("oneCellAnchor, twoCellAnchor");
        if (anchors.length > 96) throw new Error("一次最多导入 96 张图片");
        let total = 0;
        for (const anchor of anchors) {
            const row = Number(anchor.querySelector("from > row")?.textContent) + 1;
            const column = Number(anchor.querySelector("from > col")?.textContent);
            const image = links.get(anchor.querySelector("blip")?.getAttribute("r:embed") || "");
            if (!sheet.rows.has(row) || column < 10 || column > 12 || !image || !/^xl\/media\/[^/]+\.(png|jpe?g)$/i.test(image)) throw new Error("第 " + row + " 行请将 JPG 或 PNG 图片放在产品图片列");
            const columns = result.get(row) || new Map<number, File>();
            if (columns.has(column)) throw new Error("第 " + row + " 行同一列只能放一张图");
            const bytes = await read(image);
            total += bytes.size;
            if (bytes.size > 4 * 1024 * 1024 || total > 16 * 1024 * 1024) throw new Error("每张图片最多 4 MB，合计最多 16 MB");
            columns.set(column, new File([bytes], image.split("/").pop()!, { type: image.endsWith(".png") ? "image/png" : "image/jpeg" }));
            result.set(row, columns);
        }
        return result;
    }
    return { sheet, photos };
}

export async function importSupplierWorkbook(file: File, previous: Supplier, upload: (file: File) => Promise<string>) {
    const workbook = await openWorkbook(file);
    const company = await workbook.sheet("供应商", companyColumns);
    if ([...company.rows.keys()].some((row) => row !== 2)) throw new Error("每份模板只填写一家供应商");
    const [name, contactName, contactPhone, categories, terms, partners, notes] = company.rows.get(2) || [];
    const sheet = await workbook.sheet("产品", productColumns);
    if (sheet.rows.size > 500) throw new Error("一次最多导入 500 款商品");
    const photos = await workbook.photos(sheet);
    const products = previous.products.filter((p) => p.id || p.name || p.images.length);
    const seen = new Set<string>();
    const imports: { row: number; product: Product }[] = [];
    for (const [row, fields] of sheet.rows) {
        const [label, series, productName, spec, supplyPrice, supplyUnit, retailPrice, retailUnit, minimum, minimumUnit, ...images] = fields;
        const category = supplyOptions.categories.find((item) => item.name === label)?.key;
        if (!category || !productName || !spec || !supplyUnit || !retailUnit || !minimumUnit || images.some(Boolean)) throw new Error("第 " + row + " 行请检查品类、商品资料、单位及图片列");
        if (![supplyPrice, retailPrice].every((value) => /^\d{1,10}(?:\.\d{1,2})?$/.test(value)) || !/^\d{1,9}(?:\.\d{1,3})?$/.test(minimum) || Number(minimum) <= 0) throw new Error("第 " + row + " 行价格或起订量有误");
        const product = { id: "", category, series, name: productName, spec, supplyPrice, supplyUnit, retailPrice, retailUnit, minimum, minimumUnit, images: [] };
        const key = productKey(product);
        if (seen.has(key)) throw new Error("第 " + row + " 行商品重复");
        seen.add(key);
        imports.push({ row, product });
    }
    for (const { row, product } of imports) {
        let index = products.findIndex((p) => productKey(p) === productKey(product));
        if (index < 0) {
            // 从公开目录迁入的商品已有照片和编号，首次导入时还没有规格。
            const matches = products.filter((p) => p.id && !p.spec && p.category === product.category && p.series === product.series && p.name === product.name);
            if (matches.length > 1) throw new Error("第 " + row + " 行匹配到多个商品，请先补齐规格");
            if (matches.length === 1) index = products.indexOf(matches[0]);
        }
        const existing = products[index];
        const files = [...(photos.get(row) || [])].sort(([a], [b]) => a - b);
        for (const [, photo] of files) product.images.push(await upload(photo));
        if (existing) {
            product.id = existing.id;
            if (!files.length) product.images = existing.images;
            products[index] = product;
        } else products.push(product);
    }
    const supplier = {
        ...previous,
        name: name || previous.name,
        contactName: contactName || previous.contactName,
        contactPhone: contactPhone || previous.contactPhone,
        categories: categories ? split(categories) : previous.categories,
        terms: terms ? split(terms) : previous.terms,
        partners: partners || previous.partners,
        notes: notes || previous.notes,
        products: products.length ? products : previous.products,
    };
    return { supplier, count: imports.length };
}
