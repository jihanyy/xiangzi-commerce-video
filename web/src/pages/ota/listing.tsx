import { App, Button, Checkbox, Input, Segmented, Select } from "antd";
import { Download, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Generate } from "./generate";
import { http } from "@/services/api/request";
import { Photos } from "./photos";
import { listingPrompt, parseResult, readCopy, sectionNames, styles, type Style, type Copy } from "./prompts";
import { renderListing, type Section, type Listing } from "./render";

function newSection(name: string): Section {
    return { name, title: "", description: "", highlights: [], photos: [] };
}

function CopyFields({ section, onChange, overview = false }: { section: Section; onChange: (copy: Partial<Copy>) => void; overview?: boolean }) {
    return (
        <>
            <label>
                {overview ? "酒店标题" : "板块标题"}
                <Input maxLength={25} showCount value={section.title} onChange={(event) => onChange({ title: event.target.value })} />
            </label>
            <label>
                {overview ? "酒店介绍" : "板块介绍"}
                <Input.TextArea rows={3} showCount maxLength={110} value={section.description} onChange={(event) => onChange({ description: event.target.value })} />
            </label>
            {!overview && (
                <div className="ota-highlights">
                    <strong>卖点</strong>
                    {[0, 1, 2].map((index) => (
                        <Input
                            key={index}
                            aria-label={`卖点 ${index + 1}`}
                            placeholder={`卖点 ${index + 1}`}
                            maxLength={16}
                            value={section.highlights[index] ?? ""}
                            onChange={(event) => {
                                const highlights = [...section.highlights];
                                highlights[index] = event.target.value;
                                onChange({ highlights });
                            }}
                        />
                    ))}
                </div>
            )}
        </>
    );
}

