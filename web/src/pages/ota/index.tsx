import { EmptyState } from "@/components/ui/product/empty-state";
import { useHotelOperations } from "@/services/api/hotel-operations";
import { Alert, App, Button, Checkbox, Input, Segmented } from "antd";
import { ClipboardList, Copy, Images, MessageSquareText } from "lucide-react";
import { useState } from "react";
import { PageHeader, WorkspacePage } from "@/components/layout/workspace-page";
import { useUserStore } from "@/stores/use-user-store";
import type { ReferenceImage } from "@/types/image";
import { Generate } from "./generate";
import { ListingStudio } from "./listing";
import { Photos } from "./photos";
import { analysisPrompt, parseResult, platforms, type AnalysisKind } from "./prompts";
import "./ota.css";

const tools = [
    { key: "review", label: "差评管理", icon: MessageSquareText },
    { key: "incident", label: "异常行为报备", icon: ClipboardList },
    { key: "listing", label: "详情页长图", icon: Images },
] as const;

const fields = {
    review: [
        ["publicReply", "公开回复"],
        ["appealStatus", "申诉建议"],
        ["basis", "分析依据"],
        ["category", "建议分类"],
        ["appealContent", "申诉文案"],
    ],
    incident: [
        ["summary", "事件摘要"],
        ["category", "建议分类"],
        ["reportScript", "报备话术"],
        ["risks", "注意事项"],
    ],
};

function Analysis({ kind, busy, setBusy }: { kind: AnalysisKind; busy: boolean; setBusy: (value: boolean) => void }) {
    const { message } = App.useApp();
    const review = kind === "review";
    const [platform, setPlatform] = useState(platforms[0]);
    const [context, setContext] = useState("");
    const [photos, setPhotos] = useState<ReferenceImage[]>([]);
    const [result, setResult] = useState<Record<string, string>>({});
    const [evidence, setEvidence] = useState<string[]>([]);
    const [raw, setRaw] = useState("");
    const invalid = review ? (!photos.length ? "请添加差评截图" : "") : !context.trim() ? "请填写事件经过" : "";

    function clear() {
        setResult({});
        setEvidence([]);
        setRaw("");
    }

    function receive(text: string) {
        clear();
        try {
            const data = parseResult(text) as Record<string, unknown>;
            const output: Record<string, string> = {};
            for (const [key] of fields[kind]) {
                const value = data[key];
                if (typeof value === "string" && value.trim()) output[key] = value.trim();
                if (key === "risks" && Array.isArray(value)) output[key] = value.filter((item) => typeof item === "string").join("\n");
            }
            if (review && (!output.publicReply || !output.basis || !["建议申诉", "暂不建议申诉"].includes(output.appealStatus))) throw new Error();
            if (!review && (!output.category || !output.reportScript)) throw new Error();
            setResult(output);
            if (Array.isArray(data.evidence)) setEvidence(data.evidence.filter((item) => typeof item === "string" && item.trim()));
        } catch {
            setRaw(text);
        }
    }

    async function copy(value: string) {
        try {
            await navigator.clipboard.writeText(value);
            message.success("已复制");
        } catch {
            message.error("复制失败，请手动选中文字");
        }
    }

    return (
        <div className="ota-grid">
            <section className="ota-panel">
                <fieldset disabled={busy}>
                    <strong>平台</strong>
                    <Segmented
                        block
                        options={review ? platforms : platforms.slice(0, 2)}
                        value={platform}
                        onChange={(value) => {
                            setPlatform(value);
                            clear();
                        }}
                    />
                    <Photos
                        label={review ? "差评截图" : "证据图片（选填）"}
                        photos={photos}
                        limit={30}
                        disabled={busy}
                        onChange={(items) => {
                            setPhotos(items);
                            clear();
                        }}
                    />
                    <label>
                        {review ? "事件补充说明（选填）" : "事件经过"}
                        <Input.TextArea
                            rows={6}
                            maxLength={3000}
                            showCount
                            value={context}
                            onChange={(event) => {
                                setContext(event.target.value);
                                clear();
                            }}
                            placeholder={review ? "补充酒店已核实的情况和处理措施" : "说明发生时间、具体行为和已采取的措施，区分事实与推测"}
                        />
                    </label>
                </fieldset>
                <Generate scene={kind} platform={platform} prompt={analysisPrompt(kind, platform, context)} images={photos} invalid={invalid} busy={busy} setBusy={setBusy} onResult={receive} />
            </section>
            <section className="ota-panel ota-result">
                <h2>{review ? "回复与申诉建议" : "事件报备"}</h2>
                {raw ? (
                    <>
                        <small>未能识别结果格式，请核对模型原文</small>
                        <pre>{raw}</pre>
                    </>
                ) : Object.keys(result).length ? (
                    <>
                        {fields[kind].map(
                            ([key, label]) =>
                                result[key] && (
                                    <div key={key} className="ota-section">
                                        <div className="ota-row">
                                            <h3>{label}</h3>
                                            <Button type="text" icon={<Copy size={15} />} onClick={() => void copy(result[key])}>
                                                复制
                                            </Button>
                                        </div>
                                        <Input.TextArea autoSize aria-label={label} value={result[key]} onChange={(event) => setResult({ ...result, [key]: event.target.value })} />
                                    </div>
                                ),
                        )}
                        {evidence.length > 0 && (
                            <div className="ota-section">
                                <h3>证据清单</h3>
                                {evidence.map((item, index) => (
                                    <Checkbox key={index}>{item}</Checkbox>
                                ))}
                            </div>
                        )}
                    </>
                ) : (
                    <div className="ota-empty">
                        {review ? <MessageSquareText size={32} /> : <ClipboardList size={32} />}
                        <span>{busy ? "正在分析材料…" : review ? "上传差评截图，生成公开回复和申诉建议" : "填写事件经过，生成分类建议和报备话术"}</span>
                        <small>核实内容后自行提交平台</small>
                    </div>
                )}
            </section>
        </div>
    );
}

