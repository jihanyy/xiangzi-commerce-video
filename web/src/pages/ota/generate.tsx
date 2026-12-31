import { useHotelOperations } from "@/services/api/hotel-operations";
import { Button } from "antd";
import { Sparkles } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { ModelPicker } from "@/components/model-picker";
import { formatCredits } from "@/constant/credits";
import { createClientUUID } from "@/lib/client-id";
import { systemModelQuoteRequest } from "@/lib/model-pricing";
import { modelCompatibilityError, type ModelRequirements } from "@/lib/model-selection";
import { runBackendGenerationTask } from "@/services/api/generation-task";
import { quoteModel, type LogicalModelQuote } from "@/services/api/logical-models";
import { resolveModelChannel, selectableModelsByCapability, useEffectiveConfig } from "@/stores/use-config-store";
import type { ReferenceImage } from "@/types/image";

type Props = {
    scene: "incident" | "review" | "listing";
    platform?: string;
    style?: string;
    prompt: string;
    images: ReferenceImage[];
    invalid?: string;
    busy: boolean;
    setBusy: (busy: boolean) => void;
    onResult: (text: string) => void;
};

export function Generate({ scene, platform, style, prompt, images, invalid, busy, setBusy, onResult }: Props) {
    const config = useEffectiveConfig();
    const { lookup, loading, error } = useHotelOperations();
    const modelId = lookup(scene)?.modelId;
    const [selected, select] = useState("");
    const [price, setPrice] = useState<{ request: object; quote?: LogicalModelQuote; error?: string }>();
    const [failure, setFailure] = useState("");
    const active = useRef<AbortController | null>(null);
    useEffect(() => () => active.current?.abort(), []);
    const requirements = useMemo<ModelRequirements>(
        () => ({
            capability: "text",
            input: { textCount: 1, imageCount: images.length, referenceImageCount: images.length, videoCount: 0, audioCount: 0, characterCount: 0 },
        }),
        [images.length],
    );
    const models = useMemo(
        () =>
            selectableModelsByCapability(config, "text").filter(
                (model) => resolveModelChannel(config, model).scope === "system" && !modelCompatibilityError(config, model, requirements) && (!modelId || systemModelQuoteRequest(config, model, "text", requirements)?.logicalModelID === modelId),
            ),
        [config, requirements, modelId],
    );
    const preferred = selected || config.textModel;
    const model = models.includes(preferred) ? preferred : models[0] || "";
    const request = useMemo(() => systemModelQuoteRequest(config, model, "text", requirements), [config, model, requirements]);
    useEffect(() => {
        if (!request) return;
        const controller = new AbortController();
        void quoteModel(request, controller.signal)
            .then(({ quote }) => {
                if (!controller.signal.aborted) setPrice({ request, quote });
            })
            .catch((error) => {
                if (!controller.signal.aborted) setPrice({ request, error: error instanceof Error ? error.message : "报价失败" });
            });
        return () => controller.abort();
    }, [request]);
    const current = price?.request === request ? price : undefined;
    const quote = current?.quote;
    const warning = !model ? (images.length ? "暂无支持当前图片数量的系统文本模型" : "暂无可用的系统文本模型") : !request ? "当前模型无法报价" : current?.error || (quote ? "" : "正在获取积分报价");

    async function generate() {
        if (active.current || busy || !quote || invalid) return;
        const controller = new AbortController();
        active.current = controller;
        setBusy(true);
        setFailure("");
        try {
            const result = await runBackendGenerationTask({
                mode: "text",
                prompt,
                config: { ...config, model, textModel: model },
                referenceImages: images,
                metadata: { source: "ota", stage: scene, platform, style },
                clientOperationId: createClientUUID(),
                signal: controller.signal,
            });
            if (controller.signal.aborted) return;
            if (!result.text?.trim()) throw new Error("模型没有返回文字，请查看任务记录");
            onResult(result.text);
        } catch (error) {
            if (!controller.signal.aborted) setFailure(error instanceof Error ? error.message : "生成失败");
        } finally {
            active.current = null;
            if (!controller.signal.aborted) setBusy(false);
        }
    }

    return (
        <div className="ota-actions">
            <ModelPicker config={config} capability="text" requirements={requirements} value={model} onChange={select} modelFilter={(item) => models.includes(item)} disabled={busy} placeholder="选择系统文本模型" fullWidth />
            <Button type="primary" icon={<Sparkles size={16} />} onClick={generate} loading={busy} disabled={!quote || !!invalid || loading || !!error} block>
                {scene === "listing" ? "AI 优化文案" : scene === "review" ? "分析差评" : "生成报备"}
                {quote ? ` · ${quote.estimated ? "预估 " : ""}${formatCredits(quote.amountMicrocredits)} 积分` : ""}
            </Button>
            <small role="status">{failure || invalid || warning || (quote?.estimated ? "按模型实际用量结算" : "")}</small>
        </div>
    );
}