export function ListingStudio({ busy, setBusy, enabledStyles }: { enabledStyles?: string[]; busy: boolean; setBusy: (busy: boolean) => void }) {
    const { message } = App.useApp();
    const available = Object.entries(styles).filter(([key]) => !enabledStyles || enabledStyles.includes(key));
    const [listing, setListing] = useState<Listing>({ style: (available[0]?.[0] as Style) || "business", overview: newSection("酒店概览"), hero: [], sections: [] });
    const { overview, hero, sections, style } = listing;
    const [includePhotos, setIncludePhotos] = useState(false);
    const [advice, setAdvice] = useState<Copy[]>();
    const [raw, setRaw] = useState("");
    const [error, setError] = useState("");
    const [rendered, setRendered] = useState<Listing>();
    const ready = rendered === listing;
    const [format, setFormat] = useState("jpeg");
    const preview = useRef<HTMLDivElement>(null);
    const update = (change: Partial<Listing>) => {
        setAdvice(undefined);
        setRaw("");
        setListing({ ...listing, ...change });
    };
    const updateSection = (name: string, change: Partial<Section>) => update({ sections: sections.map((item) => (item.name === name ? { ...item, ...change } : item)) });
    const remaining = sectionNames.filter((name) => !sections.some((item) => item.name === name));
    const content = [overview, ...sections];
    const images = includePhotos ? [...hero, ...content.flatMap((item) => item.photos)] : [];
    const prompt = listingPrompt(
        style,
        content.map(({ name, title, description, highlights, photos }, index) => ({
            name,
            copy: { title, description, highlights: highlights.filter(Boolean) },
            imageCount: includePhotos ? photos.length + (!index ? hero.length : 0) : 0,
        })),
    );
    const invalid = !images.length && !content.some((item) => item.title.trim() || item.description.trim() || item.highlights.some((value) => value.trim())) ? "请先填写酒店信息或选择图片供 AI 分析" : "";
    const missing = !overview.title.trim() || !overview.description.trim() ? "请填写酒店标题和介绍" : sections.some((item) => !item.title.trim()) ? "请填写各板块标题" : "";

    useEffect(() => {
        const controller = new AbortController();
        setError("");
        const timer = window.setTimeout(() => {
            void renderListing(listing, controller.signal)
                .then((canvas) => {
                    if (controller.signal.aborted) return;
                    preview.current?.replaceChildren(canvas);
                    setRendered(listing);
                })
                .catch((error) => {
                    if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "预览失败");
                });
        }, 180);
        return () => {
            window.clearTimeout(timer);
            controller.abort();
        };
    }, [listing]);

    function receive(text: string) {
        try {
            const result = parseResult(text);
            if (!Array.isArray(result) || result.length !== content.length) throw new Error("板块数量不匹配");
            setAdvice(result.map(readCopy));
            setRaw("");
        } catch {
            setRaw(text);
            setAdvice(undefined);
        }
    }

    function download() {
        const canvas = preview.current?.querySelector("canvas");
        if (!canvas || !ready || missing) return;
        canvas.toBlob(
            (blob) => {
                if (!blob || blob.size > 20_000_000) {
                    message.error("导出失败或文件超过 20 MB，请尝试 JPG");
                    return;
                }
                const link = document.createElement("a");
                link.href = URL.createObjectURL(blob);
                link.download = `${overview.title}.${format === "jpeg" ? "jpg" : "png"}`;
                link.click();
                void http.post("/ota/exports", { style, format, height: canvas.height, bytes: blob.size }).catch(() => undefined);
                window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
            },
            "image/" + format,
            0.92,
        );
    }

    return (
        <div className="ota-grid">
            <section className="ota-panel">
                <fieldset disabled={busy}>
                    <Segmented block options={available.map(([value, label]) => ({ value, label }))} value={style} onChange={(value) => update({ style: value as Style })} />
                    <CopyFields overview section={overview} onChange={(change) => update({ overview: { ...overview, ...change } })} />
                    <Photos label="封面主图" limit={1} photos={hero} disabled={busy} onChange={(hero) => update({ hero })} />
                    <Photos label="概览小图" limit={3} photos={overview.photos} disabled={busy} onChange={(photos) => update({ overview: { ...overview, photos } })} />
                    {sections.map((section) => (
                        <div className="ota-section" key={section.name}>
                            <div className="ota-row">
                                <h3>{section.name}</h3>
                                <Button type="text" aria-label={`移除${section.name}`} icon={<Trash2 size={16} />} onClick={() => update({ sections: sections.filter((item) => item !== section) })} />
                            </div>
                            <CopyFields section={section} onChange={(change) => updateSection(section.name, change)} />
                            <Photos label="实景照片" photos={section.photos} limit={3} disabled={busy} onChange={(photos) => updateSection(section.name, { photos })} />
                        </div>
                    ))}
                    {remaining.length > 0 && (
                        <Select<string>
                            aria-label="添加板块"
                            placeholder={
                                <>
                                    <Plus size={14} /> 添加板块
                                </>
                            }
                            value={undefined}
                            options={remaining.map((name) => ({ label: name, value: name }))}
                            onChange={(name) => update({ sections: [...sections, newSection(name)] })}
                        />
                    )}
                    <Checkbox checked={includePhotos} onChange={(event) => setIncludePhotos(event.target.checked)}>
                        AI 优化时分析已选图片
                    </Checkbox>
                </fieldset>
                <Generate scene="listing" style={style} prompt={prompt} images={images} invalid={invalid} busy={busy} setBusy={setBusy} onResult={receive} />
            </section>
            <section className="ota-panel ota-preview">
                <div className="ota-row">
                    <h2>长图预览</h2>
                    <div className="ota-buttons">
                        <Segmented
                            options={[
                                { label: "JPG", value: "jpeg" },
                                { label: "PNG", value: "png" },
                            ]}
                            value={format}
                            onChange={setFormat}
                        />
                        <Button icon={<Download size={16} />} disabled={!ready || !!missing} onClick={download}>
                            下载
                        </Button>
                    </div>
                </div>
                <small role="status">{error || missing || "排版和下载免费"}</small>
                {advice && (
                    <div className="ota-advice">
                        <div className="ota-row">
                            <h3>文案建议</h3>
                            <Button disabled={busy} onClick={() => update({ overview: { ...overview, title: advice[0].title, description: advice[0].description }, sections: sections.map((section, index) => ({ ...section, ...advice[index + 1] })) })}>
                                采用文案
                            </Button>
                        </div>
                        {advice.map((value, index) => (
                            <p key={content[index].name}>
                                <strong>{value.title}</strong>
                                {value.description}
                                <br />
                                {value.highlights.join(" · ")}
                            </p>
                        ))}
                    </div>
                )}
                {raw && (
                    <div className="ota-advice">
                        <strong>请手动核对模型返回的文字</strong>
                        <pre>{raw}</pre>
                    </div>
                )}
                <div className="ota-canvas" ref={preview} />
            </section>
        </div>
    );
}
