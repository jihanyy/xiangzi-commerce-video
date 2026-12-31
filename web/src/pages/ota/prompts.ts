export type AnalysisKind = "review" | "incident";
export const platforms = ["携程", "美团", "飞猪", "抖音"];
export const sectionNames = ["酒店住宿", "酒店餐饮", "酒店玩乐", "会议宴会", "亲子活动", "特色展示"];
export const styles = { business: "商务", couple: "情侣", fashion: "时尚" };
export type Style = keyof typeof styles;
export type Copy = { title: string; description: string; highlights: string[] };

export function analysisPrompt(kind: AnalysisKind, platform: string, context: string) {
    return [`酒店运营 · ${platform} · ${kind === "review" ? "差评管理" : "异常行为报备"}`, JSON.stringify({ platform, context })].join("\n");
}

export function listingPrompt(style: Style, sections: { name: string; copy: Copy; imageCount: number }[]) {
    return ["只返回 JSON 数组。每项包含 title、description、highlights 三个字段，顺序和输入一致。首项为酒店概览，highlights 留空。图片按各项的 imageCount 顺序分配。", JSON.stringify({ style, sections })].join("\n");
}

export function parseResult(text: string): unknown {
    return JSON.parse(
        text
            .trim()
            .replace(/^\x60\x60\x60(?:json)?\s*/i, "")
            .replace(/\s*\x60\x60\x60$/, ""),
    );
}

export function readCopy(value: unknown): Copy {
    if (!value || typeof value !== "object") throw new Error("文案格式有误");
    const { title, description, highlights } = value as Copy;
    if (typeof title !== "string" || title.length > 25 || typeof description !== "string" || description.length > 110 || !Array.isArray(highlights) || highlights.length > 3 || highlights.some((item) => typeof item !== "string" || item.length > 16)) {
        throw new Error("文案格式或长度有误");
    }
    return { title, description, highlights };
}