function OtaWorkspace() {
    const { list, lookup, loading, error } = useHotelOperations();
    const visible = tools.filter((item) => lookup(item.key)?.enabled);
    const [selected, setActive] = useState<(typeof tools)[number]["key"]>("review");
    const [busy, setBusy] = useState(false);
    const active = visible.some((item) => item.key === selected) ? selected : visible[0]?.key;
    return (
        <WorkspacePage className="ota-page">
            <div className="ota-workspace">
                <PageHeader title="OTA 运营" />
                {list("notice").map((item) => (
                    <Alert
                        key={item.id}
                        type="info"
                        showIcon
                        message={item.title}
                        description={
                            <div className="whitespace-pre-wrap">
                                {item.description}{" "}
                                {item.link && (
                                    <a href={item.link} target="_blank" rel="noopener noreferrer">
                                        查看详情
                                    </a>
                                )}
                            </div>
                        }
                    />
                ))}
                {error && <Alert type="error" message="运营配置加载失败，请刷新页面" />}
                {!loading && !visible.length && <EmptyState title="暂无开放的运营工具" />}
                <nav aria-label="运营工具" className="ota-tabs">
                    {visible.map(({ key, label, icon: Icon }) => (
                        <button key={key} type="button" aria-pressed={active === key} disabled={busy} onClick={() => setActive(key)}>
                            <Icon size={17} />
                            {lookup(key)?.title || label}
                        </button>
                    ))}
                </nav>
                {active && lookup(active)?.description && <p>{lookup(active)?.description}</p>}
                {visible.map(({ key }) => (
                    <div key={key} hidden={active !== key}>
                        {key === "listing" ? (
                            <ListingStudio key={lookup(key)?.styles?.join(",")} enabledStyles={lookup(key)?.styles} busy={busy && active === key} setBusy={setBusy} />
                        ) : (
                            <Analysis kind={key} busy={busy && active === key} setBusy={setBusy} />
                        )}
                    </div>
                ))}
            </div>
        </WorkspacePage>
    );
}

export default function OtaPage() {
    const userId = useUserStore((state) => state.user?.id);
    return <OtaWorkspace key={userId} />;
}
