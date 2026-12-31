import { starterCover, useHotelOperations } from "@/services/api/hotel-operations";
import { useUserStore } from "@/stores/use-user-store";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRef } from "react";
import type { CreationReference } from "./creation-references";

export const hotelCopywriterId = "hotel-promo-copywriter";
export type HotelChannel = "朋友圈" | "小红书";

export function hotelSkillReference(channel: HotelChannel): CreationReference {
    const id = `preset:${hotelCopywriterId}:${channel}`;
    const label = `推广文案生成器 · ${channel}`;
    return { id, nodeId: id, kind: "skill", label, title: label, active: true };
}

export function restoreHotelChannel(references?: CreationReference[]) {
    return (["朋友圈", "小红书"] as const).find((channel) => {
        const id = hotelSkillReference(channel).id;
        return references?.some((item) => item.kind === "skill" && item.id === id);
    });
}

export function HotelMarketingCards({ onSelect, disabled }: { onSelect: (prompt: string, channel?: HotelChannel) => void; disabled: boolean }) {
    const { list, lookup } = useHotelOperations();
    const presets = list("starter");
    const visitor = useUserStore((state) => !state.user);
    const example = visitor ? list("guest")[0] : undefined;
    const strip = useRef<HTMLDivElement>(null);
    const scroll = (direction: number) => {
        const row = strip.current;
        if (row) row.scrollBy({ left: direction * row.clientWidth, behavior: "auto" });
    };

    if (!lookup("assistant")?.enabled || (!presets.length && !example)) return null;
    return (
        <section className="creation-recent-canvases" aria-label="酒店营销场景">
            {example && (
                <details className="mb-4">
                    <summary className="cursor-pointer font-medium">{example.title}</summary>
                    <div className="mt-3 whitespace-pre-wrap">
                        <button type="button" disabled={disabled} onClick={() => onSelect(example.prompt || "")}>
                            {example.prompt}
                        </button>
                        <p>{example.description}</p>
                        <ol>
                            {example.steps?.split("\n").map((step, index) => (
                                <li key={index}>{step}</li>
                            ))}
                        </ol>
                        <p>{example.answer}</p>
                        {example.proposalTitle && <strong>{example.proposalTitle}</strong>}
                        {example.proposalDescription && <p>{example.proposalDescription}</p>}
                    </div>
                </details>
            )}
            {presets.length > 0 && (
                <div className="creation-section-heading">
                    <h2>酒店营销</h2>
                    <div className="flex gap-2">
                        <button type="button" className="creation-section-link" aria-label="上一组场景" onClick={() => scroll(-1)}>
                            <ChevronLeft aria-hidden />
                        </button>
                        <button type="button" className="creation-section-link" aria-label="下一组场景" onClick={() => scroll(1)}>
                            <ChevronRight aria-hidden />
                        </button>
                    </div>
                </div>
            )}
            <div ref={strip} className="creation-canvas-strip">
                {presets.map(({ id, title, description, prompt, channel, cover }) => (
                    <div className="creation-canvas-strip-item" key={id}>
                        <button type="button" disabled={disabled} className="creation-canvas-tile" onClick={() => onSelect(prompt || "", channel)}>
                            {cover && <img className="creation-canvas-thumbnail object-cover" src={starterCover(cover)} alt="" />}
                            <span className="creation-canvas-copy">
                                <strong>{title}</strong>
                                <small>{description}</small>
                            </span>
                        </button>
                    </div>
                ))}
            </div>
        </section>
    );
}
